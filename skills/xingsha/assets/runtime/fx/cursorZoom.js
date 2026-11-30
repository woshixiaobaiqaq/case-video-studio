// cursorZoom：光标点击推近（讲 AI 产品的某个功能：“点这里”——先看完整界面，光标移过去点一下，镜头推到那一块）。
// 动作参考 动效模板库 V150「Devin Desktop 改版」（先完整窗口再推近当前区域，其余区域降低对比）和 V158「Notes 支持图片」（拖拽光标）；代码自写。
// 画面：截图放进一块有厚度的石墨窗口板（圆角挤出 + 倒角，深雾蓝 → 深青绿的石墨色，正面一圈细亮边，轻微透视倾斜，背后一团冷色柔光）；
//   截图走自写 ShaderMaterial（不走色调映射，颜色不被 ACES 洗掉），框外压暗 = 采样预模糊图 + 降饱和 + 染一层深雾蓝 → 深青绿；
//   光标 = 有厚度的浅色实体箭头（雾蓝白 → 薄荷顶点色渐变 + 深色细描边），浮在屏幕上方，屏幕上有一片跟着高度变化的柔影；
//   点击 = 光标轻压（下沉、影子收紧变深）+ 一圈细亮环在屏幕上扩散；随后相机推近目标区域，目标保持清晰最亮并有一圈细亮边，
//   其余部分压暗虚化；最后目标旁一根细线 + 一行中文（.tx-name，无底板）。
// 逐帧状态只由帧号决定（l = f - f0），可正反 seek；没有随机。
// 参数：x, y, w, h；img（images 键，产品截图）；target {x,y,w,h}（目标区域，截图归一化坐标，左上为原点）；label（一行中文）；
//       可选：clickF（点击帧，相对 f0，默认 78）；from [u,v]（光标起点，截图归一化坐标，默认在目标对侧下方）；
//       side（'right' | 'left'，标注放目标哪一侧，默认按目标位置自动）；zoom（推近后目标宽度占元素框宽度的比例，默认 0.40）；
//       tilt [yaw, pitch]（窗口倾斜，默认 [-0.2, 0.1]）。
import { THREE, clamp, ease, h, stage, toScreen, leader, setLeader, TEXT } from '../three3d.js';

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'cursorZoom' && e.img && !TEX[e.img]) {
    const t = await L.loadAsync('assets/' + e.img + '.jpg');
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    // 预模糊一份（只在加载时做一次）：框外虚化时采样它
    const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.filter = `blur(${Math.max(6, Math.round(im.width / 70))}px)`; g.drawImage(im, 0, 0);
    const b = new THREE.CanvasTexture(c); b.colorSpace = THREE.SRGBColorSpace;
    TEX[e.img] = { sharp: t, blur: b };
  }
}

const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };

