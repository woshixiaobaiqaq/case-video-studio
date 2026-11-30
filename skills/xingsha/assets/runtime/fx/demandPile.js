// demandPile：需求堆成山（讲“很多用户都在求同一个功能 / 需求爆棚 / 市场空白”）。
// 动作参考 动效模板库 模板 V012（催更请求帖从四面叠入、骤然清场只留一个回应，motion-98e8aea3）的节奏和构图；代码、配色、文案全部自写。
// 画面：一张张石墨实体小卡（请求帖：头像圆点 + 一句中文求助 + 一行“多少人附议”）从四面八方飞来、微倾着落进一座小山，
//   越到后面来得越快、山越堆越高；最新落下的那张最亮，被压在下面的逐张暗一档；每落一张整座山轻轻一沉。
//   山的左上角一个大数字随卡片累积滚动（可选 count + unit）。
//   堆满后一道竖直的薄荷光幕从左扫到右，扫过的卡先被照亮、再被推散淡出；光幕扫到中间时，在光里展开一张更大的答案卡
//   （石墨实体 + 渐隐亮边 + 背后柔光；宋体渐变大字一句答案 + 一行苹方小字），镜头推近，答案卡成为唯一主角。
// 逐帧状态只由帧号决定（解析式，不累加、不读时钟），种子随机，可正反 seek。
// 参数：x,y,w,h；asks（求助短句数组，每句 ≤ 11 字最好，循环填满全部卡）；answer（答案卡大字，一句）；
//   可选：sub（答案卡下方一行小字，写字幕里没有的新信息）、count（左上角滚动的总数）、unit（数字下面一行单位/说明）、
//         n（卡片数量，默认 26，8–32）、clear（光幕开始扫的整片帧号，默认 f0+128）、seed（默认 11）、
//         img（答案卡左侧嵌一张产品截图；input.json images 的键）。
// 时长建议 180–240 帧（堆 ~110 帧，清场 + 答案 ≥ 60 帧）。
// 搭素材：垫底（素材压暗虚化，元素居中）为主；也可整屏单独出现在章节转折处。
import { THREE, clamp, ease, back, h, esc, stage, TEXT } from '../three3d.js';

const PX = 240;                                   // 卡面贴图：每场景单位像素
const CW = 4.6, CHh = 1.36, CD = 0.1, CR = 0.18;  // 请求帖宽、高、厚、圆角
const AH = 3.3, AD = 0.16, AR = 0.3;              // 答案卡高、厚、圆角（宽按字量自动定）
const BW = 5.0, MH = 4.0, FLOOR = -2.9, ANS_Y = -0.15, ANS_Z = 3.6;          // 山底半宽、山高、地面
const VFOV = 28, FD = 16;                         // 飞入用时（帧）

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 实体板：圆角矩形挤出 + 倒角（倒角接环境光，边缘自然有明暗），顶点色沿对角线从雾蓝暗色过渡到青绿暗色
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.06, r * 0.6), g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w + 0.5 - P.getY(i) / hh * 0.2)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 亮边：细环，叠加混合；顶点色 = 亮度，左上最亮、向右下渐隐（不是一圈匀色白框）
function rimGeo(w, hh, r, t) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 20), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / w + 0.5, v = P.getY(i) / hh + 0.5, k = Math.pow(clamp(0.62 * (1 - u) + 0.62 * v - 0.1), 1.6) * 0.9 + 0.06;
    const c = a.clone().lerp(b, u).multiplyScalar(k); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
