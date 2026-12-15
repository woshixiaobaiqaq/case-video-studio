// milestone：收入里程碑（讲“产品月收入 / ARR 从 0 涨到 X、突破里程碑”）。
// 动作参考 动效模板库 模板 motion-730d0690（十亿美元里程碑：大数滚动 + 增长曲线）、motion-36220499（数字动效）；代码自写。
// 和 ribbon3d 的区别：ribbon3d 是底座 + 背板 + 一片片薄片，讲 30–120 个点的曲线形状；这里是一根连续的发光实体细管从左下长到右上，
//   重点是沿途 2–3 个关键节点 + 到顶时滚动计数的大数字（画面主角、最亮），末端一次充能光。
// 画面：透明底。细管有厚度（哑光玻璃管 + 同色外发光），颜色沿长度走雾蓝→薄荷、越往后越亮；管下一层很淡的渐变玻璃幕垂到地面，地面只接柔和阴影。
//   节点 = 管上一颗亮珠，曲线长到这里时点亮（弹一下 + 柔光），一根细线垂下 + 一行中文（.tx-name）；刚点亮的那个最亮，前面的暗一档；
//   到顶后大数字在顶点左侧从 0 滚到 value（.tx-num，前缀 / 单位 .tx-unit），节点文字全部退成暗一档；计数结束后一束光沿管跑到顶点，顶点和数字闪一下。
// 参数：x, y, w, h；value（最终数值，结尾帧精确等于它；小数位数按写法保留，≥1000 的整数自动加千分位）；unit（如 "万美元/月"）；
//       points [{ t: 0–1（在曲线上的位置）, label }]（2–3 个最合适）；prefix（可选，如 "$"）；
//       at（开始长的相对帧，默认 8）；grow（曲线长完要的帧数，默认 104）；count（计数帧数，默认 36）；
//       curve（曲线弯度，默认 2.6，越大越像“后期暴涨”）；seed（曲线小起伏的种子，默认 7）。
// 帧号：全部相对 f0。建议元素时长 ≥ 190 帧。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const D = document;
if (!D.getElementById('fx-milestone-css')) D.head.append(Object.assign(h('style', '', `
.ms .lab{position:absolute;line-height:1.1}
.ms .num{position:absolute;display:flex;align-items:baseline;white-space:nowrap}
.ms .num .tx-num{font-variant-numeric:tabular-nums;line-height:1}
`), { id: 'fx-milestone-css' }));

const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const RAMP = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));   // 规范色阶中等明度版（防 ACES 冲白）
const rampCol = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const easeIO = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const back = p => { p = clamp(p); const c = 2.2; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };

function glowTex(inner = 'rgba(214,246,236,1)', mid = 'rgba(150,214,220,.42)', outer = 'rgba(150,214,220,0)') {
  const cv = D.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.28, mid); gr.addColorStop(1, outer); c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
const spr = (tex, op = 0) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, depthTest: false })); s.renderOrder = 5; return s; };
// 细线：亮薄荷实线 + 起点实心点；on=0 时灰蓝、半透明
function tline(svg) { const pl = svgEl('polyline', { fill: 'none', 'stroke-linejoin': 'round' }); const dot = svgEl('circle', {}); svg.append(pl, dot); return { pl, dot }; }
function setTline(L, pts, draw, on, op = 1) {
  draw = clamp(draw); const [a, b] = pts, out = [a, [a[0] + (b[0] - a[0]) * draw, a[1] + (b[1] - a[1]) * draw]];
  const mix = (u, v) => u.map((x, i) => Math.round(x + (v[i] - x) * on)), col = `rgb(${mix([150, 181, 216], [212, 234, 208]).join(',')})`, al = (0.45 + 0.55 * on) * op * (draw > 0 ? 1 : 0);
  const A = (el, o) => { for (const k in o) el.setAttribute(k, String(o[k])); };
  A(L.pl, { points: out.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' '), stroke: col, 'stroke-width': TEXT.lineW, opacity: al.toFixed(4) });
  A(L.dot, { cx: a[0].toFixed(2), cy: a[1].toFixed(2), r: 0, opacity: 0 });   // 起点就是管上的亮珠，不再另画圆点
}
// 标注字：on=1 时是 .tx-name 渐变，on=0 时连续退到 .tx-name.dim 的单色暗字
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function setTag(c, on, fsOff, fsOn) {
  const [a, m, b] = TXG.map(g => mixc(TXD, g, on).join(','));
  c.style.fontSize = (fsOff + (fsOn - fsOff) * on).toFixed(2) + 'px';
  c.style.backgroundImage = `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`;
  return 0.62 + 0.38 * on;
}
// 数值格式：小数位数按 value 的写法；≥1000 的整数部分加千分位
function fmt(v, digits, sep) { let s = v.toFixed(digits); if (sep) { const [i, d] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); } return s; }

