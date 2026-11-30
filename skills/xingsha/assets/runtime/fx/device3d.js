// device3d：3D 手机放真实截图（讲 AI 产品：打开 App 看首页、往下滑、这里点进去、前后对比）。
// 参考 threejs.cc「Esmé Nava Game Boy Portfolio / Tim Watts 浮动屏幕 / Tiltshift-in-HTML」的画面（打包站点，源码未读）；实现自拟：
// 机身 = 圆角矩形挤出 + 倒角（物理材质反射环境），屏幕 = 自写 ShaderMaterial（不走色调映射，截图颜色不被 ACES 洗掉），
// 圆角用 SDF 抗锯齿，长截图按 uOff/uRep 取一段实现滚动，聚焦 = 框外压暗 + 一圈细亮线沿屏幕透视投影。
// 2.1.0 外观按审美规范 r5 重做：机身 = 哑光实体，颜色从上到下雾蓝 → 薄荷连续过渡，正面一圈细亮边；暖白主光 + 冷色轮廓光；
// 机身脚下一片柔和的落地阴影；截图不染色（屏幕不走色调映射）。标注 = 一根细线 + 一行中文（统一文字样式），没有英文、没有底板。
// 参数：img（必填，images 键）、imgB（可选，第二台对比）、pose [[帧, yaw, pitch]...]、scroll [[帧, 0..1]...]、
//       focus [{ f, f1?, rect: [x0,y0,x1,y1] 截图像素, text, phone?, side?, dy? }]、labels ['之前','之后']、spin（慢转幅度）。
//       新增可选：body（机身颜色覆盖，默认规范色阶）、fill（机身高度占元素框高度的比例，默认 0.88）。
//       停用：focus[].en（英文不显示）、focus[].color（标注统一为规范文字色）。
import { THREE, RoundedBoxGeometry, clamp, ease, h, svgEl, stage, toScreen, leader, setLeader, TEXT } from '../three3d.js';

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'device3d') for (const k of [e.img, e.imgB]) if (k && !TEX[k]) {
    const t = await L.loadAsync('assets/' + k + '.jpg');
    t.colorSpace = THREE.SRGBColorSpace; TEX[k] = t;
  }
}

