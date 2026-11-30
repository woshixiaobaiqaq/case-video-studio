// templateGrid：模板墙放大改写（讲“模板市场里挑一个现成模板，一句话改成自己的生意”）。
// 动作参考 动效模板库「Bolt Template Marketplace｜模板市场」（motion-7d2376c5）：矩阵负责选择，单页负责证明；改造前后保留版式对应。代码自写，不用其配色和英文文案。
// 做法：
//   · 模板墙 = 5×3 张有厚度的石墨实体卡（圆角盒 + 清漆），卡面是各不相同的网页缩略图（落地页 / 商店 / 博客 / 约课日历 / 数据面板 / 作品集），
//     颜色沿墙从左到右在雾蓝→薄荷色阶上取；墙整体压暗一档，浅色面只占卡面一小块。第 1 帧起逐张浮起，10 帧内整墙到位。
//   · 浏览：一道柔光带沿墙斜向扫过，扫到的卡略抬起、亮一点，最后停在被选中的那张（focus）。
//   · 选中：那张抬起变亮，背后一团同色柔光；其余退暗、后退。随后它沿弧线飞到前景正中放大成完整网页，转正面向镜头。
//   · 改写：一条薄荷色柔光线自上而下扫过页面，线上方已是新内容（标题 / 副标题 / 三个卖点 / 配图 / 按钮 / 配色都换成新的），
//     线下方还是原模板；版式位置保持不变，观众能看出改了什么。改完一道斜向反光扫过，背光由雾蓝换成薄荷。
//   · 亮边：卡面边缘一条细亮边，沿对角线由亮到几乎透明渐隐（不是匀色白框）。
// 吃素材：写 img（input.json 里 images 的键）时，改写后的整页换成这张真实截图（同样由扫描线自上而下揭开）；元素上同时写 "images": [键]。
// 参数：x, y, w, h（元素框）；from（原模板：字符串 = 标题，或 { title, sub, items:[三个卖点] }，必填）；to（改写后，同上，必填）；
//       focus（被选中的卡在墙里的下标 0–14，按行从左到右，默认 8）；img（可选，改写后的真实截图）；
//       时间参数都是相对 f0 的帧数：pickAt（选中，默认 40）、zoomAt（开始飞到前景，默认 52）、rewriteAt（开始改写，默认 98）。
// 全部状态只由帧号决定：不用时钟、不用 Math.random（种子随机）；卡面贴图只在“改写进度 / 反光位置”变化时重画，结果只取决于帧号。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, TEXT } from '../three3d.js';

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'templateGrid') {
    const s = [e.from, e.to].map(norm).map(o => o.title + o.sub + o.items.join('')).join('');
    await document.fonts.load(`400 80px ${TEXT.serif}`, s).catch(() => {});
    await document.fonts.load(`300 40px ${TEXT.sans}`, s).catch(() => {});
    if (e.img && !TEX[e.img]) TEX[e.img] = await L.loadAsync('assets/' + e.img + '.jpg').catch(() => null);
  }
}

function norm(o) {
  if (typeof o === 'string') o = { title: o };
  o = o || {};
  return { title: String(o.title || ''), sub: String(o.sub || ''), items: (o.items || []).slice(0, 3).map(String) };
}
const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const PAL = {   // 原模板偏雾蓝，改写后偏薄荷（都在规范色阶里）
  old: { a: '#96b5d8', b: '#a9cdef', c: '#a9d8de', deep: '#1c3a5c', grad: ['#ffffff', '#c6dcf2', '#a9cdef'] },
  neu: { a: '#b7e1d1', b: '#d4ead0', c: '#a9d8de', deep: '#1b4a44', grad: ['#ffffff', '#d4ead0', '#b7e1d1'] },
};
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const rr = (c, x, y, w, hh, r) => { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const lin = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
const canvasTex = (cv, r) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
const basic = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...o });
const mkCanvas = (w, hh) => { const cv = document.createElement('canvas'); cv.width = Math.round(w); cv.height = Math.round(hh); return cv; };