function rrect(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

// 截图着色：圆角 SDF 抗锯齿；框外 = 预模糊图、降饱和、压暗并染深雾蓝 → 深青绿；框内略提亮；框边一圈细亮线 + 外侧淡淡同色光
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform sampler2D map, mapB; uniform vec2 uSize; uniform float uR, uDim, uGlare, uOn, uRim; uniform vec4 uFocus;
varying vec2 vUv;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 p = (vUv - .5) * uSize;
  float a = 1. - smoothstep(-.008, .008, sdRR(p, uSize * .5, uR));
  if (a <= 0.) discard;
  vec2 tuv = vUv;
  vec3 c = texture2D(map, tuv).rgb;
  // 聚焦框（截图归一化坐标，v 自上而下）→ 屏幕局部坐标
  vec2 f0 = vec2(uFocus.x, 1. - uFocus.w), f1 = vec2(uFocus.z, 1. - uFocus.y);
  vec2 fc = ((f0 + f1) * .5 - .5) * uSize, fh = (f1 - f0) * .5 * uSize;
  float fr = min(.07, min(fh.x, fh.y) * .4);
  float d = sdRR(p - fc, fh, fr);
  if (uDim > 0.) {
    vec3 cb = texture2D(mapB, tuv).rgb;
    float out_ = smoothstep(-.004, .02, d) * uDim;
    float lum = dot(cb, vec3(.299, .587, .114));
    vec3 deep = mix(vec3(.011, .042, .107), vec3(.010, .069, .058), vUv.x);   // #1c3a5c → #1b4a44（线性值）
    vec3 co = mix(vec3(lum), cb, .5) * .11;
    co = mix(co, deep, .42);
    c = mix(c * (1. + .05 * uDim), co, out_);
    float rim = (1. - smoothstep(.003, .010, abs(d))) * uDim * uRim;
    float halo = exp(-max(d, 0.) / .06) * step(0., d) * uDim * uRim * .16;
    c += vec3(.949, .984, .969) * rim * .85 + vec3(.663, .847, .871) * halo;
  }
  c *= uOn;
  c += vec3(exp(-pow((vUv.x * .8 + vUv.y * .5 - uGlare) * 3.0, 2.)) * .05);   // 斜向反光条，随窗口转角移动
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

// 点击亮环：平面上解析画一圈细环（不逐帧重建几何）
const RING_FS = `uniform float uR, uW, uA; varying vec2 vUv;
void main(){ float r = length(vUv - .5) * 2.; float k = 1. - smoothstep(uW * .5, uW * .5 + .012, abs(r - uR));
  float core = exp(-pow(r / max(uR, .05) , 2.) * 3.) * .10;
  gl_FragColor = vec4(vec3(.949, .984, .969), (k + core) * uA); }`;

// 光标轮廓（尖端在原点，向下为负 y；单位：像素格，按 CUR 缩放）
const ARROW = [[0, 0], [0, -16.2], [3.9, -12.5], [6.5, -18.3], [9.1, -17.2], [6.6, -11.6], [11.7, -11.6]];
function offsetPoly(pts, dd) {
  const n = pts.length, cw = THREE.ShapeUtils.isClockWise(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const sg = cw ? -1 : 1;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const n1 = [e1[1], -e1[0]], n2 = [e2[1], -e2[0]], l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
    const m = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2], ml = Math.hypot(...m) || 1;
    const cosh = (m[0] / ml) * (n1[0] / l1) + (m[1] / ml) * (n1[1] / l1), k = Math.min(2.2, 1 / Math.max(0.3, cosh));
    return [p[0] + sg * m[0] / ml * dd * k, p[1] + sg * m[1] / ml * dd * k];
  });
}
const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; };