export function build(e) {
  const n = h('div', 'el x3 ms'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.domElement.style.filter = 'drop-shadow(0 0 22px rgba(169,216,222,.28))';
  const W = e.w, H = e.h, asp = W / H;
  // ── 曲线：x 均匀，y 指数上扬 + 种子小起伏（两端收住），z 从后往前，让管子有纵深
  const LX = clamp(asp * 6.2, 7.5, 13), HY = 5.2, K = e.curve ?? 2.6, rnd = mulb(e.seed ?? 7), ph = [rnd() * 6.28, rnd() * 6.28], NS = 360;
  const yOf = s => { const base = (Math.exp(K * s) - 1) / (Math.exp(K) - 1); const wob = (0.022 * Math.sin(s * 19 + ph[0]) + 0.012 * Math.sin(s * 37 + ph[1])) * Math.sin(Math.PI * s) * (0.5 + s); return HY * clamp(base + wob, 0, 1.05); };
  const P = s => new THREE.Vector3((s - 0.5) * LX, 0.22 + yOf(s), -1.1 + 1.6 * s);
  const pts = []; for (let i = 0; i <= NS; i++) pts.push(P(i / NS));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const g = new THREE.Group(); g.rotation.y = -0.2; scene.add(g);
  const TS = 420, RS = 16, RAD = 0.1;
  const colorAlong = (geo, k) => { const uv = geo.attributes.uv, c = new Float32Array(uv.count * 3); for (let i = 0; i < uv.count; i++) { const t = uv.getX(i), q = rampCol(t).lerp(new THREE.Color(0xe6f7f1), k * Math.pow(t, 6)); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); };
  // 主管：哑光玻璃质感，颜色沿长度渐变，越往后越亮
  const tubeGeo = new THREE.TubeGeometry(curve, TS, RAD, RS, false); colorAlong(tubeGeo, 0.55);
  const tubeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.2, emissive: 0x3f7f9a, emissiveIntensity: 0.12 });
  const tube = new THREE.Mesh(tubeGeo, tubeMat); tube.castShadow = true; g.add(tube);
  // 外发光管：同一条曲线、更粗、加色、很淡
  const haloGeo = new THREE.TubeGeometry(curve, TS, RAD * 2.6, 10, false); colorAlong(haloGeo, 0.3);
  const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(halo);
  // 玻璃幕：管下垂到地面的一条竖带，上浓下淡，颜色同样沿长度渐变
  const CS = 240, cp = new Float32Array((CS + 1) * 2 * 3), cc = new Float32Array((CS + 1) * 2 * 3), cuv = new Float32Array((CS + 1) * 2 * 2), cidx = [];
  for (let i = 0; i <= CS; i++) { const s = i / CS, p = P(s), q = rampCol(s);
    cp.set([p.x, p.y - RAD, p.z, p.x, 0, p.z], i * 6); cc.set([q.r, q.g, q.b, q.r, q.g, q.b], i * 6); cuv.set([s, 1, s, 0], i * 4);
    if (i < CS) { const a = i * 2; cidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const curGeo = new THREE.BufferGeometry(); curGeo.setAttribute('position', new THREE.BufferAttribute(cp, 3)); curGeo.setAttribute('color', new THREE.BufferAttribute(cc, 3)); curGeo.setAttribute('uv', new THREE.BufferAttribute(cuv, 2)); curGeo.setIndex(cidx);
  const acv = D.createElement('canvas'); acv.width = 4; acv.height = 128; { const c = acv.getContext('2d'), gr = c.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#8a8a8a'); gr.addColorStop(0.12, '#4a4a4a'); gr.addColorStop(0.5, '#1c1c1c'); gr.addColorStop(1, '#000'); c.fillStyle = gr; c.fillRect(0, 0, 4, 128); }
  const curtain = new THREE.Mesh(curGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, alphaMap: new THREE.CanvasTexture(acv), side: THREE.DoubleSide, depthWrite: false })); curtain.renderOrder = -1; g.add(curtain);
  // 地面线：玻璃幕的下沿，一根很暗的细线
  const flGeo = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p.x, 0.002, p.z)));
  const floorLine = new THREE.Line(flGeo, new THREE.LineBasicMaterial({ color: 0x96b5d8, transparent: true, opacity: 0.32 })); g.add(floorLine);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.26 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  // 光：暖白主光（柔和落地阴影）+ 冷轮廓光 + 弱环境光
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6); key.position.set(-2.5, 12, 3.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -LX, right: LX, top: LX, bottom: -LX, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(7, 3, -6); scene.add(rim);
  // 生长头：亮珠 + 柔光
  const gt = glowTex();
  const headMat = new THREE.MeshPhysicalMaterial({ color: 0xe6f7f1, roughness: 0.25, emissive: 0xc8f5e2, emissiveIntensity: 0.9 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(RAD * 1.7, 24, 16), headMat); g.add(head);
  const headGlow = spr(gt); g.add(headGlow);
  // 节点：亮珠 + 柔光 + 细线 + 一行中文
  const pointsIn = (e.points || []).slice().sort((a, b) => a.t - b.t);
  const beadGeo = new THREE.SphereGeometry(RAD * 2.0, 24, 16);
  const nodes = pointsIn.map(p => {
    const s = clamp(p.t, 0.02, 0.97), pos = curve.getPointAt(s), m = new THREE.Mesh(beadGeo, new THREE.MeshPhysicalMaterial({ color: 0xdff3ee, roughness: 0.25, clearcoat: 0.8, emissive: 0xa9d8de, emissiveIntensity: 0.5 }));
    m.position.copy(pos); m.castShadow = true; g.add(m);
    const gl = spr(gt); gl.position.copy(pos); g.add(gl);
    const lab = h('div', 'lab tx-name', esc(p.label ?? '')); n.append(lab);
    return { s, pos, m, gl, lab, L: tline(svg) };
  });
  // 充能光：一颗亮点带一小段拖尾，沿管跑到顶点；顶点一团柔光
  const trail = []; for (let k = 0; k < 8; k++) { const t = spr(gt); g.add(t); trail.push(t); }
  const tipGlow = spr(gt); tipGlow.position.copy(curve.getPointAt(1)); g.add(tipGlow);
  // 相机：正交斜视，按曲线 + 地面的包围盒取景，曲线占左下到右上
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100); cam.position.set(-2.2, 4.2, 13); cam.lookAt(0.6, 2.2, 0);
  scene.updateMatrixWorld(true);
  const fit = []; for (const p of pts) { fit.push(g.localToWorld(p.clone())); fit.push(g.localToWorld(new THREE.Vector3(p.x, 0, p.z))); }
  const rect = [W * 0.04, H * 0.3, W * 0.93, H * 0.9];
  { cam.updateMatrixWorld(); const R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of fit) { const q = p.clone().sub(cam.position), a = q.dot(R), b = q.dot(U); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const [x0, y0, x1, y1] = rect, sc = Math.max((a1 - a0) / (x1 - x0), (b1 - b0) / (y1 - y0)), cx = (a0 + a1) / 2, cy = (b0 + b1) / 2, px = (x0 + x1) / 2, py = (y0 + y1) / 2;
    cam.left = cx - px * sc; cam.right = cx + (W - px) * sc; cam.top = cy + py * sc; cam.bottom = cy - (H - py) * sc; cam.updateProjectionMatrix(); }
  // 大数字：顶点左侧，右对齐；字号按可用宽度收
  const tipS = toScreen(g.localToWorld(curve.getPointAt(1)), cam, W, H);
  const val = Number(e.value) || 0, vs = String(e.value), digits = vs.includes('.') ? vs.split('.')[1].length : 0, sep = Math.abs(val) >= 1000;
  const finalTxt = fmt(val, digits, sep), pre = e.prefix || '', unit = e.unit || '';
  const room = tipS[0] - 56 - W * 0.03;
  const em = fs => { const us = Math.round(fs * 0.27); return [...finalTxt].reduce((s, ch) => s + (/[\d+\-]/.test(ch) ? 0.56 : 0.26), 0) * fs + [...pre + unit].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 1.1 : 0.62), 0) * us + (pre ? 0.14 * us : 0) + (unit ? 0.2 * us : 0); };
  let fs = Math.round(clamp(H * 0.27, 56, 300)); if (em(fs) > room) fs = Math.max(44, Math.floor(fs * room / em(fs)));
  const us = Math.round(fs * 0.27);
  const num = h('div', 'num', `${pre ? `<span class="tx-unit" style="font-size:${us}px;margin-right:.14em">${esc(pre)}</span>` : ''}<span class="tx-num" style="font-size:${fs}px">${esc(finalTxt)}</span>${unit ? `<span class="tx-unit" style="font-size:${us}px;margin-left:.2em">${esc(unit)}</span>` : ''}`);
  n.append(num);
  return { n, st: { noCenter: true, r, scene, cam, g, curve, tube, tubeGeo, halo, haloGeo, curtain, curGeo, floorLine, head, headGlow, headMat, nodes, trail, tipGlow, tubeMat, num, numV: num.querySelector('.tx-num'), val, digits, sep, finalTxt, fs, TS, RS, CS, NS, tipS, V: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, g, curve, tubeGeo, haloGeo, curGeo, floorLine, head, headGlow, headMat, nodes, trail, tipGlow, tubeMat, num, numV, val, digits, sep, finalTxt, fs, TS, RS, CS, NS, V } = st, W = e.w, H = e.h;
  const a0 = e.at ?? 8, gd = e.grow ?? 104, cd = e.count ?? 36;
  r.domElement.style.opacity = String(ease(l / 8));
  // 生长：头部位置 s（0..1），缓入缓出
  const s = easeIO((l - a0) / gd), on = l >= a0;
  const segT = Math.floor(s * TS); tubeGeo.setDrawRange(0, segT * RS * 6); haloGeo.setDrawRange(0, segT * 10 * 6);
  curGeo.setDrawRange(0, Math.floor(s * CS) * 6); floorLine.geometry.setDrawRange(0, Math.max(0, Math.floor(s * NS) + 1));
  const hp = curve.getPointAt(Math.max(0.0001, s)); head.position.copy(hp); headGlow.position.copy(hp);
  const growing = on && s < 1;
  head.visible = on && s > 0.003; head.scale.setScalar(0.7 + 0.3 * clamp(s * 20));
  headGlow.material.opacity = growing ? 0.75 : 0.75 * (1 - clamp((l - a0 - gd) / 10)); headGlow.scale.setScalar(0.9);
  // 计数：曲线到顶时开始
  const c0 = a0 + gd - 4, c1 = c0 + cd, cq = clamp((l - c0) / cd), cv = 1 - Math.pow(1 - cq, 3);
  const numOn = clamp((l - c0) / 8);   // 大数字出现后，曲线和节点退一档
  // 充能光：计数结束后沿管跑一趟（14 帧），到顶点后闪一下（18 帧）
  const k0 = c1 + 2, kd = 14, kq = (l - k0) / kd, flash = l >= k0 + kd ? Math.exp(-(l - k0 - kd) / 7) * clamp((l - k0 - kd + 1) / 2) : 0;
  trail.forEach((t, i) => { const ss = easeIO(kq) - i * 0.022; const vis = kq > 0 && kq < 1.25 && ss > 0 && ss <= 1;
    t.visible = vis; if (vis) { t.position.copy(curve.getPointAt(clamp(ss))); t.scale.setScalar(1.35 * (1 - i / 9)); t.material.opacity = (i ? 0.75 : 1) * (1 - i / 8) * clamp((1.25 - kq) * 4); } });
  tipGlow.scale.setScalar(0.8 + 2.6 * flash); tipGlow.material.opacity = 0.85 * flash;
  tubeMat.emissiveIntensity = 0.12 - 0.04 * numOn + 0.3 * flash;
  headMat.emissiveIntensity = 0.9 + 1.2 * flash;
  if (s >= 1) { head.visible = true; head.scale.setScalar(1 + 0.5 * flash); }
  // 节点：头部经过时点亮（弹一下 + 柔光），刚点亮的最亮，大数字出现后全部退一档
  let cur = -1; nodes.forEach((N, i) => { if (s >= N.s) cur = i; });
  const sInv = x => { let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (easeIO(m) < x) lo = m; else hi = m; } return a0 + gd * (lo + hi) / 2; };
  const fsOn = clamp(H * 0.05, 26, 60), fsOff = fsOn * 0.8, drop = H * 0.12;
  g.updateMatrixWorld(); cam.zoom = 1 + 0.035 * ease(l / 200); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  nodes.forEach((N, i) => {
    const lt = sInv(N.s), q = l - lt, lit = q >= 0;
    const nextT = i + 1 < nodes.length ? sInv(nodes[i + 1].s) : Infinity;
    const hot = lit ? clamp(1 - (l - nextT) / 8) * (1 - numOn) : 0;   // 下一个点亮或大数出现时退一档
    N.m.visible = lit; N.m.scale.setScalar(lit ? 0.4 + 0.6 * back(q / 10) : 0.001);
    N.m.material.emissiveIntensity = 0.35 + 0.5 * hot + 0.8 * Math.exp(-Math.max(0, q) / 6) * (lit ? 1 : 0);
    N.gl.material.opacity = lit ? (0.25 + 0.45 * hot + 0.5 * Math.exp(-q / 6)) : 0; N.gl.scale.setScalar(0.7 + 0.5 * Math.exp(-Math.max(0, q) / 6));
    const p = toScreen(V.copy(N.pos).applyMatrix4(g.matrixWorld), cam, W, H), end = [p[0], p[1] + drop];
    setTline(N.L, [[p[0], p[1] + 10], end], (q - 2) / 8, hot, lit ? 1 : 0);
    const tq = ease((q - 6) / 10), op = setTag(N.lab, hot, fsOff, fsOn);
    Object.assign(N.lab.style, { display: q >= 6 ? '' : 'none', left: (end[0] + 14).toFixed(2) + 'px', top: end[1].toFixed(2) + 'px', transform: `translate(${(-12 * (1 - tq)).toFixed(3)}px,-50%)`, opacity: (clamp((q - 6) / 6) * op).toFixed(4) });
  });
  r.render(scene, cam);
  // 大数字：顶点左侧、右对齐；从 0 滚到 value，结尾精确等于 value；滚得快时带一点竖向虚影
  const tip = toScreen(V.copy(curve.getPointAt(1)).applyMatrix4(g.matrixWorld), cam, W, H);
  numV.textContent = cq >= 1 ? finalTxt : fmt(val * cv, digits, sep);
  const rate = cq > 0 && cq < 1 ? 3 * Math.pow(1 - cq, 2) : 0, mq = ease((l - c0) / 12);
  const glow = 0.18 + 0.5 * flash;
  Object.assign(num.style, { display: l >= c0 ? '' : 'none', right: (W - tip[0] + 56).toFixed(2) + 'px', top: tip[1].toFixed(2) + 'px',
    transform: `translateY(-58%) translateY(${(fs * 0.14 * (1 - mq)).toFixed(3)}px)`, opacity: clamp((l - c0) / 7).toFixed(4),
    filter: `blur(${(Math.min(2.2, rate * 0.9) * fs / 200).toFixed(3)}px) drop-shadow(0 0 ${(18 + 30 * flash).toFixed(2)}px rgba(169,216,222,${glow.toFixed(3)}))` });
}
