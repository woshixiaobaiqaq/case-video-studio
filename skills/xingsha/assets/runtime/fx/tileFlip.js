// tileFlip：方块翻转转场（画面 A 切成 N×M 个有厚度的方块，一条窄竖带从一侧扫到另一侧，带内的方块翻 180°，背面拼出画面 B）。
// 学自 threejs.cc「Box Flip Effect」（box-flip-effect.pages.dev）：原作 20×20 个 BoxGeometry、GSAP 转一整圈、转过 90° 时换贴图。
// 2.1.0 外观照「转场_前后对比」样张：方块有厚度，侧面是雾蓝→薄荷的渐变，翻到一半描一圈细亮边，翻转带后面垫一条同色柔光。
// 角度只由帧号和每格延迟解析算出，正反 seek 一致。
// 参数：imgA / imgB、cols（默认 16）、rows、at（开始帧，可写数组多次来回翻）、dur（单块翻转帧数）、delay（相邻一列的延迟帧数；dur/delay ≈ 同时在翻的列数）、
//       sweep（'lr' 默认 | 'rl' | 'radial'）、slant（竖带倾斜，按“列”计，默认 2.4）、origin（写了就按旧版从一点波纹式翻，等同 sweep:'radial'）、
//       axis（'y' 默认 | 'x'）、depth（厚度占格宽比例）、edge（亮边颜色）、radius（画布圆角，默认 0）。labelA / labelB 不再显示（只复述口播的标注已否决）。
import { THREE, clamp, ease, h, stage } from '../three3d.js';

