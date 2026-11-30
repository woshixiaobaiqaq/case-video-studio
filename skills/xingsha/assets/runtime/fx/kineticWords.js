// kineticWords：关键词逐组换色（讲一串口号式卖点 / 情绪重词，逐个强调）。
// 动作参考 动效模板库 模板 motion-cfd6f6b6 / motion-2fd3fc6b（文字主视觉：短词按语义重音放大、挤入、接续）；代码自写，不用其配色、字形和英文。
// 和 title3d 的区别：title3d 是一句金句站在底座高台上定格；这里是 3–5 个词“接力”——
//   新词从右侧被压扁挤进来、弹开站到前排正中（最亮），上一个词被它推着退到左后方、变小变暗，再上一个继续往深处退、沉进雾里。
//   重音大的词（stress）站得更大、落地时多弹一下。
// 画面：透明底。词是实体挤出的宋体字（倒角 + 清漆），顶点色沿字宽走雾蓝→薄荷；脚下一块暗色玻璃地面，接住倒影和柔和落影；
//   当前词背后一团同色柔光、脚下一圈光池，落定后一束点光从左到右扫过字面（倒角上走一道高光）。退下去的词同色压暗一档，不发光。
// 参数：x, y, w, h；words（3–5 个短词，每个 2–4 个字最合适）；
//   stress（可选，和 words 等长的重音系数，默认全 1；1.15–1.3 = 重音词更大、弹得更明显）；
//   at（第一个词开始进场的相对帧，默认 0；第 5 帧起出字）；gap（每个词占的帧数，默认按时长自动 = (时长 − 48) / 词数，最少 26）。
// 帧号：全部相对 f0；建议时长 150–240 帧（4 个词约 200 帧）。全部状态只由帧号决定，可正反 seek。
import { THREE, clamp, ease, h, stage } from '../three3d.js';

const SERIF = "'Songti SC','Songti TC',serif";
const springAt = (t, w = 13, z = 0.48) => { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); };
const easeIO = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'kineticWords') await document.fonts.load(`900 200px ${SERIF}`, (e.words || []).join('')).catch(() => {});
}