const add = (o = {}) => basic({ blending: THREE.AdditiveBlending, ...o });
let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.45, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};
const shadowTex = () => {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d');
  let g = c.createRadialGradient(256, 256, 0, 256, 256, 250); g.addColorStop(0, 'rgba(150,200,215,.16)'); g.addColorStop(0.55, 'rgba(134,194,180,.04)'); g.addColorStop(1, 'rgba(134,194,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  g = c.createRadialGradient(256, 256, 0, 256, 256, 190); g.addColorStop(0, 'rgba(2,6,10,.9)'); g.addColorStop(0.6, 'rgba(2,6,10,.4)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
};
// 光幕：横向高斯核心（近白薄荷）+ 外圈雾蓝柔光；上下两端渐隐
const beamTex = () => {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const c = cv.getContext('2d'), img = c.createImageData(256, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 256; x++) {
    const u = (x - 127.5) / 128, v = y / 511, vy = Math.pow(Math.sin(Math.PI * v), 0.8);
    const core = Math.exp(-u * u / 0.003), halo = Math.exp(-u * u / 0.06) * 0.5 + Math.exp(-u * u / 0.25) * 0.12, k = (core + halo) * vy;
    const i = (y * 256 + x) * 4; img.data[i] = Math.min(255, 150 + 100 * core); img.data[i + 1] = Math.min(255, 205 + 50 * core); img.data[i + 2] = Math.min(255, 215 + 32 * core); img.data[i + 3] = Math.min(255, 255 * k);
  }
  c.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
};

// 一句话放进给定宽度：字号从 fs 往下缩，最小 fs*0.78
function fitFont(c, str, fs, maxW, family, weight) { let s = fs; for (; s > fs * 0.78; s -= 1) { c.font = `${weight} ${s}px ${family}`; if (c.measureText(str).width <= maxW) break; } c.font = `${weight} ${s}px ${family}`; return s; }
const gradFill = (c, x0, x1) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; };