const RAMP = [0x96b5d8, 0xa9cdef, 0xa9d8de, 0xb7e1d1, 0xd4ead0].map(c => new THREE.Color(c));
const ramp = t => { t = clamp(t, 0, 0.999) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const TEX = new Map();
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'tileFlip') for (const k of [e.imgA, e.imgB]) if (!TEX.has(k)) { const t = await L.loadAsync('assets/' + k + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; TEX.set(k, t); }
}
// 侧面材质：刚开始翻 / 快翻完时，侧面只露出很窄的一条，这时让它取所在画面边缘的颜色（看不出一条竖线）；
// 翻开以后（uK → 1）过渡到雾蓝 → 薄荷的侧面色，和原来一样。
const SIDE_VS = `attribute vec3 color; attribute vec2 uvA; attribute vec2 uvB; varying vec3 vC; varying vec2 vA; varying vec2 vB;
void main(){ vC = color; vA = uvA; vB = uvB; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SIDE_FS = `uniform sampler2D tA; uniform sampler2D tB; uniform float uK; uniform float uB; uniform float uLit; varying vec3 vC; varying vec2 vA; varying vec2 vB;
void main(){ vec3 img = mix(texture2D(tA, vA).rgb, texture2D(tB, vB).rgb, uB) * uLit; gl_FragColor = vec4(mix(img, vC, uK), 1.0);
#include <colorspace_fragment>
}`;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// 贴图按 cover 方式铺进格子区域：返回 [scale.x, scale.y, offset.x, offset.y]
function cover(tex, W, H) {
  const ia = tex.image.width / tex.image.height, ba = W / H;
  return ia > ba ? [ba / ia, 1, (1 - ba / ia) / 2, 0] : [1, ia / ba, 0, (1 - ia / ba) / 2];
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  r.toneMapping = THREE.NoToneMapping;                              // 素材原色显示
  const W = e.w, H = e.h, cols = e.cols || 16, rows = e.rows || Math.max(1, Math.round(cols * H / W));
  const tw = W / cols, th = H / rows, BD = tw * (e.depth ?? 0.24), OV = 1;   // OV：每块比格子大 1px（贴图坐标同步外扩），相邻块互相压住，静止时没有接缝
  const radial = e.sweep === 'radial' || (!e.sweep && !!e.origin), rl = e.sweep === 'rl', axisX = e.axis === 'x';
  const og = e.origin || [0.5, 0.42], ox = og[0] * cols - 0.5, oy = og[1] * rows - 0.5;
  const delay = e.delay ?? (radial ? 0.9 : 5.5), dur = e.dur ?? (radial ? 14 : 12), slant = radial ? 0 : (e.slant ?? 2.4);
  const tA = TEX.get(e.imgA), tB = TEX.get(e.imgB), cA = cover(tA, W, H), cB = cover(tB, W, H);
  const mA0 = new THREE.MeshBasicMaterial({ map: tA, toneMapped: false }), mB0 = new THREE.MeshBasicMaterial({ map: tB, toneMapped: false });
  const mS0 = new THREE.ShaderMaterial({ vertexShader: SIDE_VS, fragmentShader: SIDE_FS, toneMapped: false, uniforms: { tA: { value: tA }, tB: { value: tB }, uK: { value: 1 }, uB: { value: 0 }, uLit: { value: 1 } } }), mHide = new THREE.MeshBasicMaterial({ visible: false });
  const lineM = new THREE.LineBasicMaterial({ color: new THREE.Color(e.edge || '#f2fbf7'), transparent: true, opacity: 0.7, toneMapped: false });
  const root = new THREE.Group(); scene.add(root);
  const tiles = [], kx = 1 + OV / tw, ky = 1 + OV / th;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {         // j = 0 是最上面一排
    const g = new THREE.BoxGeometry(tw + OV, th + OV, BD), uv = g.attributes.uv, src = uv.array.slice();
    for (let k = 16; k < 24; k++) {
      let lu = src[k * 2], lv = src[k * 2 + 1]; const backFace = k >= 20, c = backFace ? cB : cA;
      if (backFace && axisX) { lu = 1 - lu; lv = 1 - lv; }             // 绕 X 翻时背面要整体转 180° 才是正的
      const u = (i + 0.5 + (lu - 0.5) * kx) / cols, v = (rows - 1 - j + 0.5 + (lv - 0.5) * ky) / rows;
      uv.setXY(k, c[2] + u * c[0], c[3] + v * c[1]);
    }
    // 侧面：颜色按方块在整屏的位置取色阶（左上雾蓝 → 右下薄荷），每个侧面自己再从亮到暗过渡一次
    const col = new Float32Array(72), t = (cols > 1 ? i / (cols - 1) : 0) * 0.5 + (rows > 1 ? j / (rows - 1) : 0) * 0.5, sc = ramp(t), sc2 = ramp(t + 0.3);
    for (let k = 0; k < 24; k++) {
      const f = k >> 2; let c = [1, 1, 1];
      if (f < 4) { const top = (k & 3) < 2, q = top ? sc : sc2, b = (f < 2 ? 1.0 : 0.6) * (top ? 0.95 : 0.5); c = [q.r * b, q.g * b, q.b * b]; }
      col.set(c, k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // 侧面顶点各记一份“贴着它的那条画面边”的贴图坐标（正面取 A、背面取 B）
    const P = g.attributes.position, uA = new Float32Array(48), uB = new Float32Array(48);
    for (let k = 0; k < 16; k++) {
      const la = P.getX(k) / (tw + OV) + 0.5, lb = P.getY(k) / (th + OV) + 0.5, lu = axisX ? la : 1 - la, lv = axisX ? 1 - lb : lb;
      const cu = (i + 0.5 + (la - 0.5) * kx) / cols, cv = (rows - 1 - j + 0.5 + (lb - 0.5) * ky) / rows, du = (i + 0.5 + (lu - 0.5) * kx) / cols, dv = (rows - 1 - j + 0.5 + (lv - 0.5) * ky) / rows;
      uA[k * 2] = cA[2] + cu * cA[0]; uA[k * 2 + 1] = cA[3] + cv * cA[1]; uB[k * 2] = cB[2] + du * cB[0]; uB[k * 2 + 1] = cB[3] + dv * cB[1];
    }
    g.setAttribute('uvA', new THREE.BufferAttribute(uA, 2)); g.setAttribute('uvB', new THREE.BufferAttribute(uB, 2));
    const mA = mA0.clone(), mB = mB0.clone(), mS = mS0.clone(), lm = lineM.clone(); mS.uniforms.tA.value = tA; mS.uniforms.tB.value = tB;
    const m = new THREE.Mesh(g, [mHide, mHide, mHide, mHide, mA, mB]); m.position.set(-W / 2 + tw * (i + 0.5), H / 2 - th * (j + 0.5), 0); root.add(m);
    const ln = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(tw, th, BD)), lm); ln.visible = false; m.add(ln);
    const jb = rows > 1 ? (rows - 1 - j) / (rows - 1) : 0;                // 竖带略斜：下面的先翻
    const d = radial ? Math.hypot(i - ox, j - oy) * delay : ((rl ? cols - 1 - i : i) + slant * jb) * delay;
    tiles.push({ m, mA, mB, mS, lm, ln, d, i, j, act: 0, lit: 1, back: 0 });
  }
  // 翻转带后面的柔光：横向两头淡出，纵向雾蓝 → 薄荷；只在方块翻开的缝里露出来。前面再叠一层很淡的加色光晕
  let glow = null, halo = null, gw = 0;
  if (!radial) {
    const gv = document.createElement('canvas'); gv.width = 256; gv.height = 256; const gg = gv.getContext('2d');
    const vg = gg.createLinearGradient(0, 0, 0, 256); vg.addColorStop(0, 'rgb(86,140,206)'); vg.addColorStop(0.5, 'rgb(84,172,196)'); vg.addColorStop(1, 'rgb(92,198,170)');
    gg.fillStyle = vg; gg.fillRect(0, 0, 256, 256);
    const hg = gg.createLinearGradient(0, 0, 256, 0); hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(0.32, 'rgba(0,0,0,.62)'); hg.addColorStop(0.68, 'rgba(0,0,0,.62)'); hg.addColorStop(1, 'rgba(0,0,0,0)');
    gg.globalCompositeOperation = 'destination-in'; gg.fillStyle = hg; gg.fillRect(0, 0, 256, 256);
    const gt = new THREE.CanvasTexture(gv); gt.colorSpace = THREE.SRGBColorSpace;
    gw = (dur / delay + 3) * tw;
    const geo = new THREE.PlaneGeometry(gw, H * 1.04, 1, 1), P = geo.attributes.position, dir = rl ? -1 : 1;
    for (let k = 0; k < P.count; k++) P.setX(k, P.getX(k) - dir * slant * tw * (P.getY(k) / H));
    glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: gt, transparent: true, toneMapped: false, depthWrite: false })); glow.position.z = -BD * 0.6; root.add(glow);
    halo = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: gt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false, depthTest: false })); halo.position.z = BD * 3; halo.renderOrder = 5; root.add(halo);
  }
  const fov = 30, cam = new THREE.PerspectiveCamera(fov, W / H, 1, 1e5);
  cam.position.set(0, 0, (H / 2) / Math.tan(fov / 2 * Math.PI / 180) + BD / 2); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();   // 方块正面刚好铺满元素框
  r.domElement.style.borderRadius = (e.radius ?? 0) + 'px';
  const at = [].concat(e.at ?? (e.f0 + 30));
  return { n, st: { noCenter: true, r, scene, cam, tiles, glow, halo, at, delay, dur, slant, cols, rows, tw, W, rl, axisX, mHide } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, tiles, glow, halo, at, delay, dur, slant, cols, rows, tw, W, rl, axisX, mHide } = st;
  r.domElement.style.opacity = String(ease(l / 8));
  for (const T of tiles) {
    let a = 0; for (const s of at) a += io((f - s - T.d) / dur) * Math.PI;
    const act = Math.abs(Math.sin(a)), lit = 1 - 0.3 * act;                 // 翻到一半的面稍暗一点，立体感
    if (axisX) T.m.rotation.set(a, 0, 0); else T.m.rotation.set(0, a, 0);
    T.m.position.z = act * tw * 0.3;                                         // 翻到一半时向前鼓出
    T.mA.color.setScalar(lit); T.mB.color.setScalar(lit);
    const lo = 0.7 * sstep(0.2, 0.6, act); T.lm.opacity = lo; T.ln.visible = lo > 0.004;    // 亮边随翻开的程度淡入，刚起步时不画（否则是一圈细白线）
    T.act = act; T.lit = lit; T.back = Math.cos(a) < 0 ? 1 : 0;
  }
  // 侧面只在自己或紧挨的那一块正在翻时才画：静止的方块侧面和邻块正面贴在同一条线上，画出来就是一条淡接缝
  const on = (i, j) => i >= 0 && i < cols && j >= 0 && j < rows && tiles[j * cols + i].act > 0.03;
  for (const T of tiles) {
    const self = T.act > 0.03, M = T.m.material, mS = T.mS, U = mS.uniforms;
    U.uK.value = self ? sstep(0.25, 0.7, T.act) : 1; U.uB.value = T.back; U.uLit.value = T.lit;   // 自己没在翻、只是被邻块的缝露出来的侧面，照旧用侧面色
    M[0] = self || on(T.i + 1, T.j) ? mS : mHide; M[1] = self || on(T.i - 1, T.j) ? mS : mHide;
    M[2] = self || on(T.i, T.j - 1) ? mS : mHide; M[3] = self || on(T.i, T.j + 1) ? mS : mHide;
  }
  if (glow) {
    let s0 = null; for (const s of at) if (f >= s) s0 = s;
    const end = s0 === null ? 0 : s0 + (cols - 1 + slant) * delay + dur;
    const on = s0 === null ? 0 : clamp((f - s0) / 4) * clamp((end - f) / 4);
    const cmid = s0 === null ? 0 : (f - s0 - dur / 2) / delay;
    glow.position.x = halo.position.x = (rl ? -1 : 1) * (-W / 2 + tw * (cmid + 0.5 - slant / 2));
    glow.visible = halo.visible = on > 0; glow.material.opacity = on; halo.material.opacity = 0.09 * on;
  }
  r.render(scene, cam);
}