const WW = 8;                                // 截图宽（世界单位）
const BZ = 0.15, TB = 0.36, DEP = 0.22;      // 边框、顶栏、厚度
const CUR = 0.62;                            // 光标高度
const ZS = DEP / 2 + 0.006;                  // 屏幕所在 z

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: e.w + 'px', height: e.h + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 46% 50% at 50% 50%, rgba(150,200,215,.12), rgba(134,194,180,.045) 55%, rgba(0,0,0,0) 76%)' });
  n.insertBefore(halo, r.domElement);
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.16))';
  // 画布四边柔和渐隐：推近后窗口铺满元素框时不留硬边
  const fx = Math.round(Math.min(120, e.w * 0.07)) + 'px', fy = Math.round(Math.min(90, e.h * 0.08)) + 'px';
  const mk = `linear-gradient(to right,transparent,#000 ${fx},#000 calc(100% - ${fx}),transparent),linear-gradient(to bottom,transparent,#000 ${fy},#000 calc(100% - ${fy}),transparent)`;
  Object.assign(r.domElement.style, { maskImage: mk, webkitMaskImage: mk, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });
  r.toneMappingExposure = 1.05;
  const T = TEX[e.img], im = T.sharp.image, A = im.height / im.width;
  const SW = WW, SH = WW * A, BW = SW + BZ * 2, BH = SH + BZ + TB, scrY = (BZ - TB) / 2;
  const win = new THREE.Group(); scene.add(win);
  // 窗口板：石墨挤出 + 倒角，顶点色深雾蓝 → 深青绿（左 → 右）
  const bt = 0.06, bs = 0.06, R0 = 0.3;
  const bodyG = new THREE.ExtrudeGeometry(rrect(BW - bs * 2, BH - bs * 2, R0 - bs), { depth: DEP - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 5, curveSegments: 24 });
  bodyG.translate(0, 0, -(DEP - bt * 2) / 2);
  const P = bodyG.attributes.position, C = new Float32Array(P.count * 3), c0 = new THREE.Color(0x26323f), c1 = new THREE.Color(0x24363a);
  for (let i = 0; i < P.count; i++) { const c = c0.clone().lerp(c1, clamp(P.getX(i) / BW + 0.5)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  bodyG.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35, transparent: true });
  win.add(new THREE.Mesh(bodyG, bodyM));
  // 正面外圈细亮边 + 屏幕内圈更淡的一道
  const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rrect(BW - 0.03, BH - 0.03, R0 - 0.015).getPoints(16)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.55 }));
  rim.position.z = DEP / 2 + 0.003; win.add(rim);
  const rim2 = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rrect(SW + 0.02, SH + 0.02, 0.17).getPoints(16)), new THREE.LineBasicMaterial({ color: 0xa9d8de, transparent: true, opacity: 0.22 }));
  rim2.position.set(0, scrY, DEP / 2 + 0.004); win.add(rim2);
  // 屏幕
  const scrM = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    uniforms: { map: { value: T.sharp }, mapB: { value: T.blur }, uSize: { value: new THREE.Vector2(SW, SH) }, uR: { value: 0.16 }, uDim: { value: 0 }, uGlare: { value: 0.5 }, uOn: { value: 1 }, uRim: { value: 1 },
      uFocus: { value: new THREE.Vector4(0, 0, 1, 1) } } });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), scrM); scr.position.set(0, scrY, ZS); scr.renderOrder = 2; win.add(scr);
  // 点击亮环（贴在屏幕上）
  const ringM = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uR: { value: 0 }, uW: { value: 0.02 }, uA: { value: 0 } } });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), ringM); ring.renderOrder = 4; win.add(ring);
  // 光标：浅色实体箭头 + 深色细描边（各自挤出），放进一个组；尖端在组原点
  const sc = CUR / 18.3, ptsS = ARROW.map(p => [p[0] * sc, p[1] * sc]);
  const cur = new THREE.Group(); win.add(cur);
  const cbG = new THREE.ExtrudeGeometry(shapeOf(ptsS), { depth: 0.035, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.016, bevelSegments: 4 });
  const CP = cbG.attributes.position, CC = new Float32Array(CP.count * 3), k0 = new THREE.Color(0xd8e8f4), k1 = new THREE.Color(0xb7e1d1);
  for (let i = 0; i < CP.count; i++) { const c = k0.clone().lerp(k1, clamp(-CP.getY(i) / CUR)); CC[i * 3] = c.r; CC[i * 3 + 1] = c.g; CC[i * 3 + 2] = c.b; }
  cbG.setAttribute('color', new THREE.BufferAttribute(CC, 3));
  const curM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.38, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2, transparent: true });
  const olG = new THREE.ExtrudeGeometry(shapeOf(offsetPoly(ptsS, 0.032)), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
  olG.translate(0, 0, -0.012);
  const olM = new THREE.MeshPhysicalMaterial({ color: 0x1a2a3a, roughness: 0.5, metalness: 0.2, transparent: true });
  const cb = new THREE.Mesh(cbG, curM), ol = new THREE.Mesh(olG, olM); cb.renderOrder = 6; ol.renderOrder = 5; cur.add(ol, cb);
  // 光标柔影：把箭头画进 canvas 再模糊，贴在屏幕上
  const pad = 40, px = 180 / 18.3, cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const g2 = cv.getContext('2d'); g2.filter = 'blur(9px)'; g2.fillStyle = 'rgba(2,8,14,1)'; g2.beginPath();
  ARROW.forEach((p, i) => g2[i ? 'lineTo' : 'moveTo'](pad + p[0] * px, pad - p[1] * px)); g2.closePath(); g2.fill();
  const shT = new THREE.CanvasTexture(cv); shT.colorSpace = THREE.SRGBColorSpace;
  const shS = 256 / px * sc;   // 贴图边长（世界单位）
  const shG = new THREE.PlaneGeometry(shS, shS); shG.translate(shS / 2 - pad / px * sc, -shS / 2 + pad / px * sc, 0);
  const shM = new THREE.MeshBasicMaterial({ map: shT, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
  const sh = new THREE.Mesh(shG, shM); sh.renderOrder = 3; win.add(sh);
  // 灯：暖白主光 + 两侧冷色轮廓光
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const keyL = new THREE.DirectionalLight(0xfff4e2, 2.2); keyL.position.set(-6, 8, 9); scene.add(keyL);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 2.6); rimB.position.set(7, 3, -2); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.4); rimA.position.set(-7, -3, -1); scene.add(rimA);
  const cam = new THREE.PerspectiveCamera(24, e.w / e.h, 0.1, 200);
  // 标注：一根细线 + 一行中文
  const lab = h('div', 'tx-name', ''); lab.textContent = e.label || ''; Object.assign(lab.style, { position: 'absolute', fontSize: (e.fs || 60) + 'px', display: 'none' }); n.append(lab);
  const L = leader(svg); svg.style.filter = 'drop-shadow(0 0 2px rgba(0,0,0,.7))';
  const tg = e.target || { x: 0.55, y: 0.2, w: 0.3, h: 0.25 };
  return { n, st: { noCenter: true, r, scene, cam, win, scr, ring, cur, sh, bodyM, curM, olM, lab, L, tg, SW, SH, BW, BH, scrY, halo } };
}