// 请求帖卡面：头像圆点（雾蓝→薄荷之一）+ 宋体渐变一句求助 + 苹方细体一行附议
function postTex(r, ask, meta, hue) {
  const W = Math.round(CW * PX), H = Math.round(CHh * PX), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const ax = 0.52 * PX, ay = H / 2, ar = 0.27 * PX;
  const ca = new THREE.Color(0x7fa8dc).lerp(new THREE.Color(0x86c2b4), hue), cb = ca.clone().multiplyScalar(0.45);
  let g = c.createRadialGradient(ax - ar * 0.35, ay - ar * 0.4, ar * 0.1, ax, ay, ar); g.addColorStop(0, '#' + ca.clone().lerp(new THREE.Color(0xf2fbf7), 0.35).getHexString()); g.addColorStop(0.7, '#' + ca.getHexString()); g.addColorStop(1, '#' + cb.getHexString());
  c.fillStyle = g; c.beginPath(); c.arc(ax, ay, ar, 0, Math.PI * 2); c.fill();
  // 头像里一个浅色人形剪影（头 + 肩），表示“一个用户”
  c.save(); c.beginPath(); c.arc(ax, ay, ar, 0, Math.PI * 2); c.clip(); c.fillStyle = 'rgba(14,30,40,.55)';
  c.beginPath(); c.arc(ax, ay - ar * 0.18, ar * 0.32, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(ax, ay + ar * 0.78, ar * 0.62, ar * 0.48, 0, 0, Math.PI * 2); c.fill(); c.restore();
  const tx = ax + ar + 0.24 * PX, maxW = W - tx - 0.26 * PX;
  c.textBaseline = 'alphabetic';
  const fs = fitFont(c, ask, 0.36 * PX, maxW, TEXT.serif, 400);
  c.fillStyle = gradFill(c, tx, tx + Math.min(maxW, c.measureText(ask).width)); c.fillText(ask, tx, H * 0.5 + fs * 0.06);
  c.font = `${TEXT.sansWeight} ${0.27 * PX}px ${TEXT.sans}`; c.letterSpacing = `${0.27 * PX * 0.08}px`; c.fillStyle = TEXT.note; c.globalAlpha = 0.85;
  c.fillText(meta, tx, H * 0.5 + fs * 0.06 + 0.42 * PX);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t;
}

let IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'demandPile' && e.img && !IMG[e.img]) { const t = await L.loadAsync('assets/' + e.img + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; IMG[e.img] = t; }
  try { await document.fonts.load(`400 80px ${TEXT.serif}`, '需求答案'); } catch (_) { /* 无字体加载 API 时照常渲染 */ }
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 44% 46% at 50% 58%, rgba(150,200,215,.11), rgba(134,194,180,.04) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  const R = rng(e.seed ?? 11);
  const asks = (Array.isArray(e.asks) && e.asks.length ? e.asks : ['有没有能批量去水印的工具？']).map(String);
  const N = Math.round(clamp(e.n ?? 26, 8, 32));

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.0); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.9); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 请求帖 ----------
  const pile = new THREE.Group(); scene.add(pile);
  const bodyG = slabGeo(CW, CHh, CD, CR, 0x1f3a58, 0x1d4844), rimG = rimGeo(CW - 0.01, CHh - 0.01, CR - 0.005, 0.016), faceG = new THREE.PlaneGeometry(CW, CHh);
  const cards = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const yf = clamp(0.02 + 0.92 * Math.pow(t, 1.05) + (R() - 0.5) * 0.14);
    const hw = BW * (1 - 0.84 * yf), xs = ((i * 0.6180339 + 0.31) % 1) * 2 - 1;
    const tgt = new THREE.Vector3(xs * hw + (R() - 0.5) * 0.5, FLOOR + CHh / 2 + yf * MH, 0.11 * i + R() * 0.05);
    const rot = new THREE.Euler((R() - 0.5) * 0.26, (R() - 0.5) * 0.34, (R() - 0.5) * 0.44);
    // 四面来：方向按金角轮转，保证上下左右都有
    const ang = i * 2.39996 + (e.seed ?? 11) * 0.7, dist = 9 + R() * 4;
    const from = new THREE.Vector3(Math.cos(ang) * dist * 1.35, Math.sin(ang) * dist * 0.85, 1.5 + R() * 2);
    const spin = new THREE.Euler((R() - 0.5) * 1.2, (R() - 0.5) * 1.4, (R() - 0.5) * 2.0);
    const ask = asks[i % asks.length], meta = `${Math.round(40 + R() * 900)} 人附议`;
    const g = new THREE.Group(); pile.add(g);
    const bm = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.46, metalness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.32, envMapIntensity: 0.4, emissive: 0x6fb5a0, emissiveIntensity: 0, transparent: true });
    const body = new THREE.Mesh(bodyG, bm); g.add(body);
    const rm = add({ vertexColors: true, opacity: 0 }); const rimM = new THREE.Mesh(rimG, rm); rimM.position.z = CD / 2 + 0.003; g.add(rimM);
    const fm = basic({ map: postTex(r, ask, meta, (tgt.x / BW + 1) / 2), opacity: 0 }); const face = new THREE.Mesh(faceG, fm); face.position.z = CD / 2 + 0.006; g.add(face);
    cards.push({ g, bm, rm, fm, tgt, rot, from, spin, kick: new THREE.Vector3(0.6 + R() * 0.9, 0.3 + R() * 1.1, -0.4 - R() * 1.6), kspin: (R() - 0.5) * 2.4 });
  }
  // 落地时刻：前疏后密（越来越快）
  const A0 = 3, AT = 102;
  cards.forEach((C, i) => { C.land = A0 + AT * Math.pow(i / (N - 1), 0.62); });

  // 光点：每张帖被光扫到后化成一颗光点，沿弧线汇进答案卡（“这么多需求 → 一个答案”）
  const motes = cards.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), add({ map: glowTex(), opacity: 0 })); m.renderOrder = 21; scene.add(m); return m; });
  // ---------- 地面落影 ----------
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(BW * 3.4, BW * 1.3), basic({ map: shadowTex(), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, FLOOR - 0.15, 1.2); shadow.renderOrder = -2; scene.add(shadow);

  // ---------- 光幕 ----------
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 9.4), add({ map: beamTex(), opacity: 0 })); beam.renderOrder = 20; scene.add(beam);
  const beamFloor = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4), add({ map: glowTex(), opacity: 0 })); beamFloor.rotation.x = -Math.PI / 2; beamFloor.renderOrder = 19; scene.add(beamFloor);

  // ---------- 答案卡 ----------
  const img = e.img ? IMG[e.img] : null;
  const answer = String(e.answer ?? '批量去水印'), sub = e.sub != null ? String(e.sub) : '';
  const APX = 200, mc = document.createElement('canvas').getContext('2d');
  mc.font = `400 ${(img ? 0.86 : 1.0) * APX}px ${TEXT.serif}`; let tw = mc.measureText(answer).width;
  mc.font = `${TEXT.sansWeight} ${0.3 * APX}px ${TEXT.sans}`; tw = Math.max(tw, mc.measureText(sub).width * 1.12);
  const imgW0 = img ? Math.min(0.44 * 8.6, (AH - 0.7) * (img.image.width / img.image.height)) + 0.35 : 0;
  const AW = clamp(imgW0 + (tw / APX) + 1.2, 4.8, img ? 9.8 : 8.6);
  const ans = new THREE.Group(); scene.add(ans);
  const ansGlow = new THREE.Mesh(new THREE.PlaneGeometry(AW * 1.7, AH * 2.0), add({ map: glowTex(), opacity: 0 })); ansGlow.position.z = -0.5; ans.add(ansGlow);
  const abm = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.36, metalness: 0.32, clearcoat: 1, clearcoatRoughness: 0.22, envMapIntensity: 0.75, emissive: 0x10242c, emissiveIntensity: 0.4, transparent: true, opacity: 0 });
  ans.add(new THREE.Mesh(slabGeo(AW, AH, AD, AR, 0x22405f, 0x1f4c48), abm));
  const arm = add({ vertexColors: true, opacity: 0 }); const aRim = new THREE.Mesh(rimGeo(AW - 0.01, AH - 0.01, AR - 0.005, 0.024), arm); aRim.position.z = AD / 2 + 0.004; ans.add(aRim);
  // 答案卡面：可选左侧截图 + 宋体渐变大字一句答案 + 苹方一行小字
  const aw = Math.round(AW * APX), ah = Math.round(AH * APX), acv = document.createElement('canvas'); acv.width = aw; acv.height = ah; const ac = acv.getContext('2d');
  { const sg = ac.createLinearGradient(0, 0, 0, ah); sg.addColorStop(0, 'rgba(169,205,239,.10)'); sg.addColorStop(0.45, 'rgba(169,216,222,.03)'); sg.addColorStop(1, 'rgba(183,225,209,0)'); ac.fillStyle = sg; ac.beginPath(); ac.roundRect(3, 3, aw - 6, ah - 6, AR * APX); ac.fill(); }
  let imgW = 0;
  if (img) {
    const ih = ah - 0.7 * APX, iw = Math.min(0.44 * 8.6 * APX, ih * (img.image.width / img.image.height)), ix = 0.35 * APX, iy = (ah - ih) / 2; imgW = iw + 0.35 * APX;
    ac.save(); ac.beginPath(); ac.roundRect(ix, iy, iw, ih, 0.14 * APX); ac.clip(); ac.drawImage(img.image, ix, iy, iw, ih); ac.restore();
    const ig = ac.createLinearGradient(ix, iy, ix + iw, iy + ih); ig.addColorStop(0, 'rgba(242,251,247,.55)'); ig.addColorStop(0.5, 'rgba(169,205,239,.12)'); ig.addColorStop(1, 'rgba(183,225,209,.0)');
    ac.strokeStyle = ig; ac.lineWidth = 2; ac.beginPath(); ac.roundRect(ix, iy, iw, ih, 0.14 * APX); ac.stroke();
  }
  const tx0 = imgW + 0.55 * APX, tmax = aw - tx0 - 0.5 * APX;
  ac.textBaseline = 'alphabetic';
  const afs = fitFont(ac, answer, (img ? 0.86 : 1.0) * APX, tmax, TEXT.serif, 400);
  const ty = sub ? ah * 0.5 + afs * 0.12 : ah * 0.5 + afs * 0.34;
  ac.shadowColor = 'rgba(0,0,0,.45)'; ac.shadowBlur = 14; ac.shadowOffsetY = 4;
  ac.fillStyle = gradFill(ac, tx0, tx0 + Math.min(tmax, ac.measureText(answer).width)); ac.fillText(answer, tx0, ty);
  if (sub) { ac.shadowBlur = 8; const sfs = fitFont(ac, sub, 0.3 * APX, tmax, TEXT.sans, TEXT.sansWeight); ac.letterSpacing = `${sfs * 0.1}px`; ac.fillStyle = TEXT.unit; ac.globalAlpha = 0.9; ac.fillText(sub, tx0 + 4, ty + 0.62 * APX); ac.globalAlpha = 1; }
  // 大字上方一根渐隐细线（亮→透明），标出“答案”这一行
  const lg = ac.createLinearGradient(tx0, 0, tx0 + Math.min(tmax, 2.4 * APX), 0); lg.addColorStop(0, 'rgba(212,234,208,.85)'); lg.addColorStop(1, 'rgba(212,234,208,0)');
  ac.shadowBlur = 0; ac.fillStyle = lg; ac.fillRect(tx0 + 4, ty - afs * 1.02, Math.min(tmax, 2.4 * APX), 2.5);
  const atex = new THREE.CanvasTexture(acv); atex.colorSpace = THREE.SRGBColorSpace; atex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const afm = basic({ map: atex, opacity: 0 }); const aFace = new THREE.Mesh(new THREE.PlaneGeometry(AW, AH), afm); aFace.position.z = AD / 2 + 0.008; ans.add(aFace);

  // ---------- 左上角计数（DOM，.tx-num + .tx-unit + 一根细线） ----------
  let num = null, numV = null;
  const total = e.count != null ? Number(e.count) : null;
  if (total != null && isFinite(total)) {
    num = h('div'); Object.assign(num.style, { position: 'absolute', left: (W * 0.075) + 'px', top: (H * 0.1) + 'px', opacity: '0' });
    num.innerHTML = `<div class="tx-num" style="font-size:${Math.round(H * 0.125)}px;font-variant-numeric:tabular-nums;line-height:1">0</div>`
      + `<div style="height:1.5px;width:${Math.round(H * 0.2)}px;margin:14px 0 12px;background:linear-gradient(90deg,rgba(212,234,208,.9),rgba(212,234,208,0))"></div>`
      + (e.unit ? `<div class="tx-unit" style="font-size:32px">${esc(e.unit)}</div>` : '');
    n.append(num); numV = num.querySelector('.tx-num');
  }

  // ---------- 镜头：山（含两侧卡宽）占元素框宽 ~84% ----------
  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200), tn = Math.tan(VFOV / 2 * Math.PI / 180), asp = W / H;
  const span = BW * 2 + CW + 0.6, d0 = Math.max(span / (2 * tn * asp * 0.84), (MH + CHh + 1.6) / (2 * tn * 0.7));
  const ad = Math.max(AW / (2 * tn * asp * 0.52), AH / (2 * tn * 0.5));
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, d0, ad, AW, pile, cards, motes, N, shadow, beam, beamFloor, ans, ansGlow, abm, arm, afm, num, numV, total, v: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), eu: new THREE.Euler() } };
}

