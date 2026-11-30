// title3d：汉字立体标题（实体挤出的宋体字站在两级台阶上，按字依次砸入或翻入，镜头带俯角缓慢转动）。
// 学自 threejs.cc「Plain Sight」「Scattered Letters」「Floaty Conference Letters」：ExtrudeGeometry 逐字挤出。
// 2.1.0（2026-11-22 审美样张 批次1/title3d 移植）：旧的“字图集 + 多层平面假挤出、白字 / 强调色”外观作废，换成
//   · 字：canvas 画字 → 等值线追踪出轮廓 → ExtrudeGeometry 带倒角挤出；顶点色沿左右方向在“浅雾蓝 → 薄荷绿”色阶上连续过渡
//   · 台阶：深色底座 + 后排高台（同色阶暗一档）。强调字（hot）最大最亮站前排，其余字小一号、右倾 9° 站在高台顶上
//   · 细节：前排一行逐渐升高的小柱（末根最亮带柔光）、高台正面的细横槽；强调字背后一层同色柔光 + 一盏弱点光
//   · 光：暖白主光带柔和阴影 + 冷色弱轮廓光 + 低环境光，地面接落影；正交镜头，角度取样张
// 参数（都兼容旧 input）：text、hot[]、depth、stagger、at、yaw、spin、pitch、mode（drop|flip）、sub{text}；
//   color / hotColor 是可选覆盖（不给就用规范色阶）；font 传旧默认值 Title 时仍用宋体（实体字规范用宋体），传其他字体才生效；
//   size、layers、gap、rim 不再使用（物体按元素框自动铺满）；新增可选 bars（前排小柱根数，0 关闭）、detail:false（去掉横槽）。
// 字的落位用阻尼弹簧解析解，按帧号算；全部状态只由帧号决定。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, stage, toScreen, TEXT } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name（字号内联），不再各写一套
const nameTag = (text, size) => h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px">${esc(text)}</div>`);


const springAt = (t, w = 12, z = 0.5) => { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const fontOf = e => (!e.font || e.font === 'Title') ? TEXT.serif : e.font;

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'title3d') await document.fonts.load(`900 200px ${fontOf(e)}`, e.text).catch(() => {});
}

