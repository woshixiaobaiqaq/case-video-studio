// megaNumber：超大数字（讲融资金额、总收入、用户规模这类“一个大数字就是重点”）。
// 动作参考 动效模板库 模板 motion-7b279560（融资金额从超画幅缩成完整公告）、motion-a4339fcf（规模数字快速增长）；代码自写。
// 和 title3d / pinWall / milestone 的区别：title3d 是台阶上的标题字、正交镜头；milestone 是曲线 + 节点 + 平面大数；
//   这里是“巨物级尺度”：数字本身是一排厚重的实体碑，立在一片会反光的暗地面上，背后一团逆光，空气里有浮尘。
//   第 0 帧镜头贴在最右几位上（字比画幅还高，溢出画面），数字一边飞快计数一边被镜头拉远，拉到看清全貌时计数正好停在目标值；
//   最后几位像机械计数器一样一格格翻过去，停住后一道光从左扫到右，上方淡入一行中文说明。
// 画面：透明底。数字每一位颜色沿左右走雾蓝 → 薄荷，上亮下暗；前缀 / 后缀（如 "$"、"万"）小一号、暗一档。
//   地面只有柔和接触阴影 + 向下渐隐的倒影 + 脚下一圈淡光；背光是同色柔光，没有边框、底板、刻度。
// 参数：x, y, w, h；value（最终数值，结尾帧精确等于它；小数位数按写法保留）；
//       prefix（可选，数字前的小一号实体字，如 "$"）；suffix（可选，数字后的实体字，如 "万"、"亿"）；
//       label（可选，一行中文说明，停住后出现在数字上方，如 "上线第一年总收入"）；
//       sep（是否加千分位，默认 value ≥ 10000 时加）；count（计数帧数，默认 112）；pull（镜头拉远帧数，默认 132）；
//       seed（浮尘种子，默认 9）。
// 帧号：全部相对 f0。建议元素时长 180–240 帧。
import { THREE, clamp, ease, esc, h, stage, toScreen, TEXT } from '../three3d.js';

const D = document;
if (!D.getElementById('fx-megaNumber-css')) D.head.append(Object.assign(h('style', '', `
.mgn .lab{position:absolute;line-height:1.1;white-space:nowrap}
`), { id: 'fx-megaNumber-css' }));

const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const easeIO = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const lerp = (a, b, t) => a + (b - a) * t;
// 规范色阶的中等明度版（防 ACES 冲白），左 → 右
const RAMP = [0x6f9bd0, 0x7fb3e2, 0x7fc0c8, 0x86c6b4, 0xa6d6a8].map(c => new THREE.Color(c));
const rampCol = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'megaNumber') await D.fonts.load(`900 200px ${TEXT.serif}`, '0123456789,.' + (e.prefix || '') + (e.suffix || '') + (e.label || '')).catch(() => {});
}