// 圆角矩形轮廓
function rrect(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

const PW = 3.0, PH = 6.2, PR = 0.5, PD = 0.3, INSET = 0.15;   // 机身宽高、圆角、厚度、屏幕边框
const SW = PW - INSET * 2, SH = PH - INSET * 2, SR = PR - INSET;

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform sampler2D map; uniform vec2 uSize; uniform float uR, uRep, uOff, uSX, uDim, uGlare, uOn; uniform vec4 uFocus;
varying vec2 vUv;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 p = (vUv - .5) * uSize;
  float d = sdRR(p, uSize * .5, uR);
  float a = 1. - smoothstep(-.006, .006, d);                    // 圆角抗锯齿
  if (a <= 0.) discard;
  float iy = uOff + (1. - vUv.y) * uRep;                        // 截图纵向位置（0=顶）
  float ix = .5 + (vUv.x - .5) * uSX;
  vec3 c = texture2D(map, vec2(ix, 1. - iy)).rgb;
  float w = .003;
  float inF = smoothstep(uFocus.x - w, uFocus.x + w, ix) * smoothstep(uFocus.z + w, uFocus.z - w, ix)
            * smoothstep(uFocus.y - w, uFocus.y + w, iy) * smoothstep(uFocus.w + w, uFocus.w - w, iy);
  c *= mix(1. - .68 * uDim, 1., inF);                            // 聚焦：框外压暗
  float isl = sdRR(p - vec2(0., uSize.y * .5 - .2), vec2(.4, .1), .1);   // 顶部药丸挖孔
  c = mix(c, vec3(.0), 1. - smoothstep(0., .012, isl));
  c *= uOn;
  c += vec3(exp(-pow((vUv.x * .8 + vUv.y * .55 - uGlare) * 3.2, 2.)) * .07);   // 斜向反光条，随转角移动
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

function makePhone(scene, tex, body) {
  const g = new THREE.Group(); scene.add(g);
  const bt = 0.07, bs = 0.07;
  const bodyG = new THREE.ExtrudeGeometry(rrect(PW - bs * 2, PH - bs * 2, PR - bs), { depth: PD - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 6, curveSegments: 28 });
  bodyG.translate(0, 0, -(PD - bt * 2) / 2);
  // 机身颜色：从上到下 雾蓝 → 青 → 薄荷（顶点色）
  const P = bodyG.attributes.position, C = new Float32Array(P.count * 3), stops = body ? [new THREE.Color(body), new THREE.Color(body)] : [0x5f8ac4, 0x62a8b8, 0x6fb5a0].map(c => new THREE.Color(c));
  for (let i = 0; i < P.count; i++) { const t = clamp(0.5 - P.getY(i) / PH, 0, 0.999) * (stops.length - 1), k = Math.floor(t), c = stops[k].clone().lerp(stops[k + 1], t - k); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  bodyG.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.56, metalness: 0.14, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  g.add(new THREE.Mesh(bodyG, bodyM));
  // 正面一圈细亮边
  const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rrect(PW - 0.03, PH - 0.03, PR - 0.015).getPoints(20)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.55 }));
  rim.position.z = PD / 2 + 0.003; g.add(rim);
  // 前玻璃（黑色高光）
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(PW - 0.1, PH - 0.1, PR - 0.05), 28), new THREE.MeshPhysicalMaterial({ color: 0x0a141d, roughness: 0.3, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
  glass.position.z = PD / 2 + 0.002; g.add(glass);
  // 侧键
  const keyM = new THREE.MeshPhysicalMaterial({ color: body ? new THREE.Color(body) : 0x6aa0c0, roughness: 0.5, metalness: 0.14 });
  for (const [x, y, hh] of [[PW / 2 + 0.012, 1.25, 0.9], [-PW / 2 - 0.012, 1.55, 0.5], [-PW / 2 - 0.012, 0.85, 0.5]]) {
    const k = new THREE.Mesh(new RoundedBoxGeometry(0.06, hh, 0.12, 2, 0.025), keyM); k.position.set(x, y, 0); g.add(k);
  }
  // 屏幕
  const img = tex.image, A = img.height / img.width, S = SH / SW;
  const rep = A >= S ? S / A : 1, sx = A >= S ? 1 : A / S;
  const scrM = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    uniforms: { map: { value: tex }, uSize: { value: new THREE.Vector2(SW, SH) }, uR: { value: SR }, uRep: { value: rep }, uOff: { value: 0 }, uSX: { value: sx },
      uDim: { value: 0 }, uGlare: { value: 0.5 }, uOn: { value: 1 }, uFocus: { value: new THREE.Vector4(0, 0, 1, 1) } },
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), scrM); scr.position.z = PD / 2 + 0.004; scr.renderOrder = 2; g.add(scr);
  return { g, scr, rep, sx, iw: img.width, ih: img.height };
}

