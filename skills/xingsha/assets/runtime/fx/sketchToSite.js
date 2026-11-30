// sketchToSite：草图变网页（讲“随手画张草图 / 丢张截图给 AI，它直接生成网页”）。
// 动作参考 动效模板库 GLM-5V-Turbo「左侧输入，右侧结果接力」（motion-65aa721c）的构图：输入和结果同时在画面里、结果布局对得上输入；代码、配色、文案全部自写。
// 画面：左边一张斜放的深色描图纸（哑光实体薄板），手绘线稿一笔一笔画出来（铅笔双线、抖动、转角出头，旁边几处行楷手写批注）；
//   草图上的字是行楷手写的同一份文案（产品名、大标题、卖点、价格），网页里换成宋体渐变 / 苹方——一眼看出“哪句话变成了哪块”。
//   右边一块石墨实体网页窗口（细亮边带明暗渐隐，顶栏三颗灯 + 地址槽，正文是几条很淡的空槽位）。
//   然后线稿里的区块一块块“离开纸面”：先是一张亮薄荷线稿的分身，从纸上抬起、弧线飞向窗口里对应的槽位，飞行中长成精致区块
//   （中文文案、样图小格、卖点图标、价格卡），落位时轻轻回弹；一根细线从纸上那一块连到网页里那一块。
//   被讲的那一块（刚落位的）最亮、背后一层同色柔光、纸上对应区域同时亮起；其余同色暗一档。
//   全部落位后，网页窗口转正、靠前，成为画面主角；草图纸压暗后退；focus 那块保持最亮。
// 吃素材：写 img（input.json images 的键，草图照片或参考截图）时，纸面换成这张图（自上而下显影），区块分身从图上对应区域裁出；
//   区域默认按区块高度比例自动切，也可在 blocks[i].r 写 [x, y, w, h]（0..1，相对整张图）。
// 参数：x, y, w, h；blocks（区块数组，自上而下，2–6 块：{ kind, text: [...], r? }）：
//     kind = nav（text: [产品名, 按钮字]） | hero（[大标题, 副标题, 按钮字]） | cards（[卖点1, 卖点2, 卖点3]）
//          | price（[主价格, 说明, 次价格?, 次说明?]） | text（[小标题, 一句说明]）；
//   可选：img；focus（全部落位后保持最亮的区块下标，默认 1）；start（第一块抬起的相对帧，默认 44）；step（相邻两块间隔帧，默认 24）。
// 逐帧状态只由帧号决定：不读时钟、不用 Math.random（种子随机）；草图贴图只在“画到第几笔”变化时重画，可正反 seek。
// 搭素材：整屏（抽象讲“草图 → 网页”）或垫底（素材压暗虚化）；吃素材见上。
import { THREE, clamp, ease, back, h, stage, toScreen, TEXT } from '../three3d.js';

const PX = 220;                                   // 贴图：每个场景单位多少像素
const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const HAND = "'Xingkai SC','STKaiti','Kaiti SC',serif";
const KH = { nav: 0.5, hero: 1.62, cards: 1.0, price: 1.0, text: 0.8 };
const DEF = [
  { kind: 'nav', text: ['头像工坊', '免费试用'] },
  { kind: 'hero', text: ['一张自拍', '生成整套职业照', '立即生成'] },
  { kind: 'cards', text: ['40 种风格', '2 分钟出图', '可商用'] },
  { kind: 'price', text: ['29 美元', '一次 100 张', '9 美元', '试用 10 张'] },
];
const WW = 6.6, BAR = 0.46, PAD = 0.22, GAP = 0.14, WD = 0.18;   // 窗口宽、顶栏高、内边距、区块间距、窗口厚
const FLY = 22;                                    // 单块飞行帧数

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'sketchToSite') {
    const s = (e.blocks || DEF).map(b => (b.text || []).join('')).join('') + DEF.map(b => b.text.join('')).join('') + '0123456789';
    await Promise.all([document.fonts.load(`400 80px ${TEXT.serif}`, s), document.fonts.load(`${TEXT.sansWeight} 40px ${TEXT.sans}`, s), document.fonts.load(`400 60px ${HAND}`, s)]).catch(() => {});
    if (e.img && !TEX[e.img]) TEX[e.img] = await L.loadAsync('assets/' + e.img + '.jpg').catch(() => null);
  }
}

// ───── 小工具 ─────
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const rr = (c, x, y, w, hh, r) => { r = Math.max(0, Math.min(r, w / 2, hh / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const lgrad = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
const txGrad = (c, x0, x1) => lgrad(c, x0, 0, x1, 0, [TEXT.grad[0], TEXT.grad[1], TEXT.grad[2]]);
function rrShape(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2; r = Math.min(r, x, y) - 1e-4;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return P;
}
// 圆角实体板（挤出 + 倒角），顶点色：左上 c0 → 右下 c1
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.05, r * 0.6), g = new THREE.ExtrudeGeometry(rrShape(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w * 0.7 - P.getY(i) / hh * 0.5 + 0.5)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 细亮边：一圈圆角细环，颜色雾蓝 → 薄荷，透明度有明暗变化（左上一团亮、右下一点反光，其余渐隐），不是匀色白框
function rimGeo(w, hh, r, t, k0 = 1) {
  const s = rrShape(w, hh, r); s.holes.push(rrShape(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 24), P = g.attributes.position, C = new Float32Array(P.count * 4);
  const a = new THREE.Color(RAMP[1]), b = new THREE.Color(RAMP[4]);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / w + 0.5, v = P.getY(i) / hh + 0.5, c = a.clone().lerp(b, clamp(u));
    const tl = Math.exp(-(u * u * 1.4 + (1 - v) * (1 - v) * 2.2) / 0.22), br = Math.exp(-((1 - u) * (1 - u) * 1.6 + v * v * 2) / 0.12);
    C.set([c.r, c.g, c.b, clamp((0.1 + 0.2 * v + tl + 0.55 * br) * k0)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 4)); return g;
}
const phys = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.4, transparent: true, ...o });
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
const canvasTex = (cv, r) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
const mkCanvas = (w, hh) => { const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(w)); cv.height = Math.max(2, Math.round(hh)); return cv; };
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = mkCanvas(512, 256), c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,255,.62)'); g.addColorStop(0.5, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = lgrad(c, 0, 0, 512, 0, [RAMP[0], RAMP[2], RAMP[4]]); c.fillRect(0, 0, 512, 256);
  GLOW = cv; return cv;
}
let SHADOW = null;
function shadowTex() {
  if (SHADOW) return SHADOW;
  const cv = mkCanvas(512, 256), c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(2,6,10,.85)'); g.addColorStop(0.6, 'rgba(2,6,10,.35)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); SHADOW = cv; return cv;
}
// 区域柔光框（纸上被讲的那块亮起）：一圈模糊的薄荷细边 + 很淡的内填，四角更亮
function haloRectCanvas(wp, hp) {
  const m = 40, cv = mkCanvas(wp + m * 2, hp + m * 2), c = cv.getContext('2d');
  c.shadowColor = 'rgba(212,234,208,.9)'; c.shadowBlur = 26; c.lineWidth = 3;
  c.strokeStyle = lgrad(c, m, m, m + wp, m + hp, [rgba(RAMP[1], 0.95), rgba(RAMP[3], 0.5), rgba(RAMP[4], 0.9)]);
  rr(c, m, m, wp, hp, 14); c.stroke(); c.shadowBlur = 0;
  c.fillStyle = 'rgba(169,216,222,.07)'; rr(c, m, m, wp, hp, 14); c.fill();
  return { cv, m };
}

