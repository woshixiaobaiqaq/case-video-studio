// orbit3d：轨道系统图（讲“围绕一个核心的结构”：一个 IP 外围的几种变现、一个平台的生态、产品矩阵、“离核心越远转得越慢”）。
// 参考 threejs.cc「Solar Neighborhood」「Mathematical Orbit Animation」的画面；源站代码混淆且声明版权，未读未抄，做法为自行设计：
// 每圈是以核心为焦点的椭圆，卫星按开普勒方程解析求位置（平近点角 M = M0 + ω·l，ω ∝ a^-1.5，牛顿迭代解 E），内快外慢；
// 轨道依次画出、卫星弹出，focus 关键帧让被讲的那圈变亮、其余暗一档。
// 2.1.0 外观（2026-11-22 审美样张 批次1 / orbit3d）：一整块石墨转盘，台面颜色左→右渐变；轨道是台面上的浅槽 + 两根细轨；
// 核心是一部立着的手机（账号主页）；每圈上的卫星是一件能认出来的小物件（书 / 广告牌 / 快递箱 / 一圈小人，认不出时用一摞模块），
// 由连杆和核心连成一个物体；颜色从里圈雾蓝到外圈薄荷；正交相机俯视；暖白主光 + 柔和落地阴影；标注 = 一根细线 + 一行中文。
// 参数：core { text, color?, dx?, dy? }、coreSize、rings [{ a, e, w?, M0?, text, color?, f, kind? }]、focus [[帧, 圈序号]]、omega、seed、
//       tilt（俯角，度）、yaw、orbit、dist、lookY、satScale?。kind 可选 books / board / boxes / people / blocks，不写时按 text 里的字猜。
//       旧的 fov、rings[].size 不再使用（保留不报错）；en 不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, svgEl, stage, toScreen } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name / .tx-name dim（字号内联；暗一档的透明度由外层统一控制，所以这里内联 opacity:1）
const nameTag = (text, size) => { const c = h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px;opacity:1">${esc(text)}</div>`); c.style.padding = '0'; return c; };


function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c)), D0 = new THREE.Color(0x1c3a5c), D1 = new THREE.Color(0x1b4a44);
const ramp = (t, k, out) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); const L = STOPS[i].clone().lerp(STOPS[i + 1], t - i); return out.copy(D0).lerp(D1, t / 4).lerp(L, k); };
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.55, transparent: true, ...o });   // transparent 只为让垫底柔光按 renderOrder 先画
const GLASS = { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 };
const mix = (a, b, t) => a + (b - a) * t;
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(120,214,214,1)'); g.addColorStop(0.35, 'rgba(96,190,214,.4)'); g.addColorStop(1, 'rgba(96,190,214,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  return (GLOW = new THREE.CanvasTexture(cv));
}
// 开普勒：给平近点角 M，求椭圆上的位置（焦点在原点，近日点方向旋转 w）
function kepler(a, ecc, w, M, out) {
  let E = M; for (let k = 0; k < 6; k++) E -= (E - ecc * Math.sin(E) - M) / (1 - ecc * Math.cos(E));
  const x = a * (Math.cos(E) - ecc), z = a * Math.sqrt(1 - ecc * ecc) * Math.sin(E), c = Math.cos(w), s = Math.sin(w);
  return out.set(x * c - z * s, 0, x * s + z * c);
}
const box = (g, mat, w, hh, d, x, y, z, rad = 0.02) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 2, Math.min(rad, hh / 2.2, w / 2.2, d / 2.2)), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
const cyl = (g, mat, rt, rb, hh, x, y, z, seg = 40) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, hh, seg), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
const ball = (g, mat, rr, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(rr, 24, 16), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };

// 卫星小物件：m.a 主体、m.b 亮面细节、m.c 暗一档的结构件；返回物件高度（标注从顶上引出）
const KINDS = {
  books(g, m, rnd) {   // 一摞书，最上面一本摊开
    [0.56, 0.5, 0.54, 0.46].forEach((w, k) => { const b = new THREE.Group(); b.position.set((rnd() - .5) * 0.05, 0.05 + k * 0.1, (rnd() - .5) * 0.05); b.rotation.y = (rnd() - .5) * 0.5; g.add(b);
      box(b, m.a, w, 0.085, 0.4, 0, 0, 0, 0.012); box(b, m.b, w - 0.03, 0.06, 0.02, 0.012, 0, 0.196, 0.004); box(b, m.c, 0.03, 0.09, 0.41, -w / 2 + 0.03, 0, 0, 0.006); });
    const top = 0.05 + 4 * 0.1 - 0.02;
    for (const sx of [-1, 1]) { const pg = box(g, m.b, 0.24, 0.02, 0.34, sx * 0.125, top + 0.02, 0, 0.006); pg.rotation.z = -sx * 0.16; for (let q = 0; q < 5; q++) { const l = box(g, m.c, 0.17 - (q % 2) * 0.04, 0.008, 0.016, sx * 0.125, top + 0.034, -0.11 + q * 0.055, 0.003); l.rotation.z = -sx * 0.16; } }
    return 0.5;
  },
  board(g, m) {   // 一块立着的广告牌，牌面上是一张图加几行字
    box(g, m.c, 0.5, 0.05, 0.22, 0, 0.025, 0, 0.012);
    for (const sx of [-1, 1]) cyl(g, m.c, 0.022, 0.022, 0.5, sx * 0.16, 0.28, 0, 12);
    box(g, m.a, 0.82, 0.5, 0.05, 0, 0.74, 0, 0.02);
    box(g, m.b, 0.3, 0.36, 0.02, -0.21, 0.74, 0.03, 0.012);
    box(g, m.b, 0.3, 0.05, 0.02, 0.17, 0.84, 0.03, 0.006); box(g, m.c, 0.24, 0.035, 0.02, 0.14, 0.75, 0.03, 0.006); box(g, m.c, 0.18, 0.035, 0.02, 0.11, 0.67, 0.03, 0.006);
    for (const sx of [-1, 0, 1]) { cyl(g, m.c, 0.012, 0.012, 0.1, sx * 0.3, 1.02, 0.06, 8).rotation.x = 0.9; box(g, m.b, 0.07, 0.03, 0.05, sx * 0.3, 1.05, 0.1, 0.008); }
    g.rotation.y = 0.25; return 1.04;
  },
  boxes(g, m) {   // 托盘上一大两小三只快递箱，带封箱带和面单
    box(g, m.c, 0.86, 0.045, 0.7, 0, 0.022, 0, 0.012);
    for (let k = 0; k < 5; k++) box(g, m.c, 0.86, 0.02, 0.05, 0, 0.05, -0.28 + k * 0.14, 0.004);
    const B = (w, hh, d, x, y, z, ry) => { const b = new THREE.Group(); b.position.set(x, y, z); b.rotation.y = ry; g.add(b);
      box(b, m.a, w, hh, d, 0, hh / 2, 0, 0.018);
      box(b, m.b, 0.1, 0.012, d + 0.014, 0, hh + 0.002, 0, 0.004); box(b, m.b, 0.1, hh * 0.42, 0.012, 0, hh - hh * 0.21, d / 2 + 0.003, 0.004);
      box(b, m.b, w * 0.34, 0.01, d * 0.26, w * 0.26, hh + 0.002, d * 0.2, 0.003);
      for (let q = 0; q < 3; q++) box(b, m.c, w * 0.26 - q * 0.02, 0.012, 0.012, w * 0.26 - q * 0.01, hh + 0.008, d * 0.12 + q * 0.035, 0.002);
      for (const sx of [-1, 1]) box(b, m.b, 0.012, hh * 0.5, 0.012, sx * (w / 2 - 0.07), hh * 0.5, d / 2 + 0.003, 0.003); };
    B(0.56, 0.44, 0.46, -0.1, 0.06, 0.02, 0.22); B(0.32, 0.25, 0.28, 0.02, 0.5, 0.0, -0.3); B(0.24, 0.2, 0.22, 0.3, 0.06, 0.2, 0.5);
    g.rotation.y = -0.1; return 0.78;
  },
  people(g, m) {   // 围成一圈的小人
    cyl(g, m.c, 0.42, 0.44, 0.04, 0, 0.02, 0, 40);
    const P = (x, z, s, mat) => { cyl(g, mat, 0.035 * s, 0.085 * s, 0.24 * s, x, 0.04 + 0.12 * s, z, 20); ball(g, mat, 0.066 * s, x, 0.04 + 0.3 * s, z); };
    P(0, 0, 1.25, m.a);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + 0.3; P(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.9, m.b); }
    return 0.5;
  },
  blocks(g, m, rnd) {   // 认不出是什么时：底座上的一摞模块，每层面上有两行“内容”
    box(g, m.c, 0.72, 0.045, 0.6, 0, 0.022, 0, 0.012);
    for (let k = 0; k < 3; k++) { const w = 0.56 - k * 0.07, d = 0.44 - k * 0.05, y = 0.11 + k * 0.14, b = new THREE.Group(); b.position.set(0, y, 0); b.rotation.y = (rnd() - .5) * 0.3; g.add(b);
      box(b, k === 2 ? m.b : m.a, w, 0.12, d, 0, 0, 0, 0.02); box(b, m.c, w + 0.012, 0.014, d + 0.012, 0, -0.05, 0, 0.004);
      for (let q = 0; q < 2; q++) box(b, k === 2 ? m.c : m.b, w * (0.5 - q * 0.16), 0.03, 0.012, -w * 0.12 - q * w * 0.08, 0.015 - q * 0.05, d / 2 + 0.004, 0.004); }
    return 0.5;
  },
};
const GUESS = [[/广告|投放|品牌|曝光|宣传|代言/, 'board'], [/课|书|知识|教|培训|咨询|专栏/, 'books'], [/货|电商|店|卖|商品|物流|订单|包裹|供应/, 'boxes'], [/群|粉|用户|会员|客|团队|圈|人/, 'people']];
const FOOT = { books: 0.36, board: 0.44, boxes: 0.56, people: 0.46, blocks: 0.48 };   // 各物件占地半径（单位尺寸下）
const kindOf = q => KINDS[q.kind] ? q.kind : (GUESS.find(([re]) => re.test(q.text || '')) || [0, 'blocks'])[1];

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const R = rng(e.seed ?? 4), rnd2 = rng((e.seed ?? 4) + 101), rings = e.rings || [], a0 = rings.length ? rings[0].a : 1, maxA = Math.max(1, ...rings.map(q => q.a * (1 + (q.e || 0))));
  for (let i = 0; i < 2700; i++) R();   // 旧版在这里撒过 900 个尘点；保留同样的随机数消耗，卫星初始相位和旧版一致
  const orb = rings.map(q => ({ ecc: q.e ?? 0.06, w: q.w ?? R() * Math.PI * 2, om: (e.omega ?? 0.03) * Math.pow(q.a / a0, -1.5), M0: q.M0 ?? R() * Math.PI * 2, kind: kindOf(q) }));
  // 卫星大小：把整段时长里每一帧的位置先走一遍，取“任意两件物件、物件和核心都不相碰”的最大尺寸（只由参数决定，不随帧变）
  const minPeri = rings.length ? Math.min(...rings.map((q, i) => q.a * (1 - orb[i].ecc))) : 2;
  const coreS = Math.max(0.5, Math.min(1.3 * (e.coreSize ?? 0.5) / 0.5, (minPeri - 0.3) / 0.66));
  let SC = Math.min(1.6, 0.36 * maxA);
  { const L = Math.max(1, (e.f1 ?? e.f0 + 300) - e.f0), ps = rings.map(() => new THREE.Vector3());
    for (let l = 0; l <= L; l++) {
      rings.forEach((q, i) => kepler(q.a, orb[i].ecc, orb[i].w, orb[i].M0 + orb[i].om * l, ps[i]));
      for (let i = 0; i < ps.length; i++) {
        SC = Math.min(SC, (ps[i].length() - 0.66 * coreS) / FOOT[orb[i].kind] * 0.94);
        for (let j = i + 1; j < ps.length; j++) SC = Math.min(SC, ps[i].distanceTo(ps[j]) / (FOOT[orb[i].kind] + FOOT[orb[j].kind]) * 0.94);
      }
    } }
  SC = Math.max(0.3, SC) * (e.satScale ?? 1);
  const DR = maxA + 0.42 * SC + 0.1, DH = 0.16, tmp = new THREE.Color();
  const root = new THREE.Group(); scene.add(root);
  const base = M(0x0c1014), baseHi = M(0x1c3a5c, { roughness: 0.4, clearcoat: 0.6 }), part = M(0xe6f7f1, { roughness: 0.32, clearcoat: 0.7, emissive: 0x86c2b4, emissiveIntensity: 0.18 });
  const coreC = e.core?.color ? new THREE.Color(e.core.color) : null;
  const mid = M((coreC || ramp(0.3, 0.85, tmp)).getHex(), GLASS), part2 = M(ramp(0.3, 0.28, tmp).getHex());
  // 转盘：一整块石墨圆台，台面颜色沿左→右在深色档上渐变
  cyl(root, base, DR, DR, DH, 0, -DH / 2, 0, 128);
  { const d = cyl(root, M(0xffffff, { vertexColors: true }), DR - 0.1, DR - 0.1, 0.02, 0, 0.005, 0, 128), p = d.geometry.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { ramp((p.getX(i) + DR) / (2 * DR), 0, tmp); c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
    d.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); d.castShadow = false; }
  for (const [y, op] of [[0.001, 0.4], [-DH, 0.18]]) { const p = []; for (let k = 0; k <= 200; k++) { const a = k / 200 * Math.PI * 2; p.push(new THREE.Vector3(Math.cos(a) * DR, y, Math.sin(a) * DR)); } root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: 0xeef0ea, transparent: true, opacity: op }))); }
  // 核心：一部立着的手机 = 账号主页（头像、名字行、九宫格作品）
  const core = new THREE.Group(); root.add(core);
  cyl(core, baseHi, 0.62, 0.66, 0.1, 0, 0.06, 0, 64);
  cyl(core, part2, 0.5, 0.5, 0.03, 0, 0.125, 0, 64);
  cyl(core, mid, 0.07, 0.09, 0.22, 0, 0.24, -0.05, 24);
  const ph = new THREE.Group(); ph.position.set(0, 0.34, 0); ph.rotation.x = -0.2; core.add(ph);
  const PW = 0.74, PH = 1.34, fz = 0.056;
  box(ph, baseHi, PW, PH, 0.085, 0, PH / 2, 0, 0.08);
  box(ph, base, PW - 0.07, PH - 0.07, 0.02, 0, PH / 2, 0.038, 0.06);
  cyl(ph, part, 0.085, 0.085, 0.02, -PW / 2 + 0.17, PH - 0.2, fz, 32).rotation.x = Math.PI / 2;
  box(ph, part, 0.3, 0.04, 0.016, 0.06, PH - 0.165, fz, 0.008);
  box(ph, mid, 0.2, 0.028, 0.016, 0.01, PH - 0.235, fz, 0.008);
  for (let k = 0; k < 3; k++) box(ph, mid, 0.15, 0.05, 0.016, -0.2 + k * 0.2, PH - 0.36, fz, 0.012);
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const hot = (a === 1 && b === 0) || (a === 2 && b === 2); box(ph, hot ? part : M(ramp((a + b) / 4, 0.7, tmp).getHex(), GLASS), 0.185, 0.24, 0.018 + (hot ? 0.012 : 0), -0.2 + a * 0.2, PH - 0.57 - b * 0.255, fz + (hot ? 0.006 : 0), 0.016); }
  // 轨道（浅槽 + 两根细轨）、卫星、连杆
  const SEGS = 256, N = rings.length, P = new THREE.Vector3();
  const R2 = rings.map((q, i) => {
    const { ecc, w, om, M0, kind } = orb[i], tt = N > 1 ? i / (N - 1) : 0.5, ovr = q.color ? new THREE.Color(q.color) : null;
    const cen = new THREE.Vector3(-q.a * ecc * Math.cos(w), 0, -q.a * ecc * Math.sin(w)), pts = [];
    for (let k = 0; k < SEGS; k++) pts.push(kepler(q.a, ecc, w, k / SEGS * Math.PI * 2, new THREE.Vector3()));
    const off = (p, d, y) => { const v = p.clone().sub(cen).normalize().multiplyScalar(d).add(p); v.y = y; return v; };
    const railM = M(0xffffff, { ...GLASS, emissive: 0x86c2b4, emissiveIntensity: 0 });
    const rails = [-0.07, 0.07].map(d => { const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => off(p, d, 0.026)), true), SEGS, 0.02, 8, true), railM); t.castShadow = true; t.receiveShadow = true; t.frustumCulled = false; root.add(t); return t; });
    const gp = [], gi = []; for (let k = 0; k <= SEGS; k++) { const p = pts[k % SEGS], a = off(p, -0.065, 0.0165), b = off(p, 0.065, 0.0165); gp.push(a.x, a.y, a.z, b.x, b.y, b.z); if (k < SEGS) gi.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setIndex(gi); gg.computeVertexNormals();
    const groove = new THREE.Mesh(gg, base); groove.receiveShadow = true; groove.frustumCulled = false; root.add(groove);
    const m = { a: M(0xffffff, { ...GLASS, emissive: 0x86c2b4, emissiveIntensity: 0 }), b: M(0xffffff, { ...GLASS, emissive: 0x86c2b4, emissiveIntensity: 0 }), c: M(0xffffff, GLASS) };
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); root.add(g);
    const top = KINDS[kind](inner, m, rnd2);
    const arm = box(root, M(0xffffff, { emissive: 0x86c2b4, emissiveIntensity: 0 }), 1, 0.016, 0.03, 0, 0.05, 0, 0.004); arm.castShadow = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); glow.renderOrder = -1; scene.add(glow);
    let c = null, line = null, dot = null;
    if (q.text) { line = svgEl('line', { 'stroke-linecap': 'round' }); dot = svgEl('circle', {}); svg.append(line, dot); c = nameTag(q.text, 42); n.append(c); }
    return { q, i, tt, ovr, ecc, w, om, M0, rails, railM, groove, m, g, top, arm, glow, c, line, dot, f: q.f ?? e.f0 + 12 + i * 8, pos: new THREE.Vector3() };
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.42 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -DH - 0.01; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = DR + 1, ls = ext / 6;
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-5.5 * ls, 9 * ls, 5 * ls); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 30 * ls }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  let coreChip = null, coreL = null, coreDot = null;
  if (e.core?.text) { coreL = svgEl('line', { 'stroke-linecap': 'round' }); coreDot = svgEl('circle', {}); svg.append(coreL, coreDot); coreChip = nameTag(e.core.text, 56); n.append(coreChip); }
  const asp = e.w / e.h, EL = (e.tilt ?? 42) * Math.PI / 180;
  const fr = Math.max(DR / (0.66 * asp), (2 * DR * Math.sin(EL) + 0.5 * SC * Math.cos(EL) + 0.3) / (2 * 0.76)) * (e.dist ? e.dist / (maxA * 4.5) : 1);
  const cam = new THREE.OrthographicCamera(-fr * asp, fr * asp, fr, -fr, 0.1, 300);
  return { n, st: { noCenter: true, r, scene, cam, core, coreS, SC, DR, R2, maxA, coreChip, coreL, coreDot, fr, asp, EL, P, tmp, partC: new THREE.Color(0xe6f7f1), accC: new THREE.Color(0xb4e2d6), coreTop: new THREE.Vector3(0, (0.34 + PH * Math.cos(0.2)) * coreS, -PH * Math.sin(0.2) * coreS) } };
}