// 关键帧插值：[[帧, v1, v2...]...]，段内 ease
function key(list, f, dflt) {
  if (!list || !list.length) return dflt;
  let a = list[0]; if (f <= a[0]) return a.slice(1);
  for (const b of list) { if (f < b[0]) { const t = ease((f - a[0]) / Math.max(1, b[0] - a[0])); return a.slice(1).map((v, i) => v + (b[i + 1] - v) * t); } a = b; }
  return a.slice(1);
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  // 背后一团冷色光晕（DOM，放在画布下面），让黑底上的机身有轮廓
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: e.w + 'px', height: e.h + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 40% 52% at 50% 48%, rgba(150,200,215,.13), rgba(134,194,180,.05) 55%, rgba(0,0,0,0) 74%)' });
  n.insertBefore(halo, r.domElement);
  r.domElement.style.filter = 'drop-shadow(0 0 24px rgba(169,216,222,.22))';
  r.toneMappingExposure = 1.05;
  const twin = !!e.imgB;
  const phones = [makePhone(scene, TEX[e.img], e.body)]; if (twin) phones.unshift(makePhone(scene, TEX[e.imgB], e.body));   // 双机：左 = imgB（之前），右 = img（之后）
  // 暖白主光 + 冷色轮廓光（两侧各一盏，机身侧边有一条冷亮线）
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const keyL = new THREE.DirectionalLight(0xfff4e2, 2.1); keyL.position.set(-6, 8, 9); scene.add(keyL);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 3.2); rimB.position.set(7, 3, -2); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.6); rimA.position.set(-7, -2, -1); scene.add(rimA);
  // 落地阴影：机身脚下一片淡淡的受光地面，中间压一块柔和的暗影（贴图，不用 shadowMap）
  const sv = document.createElement('canvas'); sv.width = 512; sv.height = 128; const sg = sv.getContext('2d');
  let gr = sg.createRadialGradient(256, 64, 0, 256, 64, 256); gr.addColorStop(0, 'rgba(150,200,215,.26)'); gr.addColorStop(0.5, 'rgba(134,194,180,.10)'); gr.addColorStop(1, 'rgba(134,194,180,0)');
  sg.save(); sg.translate(0, 64); sg.scale(1, 0.25); sg.translate(0, -64); sg.fillStyle = gr; sg.fillRect(0, -200, 512, 528);
  gr = sg.createRadialGradient(256, 64, 0, 256, 64, 130); gr.addColorStop(0, 'rgba(2,6,10,.95)'); gr.addColorStop(0.55, 'rgba(2,6,10,.6)'); gr.addColorStop(1, 'rgba(2,6,10,0)');
  sg.fillStyle = gr; sg.fillRect(0, -200, 512, 528); sg.restore();
  const st2 = new THREE.CanvasTexture(sv); st2.colorSpace = THREE.SRGBColorSpace;
  const shadows = phones.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(PW * 2.6, PW * 0.3), new THREE.MeshBasicMaterial({ map: st2, transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = -1; scene.add(m); return m; });
  const cam = new THREE.PerspectiveCamera(26, e.w / e.h, 0.1, 100);
  // 聚焦框（SVG 多边形，沿屏幕透视）：一圈细亮线 + 淡淡的同色光晕；标注 = 细线 + 一行中文
  const ring = svgEl('polygon', { fill: 'none', stroke: '#f2fbf7', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  ring.style.filter = 'drop-shadow(0 0 10px rgba(169,216,222,.55))'; svg.append(ring);
  const focus = (e.focus || []).map(F => { const c = h('div', 'tx-name', ''); c.textContent = F.text || ''; Object.assign(c.style, { position: 'absolute', fontSize: '52px', display: 'none' }); n.append(c); return { F, c, L: leader(svg) }; });
  const labs = twin ? (e.labels || ['之前', '之后']).map((t, i) => { const c = h('div', i ? 'tx-name' : 'tx-name dim', ''); c.textContent = t; Object.assign(c.style, { position: 'absolute', fontSize: i ? '52px' : '44px' }); n.append(c); return c; }) : [];
  return { n, st: { noCenter: true, r, scene, cam, phones, shadows, ring, focus, labs, twin } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, phones, shadows, ring, focus, labs, twin } = st, W = e.w, H = e.h;
  const intro = ease(l / 12);
  r.domElement.style.opacity = String(intro);
  const [yaw, pitch] = key(e.pose, f, [-0.18, 0.05]);
  const [sc] = key(e.scroll, f, [0]);
  const spin = e.spin ?? 0.05, bob = Math.sin(l * 0.05) * 0.06;
  const sk = twin ? 0.78 : 1, gapX = twin ? (PW * sk) / 2 + 0.42 : 0;
  // 当前聚焦项（最近一个已开始的）
  let act = null; for (const Fo of focus) if (f >= Fo.F.f) act = Fo;
  const dimIn = act ? ease((f - act.F.f) / 8) : 0, dimOut = act && act.F.f1 ? 1 - ease((f - act.F.f1) / 8) : 1, dim = dimIn * dimOut;
  phones.forEach((P, i) => {
    const side = twin ? (i === 0 ? -1 : 1) : 1;            // 双机左右镜像，都略朝内
    const y = yaw * side + spin * Math.sin(l * 0.021 + i);
    P.g.rotation.set(pitch + 0.02 * Math.sin(l * 0.017), y, 0);
    P.g.position.set(twin ? side * gapX : 0, 0.12 + bob - 0.6 * (1 - intro), 0);
    P.g.scale.setScalar(sk);
    const S = shadows[i], lift = bob + 0.06;                 // 机身浮起时阴影略散开变淡
    S.position.set(P.g.position.x - 0.12, 0.12 - PH * sk / 2 - 0.1, -0.3); S.scale.set(sk * (1 + lift * 0.8), sk, 1); S.material.opacity = intro * (0.95 - lift * 1.2);
    const U = P.scr.material.uniforms;
    U.uOff.value = clamp(sc) * (1 - P.rep);
    U.uOn.value = 0.12 + 0.88 * ease((l - 8) / 10);           // 屏幕点亮
    U.uGlare.value = 0.75 + y * 0.9;
    const mine = act && (act.F.phone ?? (phones.length - 1)) === i;
    U.uDim.value = mine ? dim : 0;
    if (mine) { const [x0, y0, x1, y1] = act.F.rect; U.uFocus.value.set(x0 / P.iw, y0 / P.ih, x1 / P.iw, y1 / P.ih); }
  });
  const cz = PH / (e.fill ?? 0.88) / (2 * Math.tan(13 * Math.PI / 180));   // 机身高度占元素框的比例
  cam.position.set(0, 0.5, cz); cam.lookAt(0, -0.02, 0); cam.updateMatrixWorld();
  scene.updateMatrixWorld();
  r.render(scene, cam);
  // 聚焦框：截图像素矩形 → 屏幕局部坐标 → 画面坐标
  ring.setAttribute('opacity', '0');
  for (const Fo of focus) { Fo.c.style.display = 'none'; setLeader(Fo.L, [[0, 0], [0, 0]], TEXT.line, 0, 0); }
  if (act && dim > 0.01) {
    const P = phones[act.F.phone ?? (phones.length - 1)], U = P.scr.material.uniforms, [x0, y0, x1, y1] = act.F.rect;
    const loc = (px, py) => {
      const vx = 0.5 + (px / P.iw - 0.5) / P.sx, vy = 1 - clamp((py / P.ih - U.uOff.value) / P.rep);
      return toScreen(P.scr.localToWorld(new THREE.Vector3((vx - 0.5) * SW, (vy - 0.5) * SH, 0.01)), cam, W, H);
    };
    const q = [loc(x0, y0), loc(x1, y0), loc(x1, y1), loc(x0, y1)];
    const per = q.reduce((s, p, i) => s + Math.hypot(p[0] - q[(i + 1) % 4][0], p[1] - q[(i + 1) % 4][1]), 0);
    const draw = clamp((f - act.F.f - 2) / 10);
    ring.setAttribute('points', q.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
    ring.setAttribute('stroke-dasharray', `${per} ${per}`); ring.setAttribute('stroke-dashoffset', String(per * (1 - draw)));
    ring.setAttribute('opacity', String(draw > 0 ? dimOut : 0));
    // 标签：放在机身外侧（右侧优先），不出画
    const right = (act.F.side || 'right') === 'right';
    const ax = right ? (q[1][0] + q[2][0]) / 2 : (q[0][0] + q[3][0]) / 2, ay = right ? (q[1][1] + q[2][1]) / 2 : (q[0][1] + q[3][1]) / 2;
    const edge = toScreen(P.g.localToWorld(new THREE.Vector3(right ? PW / 2 : -PW / 2, 0, 0)), cam, W, H)[0];
    const c = act.c; c.style.display = '';
    const cw = c.offsetWidth, cy = ay + (act.F.dy ?? -70);
    let cx = right ? Math.max(ax + 70, edge + 26) : Math.min(ax - 70, edge - 26);
    cx = right ? Math.min(cx, W - 16 - cw) : Math.max(cx, 16 + cw);
    const cq = clamp((f - act.F.f - 8) / 9);
    const dr = clamp((f - act.F.f - 4) / 8);   // draw=0 时整条隐藏，避免圆头端点留下小点
    setLeader(act.L, [[ax, ay], [right ? cx - 34 : cx + 34, cy], [right ? cx - 12 : cx + 12, cy]], TEXT.line, dr, dr > 0 ? dimOut : 0);
    Object.assign(c.style, right ? { left: cx + 'px', right: '' } : { right: (W - cx) + 'px', left: '' });
    Object.assign(c.style, { top: cy + 'px', transform: `translateY(-50%) translateX(${((right ? 1 : -1) * 14 * (1 - ease(cq))).toFixed(2)}px)`, opacity: String(clamp(cq * 1.6) * dimOut) });
  }
  // 双机：顶部“之前 / 之后”一行字（之后 = 被讲的，亮；之前 = 暗一档）
  labs.forEach((c, i) => {
    const P = phones[i], s = toScreen(P.g.localToWorld(new THREE.Vector3(0, PH / 2 + 0.2, 0)), cam, W, H), q = ease((l - 12 - i * 4) / 10);
    Object.assign(c.style, { left: s[0] + 'px', top: s[1] + 'px', transform: `translate(-50%,-100%) translateY(${(10 * (1 - q)).toFixed(2)}px)`, opacity: String(q * (i ? 1 : 0.62)) });
  });
}