// 卡面底 + 细亮边（沿对角线由亮到几乎透明，不是匀色白框）
function cardBase(c, W, H, R, edgeA) {
  rr(c, 0, 0, W, H, R); c.fillStyle = lin(c, 0, 0, 0, H, ['#141d27', '#0a1016']); c.fill();
  c.lineWidth = Math.max(2, W * 0.0026);
  c.strokeStyle = lin(c, 0, 0, W, H, [rgba('#e6f4f0', edgeA), rgba(RAMP[1], edgeA * 0.45), rgba(RAMP[3], edgeA * 0.08), rgba(RAMP[4], edgeA * 0.3)]);
  rr(c, c.lineWidth / 2, c.lineWidth / 2, W - c.lineWidth, H - c.lineWidth, R - c.lineWidth / 2); c.stroke();
}

// ───── 墙上的缩略图：六种网页版式，没有字，只有有含义的图形 ─────
function drawThumb(c, W, H, kind, t, rnd) {
  const R = W * 0.05, P = W * 0.06; cardBase(c, W, H, R, 0.55);
  const col = k => RAMP[clamp(Math.round(t * 3) + k, 0, 4)];
  const bar = (x, y, w, hh, f) => { rr(c, x, y, w, hh, hh / 2); c.fillStyle = f; c.fill(); };
  const dim = 'rgba(210,215,222,.26)';
  c.save(); rr(c, 0, 0, W, H, R); c.clip();
  // 顶栏：小圆点 + 三段导航
  c.beginPath(); c.arc(P + H * 0.03, P * 0.9, H * 0.03, 0, 7); c.fillStyle = col(1); c.fill();
  for (let k = 0; k < 3; k++) bar(W * 0.55 + k * W * 0.12, P * 0.8, W * 0.08, H * 0.03, dim);
  const y0 = P * 1.7, ih = H - y0 - P;
  if (kind === 0) {          // 落地页：左字右图
    bar(P, y0 + ih * 0.08, W * 0.4, H * 0.07, 'rgba(242,251,247,.7)'); bar(P, y0 + ih * 0.3, W * 0.3, H * 0.04, dim); bar(P, y0 + ih * 0.42, W * 0.24, H * 0.04, dim);
    bar(P, y0 + ih * 0.6, W * 0.16, H * 0.08, col(1));
    rr(c, W * 0.54, y0, W * 0.4, ih * 0.72, R * 0.6); c.fillStyle = lin(c, W * 0.54, y0, W * 0.94, y0 + ih * 0.72, [col(0), col(2)]); c.fill();
    for (let k = 0; k < 3; k++) { rr(c, P + k * (W - 2 * P) / 3, y0 + ih * 0.82, (W - 2 * P) / 3 - W * 0.02, ih * 0.18, R * 0.4); c.fillStyle = 'rgba(150,181,216,.14)'; c.fill(); }
  } else if (kind === 1) {   // 商店：2×3 商品格
    for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { const w = (W - 2 * P) / 3 - W * 0.025, x = P + a * (w + W * 0.025), y = y0 + b * ih * 0.5;
      rr(c, x, y, w, ih * 0.34, R * 0.4); c.fillStyle = (a + b) % 2 ? 'rgba(150,181,216,.18)' : lin(c, x, y, x + w, y + ih * 0.34, [col(0), col(1)]); c.fill();
      bar(x, y + ih * 0.38, w * 0.6, H * 0.03, dim); }
  } else if (kind === 2) {   // 博客：大头图 + 文章列表
    rr(c, P, y0, W * 0.46, ih, R * 0.6); c.fillStyle = lin(c, P, y0, P + W * 0.46, y0 + ih, [col(1), col(0)]); c.fill();
    for (let k = 0; k < 5; k++) { bar(W * 0.56, y0 + k * ih * 0.2, W * (0.22 + rnd() * 0.16), H * 0.035, k ? dim : 'rgba(242,251,247,.6)'); bar(W * 0.56, y0 + k * ih * 0.2 + H * 0.06, W * 0.3, H * 0.022, 'rgba(210,215,222,.14)'); }
  } else if (kind === 3) {   // 约课日历：7×4 格，几格亮
    for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) { const w = (W - 2 * P) / 7 - W * 0.012, hh = ih / 4 - H * 0.025, on = rnd() < 0.18;
      rr(c, P + a * (w + W * 0.012), y0 + b * (hh + H * 0.025), w, hh, R * 0.25); c.fillStyle = on ? col(1) : 'rgba(150,181,216,.12)'; c.fill(); }
  } else if (kind === 4) {   // 数据面板：折线 + 柱
    rr(c, P, y0, W * 0.56, ih, R * 0.5); c.fillStyle = 'rgba(150,181,216,.1)'; c.fill();
    c.beginPath(); for (let k = 0; k <= 8; k++) { const x = P + W * 0.03 + k * W * 0.5 / 8, y = y0 + ih * (0.8 - 0.55 * (k / 8) - 0.12 * Math.sin(k * 1.7)); k ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.strokeStyle = col(2); c.lineWidth = H * 0.025; c.lineJoin = 'round'; c.stroke();
    for (let k = 0; k < 4; k++) { const hh = ih * (0.3 + 0.16 * k); rr(c, W * 0.66 + k * W * 0.07, y0 + ih - hh, W * 0.05, hh, R * 0.2); c.fillStyle = k === 3 ? col(1) : 'rgba(150,181,216,.22)'; c.fill(); }
  } else {                   // 作品集：错落图块
    const cw = (W - 2 * P) / 3 - W * 0.02;
    for (let a = 0; a < 3; a++) { let y = y0 - (a === 1 ? ih * 0.12 : 0); for (let b = 0; b < 3; b++) { const hh = ih * (0.32 + 0.14 * ((a + b) % 2)); rr(c, P + a * (cw + W * 0.03), y, cw, hh, R * 0.4); c.fillStyle = (a + b) % 3 === 0 ? lin(c, 0, y, 0, y + hh, [col(1), col(0)]) : 'rgba(150,181,216,.16)'; c.fill(); y += hh + W * 0.02; } }
  }
  c.restore();
}

