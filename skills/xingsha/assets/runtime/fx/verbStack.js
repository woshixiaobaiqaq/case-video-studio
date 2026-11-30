// verbStack：动词列表（讲一个产品能干的几件事：写、剪、发、卖 —— 一个大字横着切开，每一片翻过来变成一个动词，再逐个点亮）。
// 动作参考 动效模板库 模板 motion-9b6da843（排字动效：大字局部 → 拆成几行 → 一列动作词各自滑到对齐点）；代码自写，不用其配色、字形和英文。
// 和 drop3d（卡片落叠）、kineticWords（多词接力）、title3d（金句定格）的区别：这里是“文字本身拆分重组”——
//   同一个实体大字被几道亮缝横切成 3–5 片，片与片拉开、左右错位，每一片像翻牌一样绕水平轴翻 90°，
//   切面露出一层同色亮光，翻上来的那面就是一个动词；动词左对齐成竖排列表，再从上往下逐个点亮（往前一步、最亮、背后一团柔光、右侧一根细线 + 一行小字）。
// 画面：透明底。大字和动词都是实体挤出的宋体字（倒角 + 清漆），顶点色沿字宽走雾蓝→薄荷；被讲的动词最亮，讲过的暗一档，没讲到的再暗一档。
//   暖白主光带柔和落影、冷色轮廓光；开头一束点光从左到右扫过大字。
// 参数：x, y, w, h；word（大字，1–2 个字最合适，如 “全包”）；verbs（3–5 个动词短语，每个 2–4 个字，从上往下）；
//   notes（可选，和 verbs 等长的一行小字，点亮时出现在该动词右侧，只写口播里没有的新信息，如 “每天 40 条”；不要的写 ""）；
//   focus（可选，最后停在哪个动词上，0 起算，默认最后一个；不是最后一个时，逐个点完后再回到它）。
// 帧号：全部相对 f0；建议时长 180–240 帧（4 个动词约 210 帧）。全部状态只由帧号决定，可正反 seek。
import { THREE, clamp, ease, esc, h, svgEl, stage, TEXT } from '../three3d.js';

const D = document, SERIF = TEXT.serif;
if (!D.getElementById('fx-verbstack-css')) D.head.append(Object.assign(h('style', '', `
.vs .note{position:absolute;font-size:34px;line-height:1;letter-spacing:.1em;color:#e4ece9;transform:translateY(-50%)}
`), { id: 'fx-verbstack-css' }));

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'verbStack') await D.fonts.load(`900 200px ${SERIF}`, (e.word || '') + (e.verbs || []).join('')).catch(() => {});
}

const springAt = (t, w = 11, z = 0.55) => { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); };
const easeIO = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };

// 汉字 → 单位字号的轮廓环（canvas 画字 → 等值线追踪），按统一基线放置；返回 { loops: [{p, depth, par}], adv }
const GC = new Map();
function glyphLoops(ch) {
  if (GC.has(ch)) return GC.get(ch);
  const N = 560, F = 420, BASE = N / 2 + F * 0.36, cv = D.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `900 ${F}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(ch, N / 2, BASE);
  const adv = Math.max(0.5, c.measureText(ch).width / F);
  const a = c.getImageData(0, 0, N, N).data, f = (x, y) => a[(y * N + x) * 4 + 3] / 255 - 0.5;
  const segs = [], byKey = new Map();
  const add = (p, q) => { const i = segs.length; segs.push([p, q, false]); for (const e of [p, q]) { let l = byKey.get(e.k); if (!l) byKey.set(e.k, l = []); l.push(i); } };
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
    const tl = f(x, y), tr = f(x + 1, y), br = f(x + 1, y + 1), bl = f(x, y + 1);
    const id = (tl > 0 ? 8 : 0) | (tr > 0 ? 4 : 0) | (br > 0 ? 2 : 0) | (bl > 0 ? 1 : 0); if (id === 0 || id === 15) continue;
    const T = () => ({ k: (y * N + x) * 2, p: [x + tl / (tl - tr), y] }), B = () => ({ k: ((y + 1) * N + x) * 2, p: [x + bl / (bl - br), y + 1] });
    const L = () => ({ k: (y * N + x) * 2 + 1, p: [x, y + tl / (tl - bl)] }), R = () => ({ k: (y * N + x + 1) * 2 + 1, p: [x + 1, y + tr / (tr - br)] });
    switch (id) {
      case 1: case 14: add(L(), B()); break; case 2: case 13: add(B(), R()); break; case 3: case 12: add(L(), R()); break;
      case 4: case 11: add(T(), R()); break; case 6: case 9: add(T(), B()); break; case 7: case 8: add(T(), L()); break;
      case 5: add(T(), R()); add(L(), B()); break; case 10: add(T(), L()); add(B(), R()); break;
    }
  }
  const raw = [];
  for (let i = 0; i < segs.length; i++) {
    if (segs[i][2]) continue; segs[i][2] = true;
    const pts = [segs[i][0].p]; let cur = segs[i][1]; const k0 = segs[i][0].k; let guard = 0;
    while (cur.k !== k0 && guard++ < 1e6) { pts.push(cur.p); const nx = byKey.get(cur.k).find(j => !segs[j][2]); if (nx === undefined) break; segs[nx][2] = true; cur = segs[nx][0].k === cur.k ? segs[nx][1] : segs[nx][0]; }
    if (pts.length < 10) continue;
    const out = [pts[0]], eps = 0.2;
    for (let k = 1; k < pts.length - 1; k++) { const A = out[out.length - 1], Bp = pts[k + 1], P = pts[k]; const dx = Bp[0] - A[0], dy = Bp[1] - A[1], l = Math.hypot(dx, dy) || 1; if (Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / l > eps || l > 12) out.push(P); }
    out.push(pts[pts.length - 1]); raw.push(out.map(q => [(q[0] - N / 2) / F, (BASE - q[1]) / F]));
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s / 2); };
  const inside = (pt, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > pt[1]) !== (p[j][1] > pt[1]) && pt[0] < (p[j][0] - p[i][0]) * (pt[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const info = raw.map(p => ({ p, ar: area(p) }));
  for (const L of info) { L.par = info.filter(o => o !== L && o.ar > L.ar && inside(L.p[0], o.p)); L.depth = L.par.length; }
  const r = { info, adv }; GC.set(ch, r); return r;
}
// 一个字 → 挤出几何（字号 size，厚度 depth，原点在字的水平中心、基线上，厚度居中）
function glyphGeo(ch, size, depth) {
  const { info } = glyphLoops(ch), V = q => new THREE.Vector2(q[0] * size, q[1] * size), shapes = [];
  for (const L of info) if (L.depth % 2 === 0) { const s = new THREE.Shape(L.p.map(V)); s._src = L; shapes.push(s); }
  for (const L of info) if (L.depth % 2 === 1) { const par = L.par.reduce((m, o) => o.ar < m.ar ? o : m); const s = shapes.find(s => s._src === par); if (s) s.holes.push(new THREE.Path(L.p.map(V))); }
  const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: Math.min(0.06, depth * 0.18), bevelSize: size * 0.009, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -depth / 2); g.computeBoundingBox(); return g;
}
// 一串字排成一行：返回 [{ geo, x }]（x = 字中心）和整行包围盒
function lineOf(text, size, depth, track = -0.02) {
  const chars = [...String(text)], advs = chars.map(ch => glyphLoops(ch).adv * size + track * size), W = advs.reduce((a, b) => a + b, 0) - track * size;
  let x = -W / 2; const out = [], bb = new THREE.Box3();
  chars.forEach((ch, i) => { const geo = glyphGeo(ch, size, depth), cx = x + advs[i] / 2 - track * size / 2; out.push({ geo, x: cx }); const b = geo.boundingBox.clone(); b.min.x += cx; b.max.x += cx; bb.union(b); x += advs[i]; });
  return { glyphs: out, bb };
}

// 色阶：浅雾蓝 → 薄荷绿，压到中等明度，靠光打亮（防 ACES 冲白）
const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));
const ramp = t => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i); };
const paint = (geo, fn) => { const p = geo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const q = fn(p.getX(i), p.getY(i)); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); };
const glyphMat = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.34, metalness: 0.06, clearcoat: 1, clearcoatRoughness: 0.26, envMapIntensity: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0xd4ead0), emissive: 0x7fc4c0, emissiveIntensity: 0, ...o });
function glowTex() {
  const cv = D.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(169,216,222,.6)'); g.addColorStop(0.42, 'rgba(150,181,216,.17)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowPlane = (tex, w, hh) => new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));

export function build(e) {
  const n = h('div', 'el x3 vs'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.localClippingEnabled = true;
  r.domElement.style.filter = 'drop-shadow(0 0 24px rgba(169,216,222,.22))';
  const verbs = (e.verbs || []).slice(0, 5), NV = Math.max(1, verbs.length), notes = e.notes || [];
  const HB = 4.6, RH = HB / NV, GAP = 0.34, DB = 0.72, DV = 0.26;
  const root = new THREE.Group(); scene.add(root);
  const tex = glowTex();

  // ── 大字：按包围盒定字号，使字高 = HB；水平居中在 BX
  const word = String(e.word || '全包');
  const probe = lineOf(word, 1, DB), hb1 = probe.bb.max.y - probe.bb.min.y;
  const SB = HB / hb1, big = lineOf(word, SB, DB), BX = 0;
  const by0 = big.bb.min.y, by1 = big.bb.max.y, bxa = big.bb.min.x, bxb = big.bb.max.x;
  for (const g of big.glyphs) paint(g.geo, (x, y) => ramp(0.08 + 0.7 * (x + g.x - bxa) / (bxb - bxa) + 0.18 * (y - by0) / (by1 - by0)));

  // ── 动词：字号按行高和最长那一行定，左对齐在 XL
  const maxLen = Math.max(...verbs.map(v => [...v].length), 2);
  const SV = Math.min(RH * 0.74, 3.9 / maxLen);
  const XL = -2.55;
  const vls = verbs.map(v => lineOf(v, SV, DV));
  const vmaxW = Math.max(...vls.map(v => v.bb.max.x - v.bb.min.x));

  // ── 每一行 = 一个绕水平轴翻转的支点组：前面是大字的一片（两道裁切面），顶上平躺着这一行的动词
  const rows = verbs.map((v, i) => {
    const yc0 = by1 - (i + 0.5) * RH;          // 这一片在大字里的中心高度
    const P = new THREE.Group(); root.add(P);
    const lp = [new THREE.Plane(new THREE.Vector3(0, 1, 0), RH / 2 + 0.002), new THREE.Plane(new THREE.Vector3(0, -1, 0), RH / 2 + 0.002)];
    const wp = lp.map(p => p.clone());
    const front = glyphMat({ clippingPlanes: wp, clipShadows: true, emissiveIntensity: 0.06, transparent: true });
    const cut = new THREE.MeshBasicMaterial({ color: 0x9ad8d0, side: THREE.BackSide, clippingPlanes: wp, transparent: true });
    const slice = new THREE.Group(); P.add(slice);
    for (const g of big.glyphs) {
      const m = new THREE.Mesh(g.geo, front); m.position.set(BX + g.x, -yc0 - (by0 + by1) / 2 + (by0 + by1) / 2, 0); m.castShadow = true; m.receiveShadow = true; slice.add(m);
      const mc = new THREE.Mesh(g.geo, cut); mc.position.copy(m.position); slice.add(mc);
    }
    // 动词：平躺在这一片的顶上（正面朝上，字头朝后），整行翻 90° 后正面朝前
    const vl = vls[i], V = new THREE.Group(); P.add(V);
    const vy = (vl.bb.min.y + vl.bb.max.y) / 2, vx0 = vl.bb.min.x;
    const vm = glyphMat({ emissiveIntensity: 0, transparent: true });
    for (const g of vl.glyphs) {
      paint(g.geo, (x, y) => ramp(0.06 + 0.56 * (x + g.x - vx0) / Math.max(1, vmaxW) + 0.34 * i / Math.max(1, NV - 1)));
      const m = new THREE.Mesh(g.geo, vm); m.position.set(XL + g.x - vx0, -vy, 0); m.castShadow = true; m.receiveShadow = true; V.add(m);
    }
    // 翻转半径取小：翻的途中动词不会甩到上一行里
    V.position.set(0, RH * 0.2 + DV / 2, 0); V.rotation.x = -Math.PI / 2;
    const vw = vl.bb.max.x - vl.bb.min.x;
    // 被讲时背后的一团柔光（贴在行的后面，跟着行走）
    const gl = glowPlane(tex, vw + 2.6, RH * 2.1); root.add(gl);
    // 右侧一根细线 + 一行小字
    const note = notes[i] ? h('div', 'note tx-note', esc(notes[i])) : null; if (note) n.append(note);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }), dot = svgEl('circle', { r: 3.5, fill: '#eafff6' });
    svg.append(ln, dot);
    return { P, lp, wp, slice, V, vm, front, cut, gl, note, ln, dot, vw, vx0 };
  });

  // ── 大字切缝：每两片之间一道亮缝，从左往右划开
  const seams = [];
  // 亮缝两头渐隐（不是匀色白线）
  const fcv = D.createElement('canvas'); fcv.width = 256; fcv.height = 4; { const c = fcv.getContext('2d'), g = c.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, '#000'); g.addColorStop(0.18, '#888'); g.addColorStop(0.5, '#fff'); g.addColorStop(0.82, '#888'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 256, 4); }
  const fadeTex = new THREE.CanvasTexture(fcv);
  for (let i = 1; i < NV; i++) {
    const y = by1 - i * RH - (by0 + by1) / 2 + (by0 + by1) / 2;
    const sw = (bxb - bxa) + 0.9, geo = new THREE.BoxGeometry(sw, 0.022, 0.02); geo.translate(sw / 2, 0, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe9fff6, alphaMap: fadeTex, transparent: true, opacity: 0, toneMapped: false, depthWrite: false })); m.position.set(BX + bxa - 0.45, y, DB / 2 + 0.06); root.add(m);
    const g = glowPlane(tex, sw * 1.05, 0.7); g.position.set(BX + (bxa + bxb) / 2, y, DB / 2 + 0.04); root.add(g);
    seams.push({ m, g, y });
  }
  // 背后一大团柔光（主体背光）
  const back = glowPlane(tex, 13, 9); back.position.set(-0.4, 0, -2.2); root.add(back);

  // ── 光：暖白主光带柔和阴影 + 冷色轮廓光 + 弱环境光；一盏扫光点光；被讲的行前面一盏同色点光
  r.toneMappingExposure = 1.04; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.28));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.7); key.position.set(-6, 9, 8); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.3); rim.position.set(7, 3, -6); scene.add(rim);
  const sweep = new THREE.PointLight(0xe6fff6, 0, 7, 2); root.add(sweep);
  const act = new THREE.PointLight(0xbfe9e0, 0, 5, 2); root.add(act);
  const floorY = -(NV * RH + (NV - 1) * GAP) / 2 - 0.55;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.22 })); ground.rotation.x = -Math.PI / 2; ground.position.y = floorY; ground.receiveShadow = true; root.add(ground);

  const cam = new THREE.PerspectiveCamera(24, e.w / e.h, 0.5, 200);
  const dur = Math.max(60, (e.f1 ?? 210) - (e.f0 ?? 0)), q = clamp(dur / 210, 0.72, 1);
  // 点亮顺序：从上往下逐个；focus 不是最后一个时，最后再回到它
  const focus = Number.isInteger(e.focus) ? clamp(e.focus, 0, NV - 1) : NV - 1;
  const seq = [...Array(NV).keys()]; if (focus !== NV - 1) seq.push(focus);
  const LS = Math.round(96 * q), slot = (dur - LS - 10) / seq.length;
  return { n, st: { noCenter: true, r, scene, cam, root, rows, seams, back, sweep, act, NV, RH, GAP, DB, XL, BX, bxa, bxb, q, seq, LS, slot, dur, v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, rows, seams, back, sweep, act, NV, RH, GAP, DB, XL, BX, bxa, bxb, q, seq, LS, slot, v } = st;
  const W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 5));
  // 时间轴（相对帧，按时长整体缩放 q）
  const T = { seam0: 20 * q, sep0: 38 * q, sep1: 64 * q, flip0: 50 * q, flipStep: 8 * q, flipLen: 24 * q, al0: 80 * q, al1: 104 * q };
  // 1) 拆开：行距从 0 拉到 GAP，左右错位；翻完后滑回左对齐
  const sp = springAt((l - T.sep0) / 30 / q, 9, 0.62), al = easeIO((l - T.al0) / (T.al1 - T.al0));
  const gap = GAP * sp, pitch = RH + gap;
  // 点亮状态：当前第几个、每行的“亮度”
  const k = l < LS ? -1 : Math.min(seq.length - 1, Math.floor((l - LS) / slot));
  const lit = rows.map(() => 0), done = rows.map(() => 0);
  seq.forEach((ri, s) => {
    const a0 = LS + s * slot, a1 = a0 + slot, last = s === seq.length - 1;
    const up = easeIO((l - a0) / 8), dn = last ? 0 : easeIO((l - a1 + 2) / 9);
    lit[ri] = Math.max(lit[ri], up * (1 - dn));
    if (l >= a1 - 2 && !last) done[ri] = 1;
  });
  rows.forEach((R, i) => {
    const fl0 = T.flip0 + i * T.flipStep, fp = springAt((l - fl0) / 30 / q * 1.15, 10, 0.58), a = lit[i];
    const alt = (i % 2 ? 1 : -1) * 0.5 * clamp(sp, 0, 1.2) * (1 - al);
    const yc = ((NV - 1) / 2 - i) * pitch;
    R.P.position.set(alt + 0.22 * a, yc, 0.42 * a);
    R.P.rotation.x = (Math.PI / 2) * fp;
    R.P.scale.setScalar(1 + 0.05 * a);
    // 翻到一半前大字片可见、之后动词可见
    R.slice.visible = fp < 0.9; R.V.visible = fp > 0.04;
    // 翻的过程中大字片压暗、淡出，动词淡入：中间态只看到一层在转，不出现一堆亮侧面
    const so = 1 - easeIO((fp - 0.15) / 0.6); R.front.opacity = so; R.cut.opacity = so; R.front.color.setScalar(1 - 0.55 * clamp(fp / 0.6)); R.vm.opacity = easeIO((fp - 0.25) / 0.55);
    // 切面亮光：拆开那一刻最亮，之后冷下来
    const heat = clamp(sp * 1.4) * (1 - 0.55 * clamp((l - T.sep1) / 30));
    R.cut.color.setRGB(0.07 + 0.3 * heat, 0.16 + 0.42 * heat, 0.18 + 0.38 * heat);
    // 动词亮度：没讲到 0.42、讲过 0.62、正在讲 1
    const base = done[i] ? 0.62 : 0.62 - 0.2 * clamp((l - LS + 4) / 10);
    const kk = base + (1 - base) * a;
    R.vm.color.setScalar(kk); R.vm.emissiveIntensity = 0.32 * a; R.vm.sheen = 0.2 + 0.5 * a;
    R.gl.position.set(XL + R.vw / 2 + 0.22 * a + alt, yc, -0.55); R.gl.material.opacity = 0.9 * a;
  });
  // 2) 切缝：从左往右划开，拆开时淡掉
  seams.forEach((S, j) => {
    const p = easeIO((l - T.seam0 - j * 4 * q) / (14 * q)), fade = 1 - clamp((l - T.sep0 - 6) / 10);
    S.m.scale.x = Math.max(1e-4, p); S.m.material.opacity = (p > 0 ? 1 : 0) * fade;
    S.g.material.opacity = 0.75 * Math.sin(Math.PI * clamp(p)) * fade + 0.25 * p * fade;
    S.m.position.y = S.g.position.y = ((NV - 1) / 2 - j - 0.5) * pitch;
  });
  // 3) 开头扫光、背光、被讲行的点光
  const sw = clamp((l - 2) / 34);
  sweep.position.set(BX + bxa - 1 + (bxb - bxa + 2) * easeIO(sw), 0.6, DB / 2 + 1.6); sweep.intensity = 9 * Math.sin(Math.PI * sw);
  back.material.opacity = 0.32 + 0.12 * clamp(l / 20);
  if (k >= 0) { const ri = seq[k], yc = ((NV - 1) / 2 - ri) * pitch; act.position.set(XL + rows[ri].vw * 0.5, yc + 0.2, 1.8); act.intensity = 6 * lit[ri]; } else act.intensity = 0;
  // 4) 相机：轻微俯视、从右前方慢慢转正并略推近
  const yaw = -0.2 + 0.12 * easeIO(l / st.dur), pitchA = 0.11 - 0.03 * easeIO(l / st.dur), dist = 19.5 - 3.2 * easeIO((l - T.al0 + 10) / (T.al1 - T.al0 + 20)) - 0.8 * easeIO(l / st.dur);
  const tx = -0.35 - 0.25 * al;
  v.set(tx, 0, 0);
  cam.position.set(tx + Math.sin(yaw) * Math.cos(pitchA) * dist, Math.sin(pitchA) * dist, Math.cos(yaw) * Math.cos(pitchA) * dist);
  cam.lookAt(v); cam.updateMatrixWorld();
  // 裁切面跟着各自的行走（局部平面 → 世界）
  scene.updateMatrixWorld(true);
  for (const R of rows) for (let j = 0; j < 2; j++) R.wp[j].copy(R.lp[j]).applyMatrix4(R.P.matrixWorld);
  r.render(scene, cam);
  // 5) 细线 + 一行小字：从动词右端往右引出
  rows.forEach((R, i) => {
    const a = lit[i], on = a > 0.01 && R.note;
    R.ln.setAttribute('opacity', on ? a.toFixed(4) : '0'); R.dot.setAttribute('opacity', on ? a.toFixed(4) : '0');
    if (R.note) R.note.style.display = on ? '' : 'none';
    if (!on) return;
    const p = new THREE.Vector3(XL + R.vw + 0.18, 0, DV_HALF).applyMatrix4(R.V.matrixWorld);   // 动词右端（V 局部：x 向右，z 朝外）
    const s = p.project(cam), sx = (s.x + 1) / 2 * W, sy = (1 - s.y) / 2 * H, L = 70 * ease(a);
    for (const [kk, vv] of Object.entries({ x1: sx, y1: sy, x2: sx + L, y2: sy })) R.ln.setAttribute(kk, vv.toFixed(2));
    R.dot.setAttribute('cx', sx.toFixed(2)); R.dot.setAttribute('cy', sy.toFixed(2));
    Object.assign(R.note.style, { left: (sx + L + 16).toFixed(2) + 'px', top: sy.toFixed(2) + 'px', opacity: a.toFixed(4) });
  });
}
const DV_HALF = 0.13;