const fmt = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export function update(e, st, f, l) {
  const { r, scene, cam, d0, ad, AW, pile, cards, motes, N, shadow, beam, beamFloor, ans, ansGlow, abm, arm, afm, num, numV, total, v, q, q2, eu } = st;
  const f0 = e.f0 ?? 0, C0 = (e.clear ?? f0 + 128) - f0, SW = 24;
  r.domElement.style.opacity = String(ease((l + 5) / 8));
  const XS = -BW - CW / 2, XE = BW + CW / 2;                         // 光幕起止（两端淡出，不碰画布边）
  const beamX = l < C0 ? XS : XS + (XE - XS) * clamp((l - C0) / SW);
  const hitAt = x => C0 + SW * clamp((x - XS) / (XE - XS));
  const ansAt = hitAt(0) - 2;

  // ---------- 堆山：每张卡飞入、落定；越新越亮；每落一张整座山轻轻一沉 ----------
  let landed = 0, jolt = 0, landF = 0;
  for (const C of cards) landF += ease(clamp((l - (C.land - FD)) / FD));
  for (const C of cards) if (l >= C.land) { landed++; const k = l - C.land; jolt += 0.035 * Math.exp(-k / 3.5) * Math.sin(Math.min(Math.PI, k * 0.9)); }
  pile.position.y = -jolt;
  cards.forEach((C, i) => {
    const p = clamp((l - (C.land - FD)) / FD), qb = back(p), qe = ease(p);
    const vis = p > 0;
    // 清场：光幕扫到这张卡 → 先亮一下，再被推向右上后方、旋转、淡出
    const hit = hitAt(C.tgt.x), s = clamp((l - hit) / 14), se = s * s * (3 - 2 * s);
    C.g.visible = vis && s < 1;
    // 光点：从卡的位置出发，弧线飞向答案卡中心，到达时熄灭
    const M = motes[i], mt = clamp((l - hit - 2) / (16 + (i % 5) * 2));
    M.visible = vis && mt > 0 && mt < 1;
    if (M.visible) {
      const a0 = C.tgt, me = mt * mt * (3 - 2 * mt), arc = Math.sin(Math.PI * me);
      M.position.set(a0.x + (0 - a0.x) * me, a0.y - jolt + (ANS_Y - a0.y) * me + arc * 1.2, a0.z + (ANS_Z + 0.2 - a0.z) * me);
      M.material.opacity = 0.95 * Math.sin(Math.PI * Math.min(1, mt * 1.15)); M.scale.setScalar(0.7 + 0.6 * (1 - me));
    }
    if (!C.g.visible) return;
    C.g.position.set(C.from.x + (C.tgt.x - C.from.x) * qb, C.from.y + (C.tgt.y - C.from.y) * qb, C.from.z + (C.tgt.z - C.from.z) * qe);
    const sp = 1 - qe;
    C.g.rotation.set(C.rot.x + C.spin.x * sp, C.rot.y + C.spin.y * sp, C.rot.z + C.spin.z * sp);
    if (s > 0) {
      C.g.position.x += C.kick.x * 1.6 * se; C.g.position.y += C.kick.y * 1.2 * se; C.g.position.z += C.kick.z * 1.5 * se;
      C.g.rotation.z += C.kspin * 0.4 * se; C.g.rotation.y += 0.5 * se;
    }
    // 亮度：最新落下的最亮，被压住的逐张暗一档；飞行中保持中亮
    let above = 0; for (let j = i + 1; j < N; j++) if (l >= cards[j].land) above++;
    const b = p < 1 ? 0.75 : 0.42 + 0.58 * Math.exp(-above / 2.2);
    const flashLand = p >= 1 ? Math.exp(-Math.pow((l - C.land) / 4, 2)) : 0;
    const flashHit = Math.exp(-Math.pow((l - hit) / 2.6, 2));
    const fade = 1 - se;
    C.bm.color.setScalar(0.5 + 0.45 * b + 0.2 * flashHit); C.bm.emissiveIntensity = 0.1 * flashLand + 0.3 * flashHit; C.bm.envMapIntensity = 0.18 + 0.27 * b;
    C.bm.opacity = Math.min(1, qe * 3) * fade;
    C.rm.opacity = (0.25 + 0.65 * b + 1.2 * flashHit) * Math.min(1, qe * 2) * fade;
    C.fm.color.setScalar(0.38 + 0.62 * b + 0.3 * flashHit); C.fm.opacity = clamp((p - 0.04) / 0.3) * fade;
    C.g.scale.setScalar(1 + 0.04 * flashHit);
  });

  // ---------- 光幕 ----------
  const bp = (l - C0) / SW, ba = bp <= 0 || bp >= 1 ? 0 : Math.pow(Math.sin(Math.PI * bp), 0.6);
  beam.visible = ba > 0.002; beam.position.set(beamX, 0.0, 1.6); beam.material.opacity = 0.95 * ba;
  beam.scale.set(0.8 + 0.4 * ba, 1, 1);
  beamFloor.visible = beam.visible; beamFloor.position.set(beamX, FLOOR - 0.12, 1.6); beamFloor.material.opacity = 0.8 * ba;

  // ---------- 答案卡：在光里从一道竖缝展开，镜头推近 ----------
  const aa = clamp((l - ansAt) / 18), aq = ease(aa);
  ans.visible = aa > 0;
  const fl = 0.04 * Math.sin((l - ansAt) / 32);
  ans.position.set(0, ANS_Y + 0.5 * (1 - aq) + fl, ANS_Z);
  eu.set(-0.05 + 0.02 * Math.sin(l / 47), 0.22 * (1 - aq) + 0.1 + 0.02 * Math.sin(l / 61), 0, 'YXZ'); ans.quaternion.setFromEuler(eu);
  ans.scale.set(Math.max(0.02, 0.02 + 0.98 * ease(clamp(aa * 1.25))), Math.max(0.02, 0.85 + 0.15 * back(aa)), 1);
  abm.opacity = Math.min(1, aa * 2.2); arm.opacity = (0.9 + 0.6 * Math.exp(-Math.pow((l - ansAt - 6) / 6, 2))) * Math.min(1, aa * 2);
  afm.opacity = ease((l - ansAt - 4) / 12);
  let arrive = 0; cards.forEach((C, i) => { const ta = hitAt(C.tgt.x) + 2 + 16 + (i % 5) * 2; arrive += Math.exp(-Math.pow((l - ta) / 3, 2)); });
  ansGlow.material.opacity = Math.min(1.2, 0.7 * ease((l - ansAt) / 20) + 0.35 * Math.exp(-Math.pow((l - ansAt - 4) / 6, 2)) + 0.12 * arrive);
  abm.emissiveIntensity = 0.4 + 0.25 * Math.min(1, arrive * 0.4);

  // ---------- 落影：跟着山的大小走，清场后收成答案卡下面一小片 ----------
  const pileK = clamp(landed / N);
  shadow.material.opacity = (0.35 + 0.55 * pileK) * (1 - 0.6 * clamp((l - C0) / SW)) * ease(l / 10);
  shadow.scale.set(0.55 + 0.45 * pileK, 1, 0.7 + 0.3 * pileK);

  // ---------- 计数 ----------
  if (num) {
    const cv = clamp(landF / N);
    numV.textContent = fmt(total * (landed >= N ? 1 : cv));
    num.style.opacity = String(ease((l + 5) / 10) * (1 - ease((l - C0) / 12)));
  }

  // ---------- 镜头：堆山时慢推（压迫感），清场后推近答案卡 ----------
  const cq = 0.5 - 0.5 * Math.cos(Math.PI * clamp((l - C0 - SW + 8) / 34));
  const dPile = d0 * (1.05 - 0.07 * ease(l / C0));
  const dist = dPile + (ad + 3.6 - dPile) * cq;
  const ly = 0.15 - 0.3 * cq;
  cam.position.set(0.25 * (1 - cq), ly + 1.4 * (1 - cq) + 0.6 * cq, dist); cam.lookAt(0, ly, 3.6 * cq);
  cam.updateMatrixWorld();
  r.render(scene, cam);
}