// 汉字 → 轮廓：canvas 画字，等值线追踪，分出外轮廓和孔
function glyphShapes(ch, size, font) {
  const N = 620, F = 460, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `900 ${F}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(ch, N / 2, N / 2 + F * 0.36);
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
    if (pts.length < 12) continue;
    const out = [pts[0]], eps = 0.18;   // 丢掉几乎共线的点
    for (let k = 1; k < pts.length - 1; k++) { const A = out[out.length - 1], Bp = pts[k + 1], P = pts[k]; const dx = Bp[0] - A[0], dy = Bp[1] - A[1], l = Math.hypot(dx, dy) || 1; if (Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / l > eps || l > 14) out.push(P); }
    out.push(pts[pts.length - 1]); loops.push(out);
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s / 2); };
  const inside = (pt, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > pt[1]) !== (p[j][1] > pt[1]) && pt[0] < (p[j][0] - p[i][0]) * (pt[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const info = loops.map(p => ({ p, ar: area(p) }));
  for (const L of info) { L.par = info.filter(o => o !== L && o.ar > L.ar && inside(L.p[0], o.p)); L.depth = L.par.length; }
  let ymax = -1e9; for (const L of info) for (const q of L.p) ymax = Math.max(ymax, q[1]);
  const k = size / F, V = q => new THREE.Vector2((q[0] - N / 2) * k, (ymax - q[1]) * k);
  const shapes = [];
  for (const L of info) if (L.depth % 2 === 0) { const s = new THREE.Shape(L.p.map(V)); s._src = L; shapes.push(s); }
  for (const L of info) if (L.depth % 2 === 1) { const par = L.par.reduce((m, o) => o.ar < m.ar ? o : m); const s = shapes.find(s => s._src === par); if (s) s.holes.push(new THREE.Path(L.p.map(V))); }
  return shapes;
}

// 浅色渐变色阶：浅雾蓝 → 薄荷绿（压到中等明度、略提饱和，靠光打亮，免得 ACES 冲白）
const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const ENV = 0.55;   // r160 没有 scene.environmentIntensity，改在材质上压环境光
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: ENV, ...o });
let GLOW = null;
const glowTex = () => { if (GLOW) return GLOW; const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'); const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.45, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW; };
const glow = (w, hh) => new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const W = e.w, H = e.h, font = fontOf(e), R = rng(e.seed ?? 5);
  // 1) 分组：强调字站前排，其余站高台；没有可分的强调字时，多行文本取最后一行做前排，单行全部站前排
  const lines = String(e.text).split('\n'), all = [...lines.join('')].map((ch, gi) => ({ ch, gi }));
  const hotSet = new Set(e.hot || []);
  let isHero = c => hotSet.has(c.gi);
  if (!all.some(isHero) || all.every(isHero)) { const cut = lines.length > 1 ? [...lines.slice(0, -1).join('')].length : 0; isHero = c => c.gi >= cut; }
  const heroes = all.filter(isHero), tops = all.filter(c => !isHero(c));
  // 2) 尺寸：台面宽度跟着字数走
  const BIG = 2.35, SM = 1.75, PB = 2.54, PT = 1.8, S1 = 0.16, S2 = 1.95, DEEP = 4.4;
  const SW = Math.max(5.6, heroes.length * PB + 0.5, tops.length * PT + 1.4);
  const XMIN = -SW / 2 - 0.1, XMAX = SW / 2 + 0.1;
  const vtx = (geo, x0, k, yk = 0) => { const p = geo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const col = ramp((p.getX(i) + x0 - XMIN) / (XMAX - XMIN) + p.getY(i) * yk, k); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  const flat = (geo, hex, k) => { const col = new THREE.Color(hex).multiplyScalar(k), p = geo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  const base = M(0x10151b, { metalness: 0.45, roughness: 0.5 });
  const wall = M(0xffffff, { vertexColors: true, roughness: 0.5, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const hero = M(0xffffff, { vertexColors: true, roughness: 0.3, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.28, emissive: 0x7fc4c0, emissiveIntensity: 0.22, sheen: 0.6, sheenColor: new THREE.Color(0xd4ead0) });
  const dimM = M(0xffffff, { vertexColors: true, roughness: 0.42, metalness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.3 });
  const barM = M(0xffffff, { vertexColors: true, roughness: 0.4, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const lastM = M(0xdff5ee, { roughness: 0.3, clearcoat: 1, emissive: 0xa9d8de, emissiveIntensity: 0.75 });
  const root = new THREE.Group(); scene.add(root);
  const box = (mat, w, hh, d, x, y, z, rad = 0.02, k = null) => { const geo = new RoundedBoxGeometry(w, hh, d, 2, Math.min(rad, hh / 2.2, w / 2.2, d / 2.2)); if (k !== null) vtx(geo.translate(0, hh / 2, 0), x, k); else geo.translate(0, hh / 2, 0); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; root.add(m); return m; };
  box(base, SW, S1, DEEP, 0, 0, 0.2, 0.04);
  box(wall, SW, S2, 1.35, 0, S1, -1.32, 0.04, 0.2);
  // 3) 字
  const dk = (e.depth ?? 0.35) / 0.35;
  const mkGlyph = (c, size, depth, mat, shear, x, y, z, k, yk) => {
    const geo = new THREE.ExtrudeGeometry(glyphShapes(c.ch, size, font), { depth, bevelEnabled: true, bevelThickness: size * 0.012, bevelSize: size * 0.008, bevelSegments: 2, curveSegments: 1 });
    if (shear) geo.applyMatrix4(new THREE.Matrix4().set(1, shear, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    const ov = mat === hero ? e.hotColor : e.color;
    if (ov) flat(geo, ov, mat === hero ? 0.72 : 0.36); else vtx(geo, x, k, yk);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; root.add(m);
    Object.assign(c, { m, x, y, z });
  };
  heroes.forEach((c, i) => mkGlyph(c, BIG, 0.5 * dk, hero, 0, (i - (heroes.length - 1) / 2) * PB - 0.05, S1, 0.1, 0.95, 0.05));
  tops.forEach((c, i) => mkGlyph(c, SM, 0.32 * dk, dimM, Math.tan(9 * Math.PI / 180), -SW / 2 + 1.05 + i * PT, S1 + S2, -1.5, 0.42, 0));
  // 4) 强调字背后贴在高台正面的一层柔光 + 一盏很弱的同色点光：字像是自己在发亮
  const g1 = glow(SW * 1.14, 3.6); g1.position.set(0.1, S1 + 1.05, -0.63); root.add(g1);
  const pl = new THREE.PointLight(0xa9d8de, 0, 5, 2); pl.position.set(0, S1 + 1.2, 1.2); root.add(pl);
  // 5) 前排一行越来越高的小柱，颜色沿色阶从雾蓝走到薄荷；最后一根最亮
  const NB = e.bars === false ? 0 : Math.round(e.bars ?? 26 * SW / 5.6), bw = (SW - 0.5) / Math.max(1, NB), bars = [];
  let g2 = null;
  for (let k = 0; k < NB; k++) {
    const t = k / Math.max(1, NB - 1), hh = 0.05 + t ** 2.3 * 0.62 + R() * 0.05 * (1 - t), x = -SW / 2 + 0.25 + bw * (k + 0.5), last = k === NB - 1;
    bars.push(box(last ? lastM : barM, bw - 0.07, hh, 0.34, x, S1, 1.78, 0.012, last ? null : 0.4 + 0.5 * t));
    box(barM, 0.012, 0.012, k % 4 === 3 ? 0.16 : 0.08, x, S1, 2.12, 0.003, 0.5);
    if (last) { g2 = glow(1.1, 1.5); g2.position.set(x, S1 + hh * 0.6, 1.97); root.add(g2); }
  }
  // 6) 高台正面的细横槽
  if (e.detail !== false) for (let k = 0; k < 30; k++) box(barM, k % 10 === 9 ? 0.34 : 0.2, 0.008, 0.012, SW / 2 - 0.36 - (k % 10 === 9 ? 0.07 : 0), S1 + 0.06 + k * (S2 - 0.12) / 29, -0.645, 0.002, k % 10 === 9 ? 0.9 : 0.55);
  // 7) 落地阴影 + 灯
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-6.5, 9, 6.5); key.castShadow = true;
  const sc = Math.max(7, SW * 0.9 + 2);
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  // 8) 正交镜头：把物体的包围盒投到镜头平面上，取整段转动里最大的范围，占满元素框约 90%
  const topY = S1 + S2 + (tops.length ? SM : 0), bb = [];
  for (const x of [-SW / 2, SW / 2]) for (const y of [-0.05, topY]) for (const z of [0.2 - DEEP / 2, 0.2 + DEEP / 2]) bb.push(new THREE.Vector3(x, y, z));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const st = { noCenter: true, r, scene, cam, all, heroes, bars, g1, g2, pl, bb, S1, topY, SW, lab: null, v: new THREE.Vector3(), rt: new THREE.Vector3(), up: new THREE.Vector3(), dir: new THREE.Vector3() };
  let fr = 0; const dur = Math.max(1, (e.f1 ?? 0) - (e.f0 ?? 0));
  for (const l of [0, dur / 2, dur]) { const x = extent(e, st, l); fr = Math.max(fr, x.hy / 0.97, x.hx / 0.95 / (W / H)); }
  st.fr = fr;
  if (e.sub && e.sub.text) { st.lab = nameTag(e.sub.text, 40); n.append(st.lab); }
  return { n, st };
}

// 给定帧的镜头方向下，包围盒在镜头平面上的中心和半幅
function extent(e, st, l) {
  const yaw = (e.yaw ?? -0.35) + l * (e.spin ?? 0.0012), pitch = e.pitch ?? 0.31, { dir, rt, up, bb } = st;
  dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  rt.set(Math.cos(yaw), 0, -Math.sin(yaw)); up.crossVectors(dir, rt);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of bb) { const x = p.dot(rt), y = p.dot(up); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 };
}

export function update(e, st, f, l) {
  const { r, scene, cam, all, heroes, bars, g1, g2, pl, S1, fr, lab, v, rt, up, dir } = st;
  const stg = e.stagger ?? 3, at = e.at ?? 4, mode = e.mode || 'drop';
  r.domElement.style.opacity = String(ease(l / 6));
  let landed = 0;
  all.forEach((c, i) => {
    const t = (l - at - i * stg) / 30, p = springAt(t, mode === 'flip' ? 10 : 12, mode === 'flip' ? 0.45 : 0.5), vis = clamp(t / 0.1);
    c.land = clamp(t / 0.4);
    c.m.position.set(c.x, c.y, c.z); c.m.rotation.set(0, 0, 0);
    if (mode === 'flip') { c.m.rotation.y = (1 - p) * -Math.PI / 2; c.m.position.z += (1 - p) * 0.6; }
    else { c.m.position.y += (1 - p) * 2.2; c.m.rotation.x = (1 - p) * -0.9; }
    c.m.scale.setScalar(Math.max(1e-4, vis * (0.6 + 0.4 * Math.min(p, 1.15))));
    c.m.visible = vis > 0;
  });
  for (const c of heroes) landed += c.land;
  landed /= Math.max(1, heroes.length);
  g1.material.opacity = 0.85 * landed; pl.intensity = 5 * landed;
  // 小柱：字落定后从左到右依次长出来
  const tb = at + all.length * stg + 4;
  bars.forEach((b, k) => { const q = clamp((l - tb - k * 0.8) / 9); b.scale.y = Math.max(0.02, back(q)); b.visible = q > 0; });
  if (g2) g2.material.opacity = 0.9 * ease((l - tb - bars.length * 0.8 - 4) / 10);
  // 镜头：样张的俯角和偏航，缓慢转动并略推近
  const x = extent(e, st, l), k = fr * (1.05 - 0.05 * ease(l / 150)), asp = e.w / e.h;
  v.set(0, 0, 0).addScaledVector(rt, x.cx).addScaledVector(up, x.cy);
  cam.left = -k * asp; cam.right = k * asp; cam.top = k; cam.bottom = -k; cam.updateProjectionMatrix();
  cam.position.copy(v).addScaledVector(dir, 40); cam.lookAt(v); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (lab) {
    const t0 = e.f0 + at + all.length * stg + 10, q = clamp((f - t0) / 9);
    const s = toScreen(new THREE.Vector3(0, S1, 2.6), cam, e.w, e.h);
    lab.style.display = q > 0 ? '' : 'none';
    Object.assign(lab.style, { left: s[0] + 'px', top: Math.min(s[1] + 10, e.h - 60) + 'px', transformOrigin: 'center top', transform: `translateX(-50%) scale(${0.35 + 0.65 * back(q)})`, opacity: String(clamp(q * 2)) });
  }
}