// 字 → 轮廓（canvas 画字 + 等值线追踪），基线在 y=0
const F = 460, N = 600, BASE = N / 2 + F * 0.36;
function glyphShapes(ch, size) {
  const cv = D.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `900 ${F}px ${TEXT.serif}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(ch, N / 2, BASE);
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
    const pts = [segs[i][0].p]; let cur = segs[i][1]; const startK = segs[i][0].k; let guard = 0;
    while (cur.k !== startK && guard++ < 1e6) {
      pts.push(cur.p); const nx = byKey.get(cur.k).find(j => !segs[j][2]); if (nx === undefined) break;
      segs[nx][2] = true; cur = segs[nx][0].k === cur.k ? segs[nx][1] : segs[nx][0];
    }
    if (pts.length < 10) continue;
    const out = [pts[0]], eps = 0.16;
    for (let k = 1; k < pts.length - 1; k++) { const A = out[out.length - 1], Bp = pts[k + 1], P = pts[k]; const dx = Bp[0] - A[0], dy = Bp[1] - A[1], l = Math.hypot(dx, dy) || 1; if (Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / l > eps || l > 12) out.push(P); }
    out.push(pts[pts.length - 1]); loops.push(out);
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s / 2); };
  const inside = (pt, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > pt[1]) !== (p[j][1] > pt[1]) && pt[0] < (p[j][0] - p[i][0]) * (pt[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const info = loops.map(p => ({ p, ar: area(p) }));
  for (const L of info) { L.par = info.filter(o => o !== L && o.ar > L.ar && inside(L.p[0], o.p)); L.depth = L.par.length; }
  const k = size / F, V = q => new THREE.Vector2((q[0] - N / 2) * k, (BASE - q[1]) * k);
  const shapes = [];
  for (const L of info) if (L.depth % 2 === 0) { const s = new THREE.Shape(L.p.map(V)); s._src = L; shapes.push(s); }
  for (const L of info) if (L.depth % 2 === 1) { const par = L.par.reduce((m, o) => o.ar < m.ar ? o : m); const s = shapes.find(s => s._src === par); if (s) s.holes.push(new THREE.Path(L.p.map(V))); }
  return shapes;
}

// 侧面法线平滑：同一位置、夹角 < 40° 的法线取平均（等值线轮廓点多，不平滑时侧面会出现一条条竖向色带）
function smoothSides(g) {
  const p = g.attributes.position, nm = g.attributes.normal, map = new Map(), key = i => Math.round(p.getX(i) * 1e4) + '_' + Math.round(p.getY(i) * 1e4) + '_' + Math.round(p.getZ(i) * 1e4);
  for (let i = 0; i < p.count; i++) { const k = key(i); let l = map.get(k); if (!l) map.set(k, l = []); l.push(i); }
  const out = new Float32Array(nm.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), acc = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(nm, i); acc.set(0, 0, 0);
    for (const j of map.get(key(i))) { b.fromBufferAttribute(nm, j); if (a.dot(b) > 0.766) acc.add(b); }
    acc.normalize(); out[i * 3] = acc.x; out[i * 3 + 1] = acc.y; out[i * 3 + 2] = acc.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}
function softTex(stops) {
  const cv = D.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), gr = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col); c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 倒影材质：按世界坐标 y 往下渐隐
function reflMat(col, fade) {
  const m = new THREE.MeshBasicMaterial({ color: col, vertexColors: true, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFade = { value: fade };
    sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'varying float vWY;\nuniform float uFade;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= pow(smoothstep(-uFade, 0.0, vWY), 1.6);');
  };
  return m;
}

export function build(e) {
  const n = h('div', 'el x3 mgn'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, asp = W / H;
  // 元素框四边软收（特写时字会顶到框边，不留硬切线）
  const mk_ = 'linear-gradient(to bottom,transparent 0,#000 3%,#000 91%,transparent 100%),linear-gradient(to right,transparent 0,#000 2%,#000 98%,transparent 100%)';
  Object.assign(r.domElement.style, { maskImage: mk_, webkitMaskImage: mk_, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });
  // ── 数值与字串
  const vs = String(e.value ?? 0), dec = vs.includes('.') ? vs.split('.')[1].length : 0, val = Number(e.value) || 0;
  const UT = Math.round(val * Math.pow(10, dec)), sep = e.sep ?? (val >= 10000);
  let intS = String(Math.floor(UT / Math.pow(10, dec)));
  if (sep) intS = intS.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decS = dec ? '.' + String(UT % Math.pow(10, dec)).padStart(dec, '0') : '';
  const body = intS + decS, pre = e.prefix || '', suf = e.suffix || '';
  // ── 字宽（canvas 量）
  const SZ = 4, kq = SZ / F, mc = D.createElement('canvas').getContext('2d'); mc.font = `900 ${F}px ${TEXT.serif}`;
  const adv = ch => mc.measureText(ch).width * kq;
  const DIG = Math.max(...'0123456789'.split('').map(adv)) * 0.94;
  const geoCache = new Map(), DEPTH = 1.05;
  let HD = 0;   // 数字高度
  const geoOf = (ch, sc) => {
    const key = ch + '@' + sc; if (geoCache.has(key)) return geoCache.get(key);
    const g = new THREE.ExtrudeGeometry(glyphShapes(ch, SZ * sc), { depth: DEPTH * (sc < 1 ? 0.8 : 1), bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.04, bevelSegments: 3, curveSegments: 1 });
    g.computeBoundingBox(); const bb = g.boundingBox;
    if (bb.min.y < 0) g.translate(0, -bb.min.y, 0);      // 逗号、汉字的下伸部分抬到地面上
    g.translate(0, 0, -DEPTH / 2); g.computeBoundingBox(); smoothSides(g);
    const p = g.attributes.position, c = new Float32Array(p.count * 3), top = g.boundingBox.max.y || 1;
    for (let i = 0; i < p.count; i++) { const t = clamp(p.getY(i) / top), v = 0.5 + 0.5 * Math.pow(t, 0.8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v; }   // 上亮下暗
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    geoCache.set(key, g); return g;
  };
  for (const d of '0123456789') HD = Math.max(HD, geoOf(d, 1).boundingBox.max.y);
  // ── 排位：每个字一个槽
  const slots = []; let x = 0;
  const PS = 0.7, SS = 0.6;
  if (pre) { for (const ch of pre) { const a = adv(ch) * PS; slots.push({ kind: 'fix', ch, sc: PS, x: x + a / 2 }); x += a; } x += 0.12; }
  let place = body.replace(/[^\d]/g, '').length - 1 - 0;   // 最左一位的位次（以最小单位计）
  for (const ch of body) {
    if (/\d/.test(ch)) { slots.push({ kind: 'd', j: place, x: x + DIG / 2 }); place--; x += DIG; }
    else { const a = adv(ch) * 0.9; slots.push({ kind: ch === ',' ? 'sep' : 'dot', ch, sc: 1, x: x + a / 2 }); x += a; }
  }
  if (suf) { x += 0.22; for (const ch of suf) { const a = adv(ch) * SS; slots.push({ kind: 'fix', ch, sc: SS, x: x + a / 2 }); x += a; } }
  const WN = x; for (const s of slots) s.x -= WN / 2;
  // ── 材质：每槽一份（颜色沿左右渐变），共用几何
  const root = new THREE.Group(), mir = new THREE.Group(); mir.scale.y = -1; scene.add(root, mir);
  const ENV = 0.5;
  slots.forEach((s, i) => {
    const t = (s.x + WN / 2) / WN, col = rampCol(t), fix = s.kind === 'fix';
    if (fix) col.multiplyScalar(0.78);
    // 正面（字面）亮、侧面（厚度）压暗一档并带一点金属感：倒角和侧面在轮廓光下有明暗变化，不是匀色描边
    const cap = new THREE.MeshPhysicalMaterial({ color: col, vertexColors: true, roughness: 0.3, metalness: 0.04, clearcoat: 1, clearcoatRoughness: 0.22, sheen: 0.5, sheenColor: new THREE.Color(0xd4ead0), envMapIntensity: ENV, emissive: col.clone().multiplyScalar(0.5), emissiveIntensity: 0.12, transparent: true });
    const side = new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color(t < 0.5 ? 0x1c3a5c : 0x1b4a44), 0.5), vertexColors: true, roughness: 0.4, metalness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.3, envMapIntensity: ENV * 1.2, transparent: true });
    s.mat = [cap, side];
    s.rmat = reflMat(col.clone().multiplyScalar(0.9), HD * 0.6);
    const ch0 = s.kind === 'd' ? '0' : s.ch, g0 = geoOf(ch0, s.sc || 1), hy = (s.sc || 1) * HD / 2;
    const mk = (parent, mat) => { const pv = new THREE.Group(); pv.position.set(s.x, hy, 0); const m = new THREE.Mesh(g0, mat); m.position.y = -hy; pv.add(m); parent.add(pv); return { pv, m }; };
    const A = mk(root, s.mat), B = mk(mir, s.rmat); B.m.renderOrder = -3; A.m.castShadow = true; A.m.receiveShadow = true;   // 倒影先画，地面不写深度，免得被地面挡掉
    Object.assign(s, { pv: A.pv, m: A.m, rpv: B.pv, rm: B.m, hy });
  });
  // ── 地面：接触阴影 + 脚下淡光
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WN * 6, 60), new THREE.ShadowMaterial({ opacity: 0.42, depthWrite: false })); ground.renderOrder = -1; ground.rotation.x = -Math.PI / 2; ground.position.y = 0.001; ground.receiveShadow = true; scene.add(ground);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(WN * 1.5, HD * 2.2), new THREE.MeshBasicMaterial({ map: softTex([[0, 'rgba(169,216,222,.34)'], [0.4, 'rgba(150,181,216,.10)'], [1, 'rgba(150,181,216,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  pool.renderOrder = -2; pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.004, 0.2); scene.add(pool);
  // ── 背光：数字后面一团同色柔光（停住时加亮）
  const back = new THREE.Mesh(new THREE.PlaneGeometry(WN * 1.55, HD * 2.6), new THREE.MeshBasicMaterial({ map: softTex([[0, 'rgba(212,234,208,.55)'], [0.3, 'rgba(169,205,239,.22)'], [0.7, 'rgba(150,181,216,.05)'], [1, 'rgba(150,181,216,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.6 }));
  back.position.set(0, HD * 0.62, -DEPTH * 2.2); scene.add(back);
  // ── 浮尘：在数字周围一个大盒子里慢慢飘，镜头拉远时给出纵深
  const rnd = mulb(e.seed ?? 9), ND = 420, dp = new Float32Array(ND * 3), dseed = [];
  for (let i = 0; i < ND; i++) dseed.push([(rnd() - 0.5) * WN * 2.4, rnd() * HD * 2.6, -DEPTH * 3 + rnd() * (DEPTH * 3 + HD * 4), 0.3 + rnd() * 0.7, rnd() * 6.28]);
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dgeo, new THREE.PointsMaterial({ map: softTex([[0, 'rgba(242,251,247,1)'], [0.35, 'rgba(212,234,208,.5)'], [1, 'rgba(212,234,208,0)']]), size: 0.075, sizeAttenuation: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  scene.add(dust);
  // ── 光：暖白主光（柔和落影）+ 冷轮廓光（从后侧打亮倒角，边缘有明暗变化）+ 扫光点光
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.26));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.7); key.position.set(-WN * 0.35, HD * 3.2, HD * 2.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  const se = WN * 0.75 + 2; Object.assign(key.shadow.camera, { left: -se, right: se, top: se, bottom: -se, near: 0.5, far: HD * 12 + WN }); key.shadow.radius = 8; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.6); rim.position.set(WN * 0.6, HD * 1.4, -HD * 2.5); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xb7e1d1, 0.9); rim2.position.set(-WN * 0.6, HD * 0.8, -HD * 2); scene.add(rim2);
  const sweep = new THREE.PointLight(0xe6f7f1, 0, HD * 2.2, 1.6); scene.add(sweep);
  // ── 镜头：透视，结尾取景按包围盒算；开头贴在最右几位上
  const cam = new THREE.PerspectiveCamera(30, asp, 0.05, 400);
  const label = e.label ? h('div', 'lab tx-name', esc(e.label)) : null; if (label) n.append(label);
  const lastD = slots.filter(s => s.kind === 'd').slice(-2), fx0 = lastD.reduce((a, s) => a + s.x, 0) / lastD.length;
  const st = { noCenter: true, r, scene, cam, slots, root, mir, back, pool, dust, dgeo, dseed, sweep, key, label, WN, HD, DEPTH, UT, dec, geoOf, fx0, V: new THREE.Vector3() };
  // 结尾机位：偏航 -7°，低机位略仰；距离二分到数字宽占画幅 ~78%，再把数字中心挪到画面略偏上（有 label 时偏下一点给字留位）
  const endPose = { yaw: -0.12, camY: HD * 0.32, tx: 0, ty: HD * 0.5, dist: 10 };
  const corners = []; for (const xx of [-WN / 2, WN / 2]) for (const yy of [0, HD]) for (const zz of [-DEPTH / 2, DEPTH / 2]) corners.push(new THREE.Vector3(xx, yy, zz));
  const proj = pose => { place_(cam, pose); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const c of corners) { const p = c.clone().project(cam); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return { x0, x1, y0, y1 }; };
  const yC = label ? -0.02 : 0.1;
  for (let it = 0; it < 4; it++) {
    let lo = 1, hi = 400; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; endPose.dist = m; const b = proj(endPose); if (Math.max(b.x1 - b.x0, (b.y1 - b.y0) * 1.0) > 1.56) lo = m; else hi = m; } endPose.dist = hi;
    const b = proj(endPose), cy = (b.y0 + b.y1) / 2, vh = endPose.dist * Math.tan(cam.fov * Math.PI / 360);
    endPose.ty += (cy - yC) * vh;
  }
  // 开头机位：对着最右两位，字高约是画幅高的 1.45 倍，偏航 +26°
  const startPose = { yaw: 0.46, camY: HD * 0.22, tx: fx0, ty: HD * 0.52, dist: (HD / 1.45 / 2) / Math.tan(cam.fov * Math.PI / 360) };
  Object.assign(st, { startPose, endPose });
  return { n, st };
}

// 机位：目标点 (tx, ty, 0)，镜头在偏航 yaw、水平距离 dist、高度 camY 处看过来
function place_(cam, P) {
  cam.position.set(P.tx + Math.sin(P.yaw) * P.dist, P.camY, Math.cos(P.yaw) * P.dist);
  cam.lookAt(P.tx, P.ty, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

export function update(e, st, f, l) {
  const { r, scene, cam, slots, back, pool, dust, dgeo, dseed, sweep, label, WN, HD, UT, geoOf, startPose: A, endPose: B, V } = st, W = e.w, H = e.h;
  const cd = e.count ?? 112, pd = e.pull ?? 132;
  r.domElement.style.opacity = String(ease((l + 1) / 6));
  // ── 计数：0 → UT（最小单位），三次缓出，结尾精确等于目标
  const cq = clamp(l / cd), U = cq >= 1 ? UT : UT * (1 - Math.pow(1 - cq, 3)), rate = cq < 1 ? UT * 3 * Math.pow(1 - cq, 2) / cd : 0;
  const Uf = Math.floor(U), fr = U - Uf, slow = rate < 0.22;
  const vis = new Map();
  slots.forEach((s, i) => {
    let ch = s.ch, ang = 0, on = true, dy = 0, op = 1;
    if (s.kind === 'd') {
      const p10 = Math.pow(10, s.j), base = Math.floor(Uf / p10), low9 = (Uf % p10) === p10 - 1;
      const roll = slow && low9 && cq < 1 ? fr : 0;
      // 慢下来以后像机械计数：旧数字后仰、上浮、淡出；新数字从上方像重物一样落下（重力加速），落地那一刻正好是整数
      const eff = roll >= 0.5 ? base + 1 : base;
      ch = String(eff % 10);
      if (roll >= 0.5) { const q = (roll - 0.5) / 0.5; dy = HD * 0.55 * (1 - q * q); op = clamp(q * 3); ang = 0.12 * (1 - q); }
      else if (roll >= 0.1) { const q = ease((roll - 0.1) / 0.4); dy = HD * 0.16 * q; op = 1 - q; ang = -0.3 * q; }
      on = eff >= 1 || s.j <= st.dec;
    } else if (s.kind === 'sep' || s.kind === 'dot') on = s.kind === 'dot' || !!vis.get(i - 1);
    vis.set(i, on);
    const g = geoOf(ch, s.sc || 1);
    for (const [pv, m] of [[s.pv, s.m], [s.rpv, s.rm]]) { m.geometry = g; pv.visible = on && op > 0.002; pv.rotation.x = ang; pv.position.y = s.hy + dy; }
    s.mat[0].opacity = s.mat[1].opacity = op; s.rmat.opacity = 0.18 * op;
  });
  // ── 停住后：扫光从左到右（26 帧）+ 背光加亮；同时上方淡入 label
  const s0 = cd + 4, sq = (l - s0) / 26, sw = sq > 0 && sq < 1 ? Math.sin(Math.PI * sq) : 0, settle = ease((l - cd) / 18);
  sweep.position.set(lerp(-WN * 0.6, WN * 0.6, easeIO(sq)), HD * 0.6, st.DEPTH * 0.5 + HD * 0.55); sweep.intensity = 46 * sw;
  slots.forEach(s => { s.mat[0].emissiveIntensity = 0.12 + 0.1 * settle; });
  back.material.opacity = 0.5 + 0.4 * settle + 0.25 * sw; pool.material.opacity = 0.7 + 0.3 * settle;
  // ── 镜头：距离按对数插值（缩放感均匀），带一点起步速度；停住后极慢推近
  const p = clamp(l / pd), s = 0.12 * p + 0.88 * easeIO(p), dr = 1 - 0.035 * ease((l - pd) / 110);
  const P = { yaw: lerp(A.yaw, B.yaw, s), camY: lerp(A.camY, B.camY, s), tx: lerp(A.tx, B.tx, s), ty: lerp(A.ty, B.ty, s), dist: A.dist * Math.pow(B.dist / A.dist, s) * dr };
  place_(cam, P);
  // ── 浮尘：解析式飘动（只由帧号决定）
  const pa = dgeo.attributes.position, t = l / 30;
  dseed.forEach(([x0, y0, z0, sp, ph], i) => { const yy = ((y0 + t * 0.12 * sp) % (HD * 2.6) + HD * 2.6) % (HD * 2.6); pa.setXYZ(i, x0 + Math.sin(t * 0.4 * sp + ph) * 0.12, yy, z0 + Math.cos(t * 0.3 + ph) * 0.1); });
  pa.needsUpdate = true;
  r.render(scene, cam);
  // ── label：一行中文在数字上方，居中
  if (label) {
    const q = ease((l - cd - 10) / 14), top = toScreen(V.set(0, HD * 1.02, 0), cam, W, H);
    const fs = clamp(H * 0.062, 36, 66);
    Object.assign(label.style, { display: q > 0 ? '' : 'none', fontSize: fs.toFixed(1) + 'px', left: top[0].toFixed(2) + 'px', top: (top[1] - fs * 0.5 - H * 0.04).toFixed(2) + 'px',
      transform: `translate(-50%,-100%) translateY(${(14 * (1 - q)).toFixed(3)}px)`, opacity: q.toFixed(4) });
  }
}
