// hoverChart：悬停交互图表（讲“AI 直接生成了一张能交互的数据图表”、或指着某个数据点讲：光标滑过去，那一格的读数自己跳出来）。
// 动作参考 动效模板库 motion-2b0dd9d6（Computer 能生成交互图表：曲线先进入，指针随后选择位置，读数和辅助线与命中点同步更新）；代码、配色、文案自写。
// 和 bars3d / ribbon3d / milestone 的区别：那几个讲“数长什么样”；这里重点是“交互 / 指点”——一块实体图表板上，光标扫过，悬停处数据点放大、读数跟着换。
// 画面：一块有厚度的石墨图表板斜浮在空中（挤出 + 倒角，深雾蓝 → 深青绿；板面一层自写着色：顶部微光、菲涅尔式渐隐亮边——左上亮、右下几乎没有），
//   板面上：一行宋体渐变标题、几条很淡的横格线、月份小字；一根发光实体细线（雾蓝 → 薄荷）从左到右画出来，线下一片同色渐变面积；
//   每个数据点是一颗小珠。光标（浅色实体箭头 + 柔影）从左侧进来横向扫：光标所在处一根竖向细光线 + 一条很淡的竖向光带，
//   离光标最近的那颗珠放大变亮（柔光），竖细线向上陪到读数旁，读数挂在线的一侧、落在这段曲线上方（一行无底板：月份 + 数值 + 单位），扫到下一颗就换成下一颗的读数；
//   中途停一下，再滑到 focus 那颗停住：这颗珠最大最亮，读数放大一档（可再带一行说明），其余线、珠、面积整体暗一档，镜头轻推过去。
// 逐帧状态只由帧号决定（l = f - f0），可正反 seek；无随机。
// 参数：x, y, w, h；values（数值数组，6–16 个最合适）；labels（横轴小字，与 values 等长，如 "1月"；省略时自动写 1月…）；focus（最后停住的那一格下标，默认最大值那格）；
//   unit（读数单位，如 "万美元"）；title（板上标题，一行中文，可省）；note（停住后读数上方的一行说明，可省）；
//   可选：prefix（数值前缀）；settle（光标停到 focus 的相对帧，默认 124）；tilt [yaw, pitch]（默认 [-0.2, 0.1]）；min（纵轴下限，默认 0）。
// 帧号：全部相对 f0。建议元素时长 180–240 帧。
// 搭素材：叠加（画布透明，放在素材留白一侧，宽 ≥ 900 看得清）或垫底（素材压暗虚化，元素居中）。
import { THREE, clamp, ease, back, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const D = document;
const PW = 10, PH = 6.4, PD = 0.24, PR = 0.34;   // 图表板宽、高、厚、圆角
const PXU = 200;                                  // 板面贴图每单位像素
const CX0 = -PW / 2 + 0.85, CX1 = PW / 2 - 0.75;  // 图区左右（板局部坐标）
const CY0 = -PH / 2 + 1.05, CY1 = PH / 2 - 2.05;  // 上方留出读数的位置  // 图区上下
const ZF = PD / 2 + 0.004;                        // 板面 z
const ZL = ZF + 0.06;                             // 曲线 z
const VFOV = 24;

const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
function rrect(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
const C3 = a => a.map(c => new THREE.Color(c));
const RAMP = C3([0x96b5d8, 0xa9cdef, 0xa9d8de, 0xb7e1d1, 0xd4ead0]);
const ramp = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };

// ── 板面着色：石墨底 + 贴图（标题 / 格线 / 小字）+ 渐变面积（按揭示进度裁切）+ 悬停竖光带和竖细线 + 渐隐亮边 ──
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform sampler2D base, area; uniform vec2 uSize; uniform float uR, uOn, uGlare, uReveal, uHx, uHon, uFx, uFon, uY0, uY1;
varying vec2 vUv;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 p = (vUv - .5) * uSize;
  float d = sdRR(p, uSize * .5, uR);
  float a = 1. - smoothstep(-.01, .006, d);
  if (a <= 0.) discard;
  // 石墨底：左深雾蓝 → 右深青绿，上沿略亮，四周微暗
  vec3 c = mix(vec3(.0155, .0235, .036), vec3(.0135, .030, .030), vUv.x);
  c += vec3(.010, .016, .020) * smoothstep(.35, 1., vUv.y);
  c *= 1. - .35 * smoothstep(.25, .75, length((vUv - .5) * vec2(1., 1.25)));
  // 面积：揭示到哪画到哪；停住后离 focus 远的部分暗一档
  vec4 ar = texture2D(area, vUv);
  float rev = 1. - smoothstep(uReveal - .05, uReveal + .01, p.x);
  float fk = exp(-pow((p.x - uFx) / 1.1, 2.));
  c += ar.rgb * ar.a * rev * (1. - .55 * uFon * (1. - fk));
  // 悬停：一条很淡的竖向光带 + 一根竖细线（只在图区高度内，上下渐隐）
  float yin = smoothstep(uY0 - .15, uY0 + .25, p.y) * (1. - smoothstep(uY1 - .1, uY1 + .5, p.y));
  float band = exp(-pow((p.x - uHx) / .30, 2.)) * yin * uHon;
  c += vec3(.060, .110, .118) * band;
  float ln = (1. - smoothstep(.006, .016, abs(p.x - uHx))) * yin * uHon;
  c = mix(c, vec3(.66, .82, .74), ln * .75);
  // 贴图：标题、格线、小字；悬停附近的小字被光带提亮
  vec4 b = texture2D(base, vUv);
  c = mix(c, b.rgb * (1. + .9 * band), b.a);
  // 亮边：沿边一道细光，左上亮、往右下渐隐（不是匀色白框）
  vec2 dir = normalize(p / uSize + 1e-4);
  float k = pow(clamp(dot(dir, normalize(vec2(-.55, .85))) * .5 + .5, 0., 1.), 2.2);
  float rim = (1. - smoothstep(0., .028, abs(d + .012))) * (.08 + .92 * k);
  c += vec3(.80, .90, .88) * rim * .55;
  c += vec3(.05, .09, .10) * exp(d / .22) * k * .5;   // 边内侧一层很淡的同色光
  c += vec3(.030, .040, .042) * exp(-pow((vUv.x * .8 + vUv.y * .55 - uGlare) * 3.2, 2.));   // 斜向一道很淡的反光，随板子转角移动
  c *= uOn;
  gl_FragColor = vec4(c, a * clamp(uOn * 1.6, 0., 1.));
  #include <colorspace_fragment>
}`;

// ── 曲线：沿 x 渐变，揭示裁切，停住后离 focus 远的暗一档 ──
const LVS = 'varying float vx; void main(){ vx = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const LFS = (glow) => `uniform float uReveal, uFx, uFon, uOn, uX0, uX1; uniform vec3 cA, cB, cC; varying float vx;
void main(){
  if (vx > uReveal) discard;
  float t = clamp((vx - uX0) / (uX1 - uX0), 0., 1.);
  vec3 c = t < .5 ? mix(cA, cB, t * 2.) : mix(cB, cC, t * 2. - 1.);
  float fk = exp(-pow((vx - uFx) / 1.2, 2.));
  float k = 1. - .5 * uFon * (1. - fk);
  ${glow ? 'gl_FragColor = vec4(c * k, .16 * uOn);' : 'gl_FragColor = vec4(c * (.92 + .2 * fk * uFon) * k, uOn);'}
  #include <colorspace_fragment>
}`;

// 光标轮廓（尖端在原点，向下为负 y）
const ARROW = [[0, 0], [0, -16.2], [3.9, -12.5], [6.5, -18.3], [9.1, -17.2], [6.6, -11.6], [11.7, -11.6]];
const CUR = 0.5;
function grow(pts, dd) {   // 多边形外扩（描边用）
  const n = pts.length, cw = THREE.ShapeUtils.isClockWise(pts.map(p => new THREE.Vector2(p[0], p[1]))), sg = cw ? -1 : 1;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const n1 = [p[1] - a[1], -(p[0] - a[0])], n2 = [b[1] - p[1], -(b[0] - p[0])], l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
    const m = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2], ml = Math.hypot(...m) || 1;
    const cs = (m[0] / ml) * (n1[0] / l1) + (m[1] / ml) * (n1[1] / l1), k = Math.min(2.2, 1 / Math.max(0.3, cs));
    return [p[0] + sg * m[0] / ml * dd * k, p[1] + sg * m[1] / ml * dd * k];
  });
}
const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; };

let glowC = null;
const glowTex = () => { if (!glowC) { glowC = D.createElement('canvas'); glowC.width = glowC.height = 256; const c = glowC.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(226,248,238,1)'); g.addColorStop(0.22, 'rgba(169,216,222,.5)'); g.addColorStop(0.6, 'rgba(150,200,215,.12)'); g.addColorStop(1, 'rgba(150,200,215,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }
  const t = new THREE.CanvasTexture(glowC); t.colorSpace = THREE.SRGBColorSpace; return t; };

D.head.append(h('style', '', `
.hc-ro{position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none}
.hc-ro .nt{display:block;margin-bottom:.1em}
.hc-ro .row{display:flex;align-items:baseline;gap:.32em}
.hc-ro .tx-num{line-height:1}
.hc-ro .tx-num .tx-unit{margin-left:.14em}
`));

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene, svg } = stage(n, W, H);
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 44% 46% at 52% 50%, rgba(150,200,215,.13), rgba(134,194,180,.05) 55%, rgba(0,0,0,0) 76%)' });
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  { const fx = Math.round(Math.min(90, W * 0.05)) + 'px', fy = Math.round(Math.min(70, H * 0.06)) + 'px';
    const mk = `linear-gradient(to right,transparent,#000 ${fx},#000 calc(100% - ${fx}),transparent),linear-gradient(to bottom,transparent,#000 ${fy},#000 calc(100% - ${fy}),transparent)`;
    Object.assign(r.domElement.style, { maskImage: mk, webkitMaskImage: mk, maskComposite: 'intersect', webkitMaskComposite: 'source-in' }); }
  const vals = e.values.map(Number), N = vals.length;
  const labels = e.labels || vals.map((_, i) => `${i + 1}月`);
  const focus = clamp(e.focus ?? vals.reduce((m, v, i, a) => v > a[m] ? i : m, 0), 0, N - 1);
  const lo = e.min ?? Math.min(0, ...vals), hi = Math.max(...vals) * 1.06 + 1e-9;
  const X = i => CX0 + (N > 1 ? i / (N - 1) : 0.5) * (CX1 - CX0), Y = v => CY0 + (v - lo) / (hi - lo) * (CY1 - CY0);
  const pts = vals.map((v, i) => new THREE.Vector3(X(i), Y(v), 0));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const S = curve.getPoints(480), sx = S.map(p => p.x), sy = S.map(p => p.y);
  const yAt = x => { if (x <= sx[0]) return sy[0]; if (x >= sx[sx.length - 1]) return sy[sy.length - 1]; let a = 0, b = sx.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (sx[m] <= x) a = m; else b = m; } const t = (x - sx[a]) / (sx[b] - sx[a] || 1); return sy[a] + (sy[b] - sy[a]) * t; };
  // ── 板面贴图：标题 / 横格线 / 月份小字（透明底） ──
  const cw = PW * PXU, ch = PH * PXU, toC = (x, y) => [(x + PW / 2) * PXU, (PH / 2 - y) * PXU];
  const bc = D.createElement('canvas'); bc.width = cw; bc.height = ch; const g = bc.getContext('2d');
  for (let k = 0; k <= 4; k++) { const y = toC(0, CY0 + k * (CY1 - CY0) / 4)[1]; g.strokeStyle = k === 0 ? 'rgba(169,205,239,.30)' : 'rgba(169,205,239,.10)'; g.lineWidth = k === 0 ? 3 : 2; g.beginPath(); g.moveTo(toC(CX0 - 0.15, 0)[0], y); g.lineTo(toC(CX1 + 0.15, 0)[0], y); g.stroke(); }
  g.font = `${TEXT.sansWeight} 52px ${TEXT.sans}`; g.textAlign = 'center'; g.textBaseline = 'top';
  const step = N > 12 ? Math.ceil(N / 8) : 1;
  labels.forEach((t, i) => { if (i % step && i !== N - 1 && i !== focus) return; const [px, py] = toC(X(i), CY0 - 0.2); g.fillStyle = 'rgba(174,188,203,.80)'; g.fillText(t, px, py); });
  if (e.title) { g.font = `400 84px ${TEXT.serif}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const [tx, ty] = toC(CX0 - 0.1, PH / 2 - 0.62);
    const gr = g.createLinearGradient(tx, 0, tx + g.measureText(e.title).width, 0); gr.addColorStop(0, TEXT.grad[0]); gr.addColorStop(0.55, TEXT.grad[1]); gr.addColorStop(1, TEXT.grad[2]); g.fillStyle = gr; g.fillText(e.title, tx, ty); }
  const baseT = new THREE.CanvasTexture(bc); baseT.colorSpace = THREE.SRGBColorSpace; baseT.anisotropy = 8;
  // ── 面积贴图：曲线下方，竖向渐隐、横向雾蓝 → 薄荷 ──
  const ac = D.createElement('canvas'); ac.width = cw / 2; ac.height = ch / 2; const a2 = ac.getContext('2d'); a2.scale(0.5, 0.5);
  a2.beginPath(); a2.moveTo(...toC(sx[0], CY0)); S.forEach(p => a2.lineTo(...toC(p.x, p.y))); a2.lineTo(...toC(sx[sx.length - 1], CY0)); a2.closePath();
  const vg = a2.createLinearGradient(0, toC(0, CY1)[1], 0, toC(0, CY0)[1]); vg.addColorStop(0, 'rgba(255,255,255,.62)'); vg.addColorStop(0.55, 'rgba(255,255,255,.22)'); vg.addColorStop(1, 'rgba(255,255,255,0)');
  a2.fillStyle = vg; a2.fill(); a2.globalCompositeOperation = 'source-atop';
  const hg = a2.createLinearGradient(toC(CX0, 0)[0], 0, toC(CX1, 0)[0], 0); hg.addColorStop(0, 'rgb(64,104,150)'); hg.addColorStop(0.5, 'rgb(62,128,136)'); hg.addColorStop(1, 'rgb(84,140,112)');
  a2.fillStyle = hg; a2.fillRect(0, 0, cw, ch);
  const areaT = new THREE.CanvasTexture(ac); areaT.colorSpace = THREE.SRGBColorSpace;

  const board = new THREE.Group(); scene.add(board);
  // 板体：石墨挤出 + 倒角
  const bt = 0.07, bs = 0.07;
  const bodyG = new THREE.ExtrudeGeometry(rrect(PW - bs * 2, PH - bs * 2, PR - bs), { depth: PD - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 5, curveSegments: 24 });
  bodyG.translate(0, 0, -(PD - bt * 2) / 2);
  { const P = bodyG.attributes.position, C = new Float32Array(P.count * 3), c0 = new THREE.Color(0x253443), c1 = new THREE.Color(0x223a3a);
    for (let i = 0; i < P.count; i++) { const c = c0.clone().lerp(c1, clamp(P.getX(i) / PW + 0.5)); C.set([c.r, c.g, c.b], i * 3); }
    bodyG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3, transparent: true });
  board.add(new THREE.Mesh(bodyG, bodyM));
  const faceM = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
    uniforms: { base: { value: baseT }, area: { value: areaT }, uSize: { value: new THREE.Vector2(PW - 0.06, PH - 0.06) }, uR: { value: PR - 0.03 }, uOn: { value: 1 }, uGlare: { value: 0.6 },
      uReveal: { value: -99 }, uHx: { value: -99 }, uHon: { value: 0 }, uFx: { value: X(focus) }, uFon: { value: 0 }, uY0: { value: CY0 }, uY1: { value: CY1 } } });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(PW - 0.06, PH - 0.06), faceM); face.position.z = ZF; face.renderOrder = 2; board.add(face);
  // 曲线：实体细管 + 外层柔光管
  const lu = (glow) => ({ uReveal: { value: -99 }, uFx: { value: X(focus) }, uFon: { value: 0 }, uOn: { value: 1 }, uX0: { value: CX0 }, uX1: { value: CX1 },
    cA: { value: glow ? new THREE.Color(0x93c4ee) : new THREE.Color(0xa9cdef) }, cB: { value: new THREE.Color(0xa9d8de) }, cC: { value: new THREE.Color(0xd4ead0) } });
  const lineM = new THREE.ShaderMaterial({ vertexShader: LVS, fragmentShader: LFS(false), uniforms: lu(false), transparent: true });
  const glowM = new THREE.ShaderMaterial({ vertexShader: LVS, fragmentShader: LFS(true), uniforms: lu(true), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 480, 0.034, 10, false), lineM); tube.position.z = ZL; tube.renderOrder = 4; board.add(tube);
  const tubeG = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.12, 8, false), glowM); tubeG.position.z = ZL - 0.02; tubeG.renderOrder = 3; board.add(tubeG);
  // 数据点：每格一颗小珠（深色细圈 + 浅色珠）
  const beadG = new THREE.SphereGeometry(0.075, 24, 16), ringG = new THREE.CircleGeometry(0.115, 32);
  const beads = pts.map((p, i) => {
    const m = new THREE.MeshPhysicalMaterial({ color: ramp(i / Math.max(1, N - 1)), roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0x000000, transparent: true });
    const o = new THREE.Mesh(beadG, m); o.position.set(p.x, p.y, ZL + 0.02); o.renderOrder = 6;
    const rm = new THREE.MeshBasicMaterial({ color: 0x0c1620, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    const rg = new THREE.Mesh(ringG, rm); rg.position.set(p.x, p.y, ZL - 0.005); rg.renderOrder = 5;
    board.add(o, rg); return { o, m, rg, rm, base: ramp(i / Math.max(1, N - 1)) };
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf2fbf7, transparent: true, toneMapped: false })); head.renderOrder = 7; board.add(head);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })); glow.renderOrder = 5; board.add(glow);
  // 光标：浅色实体箭头 + 深色细描边 + 板面柔影
  const sc = CUR / 18.3, ptsS = ARROW.map(p => [p[0] * sc, p[1] * sc]);
  const cur = new THREE.Group(); board.add(cur);
  const cbG = new THREE.ExtrudeGeometry(shapeOf(ptsS), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.014, bevelSegments: 4 });
  { const P = cbG.attributes.position, C = new Float32Array(P.count * 3), k0 = new THREE.Color(0xdbe9f5), k1 = new THREE.Color(0xb7e1d1);
    for (let i = 0; i < P.count; i++) { const c = k0.clone().lerp(k1, clamp(-P.getY(i) / CUR)); C.set([c.r, c.g, c.b], i * 3); } cbG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const curM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.35, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.2, transparent: true });
  const olG = new THREE.ExtrudeGeometry(shapeOf(grow(ptsS, 0.028)), { depth: 0.026, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 }); olG.translate(0, 0, -0.01);
  const olM = new THREE.MeshPhysicalMaterial({ color: 0x15222e, roughness: 0.5, metalness: 0.2, transparent: true });
  const cbm = new THREE.Mesh(cbG, curM), olm = new THREE.Mesh(olG, olM); cbm.renderOrder = 9; olm.renderOrder = 8; cur.add(olm, cbm);
  const pad = 40, px = 180 / 18.3, scv = D.createElement('canvas'); scv.width = scv.height = 256;
  { const c = scv.getContext('2d'); c.filter = 'blur(9px)'; c.fillStyle = 'rgba(2,8,14,1)'; c.beginPath(); ARROW.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](pad + p[0] * px, pad - p[1] * px)); c.closePath(); c.fill(); }
  const shT = new THREE.CanvasTexture(scv); shT.colorSpace = THREE.SRGBColorSpace;
  const shS = 256 / px * sc, shG = new THREE.PlaneGeometry(shS, shS); shG.translate(shS / 2 - pad / px * sc, -shS / 2 + pad / px * sc, 0);
  const sh = new THREE.Mesh(shG, new THREE.MeshBasicMaterial({ map: shT, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 })); sh.renderOrder = 7; board.add(sh);
  // 板下柔和落影
  const fc = D.createElement('canvas'); fc.width = 256; fc.height = 64; { const c = fc.getContext('2d'), gr = c.createRadialGradient(128, 32, 4, 128, 32, 128); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.setTransform(1, 0, 0, 0.25, 0, 24); c.fillStyle = gr; c.fillRect(0, 0, 256, 256); }
  const floorT = new THREE.CanvasTexture(fc);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(PW * 1.25, PW * 0.32), new THREE.MeshBasicMaterial({ map: floorT, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0.2, -PH / 2 - 0.75, 0.2); floor.renderOrder = 0; scene.add(floor);
  // 灯：暖白主光 + 两侧冷色轮廓光
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-6, 8, 9); scene.add(key);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 2.4); rimB.position.set(7, 3, -2); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.2); rimA.position.set(-7, -3, -1); scene.add(rimA);
  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200);
  // 读数：一行（月份小字 + 数值 + 单位），停住后上方可再加一行说明；一根细线连到珠
  const ro = h('div', 'hc-ro'); n.append(ro);
  const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': 1.5, 'stroke-linecap': 'round' }); svg.append(ln);
  svg.style.filter = 'drop-shadow(0 0 2px rgba(0,0,0,.6))';
  const fmt = v => (e.prefix || '') + (Number.isInteger(v) && Math.abs(v) >= 1000 ? v.toLocaleString('en-US') : String(v));
  return { n, st: { noCenter: true, r, scene, cam, board, face, faceM, lineM, glowM, beads, head, glow, cur, curM, olM, sh, halo, bodyM, ro, ln, roKey: '',
    vals, labels, focus, N, X, Y, yAt, fmt } };
}

// 光标在“第几格”（连续值）随时间的位置：从左侧进来 → 中途停一下 → 滑到 focus 停住
function cursorU(e, st, l) {
  const { focus, N } = st, settle = e.settle ?? 124;
  let mid = Math.round(focus * 0.4); if (Math.abs(mid - focus) < 2) mid = focus >= N / 2 ? Math.max(0, focus - 3) : Math.min(N - 1, focus + 3);
  const u0 = mid > focus ? Math.min(N - 1, mid + 1.2) : Math.max(-0.4, mid - 1.6);
  const a0 = 34, a1 = a0 + Math.round((settle - a0) * 0.36), p0 = a1 + 14;
  if (l < a1) return [u0 + (mid - u0) * io((l - a0) / (a1 - a0)), settle];
  if (l < p0) return [mid, settle];
  return [mid + (focus - mid) * io((l - p0) / (settle - p0)), settle];
}

export function update(e, st, f, l) {
  const { r, scene, cam, board, faceM, lineM, glowM, beads, head, glow, cur, curM, olM, sh, halo, ro, ln, vals, labels, focus, N, X, Y, yAt, fmt } = st, W = e.w, H = e.h;
  // ── 板入场：第 0 帧就在画面里，从下方微微抬起、转到斜角 ──
  const intro = ease(l / 24), on = clamp(0.35 + l / 10);
  const [ty, tp] = e.tilt || [-0.2, 0.1];
  const [uC, settle] = cursorU(e, st, l);
  const F = ease((l - settle) / 16);                 // 停住后的聚焦程度
  board.rotation.set(tp + 0.1 * (1 - intro), ty - 0.16 * (1 - intro) + 0.01 * Math.sin(l * 0.025), 0);
  board.position.set(0, -0.45 * (1 - intro), 0);
  faceM.uniforms.uGlare.value = 0.95 + 1.6 * board.rotation.y + 0.004 * l;
  r.domElement.style.opacity = String(on); halo.style.opacity = String(intro);
  // ── 曲线画出 ──
  const rv = io((l - 4) / 40), rx = CX0 - 0.05 + (CX1 - CX0 + 0.1) * rv;
  const rk = rv >= 1 ? 99 : rx;
  for (const m of [lineM, glowM]) { m.uniforms.uReveal.value = rk; m.uniforms.uFon.value = F; }
  faceM.uniforms.uReveal.value = rk; faceM.uniforms.uFon.value = F;
  head.position.set(rx, yAt(rx), ZL); head.visible = rv > 0 && rv < 1; head.material.opacity = 1;
  // ── 光标 / 悬停 ──
  const cIn = ease((l - 30) / 10);
  const xC = X(0) + uC * (X(1) - X(0));
  const hon = cIn;
  faceM.uniforms.uHx.value = xC; faceM.uniforms.uHon.value = hon * (1 - 0.35 * F);
  const iN = clamp(Math.round(uC), 0, N - 1), dN = Math.abs(uC - iN);
  const near = Math.exp(-Math.pow(dN / 0.2, 2)) * hon;
  beads.forEach((B, i) => {
    const pop = back(clamp((rx - X(i)) / 0.5 + 0.2)) * (rv >= 1 ? 1 : 1), pk = i === iN ? near : 0;
    const isF = i === focus, fk = isF ? F : 0;
    const s = pop * (1 + 0.9 * pk + 0.7 * fk) * (1 - 0.25 * F * (isF ? 0 : 1));
    B.o.scale.setScalar(Math.max(1e-4, s)); B.rg.scale.setScalar(Math.max(1e-4, pop * (1 + 0.45 * Math.max(pk, fk))));
    const lit = Math.max(pk, fk);
    B.m.color.copy(B.base).multiplyScalar(0.62 + 0.38 * lit - 0.22 * F * (isF ? 0 : 1)).lerp(new THREE.Color(0xf2fbf7), 0.75 * lit);
    B.m.emissive.copy(B.base).multiplyScalar(0.55 * lit);
    B.o.visible = B.rg.visible = s > 0.01;
  });
  const bp = new THREE.Vector3(X(iN), Y(vals[iN]), ZL + 0.03);
  glow.position.copy(bp); glow.scale.setScalar(0.9 + 0.9 * F * (iN === focus ? 1 : 0)); glow.material.opacity = near * (0.75 + 0.25 * F);
  // 光标：尖端在悬停处下方一点，浮在板面上方；停住后轻轻下沉一下
  const press = l >= settle - 2 ? Math.exp(-Math.pow((l - settle - 3) / 5, 2)) : 0;
  const zc = 0.32 - 0.14 * press + 0.3 * (1 - cIn);
  const cy = yAt(xC) - 0.42 - 0.4 * (1 - cIn);
  cur.position.set(xC + 0.04, cy, ZF + zc); cur.rotation.set(0.14, -0.05, 0.03); cur.scale.setScalar(1 - 0.07 * press);
  curM.opacity = olM.opacity = cIn; cur.visible = cIn > 0.002;
  const so = zc * 0.42; sh.position.set(xC + 0.04 + so * 0.55, cy - so, ZF + 0.004); sh.scale.setScalar(1 + zc * 0.5);
  sh.material.opacity = cIn * (0.32 + 0.6 * (0.46 - zc)); sh.visible = cIn > 0.002;
  // ── 相机：整块板 → 停住后轻推向 focus ──
  board.updateMatrixWorld(true);
  const vf = Math.tan(VFOV / 2 * Math.PI / 180), hf = vf * (W / H);
  const d0 = Math.max(PW / (2 * hf * 0.78), PH / (2 * vf * 0.80));
  const fp = board.localToWorld(new THREE.Vector3(X(focus), Y(vals[focus]), ZL));
  const push = io((l - settle - 4) / 46) * 0.9;
  const look = new THREE.Vector3(0, 0.1, 0).lerp(new THREE.Vector3(fp.x * 0.22, fp.y * 0.18 + 0.1, 0), push);
  cam.position.set(look.x, look.y + 0.1, d0 * (1 - 0.07 * push)); cam.lookAt(look); cam.updateMatrixWorld();
  scene.updateMatrixWorld();
  r.render(scene, cam);
  // ── 读数（DOM）：悬停那颗珠上方；扫过时小一号、跟着换，停住后放大一档 ──
  const op = near;
  if (op < 0.01) { ro.style.opacity = '0'; ln.setAttribute('opacity', '0'); return; }
  const fsN = Math.round(64 + 46 * (iN === focus ? F : 0)), noteOn = iN === focus && e.note ? F : 0;
  const key = `${iN}|${fsN}|${noteOn > 0 ? 1 : 0}`;
  if (st.roKey !== key) {
    st.roKey = key;
    ro.innerHTML = `${noteOn > 0 ? `<span class="nt tx-note" style="font-size:${Math.round(26 + 4 * F)}px">${esc(e.note)}</span>` : ''}<div class="row"><span class="tx-unit" style="font-size:${Math.max(28, Math.round(fsN * 0.36))}px">${esc(labels[iN])}</span><span class="tx-num" style="font-size:${fsN}px">${esc(fmt(vals[iN]))}${e.unit ? `<span class="tx-unit" style="font-size:${Math.max(27, Math.round(fsN * 0.32))}px">${esc(e.unit)}</span>` : ''}</span></div>`;
  }
  const s = toScreen(board.localToWorld(bp.clone()), cam, W, H);
  const rw = ro.offsetWidth, rh = ro.offsetHeight, gap = 40 + 26 * F;
  // 读数挂在竖细线一侧（不让线穿过字）：点在画面右半挂左边，左半挂右边
  const toL = s[0] > W * 0.55;
  let lx = toL ? s[0] - 20 - rw : s[0] + 20; lx = clamp(lx, 12, W - 12 - rw);
  ro.style.textAlign = toL ? 'right' : 'left'; ro.querySelector('.row').style.justifyContent = toL ? 'flex-end' : 'flex-start';
  // 读数放在这一段曲线的上方：取读数宽度范围内曲线最高处，再往上留一点
  let env = s[1];
  for (let k = 0; k <= 40; k++) { const x = CX0 + (CX1 - CX0) * k / 40, q = toScreen(board.localToWorld(new THREE.Vector3(x, yAt(x), ZL)), cam, W, H);
    if (q[0] > lx - 10 && q[0] < lx + rw + 10) env = Math.min(env, q[1]); }
  const top = Math.max(8, Math.min(s[1] - gap, env - 24) - rh);
  const lift = 10 * (1 - near);
  Object.assign(ro.style, { transform: `translate(${lx.toFixed(2)}px,${(top + lift).toFixed(2)}px)`, opacity: op.toFixed(4) });
  if (noteOn > 0) { const nt = ro.querySelector('.nt'); if (nt) nt.style.opacity = noteOn.toFixed(4); }
  const y1 = s[1] - 16 - 8 * F, y2 = top + lift + rh * 0.5;   // 细线从珠向上一直陪到读数中部，读数挂在线旁
  ln.setAttribute('x1', s[0].toFixed(2)); ln.setAttribute('x2', s[0].toFixed(2)); ln.setAttribute('y1', y1.toFixed(2)); ln.setAttribute('y2', Math.min(y1, y2).toFixed(2));
  ln.setAttribute('opacity', (op * (y1 - y2 > 6 ? 1 : 0)).toFixed(4));
}