// 截图归一化坐标 → 窗口局部坐标
const loc = (st, u, v, z = ZS) => new THREE.Vector3((u - 0.5) * st.SW, (0.5 - v) * st.SH + st.scrY, z);

export function update(e, st, f, l) {
  const { r, scene, cam, win, scr, ring, cur, sh, bodyM, curM, olM, lab, L, tg } = st, W = e.w, H = e.h;
  const CF = e.clickF ?? 78;
  const tc = [tg.x + tg.w / 2, tg.y + tg.h / 2];
  const side = e.side || (tc[0] < 0.62 ? 'right' : 'left'), right = side === 'right';
  // ── 窗口入场与倾斜 ──
  const intro = ease(l / 22), push = io((l - CF - 4) / 44);
  const [ty, tp] = e.tilt || [-0.2, 0.1];
  const yaw = ty * (1 - 0.55 * push) - 0.22 * (1 - intro) + 0.012 * Math.sin(l * 0.02);
  const pitch = tp * (1 - 0.55 * push) + 0.06 * (1 - intro);
  win.rotation.set(pitch, yaw, 0); win.position.set(0, -0.5 * (1 - intro), 0);
  win.updateMatrixWorld(true);
  r.domElement.style.opacity = String(clamp(intro * 1.3)); st.halo.style.opacity = String(intro * (1 - 0.6 * push));
  bodyM.opacity = 1;
  // ── 相机：起始 = 整块窗口；结束 = 推近目标（目标偏一侧，给标注留位）──
  const vf = Math.tan(12 * Math.PI / 180), hf = vf * (W / H);
  const d0 = Math.max(st.BW / (2 * hf * 0.80), st.BH / (2 * vf * 0.84));
  const endRot = new THREE.Euler(tp * 0.45, ty * 0.45, 0), M = new THREE.Matrix4().makeRotationFromEuler(endRot);
  const tw = tg.w * st.SW, th = tg.h * st.SH;
  const zk = e.zoom ?? 0.40;
  let d1 = Math.max(tw / (2 * hf * zk), th / (2 * vf * 0.5));
  d1 = clamp(d1, d0 / 3.2, d0 * 0.85);
  const Tw = loc(st, tc[0], tc[1]).applyMatrix4(M);
  const off = (right ? 1 : -1) * 0.13 * 2 * hf * d1;     // 目标落在画面约 37% / 63% 处
  const look1 = Tw.clone().add(new THREE.Vector3(off, 0, 0)), pos1 = look1.clone().add(new THREE.Vector3(0, 0, d1));
  const look0 = new THREE.Vector3(0, 0, 0), pos0 = new THREE.Vector3(0, 0.25, d0);
  const look = look0.clone().lerp(look1, push), pos = pos0.clone().lerp(pos1, push);
  cam.position.copy(pos); cam.lookAt(look); cam.updateMatrixWorld();
  // ── 截图 ──
  const U = scr.material.uniforms;
  U.uOn.value = 0.15 + 0.85 * ease((l - 6) / 12);
  U.uGlare.value = 0.75 + yaw * 0.9;
  U.uFocus.value.set(tg.x, tg.y, tg.x + tg.w, tg.y + tg.h);
  const dim = ease((l - CF - 6) / 22);
  U.uDim.value = dim; U.uRim.value = ease((l - CF - 14) / 14);
  // ── 光标：沿弧线移过去 → 轻压 → 推近时滑开淡出 ──
  const from = e.from || [right ? Math.min(0.9, tc[0] + 0.38) : Math.max(0.1, tc[0] - 0.38), Math.min(0.9, tc[1] + 0.42)];
  const m0 = 24, m1 = CF - 6, mt = io((l - m0) / (m1 - m0));
  const dx = tc[0] - from[0], dy = tc[1] - from[1], len = Math.hypot(dx, dy) || 1;
  const ctrl = [(from[0] + tc[0]) / 2 + (-dy / len) * 0.22 * len * (right ? 1 : -1), (from[1] + tc[1]) / 2 + (dx / len) * 0.22 * len * (right ? 1 : -1)];
  const qb = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
  let cu = qb(from[0], ctrl[0], tc[0], mt), cvv = qb(from[1], ctrl[1], tc[1], mt);
  const leave = ease((l - CF - 10) / 24);
  cvv += 0.06 * leave;
  const press = l >= CF - 3 ? Math.exp(-Math.pow((l - CF) / 4.5, 2)) : 0;
  const zc = 0.30 - 0.18 * press + 0.25 * (1 - ease((l - 18) / 14));
  const cOp = ease((l - 18) / 10) * (1 - leave);
  cur.position.copy(loc(st, cu, cvv, ZS + zc));
  cur.rotation.set(0.16, -0.05, 0.02);
  cur.scale.setScalar(1 - 0.08 * press);
  curM.opacity = cOp; olM.opacity = cOp; cur.visible = cOp > 0.002;
  const shOff = zc * 0.42;
  sh.position.copy(loc(st, cu, cvv, ZS + 0.004)).add(new THREE.Vector3(shOff * 0.55, -shOff, 0));
  sh.scale.setScalar(1 + zc * 0.5);
  sh.material.opacity = cOp * (0.34 + 0.9 * (0.3 - zc + 0.18) * 0.9);
  sh.visible = cOp > 0.002;
  // ── 点击亮环 ──
  const rk = clamp((l - CF) / 20);
  ring.position.copy(loc(st, tc[0], tc[1], ZS + 0.008));
  ring.material.uniforms.uR.value = 0.08 + 0.78 * ease(rk);
  ring.material.uniforms.uW.value = 0.013;
  ring.material.uniforms.uA.value = l >= CF ? (1 - rk) * 0.95 : 0;
  ring.visible = l >= CF && rk < 1;
  scene.updateMatrixWorld();
  r.render(scene, cam);
  // ── 标注：目标侧边中点 → 细线 → 一行中文 ──
  const lq = (l - CF - 30);
  const dr = clamp(lq / 10), cq = clamp((lq - 6) / 9);
  if (dr <= 0 || !e.label) { lab.style.display = 'none'; setLeader(L, [[0, 0], [0, 0]], TEXT.line, 0, 0); return; }
  const ex = right ? tg.x + tg.w : tg.x;
  const a0 = toScreen(win.localToWorld(loc(st, ex, tg.y + tg.h / 2)), cam, W, H);
  const ax = a0[0] + (right ? 10 : -10), ay = a0[1];
  lab.style.display = '';
  const cw = lab.offsetWidth;
  let tx = right ? ax + 110 : ax - 110;
  tx = right ? Math.min(tx, W - 24 - cw) : Math.max(tx, 24 + cw);
  setLeader(L, [[ax, ay], [right ? tx - 16 : tx + 16, ay]], TEXT.line, ease(dr), 1);
  Object.assign(lab.style, right ? { left: tx + 'px', right: '' } : { right: (W - tx) + 'px', left: '' });
  Object.assign(lab.style, { top: ay + 'px', transform: `translateY(-50%) translateX(${((right ? 1 : -1) * 14 * (1 - ease(cq))).toFixed(2)}px)`, opacity: String(cq) });
}