// ───── 手绘线：抖动 + 两端出头；矩形四条边各一笔、转角交叉出头；圆一笔多绕一点 ─────
function wobble(pts, rnd, amp) {
  const ph = rnd() * 6.28, ph2 = rnd() * 6.28, out = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i], t = i / Math.max(1, pts.length - 1);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const o = amp * (Math.sin(t * 5.1 + ph) * 0.6 + Math.sin(t * 13.7 + ph2) * 0.25) * Math.sin(Math.PI * Math.min(1, t * 1.2 + 0.1));
    out.push([x - dy / L * o, y + dx / L * o]);
  }
  return out;
}
function segLine(x0, y0, x1, y1, rnd, amp = 2.2, over = 5) {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, o0 = over * (0.4 + rnd()), o1 = over * (0.4 + rnd());
  const n = Math.max(4, Math.round(L / 12)), pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 - ux * o0 + (x1 - x0 + ux * (o0 + o1)) * t, y0 - uy * o0 + (y1 - y0 + uy * (o0 + o1)) * t + (rnd() - 0.5) * 0.6]); }
  return wobble(pts, rnd, amp * Math.min(1, L / 120));
}
function sketchRect(x, y, w, hh, rnd, amp) { return [segLine(x, y, x + w, y, rnd, amp), segLine(x + w, y, x + w, y + hh, rnd, amp), segLine(x + w, y + hh, x, y + hh, rnd, amp), segLine(x, y + hh, x, y, rnd, amp)]; }
function sketchCircle(cx, cy, rad, rnd) {
  const a0 = rnd() * 6.28, n = 28, pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI * 2.15, rq = rad * (1 + 0.05 * Math.sin(i * 0.9 + a0) + (i / n) * 0.06); pts.push([cx + Math.cos(a) * rq, cy + Math.sin(a) * rq]); }
  return [pts];
}

// 每个区块在草图上画什么（坐标是纸面贴图像素）：返回笔画序列，元素是折线 { p:[[x,y]…] } 或手写字 { t, x, y, s, mw }（y 为字的竖向中线）
function sketchBlock(b, x, y, w, hh, rnd) {
  const S = [], U = PX, A = list => list.forEach(p => S.push({ p })), T = (b.text || []).map(String), kind = b.kind;
  const hand = (t, tx, ty, size, mw) => { if (t) S.push({ t, x: tx, y: ty, s: size, mw }); };
  if (kind === 'nav') {
    A(sketchCircle(x + 0.18 * U, y + hh / 2, 0.11 * U, rnd));
    hand(T[0], x + 0.38 * U, y + hh / 2, 0.28 * U, w * 0.45);
    A([segLine(x + w - 1.55 * U, y + hh / 2, x + w - 1.25 * U, y + hh / 2, rnd, 1)]);
    A(sketchRect(x + w - 1.05 * U, y + hh * 0.18, 0.98 * U, hh * 0.64, rnd, 1.6));
    A([segLine(x + w - 0.85 * U, y + hh / 2, x + w - 0.28 * U, y + hh / 2, rnd, 1)]);
  } else if (kind === 'hero') {
    const lx = x + 0.12 * U;
    hand(T[0], lx, y + hh * 0.3, 0.44 * U, w * 0.46);
    A([segLine(lx, y + hh * 0.3 + 0.27 * U, lx + w * 0.4, y + hh * 0.3 + 0.27 * U, rnd, 1.8)]);
    A([segLine(lx, y + hh * 0.56, lx + w * 0.3, y + hh * 0.56, rnd, 1.5)]);
    A(sketchRect(lx, y + hh * 0.68, w * 0.2, hh * 0.18, rnd, 1.4));
    const bx = x + w * 0.56, by = y + hh * 0.1, bw = w * 0.4, bh = hh * 0.8;
    A(sketchRect(bx, by, bw, bh, rnd, 2.4));
    A([segLine(bx + 6, by + 6, bx + bw - 6, by + bh - 6, rnd, 2.2, 2), segLine(bx + bw - 6, by + 6, bx + 6, by + bh - 6, rnd, 2.2, 2)]);
  } else if (kind === 'cards') {
    const cw = (w - 0.3 * U) / 3;
    for (let k = 0; k < 3; k++) {
      const cx = x + k * (cw + 0.15 * U);
      A(sketchRect(cx, y + hh * 0.06, cw, hh * 0.88, rnd, 1.8));
      A(sketchCircle(cx + 0.26 * U, y + hh * 0.32, Math.min(cw, hh) * 0.12, rnd));
      hand(T[k], cx + 0.12 * U, y + hh * 0.7, 0.23 * U, cw - 0.2 * U);
    }
  } else if (kind === 'price') {
    const w0 = w * 0.38, w1 = w * 0.56, px = x + w - w1;
    A(sketchRect(x, y + hh * 0.16, w0, hh * 0.74, rnd, 1.8));
    hand(T[2], x + 0.14 * U, y + hh * 0.44, 0.27 * U, w0 - 0.25 * U);
    A([segLine(x + w0 * 0.15, y + hh * 0.7, x + w0 * 0.75, y + hh * 0.7, rnd, 1.2)]);
    A(sketchRect(px, y + hh * 0.04, w1, hh * 0.92, rnd, 2));
    A(sketchRect(px + 7, y + hh * 0.04 + 7, w1 - 14, hh * 0.92 - 14, rnd, 1.4));
    hand(T[0], px + 0.2 * U, y + hh * 0.44, 0.36 * U, w1 - 0.4 * U);
    A([segLine(px + 0.2 * U, y + hh * 0.74, px + w1 * 0.66, y + hh * 0.74, rnd, 1.2)]);
  } else {
    hand(T[0], x + 0.1 * U, y + hh * 0.3, 0.3 * U, w * 0.8);
    for (let k = 0; k < 2; k++) A([segLine(x + 0.1 * U, y + hh * (0.6 + k * 0.2), x + w * (0.85 - k * 0.2), y + hh * (0.6 + k * 0.2), rnd, 1.2)]);
  }
  return S;
}