const setLine = (line, dot, a, ex, ey, draw, on) => {
  const col = on ? '#d4ead0' : 'rgba(238,240,234,.42)', vis = draw > 0 ? 1 : 0;
  for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: a[0] + (ex - a[0]) * draw, y2: a[1] + (ey - a[1]) * draw, stroke: col, 'stroke-width': on ? 1.5 : 1, 'stroke-dasharray': on ? 'none' : '3 5', opacity: vis })) line.setAttribute(k, String(v));
  for (const [k, v] of Object.entries({ cx: a[0], cy: a[1], r: on ? 5 : 3, fill: on ? '#d4ead0' : 'none', stroke: col, 'stroke-width': 1, opacity: vis })) dot.setAttribute(k, String(v));
};
const setText = (c, size, on) => { c.firstChild.style.fontSize = size + 'px'; c.firstChild.className = on ? 'tx-name' : 'tx-name dim'; };

export function update(e, st, f, l) {
  const { r, scene, cam, core, coreS, SC, R2, coreChip, coreL, coreDot, fr, asp, EL, P, tmp, partC, accC, coreTop } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  core.scale.setScalar(Math.max(0.001, back(clamp((l - 2) / 14)) * coreS));
  // focus：[[f, 圈序号]]，-1 表示不聚焦；当前聚焦淡入，上一个淡出
  let cur = -1, at = -1e9, prev = -1; for (const [sf, v] of (e.focus || [])) if (f >= sf) { prev = cur; cur = v; at = sf; }
  const k = clamp((f - at) / 8), dimK = cur >= 0 ? k : (prev >= 0 ? 1 - k : 0);
  const C = (o, kk, out) => o.ovr ? out.copy(o.ovr).multiplyScalar(0.25 + 0.75 * kk) : ramp(o.tt, kk, out);
  for (const o of R2) {
    const em = o.i === cur ? k : (o.i === prev ? 1 - k : 0), dim = dimK * (1 - em); o.em = em;
    const draw = ease((f - o.f) / 18), cnt = Math.floor(draw * 256);
    for (const t of o.rails) { t.geometry.setDrawRange(0, cnt * 8 * 6); t.visible = cnt > 0; }
    o.groove.geometry.setDrawRange(0, cnt * 6); o.groove.visible = cnt > 0;
    // 主次：被讲的那圈 = 亮薄荷主体 + 近白细节 + 柔光；其余在同一色阶里暗一档；谁都没讲时居中
    C(o, mix(0.7, 0.5, dim), o.railM.color).lerp(partC, em); o.railM.emissiveIntensity = 0.18 * em;
    C(o, mix(0.72, 0.42, dim), o.m.a.color).lerp(accC, em); o.m.a.emissiveIntensity = 0.32 * em;
    C(o, mix(1, 0.75, dim), o.m.b.color).lerp(partC, em); o.m.b.emissiveIntensity = 0.18 * em;
    C(o, mix(0.35, 0.2, dim), o.m.c.color).lerp(C(o, 0.6, tmp), em);
    o.arm.material.color.copy(o.m.c.color).lerp(partC, em); o.arm.material.emissiveIntensity = 0.18 * em;
    kepler(o.q.a, o.ecc, o.w, o.M0 + o.om * l, P); o.pos.copy(P);
    const ps = back(clamp((f - o.f - 10) / 12));
    o.g.position.set(P.x, 0.03 + 0.06 * em * SC, P.z); o.g.scale.setScalar(Math.max(0.001, ps * (1 + 0.1 * em)) * SC); o.g.visible = ps > 0;
    const rr = Math.hypot(P.x, P.z), ang = Math.atan2(-P.z, P.x), r0 = 0.68 * coreS, len = Math.max(0.001, (rr - 0.4 * SC - r0) * clamp(ps));
    o.arm.visible = ps > 0 && len > 0.04; o.arm.scale.set(len, 1, 1); o.arm.rotation.y = ang; o.arm.position.set(Math.cos(ang) * (r0 + len / 2), 0.05, -Math.sin(ang) * (r0 + len / 2));
    o.glow.position.set(P.x, 0.32 * SC, P.z); o.glow.scale.set(1.8 * SC, 1.8 * SC, 1); o.glow.material.opacity = 0.7 * em * clamp(ps); o.glow.visible = em > 0.01 && ps > 0;
  }
  const yaw = (e.yaw ?? 0.1) + l * (e.orbit ?? 0.0008), kz = 1 - 0.06 * ease(l / 200);
  cam.left = -fr * asp * kz; cam.right = fr * asp * kz; cam.top = fr * kz; cam.bottom = -fr * kz; cam.updateProjectionMatrix();
  const ly0 = e.lookY ?? 0.3;
  cam.position.set(Math.sin(yaw) * Math.cos(EL) * 60, ly0 + Math.sin(EL) * 60, Math.cos(yaw) * Math.cos(EL) * 60);
  cam.lookAt(0, ly0, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  // 标注：名称排在转盘外沿之外，和卫星在同一个方向上跟着转（不压物件）；从物件引一根细线过去。
  // 两个名称的文字框要撞上时，序号大的那个上下让开（让多少随重叠宽度连续变化，不跳）；核心的名称固定在正上方，也要让
  const ppu = H / (2 * fr * kz), c0 = toScreen(P.set(0, 0, 0), cam, W, H), Rx = st.DR * ppu, Ry = Rx * Math.sin(EL), placed = [];
  const tw = (t, fs) => [...String(t)].reduce((a, ch) => a + (ch.charCodeAt(0) < 256 ? 0.56 : 1.04), 0) * fs;
  const coreA = toScreen(P.copy(coreTop), cam, W, H), far = toScreen(P.set(-Math.sin(yaw) * st.DR, 0, -Math.cos(yaw) * st.DR), cam, W, H);
  const coreX = coreA[0] + (e.core?.dx ?? 0), coreY = Math.max(40, e.core?.dy != null ? coreA[1] - e.core.dy : Math.min(coreA[1] - 60, far[1] - 26)), coreFs = 56 - 10 * dimK;   // 默认引到转盘远端之外
  const mode = coreX < coreA[0] - 20 ? 'l' : coreX > coreA[0] + 20 ? 'r' : 't';
  if (coreChip && f >= e.f0 + 14) { const w = tw(e.core.text, coreFs), hh = coreFs * 1.2; placed.push(mode === 't' ? [coreX - w / 2, coreY - hh, coreX + w / 2, coreY] : mode === 'l' ? [coreX - w, coreY - hh / 2, coreX, coreY + hh / 2] : [coreX, coreY - hh / 2, coreX + w, coreY + hh / 2]); }
  for (const o of R2) if (o.c) {
    const t0 = o.f + 16, em = o.em, on = em > 0.5, cq = clamp((f - t0 - 2) / 9), fs = 42 + 18 * em;
    const s0 = toScreen(P.set(o.pos.x, 0, o.pos.z), cam, W, H), a = toScreen(P.set(o.pos.x, (0.03 + o.top * 0.62) * SC, o.pos.z), cam, W, H);
    const ph = Math.atan2((s0[1] - c0[1]) / Ry, (s0[0] - c0[0]) / Rx), cs = Math.cos(ph), sn = Math.sin(ph), dir = sn >= -0.35 ? 1 : -1;
    const ex = c0[0] + cs * (Rx + 24), lx = ex + cs * 10, w = tw(o.q.text, fs), hh = fs * 1.2, x0 = lx - w * (0.5 - 0.5 * cs);
    let ey = c0[1] + sn * (Ry + 24) + Math.max(0, sn) * 14;
    if (f >= t0) {
      for (const p of placed) { const y0 = ey + sn * 6 - hh * (0.5 - 0.5 * sn), ox = Math.min(x0 + w, p[2]) - Math.max(x0, p[0]) + 16, oy = dir > 0 ? p[3] - y0 : y0 + hh - p[1]; if (ox > 0 && oy > -8 && (dir > 0 ? y0 + hh > p[1] - 8 : y0 < p[3] + 8)) ey += dir * (oy + 8) * clamp(ox / 48); }
      const y0 = ey + sn * 6 - hh * (0.5 - 0.5 * sn); placed.push([x0, y0, x0 + w, y0 + hh]);
    }
    setLine(o.line, o.dot, a, ex, ey, clamp((f - t0) / 6), on);
    setText(o.c, fs, on);
    o.c.style.display = cq > 0 ? '' : 'none';
    Object.assign(o.c.style, { left: lx + 'px', top: (ey + sn * 6) + 'px', padding: '0', zIndex: String(on ? 3 : 1), transformOrigin: `${(50 - 50 * cs).toFixed(2)}% ${(50 - 50 * sn).toFixed(2)}%`, transform: `translate(${(-50 + 50 * cs).toFixed(2)}%,${(-50 + 50 * sn).toFixed(2)}%) scale(${0.6 + 0.4 * back(cq)})`, opacity: String(clamp(cq * 2.2) * mix(mix(0.9, 0.62, dimK), 1, em)) });
  }
  if (coreChip) {
    const t0 = e.f0 + 10, a = coreA, cq = clamp((f - t0 - 4) / 9), on = dimK < 0.5, ex = coreX, ey = coreY;
    setLine(coreL, coreDot, a, ex + (mode === 'l' ? 10 : mode === 'r' ? -10 : 0), ey, clamp((f - t0) / 8), on);
    setText(coreChip, coreFs, on);
    coreChip.style.display = cq > 0 ? '' : 'none';
    Object.assign(coreChip.style, { left: mode === 'l' ? '' : ex + 'px', right: mode === 'l' ? (W - ex) + 'px' : '', top: (mode === 't' ? ey - 2 : ey) + 'px', padding: '0', zIndex: '2', transformOrigin: mode === 'l' ? 'right center' : mode === 'r' ? 'left center' : 'center bottom', transform: `${mode === 't' ? 'translate(-50%,-100%)' : 'translateY(-50%)'} scale(${0.6 + 0.4 * back(cq)})`, opacity: String(clamp(cq * 2.2) * mix(1, 0.62, dimK)) });
  }
}