// 汉字 → 轮廓（canvas 画字 → 等值线追踪 → 外轮廓 + 孔）
const GCACHE = new Map();
function glyphShapes(ch, size) {
  const key = ch + '|' + size; if (GCACHE.has(key)) return GCACHE.get(key);
  const N = 420, F = 320, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `900 ${F}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(ch, N / 2, N / 2 + F * 0.36);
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
  const loops = [];
  for (let i = 0; i < segs.length; i++) {
    if (segs[i][2]) continue; segs[i][2] = true;
    const pts = [segs[i][0].p]; let cur = segs[i][1]; const k0 = segs[i][0].k; let guard = 0;
    while (cur.k !== k0 && guard++ < 1e6) { pts.push(cur.p); const nx = byKey.get(cur.k).find(j => !segs[j][2]); if (nx === undefined) break; segs[nx][2] = true; cur = segs[nx][0].k === cur.k ? segs[nx][1] : segs[nx][0]; }
    if (pts.length < 10) continue;
    const out = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) { const A = out[out.length - 1], Bp = pts[k + 1], P = pts[k]; const dx = Bp[0] - A[0], dy = Bp[1] - A[1], l = Math.hypot(dx, dy) || 1; if (Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / l > 0.16 || l > 12) out.push(P); }
    out.push(pts[pts.length - 1]); loops.push(out);
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s / 2); };
  const inside = (pt, p) => { let cc = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > pt[1]) !== (p[j][1] > pt[1]) && pt[0] < (p[j][0] - p[i][0]) * (pt[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) cc = !cc; return cc; };
  const info = loops.map(p => ({ p, ar: area(p) }));
  for (const L of info) { L.par = info.filter(o => o !== L && o.ar > L.ar && inside(L.p[0], o.p)); L.depth = L.par.length; }
  let ymax = -1e9; for (const L of info) for (const q of L.p) ymax = Math.max(ymax, q[1]);
  const k = size / F, V = q => new THREE.Vector2((q[0] - N / 2) * k, (ymax - q[1]) * k);
  const shapes = [];
  for (const L of info) if (L.depth % 2 === 0) { const s = new THREE.Shape(L.p.map(V)); s._src = L; shapes.push(s); }
  for (const L of info) if (L.depth % 2 === 1) { const par = L.par.reduce((m, o) => o.ar < m.ar ? o : m); const s = shapes.find(s => s._src === par); if (s) s.holes.push(new THREE.Path(L.p.map(V))); }
  GCACHE.set(key, shapes); return shapes;
}

// 规范色阶中等明度版（靠光打亮，防 ACES 冲白）：雾蓝 → 薄荷
const STOPS = [0x6a98cc, 0x78b4e6, 0x72c4cc, 0x82d0b6, 0xa6dcb8].map(c => new THREE.Color(c));
const ramp = t => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i); };
function radTex(stops) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) g.addColorStop(o, col); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 叠加光：只加颜色、不改画布 alpha（否则暗处会把背景点阵盖成黑块）
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const addPlane = (w, hh, tex, op = 0) => new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex, opacity: op, toneMapped: false, fog: false, ...ADD }));

// 词退场的槽位：0 = 前排正中（当前词），1 = 左后，2 = 更深，3 = 沉进雾里
const SLOTS = [
  { x: -0.8, z: 0, s: 1.2, dim: 1, op: 1, yaw: 0.12 },
  { x: -10, z: -6.5, s: 0.9, dim: 0.36, op: 1, yaw: 0.22 },
  { x: -16.5, z: -15, s: 0.84, dim: 0.3, op: 0.85, yaw: 0.32 },
  { x: -21, z: -25, s: 0.8, dim: 0.22, op: 0, yaw: 0.4 },
];
const slotAt = k => { k = Math.min(3, Math.max(0, k)); const i = Math.min(2, Math.floor(k)), t = k - i, A = SLOTS[i], B = SLOTS[i + 1]; const o = {}; for (const q in A) o[q] = A[q] + (B[q] - A[q]) * t; return o; };

const CH = 1.55, ADV = 1.72;
const GC1 = new THREE.Color(0xd4ead0);   // 背光随组换色：第一组雾蓝 → 最后一组薄荷   // 字高、字距（世界单位）

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.fog = new THREE.Fog(0x05080c, 20, 50);
  const words = (e.words || []).slice(0, 5).map(String), stress = words.map((_, i) => (e.stress && e.stress[i]) || 1);
  const root = new THREE.Group(); scene.add(root);
  const W = words.map((txt, wi) => {
    const chars = [...txt], wd = chars.length * ADV, mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.3, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.25, sheen: 0.5, sheenColor: new THREE.Color(0xd4ead0), emissive: 0x7fc4c0, emissiveIntensity: 0, envMapIntensity: 0.6, transparent: true });
    const mm = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, ...ADD });   // 倒影：叠加混合，顶点色越离地越暗（暗处等于透明，不会出黑块）
    const g = new THREE.Group(), mg = new THREE.Group(); root.add(g, mg);
    const gl = chars.map((ch, ci) => {
      const geo = new THREE.ExtrudeGeometry(glyphShapes(ch, CH), { depth: 0.46, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelSegments: 3, curveSegments: 1 });
      geo.translate(0, 0, -0.23);
      const x0 = (ci + 0.5) * ADV - wd / 2, p = geo.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const cc = ramp((p.getX(i) + x0 + wd / 2) / wd * 0.55 + (wi / Math.max(1, words.length - 1)) * 0.45).lerp(new THREE.Color(0xe8f6f2), clamp(p.getY(i) / CH) * 0.22); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m);
      const mgeo = geo.clone(), mc = new Float32Array(col.length);
      for (let i = 0; i < p.count; i++) { const fd = Math.pow(clamp(1 - p.getY(i) / (CH * 0.8)), 2.2) * 0.62; mc[i * 3] = col[i * 3] * fd; mc[i * 3 + 1] = col[i * 3 + 1] * fd; mc[i * 3 + 2] = col[i * 3 + 2] * fd; }
      mgeo.setAttribute('color', new THREE.BufferAttribute(mc, 3));
      const mr = new THREE.Mesh(mgeo, mm); mr.renderOrder = -1; mg.add(mr);
      return { m, mr, x0 };
    });
    return { txt, g, mg, gl, mat, mm, wd, st: stress[wi], fit: Math.min(1, 7.6 / (wd * SLOTS[0].s * stress[wi])) };
  });
  // 地面：暗色玻璃（中心实、边缘淡出），下面是倒影；上面一层接落影
  const fadeTex = radTex([[0, 'rgb(255,255,255)'], [0.3, 'rgb(205,205,205)'], [0.66, 'rgb(0,0,0)'], [1, 'rgb(0,0,0)']]);   // alphaMap 读灰度
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 48), new THREE.MeshLambertMaterial({ color: 0x070b10, transparent: true, opacity: 0.58, alphaMap: fadeTex, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(-7, 0, -7); floor.renderOrder = 1; root.add(floor);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(64, 48), new THREE.ShadowMaterial({ opacity: 0.5, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(-7, 0.003, -7); shadow.receiveShadow = true; shadow.renderOrder = 2; root.add(shadow);
  for (const w of W) { w.mg.renderOrder = 0; w.g.renderOrder = 3; }
  // 当前词的背光和光池
  const glowT = radTex([[0, 'rgba(200,230,236,.7)'], [0.38, 'rgba(160,200,225,.2)'], [1, 'rgba(150,181,216,0)']]);
  const back = addPlane(1, 1, glowT); back.renderOrder = 0; root.add(back);
  const pool = addPlane(1, 1, radTex([[0, 'rgba(183,225,209,.5)'], [0.5, 'rgba(150,200,215,.12)'], [1, 'rgba(150,200,215,0)']])); pool.rotation.x = -Math.PI / 2; pool.renderOrder = 2; root.add(pool);
  // 灯
  scene.add(new THREE.AmbientLight(0xffffff, 0.22));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6); key.position.set(-5, 10, 9); key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -22, right: 14, top: 16, bottom: -20, near: 1, far: 50 }); key.shadow.radius = 8; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01;
  key.target.position.set(-6, 0, -6); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.6); rim.position.set(7, 4, -9); scene.add(rim);
  const sweep = new THREE.PointLight(0xe6fff6, 0, 7, 1.6); scene.add(sweep);
  const fill = new THREE.PointLight(0xa9d8de, 0, 9, 2); scene.add(fill);
  const cam = new THREE.PerspectiveCamera(30, e.w / e.h, 0.5, 120);
  const dur = Math.max(60, (e.f1 ?? 200) - (e.f0 ?? 0)), at = e.at ?? 0;
  const gap = e.gap ?? Math.max(26, Math.round((dur - 48 - at) / Math.max(1, words.length)));
  const T = words.map((_, i) => at + i * gap);
  return { n, st: { noCenter: true, r, scene, cam, W, T, back, pool, sweep, fill, dur } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, W, T, back, pool, sweep, fill, dur } = st;
  let cur = -1;
  W.forEach((w, i) => {
    // 槽位：后面每来一个词，这个词往后退一格（被推的动作和新词进场重叠）
    let k = 0; for (let j = i + 1; j < W.length; j++) k += easeIO((l - T[j] + 4) / 16);
    const S = slotAt(k), lt = l - T[i];
    if (lt >= 4) cur = i;
    // 重音：当前词按 stress 放大，退下去之后回到统一大小
    const lit0 = clamp(1 - k), sz = S.s * (1 + (w.st - 1) * lit0) * (1 + (w.fit - 1) * lit0);
    const pop = lt > 0 ? Math.sin(clamp((lt - 15) / 16) * Math.PI) * 0.06 * (0.6 + (w.st - 1) * 3) * clamp(1 - k) : 0;
    const yaw = S.yaw;
    for (const [G, sy] of [[w.g, 1], [w.mg, -1]]) { G.position.set(S.x, 0, S.z); G.rotation.set(0, yaw, 0); G.scale.set(sz * (1 + pop), sz * (1 + pop) * sy, sz * (1 + pop)); }
    let vis = 0;
    w.gl.forEach((g, ci) => {
      // 进场：每个字从右侧被压扁挤进来，弹簧弹开落位
      const tg = (lt - 5 - ci * 3) / 30, p = springAt(tg, 15, 0.42), v = clamp(tg * 30 / 4), pp = Math.min(p, 1);
      const sx = Math.max(0.05, 0.22 + 0.78 * Math.min(p, 1.04));
      for (const m of [g.m, g.mr]) { m.position.set(g.x0 + (1 - pp) * (2.6 + ci * 0.35), 0, (1 - pp) * 0.8); m.scale.set(sx * Math.max(1e-3, v), Math.max(1e-3, v) * (0.7 + 0.3 * Math.min(1.1, p)), 1); m.rotation.set(0, (1 - pp) * -0.7, 0); m.visible = v > 0; }
      vis = Math.max(vis, v);
    });
    const lit = clamp(1 - k);   // 1 = 当前词
    const c = S.dim; w.mat.color.setRGB(c, c, c * 1.02);
    w.mat.emissiveIntensity = 0.22 * lit + 0.25 * lit * Math.exp(-Math.max(0, lt - 16) / 14) * (lt > 10 ? 1 : 0);
    w.mat.opacity = S.op; const mk = c * S.op * (0.22 + 0.16 * lit); w.mm.color.setRGB(mk, mk, mk);
    w.g.visible = w.mg.visible = vis > 0 && S.op > 0.01;
  });
  // 当前词的背光、光池、点光
  if (cur >= 0) {
    const w = W[cur], lt = l - T[cur], q = ease((lt - 8) / 14), S = SLOTS[0], ww = w.wd * w.st * w.fit * S.s, hh = CH * w.st * w.fit * S.s;
    back.position.set(S.x, hh * 0.5, S.z - 1.4); back.rotation.set(-0.35, S.yaw, 0); back.scale.set(ww * 1.5, hh * 3, 1); back.material.opacity = 1 * q; const gt = cur / Math.max(1, W.length - 1); back.material.color.set(0xa9cdef).lerp(GC1, gt); pool.material.color.set(0xa9cdef).lerp(GC1, gt);
    pool.position.set(S.x, 0.01, S.z + 0.3); pool.scale.set(ww * 1.3, 3.6, 1); pool.material.opacity = 0.7 * q;
    fill.position.set(S.x, hh * 1.6, S.z + 2.2); fill.intensity = 5 * q;
    // 落定后一束点光从左扫到右（在倒角上走一道高光）
    const sp = clamp((lt - 20) / 22);
    const half = ww / 2 + 0.6, c0 = Math.cos(S.yaw), s0 = Math.sin(S.yaw);
    const lx = -half + 2 * half * easeIO(sp);
    sweep.position.set(S.x + lx * c0, hh * 0.75, S.z - lx * s0 + 1.0); sweep.intensity = 18 * Math.sin(sp * Math.PI);
  } else { back.material.opacity = 0; pool.material.opacity = 0; fill.intensity = 0; sweep.intensity = 0; }
  // 镜头：从右前方看向左后方的“词列”，全程缓慢推近、微微横移
  const m = ease(l / dur);
  cam.aspect = e.w / e.h; cam.position.set(1.2 - 0.6 * m, 7.2 - 0.5 * m, 14.6 - 1.2 * m); cam.lookAt(-4 + 0.2 * m, 0.4, -5); cam.updateProjectionMatrix();
  r.render(scene, cam);
}