// ───── 网页区块的精致内容（贴图像素；W,H 为整块像素尺寸） ─────
function serifText(c, s, x, y, size, maxW) { c.font = `400 ${size}px ${TEXT.serif}`; const w = Math.min(maxW || 1e9, c.measureText(s).width); c.fillStyle = txGrad(c, x, x + w); c.fillText(s, x, y, maxW); return w; }
function sansText(c, s, x, y, size, col = TEXT.note, maxW) { c.font = `${TEXT.sansWeight} ${size}px ${TEXT.sans}`; c.letterSpacing = `${size * 0.06}px`; c.fillStyle = col; c.fillText(s, x, y, maxW); c.letterSpacing = '0px'; }
function pill(c, x, y, w, hh, s, size) {
  rr(c, x, y, w, hh, hh / 2); c.fillStyle = lgrad(c, x, y, x + w, y + hh, [RAMP[1], RAMP[3], RAMP[4]]); c.fill();
  c.font = `500 ${size}px ${TEXT.sans}`; c.fillStyle = '#16304a'; c.textAlign = 'center'; c.fillText(s, x + w / 2, y + hh / 2 + size * 0.36); c.textAlign = 'left';
}
function portrait(c, x, y, w, hh, t, rnd) {
  c.save(); rr(c, x, y, w, hh, 0.05 * PX); c.clip();
  const i = Math.min(3, Math.floor(t * 4));
  c.fillStyle = lgrad(c, x, y, x + w, y + hh, [RAMP[i], RAMP[Math.min(4, i + 1)], '#5d7f99']); c.fillRect(x, y, w, hh);
  const og = c.createRadialGradient(x + w * 0.75, y + hh * 0.2, 0, x + w * 0.75, y + hh * 0.2, w * 0.8); og.addColorStop(0, 'rgba(242,251,247,.55)'); og.addColorStop(1, 'rgba(242,251,247,0)'); c.fillStyle = og; c.fillRect(x, y, w, hh);
  c.fillStyle = 'rgba(22,44,66,.78)'; const cx = x + w * (0.48 + (rnd() - 0.5) * 0.08);
  c.beginPath(); c.arc(cx, y + hh * 0.42, w * 0.17, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(cx, y + hh * 1.04, w * 0.38, hh * 0.38, 0, Math.PI, 0); c.fill();
  c.fillStyle = 'rgba(242,251,247,.75)'; c.beginPath(); c.moveTo(cx - w * 0.07, y + hh * 0.7); c.lineTo(cx, y + hh * 0.86); c.lineTo(cx + w * 0.07, y + hh * 0.7); c.closePath(); c.fill();   // 衬衫领口：职业照
  c.restore();
}
function icon(c, k, cx, cy, R) {
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = lgrad(c, cx - R, cy - R, cx + R, cy + R, [rgba(RAMP[1], 0.35), rgba(RAMP[4], 0.22)]); c.fill();
  c.strokeStyle = rgba(RAMP[4], 0.85); c.lineWidth = R * 0.12; c.lineCap = 'round'; c.lineJoin = 'round'; c.fillStyle = rgba(RAMP[4], 0.9);
  const q = R * 0.42;
  if (k % 3 === 0) { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { rr(c, cx - q + a * q * 1.08, cy - q + b * q * 1.08, q * 0.9, q * 0.9, q * 0.18); c.fill(); } }
  else if (k % 3 === 1) { c.beginPath(); c.arc(cx, cy, q * 1.15, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(cx, cy - q * 0.7); c.lineTo(cx, cy); c.lineTo(cx + q * 0.55, cy + q * 0.3); c.stroke(); }
  else { c.beginPath(); c.moveTo(cx - q * 0.8, cy + q * 0.05); c.lineTo(cx - q * 0.2, cy + q * 0.6); c.lineTo(cx + q * 0.85, cy - q * 0.55); c.stroke(); }
}
function drawBlock(c, W, H, b, seed) {
  const U = PX, T = (b.text || []).map(String), rnd = mulb(seed);
  c.clearRect(0, 0, W, H); c.textBaseline = 'alphabetic';
  if (b.kind === 'nav') {
    const cy = H / 2;
    rr(c, 0.14 * U, cy - 0.15 * U, 0.3 * U, 0.3 * U, 0.08 * U); c.fillStyle = lgrad(c, 0.14 * U, cy - 0.15 * U, 0.44 * U, cy + 0.15 * U, [RAMP[1], RAMP[4]]); c.fill();
    c.fillStyle = 'rgba(22,48,74,.85)'; c.beginPath(); c.arc(0.29 * U, cy - 0.02 * U, 0.06 * U, 0, Math.PI * 2); c.fill();
    serifText(c, T[0] || '', 0.58 * U, cy + 0.11 * U, 0.3 * U);
    for (let k = 0; k < 2; k++) { rr(c, W - 2.85 * U + k * 0.62 * U, cy - 0.025 * U, 0.42 * U, 0.05 * U, 0.025 * U); c.fillStyle = 'rgba(210,215,222,.32)'; c.fill(); }
    if (T[1]) pill(c, W - 1.6 * U, cy - 0.19 * U, 1.45 * U, 0.38 * U, T[1], 0.22 * U);
  } else if (b.kind === 'hero') {
    const g = c.createRadialGradient(W * 0.2, H * 0.4, 0, W * 0.2, H * 0.4, W * 0.45); g.addColorStop(0, 'rgba(150,181,216,.12)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const lx = 0.3 * U, colW = W * 0.5;
    serifText(c, T[0] || '', lx, 0.64 * U, 0.56 * U, colW);
    if (T[1]) sansText(c, T[1], lx + 0.02 * U, 1.03 * U, 0.25 * U, '#dfe6ea', colW);
    if (T[2]) pill(c, lx, 1.17 * U, 1.55 * U, 0.34 * U, T[2], 0.21 * U);
    const tw = 0.92 * U, th = (H - 0.36 * U) / 2 - 0.04 * U, x0 = W - 0.22 * U - tw * 2 - 0.1 * U;
    for (let k = 0; k < 4; k++) portrait(c, x0 + (k % 2) * (tw + 0.1 * U), 0.18 * U + Math.floor(k / 2) * (th + 0.08 * U), tw, th, k / 3, rnd);
  } else if (b.kind === 'cards') {
    const cw = (W - 0.3 * U) / 3;
    for (let k = 0; k < 3; k++) {
      const x = k * (cw + 0.15 * U);
      rr(c, x + 2, 2, cw - 4, H - 4, 0.1 * U); c.fillStyle = lgrad(c, x, 0, x, H, ['rgba(150,181,216,.13)', 'rgba(134,194,180,.05)']); c.fill();
      c.strokeStyle = lgrad(c, x, 0, x + cw, H, [rgba(RAMP[1], 0.42), rgba(RAMP[4], 0.08)]); c.lineWidth = 2; c.stroke();
      icon(c, k, x + 0.42 * U, H * 0.34, 0.2 * U);
      serifText(c, T[k] || '', x + 0.2 * U, H * 0.8, 0.29 * U, cw - 0.3 * U);
    }
  } else if (b.kind === 'price') {
    const w0 = W * 0.38, w1 = W * 0.56, px = W - w1;
    rr(c, 2, H * 0.12, w0 - 4, H * 0.8, 0.1 * U); c.fillStyle = 'rgba(150,181,216,.07)'; c.fill(); c.strokeStyle = 'rgba(169,205,239,.2)'; c.lineWidth = 2; c.stroke();
    c.font = `400 ${0.36 * U}px ${TEXT.serif}`; c.fillStyle = TEXT.dim; c.fillText(T[2] || '', 0.24 * U, H * 0.5);
    if (T[3]) sansText(c, T[3], 0.26 * U, H * 0.5 + 0.34 * U, 0.22 * U, '#b9c3cc');
    rr(c, px + 2, 2, w1 - 4, H - 4, 0.12 * U); c.fillStyle = lgrad(c, px, 0, px + w1, H, ['rgba(169,205,239,.2)', 'rgba(183,225,209,.1)']); c.fill();
    c.strokeStyle = lgrad(c, px, 0, px + w1, H, [rgba(RAMP[1], 0.8), rgba(RAMP[3], 0.15), rgba(RAMP[4], 0.6)]); c.lineWidth = 2.5; c.stroke();
    const m = String(T[0] || '').match(/^\s*([\d.,]+)\s*(.*)$/), num = m ? m[1] : (T[0] || ''), unit = m ? m[2] : '';
    const nw = serifText(c, num, px + 0.3 * U, H * 0.6, 0.62 * U);
    if (unit) { c.font = `400 ${0.28 * U}px ${TEXT.serif}`; c.fillStyle = '#dbe9ee'; c.fillText(unit, px + 0.3 * U + nw + 0.1 * U, H * 0.6); }
    if (T[1]) sansText(c, T[1], px + 0.32 * U, H * 0.6 + 0.3 * U, 0.22 * U, '#dfe6ea');
    for (let k = 0; k < 3; k++) { c.fillStyle = rgba(RAMP[4], 0.85); c.beginPath(); c.arc(px + w1 - 1.3 * U, H * 0.3 + k * 0.22 * U, 0.035 * U, 0, Math.PI * 2); c.fill(); rr(c, px + w1 - 1.18 * U, H * 0.3 + k * 0.22 * U - 0.022 * U, (0.8 - k * 0.15) * U, 0.045 * U, 0.02 * U); c.fillStyle = 'rgba(210,215,222,.34)'; c.fill(); }
  } else {
    serifText(c, T[0] || '', 0.26 * U, H * 0.45, 0.34 * U, W - 0.5 * U);
    if (T[1]) sansText(c, T[1], 0.28 * U, H * 0.45 + 0.36 * U, 0.22 * U, '#dfe6ea', W - 0.5 * U);
  }
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 30% 46% at 66% 50%, rgba(150,200,215,.12), rgba(134,194,180,.04) 60%, rgba(0,0,0,0) 76%), radial-gradient(ellipse 22% 40% at 24% 52%, rgba(150,181,216,.06), rgba(0,0,0,0) 72%)' });
  const { r, scene } = stage(n, W, H);
  // 连线画在一张 2D 画布上，每帧整张清空重画（SVG 路径在无头 Chrome 里改形状后端点会留 1–3 级残差，正反 seek 不一致）
  const dpr = window.devicePixelRatio || 1, lnCv = mkCanvas(W * dpr, H * dpr); Object.assign(lnCv.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none' }); n.append(lnCv);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  const blocks = (Array.isArray(e.blocks) && e.blocks.length ? e.blocks : DEF).slice(0, 6).map(b => ({ kind: KH[b.kind] ? b.kind : 'text', text: Array.isArray(b.text) ? b.text : [String(b.text ?? '')], r: b.r }));
  const N = blocks.length;
  const IMG = e.img && TEX[e.img] && TEX[e.img].image ? TEX[e.img].image : null;

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.0); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.9); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 网页窗口布局 ----------
  const CWd = WW - PAD * 2, hs = blocks.map(b => KH[b.kind]);
  const WH = BAR + PAD * 2 + hs.reduce((a, b) => a + b, 0) + GAP * (N - 1);
  const slotY = []; { let y = WH / 2 - BAR - PAD; hs.forEach(hh => { slotY.push(y - hh / 2); y -= hh + GAP; }); }
  const win = new THREE.Group(); scene.add(win);
  const winM = phys({ roughness: 0.45, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.32, envMapIntensity: 0.35 });
  win.add(new THREE.Mesh(slabGeo(WW, WH, WD, 0.28, 0x111c28, 0x0f2422), winM));
  const face = WD / 2;
  const winRim = new THREE.Mesh(rimGeo(WW - 0.01, WH - 0.01, 0.275, 0.02), basic({ vertexColors: true, opacity: 0 })); winRim.position.z = face + 0.003; win.add(winRim);
  // 顶栏：三颗灯 + 地址槽（无字）+ 一条分隔线
  const chromeCv = mkCanvas(WW * PX, BAR * PX); {
    const c = chromeCv.getContext('2d'), cy = BAR * PX / 2 + 0.03 * PX;
    [0.34, 0.24, 0.18].forEach((a, k) => { c.beginPath(); c.arc((0.3 + k * 0.22) * PX, cy, 0.06 * PX, 0, Math.PI * 2); c.fillStyle = rgba(RAMP[k * 2], a + 0.2); c.fill(); });
    rr(c, 1.3 * PX, cy - 0.12 * PX, WW * PX * 0.52, 0.24 * PX, 0.12 * PX); c.fillStyle = 'rgba(4,9,14,.55)'; c.fill(); c.strokeStyle = 'rgba(169,205,239,.12)'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = rgba(RAMP[3], 0.55); rr(c, 1.46 * PX, cy - 0.045 * PX, 0.07 * PX, 0.09 * PX, 0.015 * PX); c.fill();
    rr(c, 1.64 * PX, cy - 0.022 * PX, 1.6 * PX, 0.044 * PX, 0.02 * PX); c.fillStyle = 'rgba(210,215,222,.22)'; c.fill();
    c.fillStyle = lgrad(c, 0, 0, WW * PX, 0, ['rgba(169,205,239,0)', 'rgba(169,205,239,.22)', 'rgba(183,225,209,0)']); c.fillRect(0, BAR * PX - 2, WW * PX, 2);
  }
  const chrome = new THREE.Mesh(new THREE.PlaneGeometry(WW, BAR), basic({ map: canvasTex(chromeCv, r), opacity: 0 })); chrome.position.set(0, WH / 2 - BAR / 2, face + 0.004); win.add(chrome);
  // 空槽位：落位前很淡的凹槽，告诉观众“这里要放东西”
  const slots = blocks.map((b, i) => {
    const m = new THREE.Mesh(rimGeo(CWd, hs[i], 0.1, 0.008, 0.6), basic({ vertexColors: true, opacity: 0 })); m.position.set(0, slotY[i], face + 0.004); win.add(m);
    const f = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(CWd, hs[i], 0.1), 12), basic({ color: 0x03070b, opacity: 0 })); f.position.set(0, slotY[i], face + 0.002); win.add(f);
    return { m, f };
  });

  // ---------- 草图纸 ----------
  const SH = WH, imgAsp = IMG ? IMG.width / IMG.height : 0, SW = IMG ? clamp(SH * imgAsp, SH * 0.62, SH * 1.05) : Math.min(4.5, SH * 0.82), SD = 0.05;
  const sheet = new THREE.Group(); scene.add(sheet);
  const sheetM = phys({ roughness: 0.78, metalness: 0.05, clearcoat: 0.15, clearcoatRoughness: 0.7, envMapIntensity: 0.35 });
  sheet.add(new THREE.Mesh(slabGeo(SW, SH, SD, 0.06, 0x1a2633, 0x182a2a), sheetM));
  const sface = SD / 2;
  const sheetRim = new THREE.Mesh(rimGeo(SW - 0.005, SH - 0.005, 0.055, 0.012, 0.7), basic({ vertexColors: true, opacity: 0 })); sheetRim.position.z = sface + 0.002; sheet.add(sheetRim);
  const SWp = Math.round(SW * PX), SHp = Math.round(SH * PX);
  // 纸面布局：与网页同样的上下比例，左右收窄
  const sp = 0.3 * PX, sBar = 0.34 * PX, innerW = SWp - sp * 2, innerH = SHp - sp * 2 - sBar;
  const kS = innerH / (hs.reduce((a, b) => a + b, 0) + GAP * (N - 1));
  const regions = []; { let y = sp + sBar; blocks.forEach((b, i) => { const hh = hs[i] * kS; regions.push([sp, y, innerW, hh]); y += hh + GAP * kS; }); }
  if (IMG) blocks.forEach((b, i) => { if (Array.isArray(b.r) && b.r.length === 4) regions[i] = [b.r[0] * SWp, b.r[1] * SHp, b.r[2] * SWp, b.r[3] * SHp]; });
  // 笔画：先画页面外框和顶栏，再按区块顺序
  const rnd = mulb(2311), strokes = [];
  if (!IMG) {
    sketchRect(sp - 0.08 * PX, sp - 0.06 * PX, innerW + 0.16 * PX, SHp - sp * 2 + 0.12 * PX, rnd, 2.6).forEach(p => strokes.push({ p, g: -1 }));
    strokes.push({ p: segLine(sp - 0.08 * PX, sp + sBar - 0.1 * PX, sp + innerW + 0.08 * PX, sp + sBar - 0.1 * PX, rnd, 1.5), g: -1 });
    for (let k = 0; k < 3; k++) strokes.push({ p: sketchCircle(sp + 0.12 * PX + k * 0.17 * PX, sp + sBar * 0.38, 0.045 * PX, rnd)[0], g: -1 });
    regions.forEach((R, i) => sketchBlock(blocks[i], R[0], R[1], R[2], R[3], rnd).forEach(o => strokes.push({ ...o, g: i })));
  }
  const sheetCv = mkCanvas(SWp, SHp), sheetCtx = sheetCv.getContext('2d'), sheetTex = canvasTex(sheetCv, r);
  let tot = 0; for (const s of strokes) {
    let L = 0;
    if (s.t) { sheetCtx.font = `400 ${s.s}px ${HAND}`; s.w = Math.min(s.mw || 1e9, sheetCtx.measureText(s.t).width); L = s.w * 1.6; }
    else for (let k = 1; k < s.p.length; k++) L += Math.hypot(s.p[k][0] - s.p[k - 1][0], s.p[k][1] - s.p[k - 1][1]);
    s.L = L; s.a = tot; tot += L;
  }
  const sheetFace = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), basic({ map: sheetTex, opacity: 1 })); sheetFace.position.z = sface + 0.004; sheet.add(sheetFace);
  // 纸面：淡点格 + 笔画（画到总长的 P）+ 手写批注
  const PEN = 'rgba(206,224,238,.88)';
  function polyPart(c, pts, len) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); let left = len;
    for (let k = 1; k < pts.length && left > 0; k++) { const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (d <= left) { c.lineTo(pts[k][0], pts[k][1]); left -= d; } else { const t = left / d; c.lineTo(pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t); left = 0; } }
    c.stroke();
  }
  function paintStrokes(c, P, onlyG, col, ox = 0, oy = 0) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of strokes) {
      if (onlyG != null && s.g !== onlyG) continue;
      const len = onlyG != null ? s.L : clamp(P * tot - s.a, 0, s.L); if (len <= 0) continue;
      if (s.t) {                                   // 手写字：从左往右“写”出来
        c.font = `400 ${s.s}px ${HAND}`; c.fillStyle = col; c.textBaseline = 'middle';
        c.save(); c.beginPath(); c.rect(s.x - ox - 6, s.y - oy - s.s, (s.w + 12) * len / s.L, s.s * 2); c.clip();
        c.fillText(s.t, s.x - ox, s.y - oy, s.mw); c.globalAlpha = 0.25; c.fillText(s.t, s.x - ox + 1.4, s.y - oy + 1, s.mw); c.restore(); c.globalAlpha = 1; c.textBaseline = 'alphabetic';
        continue;
      }
      const pts = ox || oy ? s.p.map(([x, y]) => [x - ox, y - oy]) : s.p;
      c.strokeStyle = col; c.lineWidth = 4.2; c.globalAlpha = 1; polyPart(c, pts, len);
      c.globalAlpha = 0.3; c.lineWidth = 2.2; c.save(); c.translate(1.6, 1.2); polyPart(c, pts, len * 0.97); c.restore(); c.globalAlpha = 1;
    }
  }
  function paintSheet(P) {
    const c = sheetCtx; c.clearRect(0, 0, SWp, SHp);
    c.fillStyle = 'rgba(169,205,239,.10)'; for (let y = sp * 0.5; y < SHp - 10; y += 0.22 * PX) for (let x = sp * 0.5; x < SWp - 10; x += 0.22 * PX) c.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    if (IMG) {
      c.save(); rr(c, 0.08 * PX, 0.08 * PX, SWp - 0.16 * PX, SHp - 0.16 * PX, 0.04 * PX); c.clip();
      const a = IMG.width / IMG.height, A0 = SWp / SHp; let sw = IMG.width, sh = IMG.height, sx = 0, sy = 0;
      if (a > A0) { sw = IMG.height * A0; sx = (IMG.width - sw) / 2; } else { sh = IMG.width / A0; sy = (IMG.height - sh) / 2; }
      const rv = ease(P); c.beginPath(); c.rect(0, 0, SWp, SHp * rv); c.clip(); c.globalAlpha = 0.9; c.filter = 'brightness(.72) saturate(.8)'; c.drawImage(IMG, sx, sy, sw, sh, 0, 0, SWp, SHp); c.filter = 'none'; c.restore(); c.globalAlpha = 1;   // 素材压暗一档：纸是输入，不抢网页
      if (rv > 0 && rv < 1) { c.fillStyle = rgba(RAMP[4], 0.9); c.fillRect(0, SHp * rv - 1.5, SWp, 3); }
    } else paintStrokes(c, P, null, PEN);
    sheetTex.needsUpdate = true;
  }

  // 纸上被讲区域的柔光框
  const halos = regions.map(R => {
    const { cv, m } = haloRectCanvas(R[2] + 0.1 * PX, R[3] + 0.08 * PX), w = cv.width / PX, hh = cv.height / PX;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), basic({ map: canvasTex(cv, r), opacity: 0, blending: THREE.AdditiveBlending }));
    mesh.position.set((R[0] + R[2] / 2) / PX - SW / 2, SH / 2 - (R[1] + R[3] / 2) / PX, sface + 0.006); sheet.add(mesh);
    // 分身离开纸面的那一下，原处压暗（像被揭起来），随后恢复
    const cover = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(R[2] / PX + 0.06, R[3] / PX + 0.06, 0.05), 8), basic({ color: 0x05090d, opacity: 0 }));
    cover.position.set(mesh.position.x, mesh.position.y, sface + 0.005); sheet.add(cover); mesh.cover = cover; return mesh;
  });

  // ---------- 区块：飞行中的线稿分身 + 精致区块 ----------
  const items = blocks.map((b, i) => {
    const bw = CWd, bh = hs[i], R = regions[i];
    const g = new THREE.Group(); scene.add(g);
    const slabM = phys({ roughness: 0.4, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.3, envMapIntensity: 0.55, opacity: 0, emissive: 0x0c2030, emissiveIntensity: 0.5 });
    const slab = new THREE.Mesh(slabGeo(bw, bh, 0.06, 0.1, 0x223a52, 0x1f4440), slabM); g.add(slab);
    const bRim = new THREE.Mesh(rimGeo(bw - 0.005, bh - 0.005, 0.095, 0.01, 0.9), basic({ vertexColors: true, opacity: 0 })); bRim.position.z = 0.032; g.add(bRim);
    const cv = mkCanvas(bw * PX, bh * PX); drawBlock(cv.getContext('2d'), cv.width, cv.height, b, 97 + i * 31);
    const content = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), basic({ map: canvasTex(cv, r), opacity: 0 })); content.position.z = 0.034; content.renderOrder = 5; g.add(content);
    // 分身：草图这一块（亮薄荷线稿，或图片的这一块）
    const gcv = mkCanvas(R[2] + 0.1 * PX, R[3] + 0.1 * PX), gc = gcv.getContext('2d'), m = 0.05 * PX;
    if (IMG) {
      const a = IMG.width / IMG.height, A0 = SWp / SHp; let sw = IMG.width, sh = IMG.height, sx = 0, sy = 0;
      if (a > A0) { sw = IMG.height * A0; sx = (IMG.width - sw) / 2; } else { sh = IMG.width / A0; sy = (IMG.height - sh) / 2; }
      const k = sw / SWp; gc.drawImage(IMG, sx + R[0] * k, sy + R[1] * k, R[2] * k, R[3] * k, m, m, R[2], R[3]);
      gc.strokeStyle = rgba(RAMP[4], 0.95); gc.lineWidth = 4; rr(gc, m - 2, m - 2, R[2] + 4, R[3] + 4, 10); gc.stroke();
    } else paintStrokes(gc, 1, i, '#e4f6ee', R[0] - m, R[1] - m);
    const ghost = new THREE.Mesh(new THREE.PlaneGeometry(bw * gcv.width / R[2], bh * gcv.height / R[3]), basic({ map: canvasTex(gcv, r), opacity: 0 })); ghost.position.z = 0.04; ghost.renderOrder = 6; g.add(ghost);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(bw * 1.35, bh * 1.35 + 0.8), basic({ map: canvasTex(glowTex(), r), opacity: 0, blending: THREE.AdditiveBlending })); glow.position.z = -0.12; g.add(glow);
    return { g, slab, slabM, bRim, content, ghost, glow, bw, bh, R, rw: R[2] / PX, rh: R[3] / PX };
  });

  // ---------- 落影 ----------
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.2), basic({ map: canvasTex(shadowTex(), r), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -2; scene.add(shadow);

  // ---------- 镜头：两块板整体放进框里 ----------
  const VFOV = 24, cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200), tn = Math.tan(VFOV / 2 * Math.PI / 180), asp = W / H;
  const GAPX = 1.15, sx = -(WW / 2 + GAPX / 2), wx = SW / 2 + GAPX / 2;   // 纸心、窗心（再整体平移居中）
  const off = (sx - SW / 2 + wx + WW / 2) / 2;
  const SX = sx - off - 0.15, WX = wx - off + 0.15;
  const ext = SW + WW + GAPX + 0.6;
  const dist = Math.max(ext / (2 * tn * asp * 0.9), (WH + 0.4) / (2 * tn * 0.86));
  const tmp = mkCanvas(2, 2); void tmp;
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, dist, win, winM, winRim, chrome, slots, sheet, sheetM, sheetRim, sheetFace, halos, items, shadow,
    paintSheet, lastP: -1, lnCv, dpr, SX, WX, SW, SH, WH, slotY, face, sface, N, v: new THREE.Vector3(), v2: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, dist, win, winM, winRim, chrome, slots, sheet, sheetM, sheetRim, sheetFace, halos, items, shadow, SX, WX, SW, SH, WH, slotY, face, sface, N, v, v2, q0, q1 } = st;
  const W = e.w, H = e.h;
  const S0 = e.start ?? 44, STEP = e.step ?? 24;
  const focus = clamp(Math.round(e.focus ?? 1), 0, N - 1);
  const lastLand = S0 + (N - 1) * STEP + FLY, E0 = lastLand + 12, fin = ease((l - E0) / 32);
  r.domElement.style.opacity = String(ease((l + 3) / 6));
  const lx = st.lnCv.getContext('2d'); lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, st.lnCv.width, st.lnCv.height); lx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); lx.lineCap = 'round'; lx.lineJoin = 'round';

  // ---------- 镜头：慢推 ----------
  const dk = dist * (1 - 0.05 * ease(l / 210));
  cam.position.set(0.12 * Math.sin(l / 70), 0.42, dk); cam.lookAt(0, 0.02, 0); cam.updateMatrixWorld();

  // ---------- 草图纸：第一帧就在画面里，线稿一笔笔画出 ----------
  const sa = ease((l + 4) / 18), sdim = 1 - 0.5 * fin;
  sheet.position.set(SX - 0.35 * fin, -0.5 * (1 - sa) + 0.04 * Math.sin(l / 40), -0.9 * fin);
  sheet.rotation.set(-0.05 - 0.15 * (1 - sa), 0.3 + 0.1 * fin + 0.25 * (1 - sa), -0.012, 'YXZ');
  sheetM.opacity = sa; sheetM.color.setScalar(0.62 + 0.38 * sdim);
  sheetRim.material.opacity = 0.55 * ease((l - 2) / 14) * (0.4 + 0.6 * sdim);
  const P = Math.round(clamp((l - 2) / 38) * 240) / 240;
  if (P !== st.lastP) { st.paintSheet(P); st.lastP = P; }
  sheetFace.material.opacity = sa * (0.45 + 0.55 * sdim);

  // ---------- 网页窗口：随后入场；全部落位后转正、靠前 ----------
  const wa = ease((l - 4) / 20);
  win.position.set(WX + 2.2 * (1 - wa) - 0.55 * fin, -0.3 * (1 - wa) + 0.04 * Math.sin(l / 46 + 1), 0.25 + 0.75 * fin);
  win.rotation.set(-0.04 - 0.1 * (1 - wa), -0.24 - 0.2 * (1 - wa) + 0.17 * fin, 0.01, 'YXZ');
  win.scale.setScalar(0.94 + 0.06 * back(clamp((l - 4) / 22)));
  winM.opacity = wa; winM.color.setScalar(0.78 + 0.22 * fin); winM.envMapIntensity = 0.3 + 0.15 * fin;
  winRim.material.opacity = (0.55 + 0.35 * fin) * ease((l - 8) / 16);
  chrome.material.opacity = ease((l - 10) / 14);
  win.updateMatrixWorld(true); sheet.updateMatrixWorld(true);

  // ---------- 区块 ----------
  const act = i => {          // 第 i 块“被讲”的程度：刚落位最亮，下一块起飞后暗一档；结束段 focus 那块回到最亮
    const s = S0 + i * STEP, nx = S0 + (i + 1) * STEP;
    let a = ease((l - s) / 6) * (i < N - 1 ? 1 - ease((l - nx - 4) / 10) : 1);
    if (i === N - 1) a *= 1 - ease((l - E0) / 14);
    return Math.max(a, i === focus ? fin : 0);
  };
  items.forEach((B, i) => {
    const s = S0 + i * STEP, q = clamp((l - s) / FLY), a = act(i), landed = l >= s + FLY;
    const sl = slots[i]; sl.m.material.opacity = 0.35 * ease((l - 12 - i * 3) / 12) * (1 - ease((l - s - FLY + 6) / 6)); sl.f.material.opacity = 0.35 * sl.m.material.opacity;
    B.g.visible = l >= s;
    // 起点：纸上这一块（位置、朝向、尺寸）；终点：窗口里的槽位
    v.set((B.R[0] + B.R[2] / 2) / PX - SW / 2, SH / 2 - (B.R[1] + B.R[3] / 2) / PX, sface + 0.03); sheet.localToWorld(v);
    v2.set(0, slotY[i], face + 0.045); win.localToWorld(v2);
    sheet.getWorldQuaternion(q0); win.getWorldQuaternion(q1);
    const qp = 1 - Math.pow(1 - q, 2.4);                       // 起飞快、落位缓：分身很快离开纸面，不和原稿叠在一起
    B.g.position.copy(v).lerp(v2, qp); B.g.position.z += 1.25 * Math.sin(Math.PI * qp); B.g.position.y += 0.3 * Math.sin(Math.PI * qp);
    halos[i].cover.material.opacity = 0.62 * Math.sin(Math.PI * clamp((l - s) / (FLY + 10)));
    B.g.quaternion.copy(q0).slerp(q1, qp);
    const land = landed ? 1 + 0.035 * Math.sin(Math.PI * clamp((l - s - FLY) / 8)) : 1;
    const sxk = B.rw / B.bw + (1 - B.rw / B.bw) * ease(q * 1.05), syk = B.rh / B.bh + (1 - B.rh / B.bh) * ease(q * 1.05);
    B.g.scale.set(sxk * land, syk * land, 1);
    // 分身 → 精致区块
    const mor = ease((q - 0.3) / 0.5);
    B.ghost.material.opacity = (1 - mor) * ease(q * 6);
    // 暗一档 / 最亮
    B.slabM.opacity = mor; B.slabM.color.setScalar(0.5 + 0.5 * a); B.slabM.emissiveIntensity = 0.2 + 0.7 * a;
    B.content.material.opacity = ease((q - 0.45) / 0.45); B.content.material.color.setScalar(0.62 + 0.38 * a);
    B.bRim.material.opacity = mor * (0.18 + 0.72 * a);
    B.glow.material.opacity = 0.55 * a * mor * (landed ? 1 : q);
    // 纸上对应区域亮起
    halos[i].material.opacity = 0.9 * ease((l - s + 4) / 8) * (a > 0 ? a : 0) * (1 - fin * (i === focus ? 0.5 : 1));
    // 连线：纸上这一块的右沿 → 网页里这一块的左沿
    const d = ease((l - s - FLY * 0.55) / 12);
    if (d <= 0) return;
    v.set((B.R[0] + B.R[2]) / PX - SW / 2 + 0.03, SH / 2 - (B.R[1] + B.R[3] / 2) / PX, sface + 0.01); sheet.localToWorld(v);
    v2.set(-B.bw / 2 - 0.02, slotY[i], face + 0.05); win.localToWorld(v2);
    const p0 = toScreen(v, cam, W, H), p1 = toScreen(v2, cam, W, H), dx = (p1[0] - p0[0]) * 0.5;
    const bz = t => { const u = 1 - t, A = u * u * u, Bq = 3 * u * u * t, Cq = 3 * u * t * t, Dq = t * t * t;
      return [A * p0[0] + Bq * (p0[0] + dx) + Cq * (p1[0] - dx) + Dq * p1[0], A * p0[1] + Bq * p0[1] + Cq * p1[1] + Dq * p1[1]]; };
    const op = (0.45 + 0.55 * a) * (1 - 0.35 * fin * (i === focus ? 0 : 1));
    const lc = [169 + 43 * a, 205 + 29 * a, 239 - 31 * a].map(Math.round).join(',');   // 雾蓝 → 薄荷，按被讲程度混
    lx.strokeStyle = `rgba(${lc},${op.toFixed(4)})`; lx.lineWidth = 1.5 + 0.9 * a;
    lx.beginPath(); for (let k = 0; k <= 32; k++) { const p = bz(d * k / 32); k ? lx.lineTo(p[0], p[1]) : lx.moveTo(p[0], p[1]); } lx.stroke();
    const dot = (p, rr, col, o) => { if (o <= 0) return; lx.fillStyle = col; lx.globalAlpha = o; lx.beginPath(); lx.arc(p[0], p[1], rr, 0, Math.PI * 2); lx.fill(); lx.globalAlpha = 1; };
    dot(p0, 3 + 1.5 * a, RAMP[1], op);
    dot(p1, 3 + 1.5 * a, '#eafff6', op * ease((d - 0.85) / 0.15));
  });

  // ---------- 落影 ----------
  shadow.position.set(0, -WH / 2 - 0.7, -0.2);
  shadow.material.opacity = 0.85 * Math.min(sa, 1);
  r.render(scene, cam);
}