// ───── 被选中的那张：完整网页（原模板 / 改写后两版同一版式） ─────
function drawPage(c, W, H, s, pal, img) {
  const R = W * 0.026, P = W * 0.055;
  cardBase(c, W, H, R, 0.95);
  c.save(); rr(c, 0, 0, W, H, R); c.clip();
  { const g = c.createLinearGradient(0, 0, W * 0.6, H); g.addColorStop(0, 'rgba(169,205,239,.07)'); g.addColorStop(0.45, 'rgba(169,216,222,.02)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  if (img && img.image) {   // 吃素材：整页换成真实截图（铺满，上沿留一条顶栏）
    const im = img.image, a = im.width / im.height, A0 = W / H; let sw = im.width, sh = im.height, sx = 0, sy = 0;
    if (a > A0) { sw = im.height * A0; sx = (im.width - sw) / 2; } else { sh = im.width / A0; sy = (im.height - sh) / 2; }
    c.drawImage(im, sx, sy, sw, sh, 0, 0, W, H); c.restore(); return;
  }
  // 顶栏：标志点 + 导航（短灰条）+ 一枚小按钮
  const ny = H * 0.075;
  c.beginPath(); c.arc(P + H * 0.018, ny, H * 0.018, 0, 7); c.fillStyle = lin(c, P, ny - 10, P + H * 0.04, ny + 10, [pal.a, pal.b]); c.fill();
  for (let k = 0; k < 3; k++) { rr(c, W * 0.5 + k * W * 0.09, ny - H * 0.008, W * 0.06, H * 0.016, H * 0.008); c.fillStyle = 'rgba(210,215,222,.22)'; c.fill(); }
  rr(c, W - P - W * 0.1, ny - H * 0.022, W * 0.1, H * 0.044, H * 0.022); c.strokeStyle = rgba(pal.b, 0.6); c.lineWidth = 2; c.stroke();
  // 首屏左：标题（宋体渐变）+ 副标题 + 主按钮
  const tx = P, ty = H * 0.27, tfs = W * 0.068;
  c.textBaseline = 'middle'; c.font = `400 ${tfs}px ${TEXT.serif}`;
  const tw = Math.min(W * 0.46, c.measureText(s.title).width);
  c.fillStyle = lin(c, tx, 0, tx + Math.max(tw, W * 0.3), 0, pal.grad);
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = W * 0.008; c.fillText(s.title, tx, ty, W * 0.46); c.shadowBlur = 0;
  if (s.sub) { c.font = `300 ${W * 0.033}px ${TEXT.sans}`; c.fillStyle = TEXT.note; c.globalAlpha = 0.85; c.fillText(s.sub, tx + W * 0.003, ty + tfs * 1.02, W * 0.44); c.globalAlpha = 1; }
  const by = ty + tfs * 1.85; rr(c, tx, by, W * 0.15, H * 0.085, H * 0.0425); c.fillStyle = lin(c, tx, by, tx + W * 0.15, by, [pal.a, pal.b]); c.fill();
  rr(c, tx + W * 0.03, by + H * 0.036, W * 0.09, H * 0.014, H * 0.007); c.fillStyle = rgba(pal.deep, 0.75); c.fill();
  // 首屏右：配图（渐变底 + 柔光 + 主体剪影）
  const ix = W * 0.55, iy = H * 0.15, iw = W * 0.395, ih = H * 0.44;
  rr(c, ix, iy, iw, ih, R * 0.8); c.save(); c.clip();
  c.fillStyle = lin(c, ix, iy, ix + iw, iy + ih, [pal.a, pal.c, pal.b]); c.fillRect(ix, iy, iw, ih);
  const og = c.createRadialGradient(ix + iw * 0.75, iy + ih * 0.25, 0, ix + iw * 0.75, iy + ih * 0.25, iw * 0.5); og.addColorStop(0, 'rgba(242,251,247,.75)'); og.addColorStop(1, 'rgba(242,251,247,0)'); c.fillStyle = og; c.fillRect(ix, iy, iw, ih);
  c.fillStyle = rgba(pal.deep, 0.78);
  if (pal === PAL.old) {   // 原模板配图：山与日（通用素材图）
    c.beginPath(); c.arc(ix + iw * 0.72, iy + ih * 0.3, ih * 0.1, 0, 7); c.fillStyle = 'rgba(242,251,247,.85)'; c.fill(); c.fillStyle = rgba(pal.deep, 0.75);
    c.beginPath(); c.moveTo(ix, iy + ih); c.lineTo(ix + iw * 0.32, iy + ih * 0.45); c.lineTo(ix + iw * 0.55, iy + ih * 0.75); c.lineTo(ix + iw * 0.72, iy + ih * 0.55); c.lineTo(ix + iw, iy + ih * 0.9); c.lineTo(ix + iw, iy + ih); c.fill();
  } else {                 // 改写后配图：一只猫的剪影（宠物头像）
    const cx = ix + iw * 0.5, cy = iy + ih * 0.52, r0 = ih * 0.2;
    c.beginPath(); c.ellipse(cx, iy + ih * 1.02, iw * 0.26, ih * 0.3, 0, Math.PI, 0); c.fill();
    c.beginPath(); c.arc(cx, cy, r0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(cx - r0 * 0.95, cy - r0 * 0.25); c.lineTo(cx - r0 * 0.75, cy - r0 * 1.45); c.lineTo(cx - r0 * 0.2, cy - r0 * 0.9); c.fill();
    c.beginPath(); c.moveTo(cx + r0 * 0.95, cy - r0 * 0.25); c.lineTo(cx + r0 * 0.75, cy - r0 * 1.45); c.lineTo(cx + r0 * 0.2, cy - r0 * 0.9); c.fill();
    c.fillStyle = 'rgba(242,251,247,.9)'; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(cx + d * r0 * 0.38, cy - r0 * 0.05, r0 * 0.09, r0 * 0.13, 0, 0, 7); c.fill(); }
  }
  c.restore();
  // 下方三个卖点：深色块 + 一枚色点 + 一行中文
  const fy = H * 0.67, fh = H * 0.25, fw = (W - 2 * P - W * 0.04) / 3;
  for (let k = 0; k < 3; k++) {
    const fx = P + k * (fw + W * 0.02);
    rr(c, fx, fy, fw, fh, R * 0.6); c.fillStyle = 'rgba(150,181,216,.08)'; c.fill(); c.strokeStyle = 'rgba(169,205,239,.12)'; c.lineWidth = 2; c.stroke();
    c.beginPath(); c.arc(fx + fw * 0.12, fy + fh * 0.3, fh * 0.1, 0, 7); c.fillStyle = [pal.a, pal.c, pal.b][k]; c.fill();
    if (s.items[k]) { c.font = `400 ${W * 0.035}px ${TEXT.serif}`; c.fillStyle = '#e4ecef'; c.fillText(s.items[k], fx + fw * 0.08, fy + fh * 0.64, fw * 0.86); }
    rr(c, fx + fw * 0.08, fy + fh * 0.82, fw * 0.5, fh * 0.05, fh * 0.025); c.fillStyle = 'rgba(210,215,222,.16)'; c.fill();
  }
  c.restore();
}

function glowCanvas(c0, c1, a0 = 0.6) {
  const cv = mkCanvas(512, 256), c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, `rgba(255,255,255,${a0})`); g.addColorStop(0.5, `rgba(255,255,255,${a0 * 0.3})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = lin(c, 0, 0, 512, 0, [c0, c1]); c.fillRect(0, 0, 512, 256);
  return cv;
}
function shadowCanvas() {
  const cv = mkCanvas(512, 256), c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(0.6, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); return cv;
}

const COLS = 5, ROWS = 3, TW = 1.96, TH = TW * 0.625, GAP = 0.26, BW = 8.4, BH = BW * 0.625, PX = 200, TPX = 210;
const BIG_S = 0.86;   // 放大后占元素框宽约六成，两侧还能看到退暗的墙
const KINDS = [0, 1, 2, 3, 4, 5, 2, 0, 1, 5, 3, 4, 1, 5, 0];

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05;
  const rnd = mulb(24);
  const root = new THREE.Group(); scene.add(root);
  const wall = new THREE.Group(); root.add(wall);
  const N = COLS * ROWS, focus = clamp(Math.round(e.focus ?? 8), 0, N - 1);
  const from = norm(e.from), to = norm(e.to);
  const bodyGeo = new RoundedBoxGeometry(TW, TH, 0.07, 3, 0.07);
  const cards = [];
  for (let i = 0; i < N; i++) {
    const a = i % COLS, b = Math.floor(i / COLS), t = a / (COLS - 1);
    const x = (a - (COLS - 1) / 2) * (TW + GAP), y = ((ROWS - 1) / 2 - b) * (TH + GAP);
    const s = (a + b * 0.55) / (COLS - 1 + (ROWS - 1) * 0.55);   // 斜向扫光的坐标
    if (i === focus) { cards.push({ i, a, b, x, y, s, focus: true }); continue; }
    const g = new THREE.Group(); wall.add(g);
    const bm = new THREE.MeshPhysicalMaterial({ color: 0x18212b, roughness: 0.48, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.35, envMapIntensity: 0.6, transparent: true });
    g.add(new THREE.Mesh(bodyGeo, bm));
    const cv = mkCanvas(TW * TPX, TH * TPX); drawThumb(cv.getContext('2d'), cv.width, cv.height, KINDS[i], t, rnd);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(TW - 0.01, TH - 0.01), basic(canvasTex(cv, r), { color: 0x000000 })); face.position.z = 0.037; face.renderOrder = 2; g.add(face);
    cards.push({ i, a, b, x, y, s, g, bm, face });
  }
  // 被选中的那张：按大尺寸建，在墙里时整体缩小
  const F = cards[focus];
  const big = new THREE.Group(); root.add(big);
  const bigBody = new THREE.Mesh(new RoundedBoxGeometry(BW, BH, 0.2, 4, 0.24), new THREE.MeshPhysicalMaterial({ color: 0x18212b, roughness: 0.42, metalness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.28, envMapIntensity: 0.75 }));
  big.add(bigBody);
  const cvO = mkCanvas(BW * PX, BH * PX), cvN = mkCanvas(BW * PX, BH * PX), cvF = mkCanvas(BW * PX, BH * PX);
  drawPage(cvO.getContext('2d'), cvO.width, cvO.height, from, PAL.old, null);
  drawPage(cvN.getContext('2d'), cvN.width, cvN.height, to, PAL.neu, e.img ? TEX[e.img] : null);
  const bigFace = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.02, BH - 0.02), basic(canvasTex(cvF, r), { color: 0x000000 })); bigFace.position.z = 0.102; bigFace.renderOrder = 3; big.add(bigFace);
  const haloA = new THREE.Mesh(new THREE.PlaneGeometry(BW * 1.3, BH * 1.55), basic(canvasTex(glowCanvas(RAMP[0], RAMP[2], 0.8), r), { blending: THREE.AdditiveBlending, opacity: 0 }));
  const haloB = new THREE.Mesh(new THREE.PlaneGeometry(BW * 1.3, BH * 1.55), basic(canvasTex(glowCanvas(RAMP[2], RAMP[4], 0.8), r), { blending: THREE.AdditiveBlending, opacity: 0 }));
  haloA.position.z = haloB.position.z = -0.6; haloA.renderOrder = haloB.renderOrder = 0; big.add(haloA, haloB);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(BW * 1.2, BH * 1.3), basic(canvasTex(shadowCanvas(), r), { opacity: 0 })); shadow.position.set(0.15, -0.35, -0.3); shadow.renderOrder = 1; big.add(shadow);
  // 灯
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.4); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(6, 2.5, -6); scene.add(rim);
  // 镜头：画面按 12×7.8 的设计框取景
  const S = Math.min(W / 12, H / 7.8), visH = H / S, cam = new THREE.PerspectiveCamera(26, W / H, 0.5, 200);
  cam.position.set(0, 0, visH / 2 / Math.tan(13 * Math.PI / 180)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const T = { pick: e.pickAt ?? 40, zoom: e.zoomAt ?? 52, rw: e.rewriteAt ?? 98 };
  return { n, st: { noCenter: true, r, scene, cam, root, wall, cards, F, big, bigFace, haloA, haloB, shadow, cvO, cvN, cvF, T, fkey: '',
    v: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), eu: new THREE.Euler() } };
}

const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };

// 合成被选中卡的卡面：原页 → 扫描线上方换成新页 → 线本身一道柔光 → 改完后一道斜向反光
function composeFace(st, rp, sheen) {
  const { cvO, cvN, cvF } = st, c = cvF.getContext('2d'), W = cvF.width, H = cvF.height;
  c.clearRect(0, 0, W, H); c.drawImage(cvO, 0, 0);
  if (rp > 0) {
    const y = H * rp; c.save(); c.beginPath(); c.rect(0, 0, W, y); c.clip(); c.drawImage(cvN, 0, 0); c.restore();
    if (rp < 1) {
      c.save(); rr(c, 0, 0, W, H, W * 0.026); c.clip();
      const bh = H * 0.16, g = c.createLinearGradient(0, y - bh, 0, y + bh * 0.25);
      g.addColorStop(0, 'rgba(212,234,208,0)'); g.addColorStop(0.8, 'rgba(212,234,208,.22)'); g.addColorStop(0.97, 'rgba(242,251,247,.85)'); g.addColorStop(1, 'rgba(212,234,208,0)');
      c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(0, y - bh, W, bh * 1.25);
      c.globalCompositeOperation = 'source-over'; c.restore();
    }
  }
  if (sheen > 0 && sheen < 1) {
    c.save(); rr(c, 0, 0, W, H, W * 0.026); c.clip(); c.globalCompositeOperation = 'lighter';
    const cx = -0.3 * W + sheen * 1.6 * W, g = c.createLinearGradient(cx - W * 0.12, 0, cx + W * 0.12, H * 0.35);
    g.addColorStop(0, 'rgba(212,234,208,0)'); g.addColorStop(0.5, 'rgba(225,242,236,.16)'); g.addColorStop(1, 'rgba(212,234,208,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
  }
}

export function update(e, st, f, l) {
  const { r, scene, cam, root, wall, cards, F, big, bigFace, haloA, haloB, shadow, T, v, q0, q1, eu } = st;
  // 整体姿态：墙斜放、略俯视；缓慢漂移
  root.rotation.set(0.012 * Math.sin(l / 50), -0.03 * ease(l / 200), 0);
  const pick = ease(clamp((l - T.pick) / 12)), zq = io(clamp((l - T.zoom) / 32));
  const od = ease(clamp((l - T.pick) / 16));
  wall.rotation.set(-0.2, 0.34 - 0.08 * ease(l / 120), 0.03);
  wall.position.set(0.35 - 0.3 * zq, 0.1 - 0.1 * zq, -0.3 - 1.2 * zq); wall.scale.setScalar(1 + 0.12 * zq);
  // 浏览扫光：从墙左侧扫向被选中的那张，停住
  const bandPos = -0.25 + (F.s + 0.25) * ease(clamp((l - 10) / 32)), bandI = ease(clamp((l - 8) / 10)) * (1 - 0.7 * od);
  for (const k of cards) {
    const q = ease(clamp((l - (k.a * 1.6 + k.b * 1.3)) / 10));
    const bump = Math.exp(-Math.pow((k.s - bandPos) / 0.12, 2)) * bandI;
    k.lift = 0.3 * bump; k.q = q;
    if (k.focus) continue;
    k.g.visible = q > 0.001;
    k.g.position.set(k.x, k.y - 0.35 * (1 - q), k.lift);
    k.g.scale.setScalar(0.9 + 0.1 * q);
    // 非主角整体压暗一档：入场 0.5，被扫到略亮；选中后其余退到 0.3，飞出后 0.2
    const lit = q * (0.4 + 0.5 * bump) * (1 - 0.45 * od) * (1 - 0.45 * zq);
    k.face.material.color.setScalar(lit); k.bm.opacity = q;
  }
  // 被选中的那张：墙里的姿态 → 前景正中
  wall.updateMatrix();
  const k0 = TW / BW, pq = F.q;
  v.set(F.x, F.y - 0.35 * (1 - pq), F.lift + 0.32 * pick).applyMatrix4(wall.matrix);   // big 和 wall 同在 root 下，用局部矩阵
  q0.copy(wall.quaternion);
  const tgt = new THREE.Vector3(0, 0.12, 1.35);
  big.position.copy(v).lerp(tgt, zq); big.position.z += 1.1 * Math.sin(Math.PI * zq);
  eu.set(-0.03 + 0.012 * Math.sin(l / 45), -0.05 + 0.02 * Math.sin(l / 60), 0); q1.setFromEuler(eu);
  big.quaternion.copy(q0).slerp(q1, zq);
  big.scale.setScalar((k0 + (BIG_S - k0) * zq) * (0.9 + 0.1 * pq) * (1 + 0.12 * pick * (1 - zq)));
  big.visible = pq > 0.001;
  const bright = pq * (0.4 + 0.5 * Math.exp(-Math.pow((F.s - bandPos) / 0.12, 2)) * bandI * (1 - pick) + 0.6 * pick);
  bigFace.material.color.setScalar(Math.min(1, bright));
  // 改写进度、改完后的反光
  const rp = io(clamp((l - T.rw) / 34)), sheen = clamp((l - T.rw - 40) / 24);
  haloA.material.opacity = (0.35 * pick + 0.4 * zq) * (1 - rp);
  haloB.material.opacity = (0.35 * pick + 0.4 * zq) * rp;
  shadow.material.opacity = 0.7 * zq;
  const fk = Math.round(rp * 120) + '_' + Math.round(sheen * 48);
  if (fk !== st.fkey) { composeFace(st, rp, sheen); bigFace.material.map.needsUpdate = true; st.fkey = fk; }
  r.domElement.style.opacity = String(ease(clamp(l / 3)));
  r.render(scene, cam);
}
