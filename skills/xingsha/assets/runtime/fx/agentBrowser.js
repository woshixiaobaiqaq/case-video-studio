// agentBrowser：代理操作浏览器（讲“AI 代理替人上网查资料、比价、填表、下单”）。
// 动作参考 动效模板库「Kimi Web Bridge」（motion-60f0411c：左边浏览器、右边执行反馈并排，输入 / 执行 / 结果互相对上）；只看节奏和构图，代码、配色、文案全部自写。
// 画面：左边一块石墨实体浏览器窗口（圆角挤出 + 倒角，深雾蓝 → 深青绿，正面亮边有明暗变化：左上受光最亮、往下渐隐），轻微侧转朝向右边的日志；
//   屏幕是 canvas 贴图（不走色调映射）：地址栏 + 网页。AI 光标是浮在屏幕上方的浅色实体箭头，带一圈薄荷柔光和落在网页上的柔影。
//   四段动作：1) 点搜索框、逐字打出关键词、点搜索；2) 跳到结果页，网页向上滚动，光标经过的那行微亮，停在要选的那家点下去；
//   3) 跳到采购单，依次点输入框、逐字填入；4) 点提交按钮，按钮变成“已下单”。
//   正在被操作的区域最亮（一圈从亮薄荷到透明渐变的亮边 + 柔光），网页其余部分压暗一档；聚焦框在各区域之间平滑移动。
//   右边一列中文执行日志（宋体渐变，无底板）逐行出现：正在做的一行最亮最大，做完的降一档带勾；一根很淡的细线把屏幕上的聚焦区连到当前日志。
// 逐帧状态只由帧号决定（l = f - f0），可正反 seek；没有随机。
// 参数：x, y, w, h；query（搜索关键词）；items（结果行 [{ name, price, note }]，3–5 行）；fields（采购单输入框 [{ label, value }]，1–2 个）；
//       logs（执行日志，最多 5 行，依次对应：搜索 / 比价滚动 / 选中 / 填表 / 提交）；
//       可选：pick（选中第几行，0 起，默认最后一行之前那行）；submit（按钮字，默认“提交订单”）；done（完成后按钮字，默认“已下单”）；
//       total（按钮左边的合计，如“合计 ¥4,300”）；site（地址栏站名，默认“货源批发站”）；img（images 键，结果行缩略图从这张图切片）。
// 时间线（相对 f0）：0 窗口已在画面里，0–16 抬起转正；28 点搜索框；30–54 打字；60 点搜索；62–72 换结果页；74–100 滚动；108 点选；
//   112–120 换采购单；130 / 154 点输入框并逐字填；178 点提交；182 起已下单。元素 f1 建议 ≥ f0+200。
// 搭素材：垫底（素材压暗虚化，元素铺满 1920×930）；或分屏（日志在外侧，元素放一半宽时日志会自动收窄字号）。
import { THREE, clamp, ease, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'agentBrowser' && e.img && !IMG[e.img]) IMG[e.img] = (await L.loadAsync('assets/' + e.img + '.jpg')).image;
}

// ───────── 时间线 ─────────
const T = { cur: 8, c1: 28, t0: 30, t1: 54, go: 60, pB: 62, sc0: 74, sc1: 100, pick: 108, pC: 112, f1: 130, f2: 154, sub: 178, done: 182 };
const STAGE = [T.c1, T.pB + 4, T.pick, T.pC + 10, T.sub];   // 每行日志出现的帧

const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
function rr(c, x, y, w, hh, r, keep) { r = Math.min(r, w / 2, hh / 2); if (!keep) c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const SERIF = sz => `400 ${sz}px ${TEXT.serif}`, SANS = sz => `${TEXT.sansWeight} ${sz}px ${TEXT.sans}`;
function gradText(c, x0, x1) { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; }
function check(c, x, y, s, col, lw) { c.beginPath(); c.moveTo(x - s * 0.42, y + s * 0.02); c.lineTo(x - s * 0.1, y + s * 0.32); c.lineTo(x + s * 0.45, y - s * 0.3); c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }

// ───────── 尺寸 ─────────
const CW = 1600, CH = 1000;                    // 屏幕贴图像素
const SW = 7.6, SH = SW * CH / CW;             // 屏幕（世界单位）
const BZ = 0.17, DEP = 0.24, R0 = 0.32;        // 边框、厚度、圆角
const BW = SW + BZ * 2, BH = SH + BZ * 2, ZS = DEP / 2 + 0.006;
const CUR = 0.5;                               // 光标高度（世界单位）
const ARROW = [[0, 0], [0, -16.2], [3.9, -12.5], [6.5, -18.3], [9.1, -17.2], [6.6, -11.6], [11.7, -11.6]];
const TOP = 112;                               // 地址栏高度（贴图像素）

// 页面布局（贴图像素；结果页 y 为滚动前）
const L = {
  search: [300, 430, 1000, 112], searchBtn: [1244, 486],
  rowY: 228, rowH: 168, rowGap: 22, scrollMax: 210,
  sumY: 146, field: i => [90, 384 + i * 196, 1420, 92], btn: [1100, 806, 410, 104],
};
const rowRect = (i, s) => [70, L.rowY + i * (L.rowH + L.rowGap) - s, 1460, L.rowH];

// ───────── 屏幕绘制 ─────────
function thumb(c, e, i, x, y, s) {
  c.save(); rr(c, x, y, s, s, 22); c.clip();
  if (e.img && IMG[e.img]) {
    const im = IMG[e.img], n = Math.max(3, (e.items || []).length), sw = im.width / n, sh = Math.min(im.height, sw);
    c.drawImage(im, sw * i, (im.height - sh) / 2, sw, sh, x, y, s, s);
  } else {   // 无图时：一只简笔的杯子（雾蓝 → 薄荷），每行色相略不同
    let g = c.createLinearGradient(x, y, x + s, y + s); g.addColorStop(0, '#1d3046'); g.addColorStop(1, '#1a3a37'); c.fillStyle = g; c.fillRect(x, y, s, s);
    const k = i / 4, cx = x + s / 2, top = y + s * 0.26, bw = s * 0.34;
    g = c.createLinearGradient(cx - bw, 0, cx + bw, 0); g.addColorStop(0, k < 0.5 ? '#7fa8dc' : '#7fbcc4'); g.addColorStop(1, k < 0.5 ? '#a9d8de' : '#c4e8bc');
    c.beginPath(); c.moveTo(cx - bw / 2, top); c.lineTo(cx + bw / 2, top); c.lineTo(cx + bw * 0.42, y + s * 0.8); c.lineTo(cx - bw * 0.42, y + s * 0.8); c.closePath(); c.fillStyle = g; c.fill();
    rr(c, cx - bw * 0.56, top - s * 0.09, bw * 1.12, s * 0.09, 6); c.fillStyle = '#d4ead0'; c.globalAlpha *= 0.85; c.fill();
  }
  c.restore();
  c.lineWidth = 1.5; c.strokeStyle = 'rgba(169,205,239,.22)'; rr(c, x, y, s, s, 22); c.stroke();
}

function caret(c, x, y, hh, l) { if (Math.floor(l / 8) % 2 === 0) { c.fillStyle = '#a9d8de'; c.fillRect(x + 4, y - hh / 2, 3.5, hh); } }
const typed = (s, a, b, l) => { const ch = [...String(s || '')]; return ch.slice(0, Math.floor(clamp((l - a) / (b - a)) * ch.length + 1e-6)).join(''); };

function pageA(c, e, l) {
  c.textBaseline = 'middle'; c.textAlign = 'center';
  c.font = SERIF(66); c.fillStyle = gradText(c, 560, 1040); c.fillText('今天要找什么货', CW / 2, 300);
  const [x, y, w, hh] = L.search;
  rr(c, x, y, w, hh, hh / 2); c.fillStyle = 'rgba(169,205,239,.08)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(169,205,239,.34)'; c.stroke();
  c.beginPath(); c.arc(x + 62, y + hh / 2, 17, 0, Math.PI * 2); c.moveTo(x + 75, y + hh / 2 + 13); c.lineTo(x + 88, y + hh / 2 + 26); c.strokeStyle = 'rgba(169,216,222,.7)'; c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
  c.textAlign = 'left';
  const q = typed(e.query, T.t0, T.t1, l);
  if (!q && l < T.t0) { c.font = SANS(40); c.fillStyle = 'rgba(174,188,203,.5)'; c.fillText('输入商品名', x + 112, y + hh / 2 + 2); }
  else { c.font = SERIF(48); c.fillStyle = '#eef4f2'; c.fillText(q, x + 112, y + hh / 2 + 2); if (l < T.go) caret(c, x + 112 + c.measureText(q).width, y + hh / 2, 54, l); }
  // 搜索键：打完字后亮起，点下时缩一下
  const live = smooth(T.t1 - 2, T.t1 + 4, l), press = Math.exp(-Math.pow((l - T.go) / 3, 2));
  const [bx, by] = L.searchBtn, br = 38 * (1 - 0.1 * press);
  c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); const g = c.createLinearGradient(bx - br, by - br, bx + br, by + br); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#b7e1d1');
  c.globalAlpha = 0.3 + 0.7 * live; c.fillStyle = g; c.fill(); c.globalAlpha = 1;
  c.beginPath(); c.moveTo(bx - 14, by); c.lineTo(bx + 13, by); c.moveTo(bx + 2, by - 12); c.lineTo(bx + 14, by); c.lineTo(bx + 2, by + 12); c.strokeStyle = '#0b1a24'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
  c.font = SANS(40); c.fillStyle = 'rgba(174,188,203,.6)'; c.textAlign = 'center';
  c.fillText(e.hint || '最近常搜：保温杯　收纳盒　宠物梳', CW / 2, 640);
  c.textAlign = 'left';
}

function pageB(c, e, l, s, hover, pickOn) {
  const items = e.items || [], pick = pickIndex(e);
  c.textBaseline = 'middle'; c.font = SANS(40); c.fillStyle = 'rgba(210,215,222,.75)';
  c.fillText(e.resultNote || `共 ${Math.max(items.length, 24)} 家供应商　按综合排序`, 90, 170 - s);
  items.forEach((it, i) => {
    const [x, y, w, hh] = rowRect(i, s);
    if (y > CH || y + hh < TOP) return;
    const hv = Math.max(hover[i] || 0, i === pick ? pickOn : 0);
    rr(c, x, y, w, hh, 26); c.fillStyle = `rgba(169,205,239,${(0.045 + 0.06 * hv).toFixed(3)})`; c.fill();
    thumb(c, e, i, x + 22, y + 18, hh - 36);
    c.font = SERIF(50); c.fillStyle = hv > 0.5 ? gradText(c, x + 190, x + 700) : '#dfe8ee'; c.fillText(String(it.name || ''), x + 190, y + 58);
    c.font = SANS(40); c.fillStyle = 'rgba(210,215,222,.72)'; c.fillText(String(it.note || ''), x + 190, y + 120);
    c.font = SERIF(62); c.textAlign = 'right'; c.fillStyle = hv > 0.5 ? gradText(c, x + w - 260, x + w - 40) : '#c9d6df'; c.fillText(String(it.price || ''), x + w - 40, y + hh / 2 + 4); c.textAlign = 'left';
    if (i === pick && pickOn > 0.5) { const q = ease((pickOn - 0.5) * 2); c.globalAlpha = q; c.beginPath(); c.arc(x + w - 290, y + hh / 2, 22, 0, Math.PI * 2); c.fillStyle = '#b7e1d1'; c.fill(); check(c, x + w - 290, y + hh / 2, 24, '#0b1f1c', 5); c.globalAlpha = 1; }
  });
}

function pageC(c, e, l) {
  const items = e.items || [], it = items[pickIndex(e)] || {}, fields = (e.fields || []).slice(0, 2);
  c.textBaseline = 'middle';
  thumb(c, e, pickIndex(e), 90, L.sumY, 132);
  c.font = SERIF(48); c.fillStyle = gradText(c, 260, 760); c.fillText(String(it.name || ''), 260, L.sumY + 44);
  c.font = SANS(40); c.fillStyle = 'rgba(210,215,222,.72)'; c.fillText(String(it.note || ''), 260, L.sumY + 102);
  c.font = SERIF(62); c.textAlign = 'right'; c.fillStyle = '#d8e4ea'; c.fillText(String(it.price || ''), 1510, L.sumY + 66); c.textAlign = 'left';
  c.fillStyle = 'rgba(169,205,239,.16)'; c.fillRect(90, 316, 1420, 1.5);
  fields.forEach((fd, i) => {
    const [x, y, w, hh] = L.field(i), fc = i ? T.f2 : T.f1;
    c.font = SANS(40); c.fillStyle = 'rgba(210,215,222,.8)'; c.fillText(String(fd.label || ''), x + 4, y - 34);
    rr(c, x, y, w, hh, 20); c.fillStyle = 'rgba(169,205,239,.06)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(169,205,239,.28)'; c.stroke();
    const v = typed(fd.value, fc + 2, fc + 16, l);
    c.font = SERIF(48); c.fillStyle = '#eef4f2'; c.fillText(v, x + 34, y + hh / 2 + 2);
    if (l >= fc && l < fc + 22) caret(c, x + 34 + c.measureText(v).width, y + hh / 2, 52, l);
  });
  // 合计 + 提交键（点下后变成“已下单”）
  const [bx, by, bw, bh] = L.btn, dn = smooth(T.done, T.done + 8, l), press = Math.exp(-Math.pow((l - T.sub) / 3, 2));
  if (e.total) { c.font = SERIF(54); c.textAlign = 'right'; c.fillStyle = gradText(c, bx - 420, bx - 50); c.fillText(String(e.total), bx - 50, by + bh / 2 + 4); c.textAlign = 'left'; }
  c.save(); c.translate(bx + bw / 2, by + bh / 2); c.scale(1 - 0.05 * press, 1 - 0.05 * press); c.translate(-bx - bw / 2, -by - bh / 2);
  rr(c, bx, by, bw, bh, 26); const g = c.createLinearGradient(bx, by, bx + bw, by + bh); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#c4e8bc');
  c.globalAlpha = 0.72 + 0.28 * dn; c.shadowColor = 'rgba(183,225,209,.7)'; c.shadowBlur = 40 * dn; c.fillStyle = g; c.fill(); c.shadowBlur = 0; c.globalAlpha = 1;
  c.textAlign = 'center'; c.font = SERIF(46); c.fillStyle = '#0b1c22';
  if (dn < 0.5) { c.globalAlpha = 1 - dn * 2; c.fillText(String(e.submit || '提交订单'), bx + bw / 2, by + bh / 2 + 3); }
  else { c.globalAlpha = (dn - 0.5) * 2; const t = String(e.done || '已下单'), tw = c.measureText(t).width; check(c, bx + bw / 2 - tw / 2 - 12, by + bh / 2 + 2, 30, '#0b1c22', 5.5); c.fillText(t, bx + bw / 2 + 22, by + bh / 2 + 3); }
  c.restore(); c.globalAlpha = 1; c.textAlign = 'left';
}

const pickIndex = e => { const n = (e.items || []).length; return clamp(e.pick ?? Math.max(0, n - 2), 0, Math.max(0, n - 1)) | 0; };

// 光标（贴图像素坐标）关键帧：[帧, x, y]，帧间 io 缓动
function cursorKeys(e) {
  const pr = rowRect(pickIndex(e), L.scrollMax), f0 = L.field(0), f1 = L.field(1), nf = (e.fields || []).length;
  const k = [[T.cur, 1180, 860], [T.c1 - 3, 760, 500], [T.t1 + 1, 760, 500], [T.go - 3, L.searchBtn[0] + 6, L.searchBtn[1] + 4], [T.go + 6, L.searchBtn[0] + 6, L.searchBtn[1] + 4],
    [T.sc0, 900, 560], [T.sc1, 900, 560], [T.pick - 3, pr[0] + 820, pr[1] + pr[3] / 2 + 10], [T.pC + 4, pr[0] + 820, pr[1] + pr[3] / 2 + 10],
    [T.f1 - 3, f0[0] + 560, f0[1] + 56], [T.f1 + 16, f0[0] + 560, f0[1] + 56]];
  if (nf > 1) k.push([T.f2 - 3, f1[0] + 560, f1[1] + 56], [T.f2 + 16, f1[0] + 560, f1[1] + 56]);
  k.push([T.sub - 3, L.btn[0] + L.btn[2] * 0.62, L.btn[1] + L.btn[3] * 0.62], [T.sub + 4, L.btn[0] + L.btn[2] * 0.62, L.btn[1] + L.btn[3] * 0.62], [T.sub + 24, 560, 700]);
  return k;
}
function cursorAt(K, l) {
  if (l <= K[0][0]) return [K[0][1], K[0][2]];
  for (let i = 1; i < K.length; i++) if (l <= K[i][0]) { const a = K[i - 1], b = K[i], t = io((l - a[0]) / (b[0] - a[0])); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + Math.sin(Math.PI * t) * -26 * Math.min(1, Math.abs(b[1] - a[1]) / 400)]; }
  const z = K[K.length - 1]; return [z[1], z[2]];
}
const CLICKS = e => [T.c1, T.go, T.pick, T.f1, ...((e.fields || []).length > 1 ? [T.f2] : []), T.sub];

// 聚焦框（贴图像素）：当前被操作的区域
function focusRect(e, l, s) {
  const nf = (e.fields || []).length, keys = [
    [0, L.search], [T.go + 4, null], [T.sc0 - 4, 'hover'], [T.sc1 + 2, rowRect(pickIndex(e), L.scrollMax)], [T.pC + 2, null],
    [T.f1 - 6, L.field(0)], ...(nf > 1 ? [[T.f2 - 6, L.field(1)]] : []), [T.sub - 8, L.btn]];
  let cur = null, prev = null, at = 0;
  for (const [kf, r] of keys) if (l >= kf) { prev = cur; cur = r; at = kf; }
  const res = r => r === 'hover' ? hoverRow(e, s) : r;
  const A = res(prev), B = res(cur), t = io((l - at) / 9);
  if (!B) return A && t < 1 ? { r: A, k: 1 - t } : null;
  if (!A) return { r: B, k: t };
  return { r: A.map((v, i) => v + (B[i] - v) * t), k: 1 };
}
function hoverRow(e, s) { const n = (e.items || []).length; let best = 0, bd = 1e9; for (let i = 0; i < n; i++) { const r = rowRect(i, s), d = Math.abs(r[1] + r[3] / 2 - 560); if (d < bd) { bd = d; best = i; } } return rowRect(best, s); }

let SHADOW = null;
function cursorShadow() {
  if (SHADOW) return SHADOW;
  const px = (CUR / SW * CW) / 18.3, cv = document.createElement('canvas'); cv.width = cv.height = 220; const g = cv.getContext('2d');
  g.filter = 'blur(10px)'; g.fillStyle = 'rgba(2,8,14,1)'; g.beginPath(); ARROW.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](40 + p[0] * px, 40 - p[1] * px)); g.closePath(); g.fill();
  return (SHADOW = cv);
}

function drawScreen(st, e, l) {
  const c = st.S.c, s = L.scrollMax * io((l - T.sc0) / (T.sc1 - T.sc0));
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CW, CH);
  c.save(); rr(c, 0, 0, CW, CH, 34); c.clip();
  let g = c.createLinearGradient(0, 0, CW, CH); g.addColorStop(0, '#0f1b28'); g.addColorStop(1, '#0d1c1d'); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
  g = c.createRadialGradient(CW * 0.4, CH * 0.35, 0, CW * 0.4, CH * 0.35, CW * 0.75); g.addColorStop(0, 'rgba(150,181,216,.10)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
  // 页面：A → B → C 交叉淡换 + 轻微上移（像跳到新页面）
  const aB = smooth(T.pB, T.pB + 10, l), aC = smooth(T.pC, T.pC + 8, l);
  const hover = {}; const n = (e.items || []).length;
  for (let i = 0; i < n; i++) { const r = rowRect(i, s), d = Math.abs(r[1] + r[3] / 2 - 560); hover[i] = (l > T.sc0 - 4 && l < T.sc1 + 4) ? clamp(1 - d / 140) : 0; }
  const pickOn = smooth(T.pick - 2, T.pick + 6, l);
  c.save(); c.beginPath(); c.rect(0, TOP, CW, CH - TOP); c.clip();
  if (aB < 1) { c.globalAlpha = 1 - aB; c.translate(0, -30 * aB); pageA(c, e, l); c.setTransform(1, 0, 0, 1, 0, 0); }
  if (aB > 0 && aC < 1) { c.globalAlpha = aB * (1 - aC); c.translate(0, 40 * (1 - aB) - 30 * aC); pageB(c, e, l, s, hover, pickOn); c.setTransform(1, 0, 0, 1, 0, 0); }
  if (aC > 0) { c.globalAlpha = aC; c.translate(0, 40 * (1 - aC)); pageC(c, e, l); c.setTransform(1, 0, 0, 1, 0, 0); }
  c.globalAlpha = 1;
  // 压暗：聚焦框外整页暗一档；框上一圈从亮薄荷到透明的渐变亮边 + 柔光
  const F = focusRect(e, l, s), dim = smooth(16, 30, l) * (F ? 1 : 0.4);
  st.F = F;
  if (F) {
    const [x, y, w, hh] = F.r, rad = Math.min(30, hh / 2), k = F.k;
    c.beginPath(); c.rect(0, 0, CW, CH); rr(c, x - 10, y - 10, w + 20, hh + 20, rad + 8, true);
    c.fillStyle = `rgba(4,9,14,${(0.44 * dim * k).toFixed(3)})`; c.fill('evenodd');
    rr(c, x - 10, y - 10, w + 20, hh + 20, rad + 8); c.fillStyle = `rgba(169,216,222,${(0.045 * dim * k).toFixed(3)})`; c.fill();
    c.shadowColor = `rgba(169,216,222,${(0.55 * k * dim).toFixed(3)})`; c.shadowBlur = 34;
    g = c.createLinearGradient(x, y, x + w * 0.9, y + hh); g.addColorStop(0, `rgba(242,251,247,${(0.95 * k * dim).toFixed(3)})`); g.addColorStop(0.45, `rgba(169,216,222,${(0.5 * k * dim).toFixed(3)})`); g.addColorStop(1, `rgba(169,205,239,${(0.08 * k * dim).toFixed(3)})`);
    c.strokeStyle = g; c.lineWidth = 3; c.stroke(); c.shadowBlur = 0;
  } else { c.fillStyle = `rgba(4,9,14,${(0.44 * dim).toFixed(3)})`; c.fillRect(0, TOP, CW, CH - TOP); }
  c.restore();
  // 地址栏
  c.fillStyle = 'rgba(8,14,20,.55)'; c.fillRect(0, 0, CW, TOP); c.fillStyle = 'rgba(169,205,239,.14)'; c.fillRect(0, TOP - 1.5, CW, 1.5);
  c.strokeStyle = 'rgba(174,188,203,.5)'; c.lineWidth = 3.5; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(70, 42); c.lineTo(56, 56); c.lineTo(70, 70); c.moveTo(112, 42); c.lineTo(126, 56); c.lineTo(112, 70); c.stroke();
  rr(c, 170, 26, 1260, 60, 30); c.fillStyle = 'rgba(169,205,239,.07)'; c.fill();
  c.font = SANS(40); c.textBaseline = 'middle'; c.fillStyle = 'rgba(220,228,234,.82)';
  const site = String(e.site || '货源批发站'), sub = aC > 0.5 ? '　›　采购单' : aB > 0.5 ? '　›　搜索结果' : '';
  c.fillText(site + sub, 214, 57);
  if (l >= T.pB - 2 && l < T.pB + 10 || l >= T.pC - 2 && l < T.pC + 10) {   // 页面加载细线
    const a0 = l < T.pC - 2 ? T.pB - 2 : T.pC - 2, q = ease((l - a0) / 10);
    g = c.createLinearGradient(0, 0, CW, 0); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#d4ead0'); c.globalAlpha = 1 - smooth(0.8, 1, q); c.fillStyle = g; c.fillRect(0, TOP - 3, CW * q, 3); c.globalAlpha = 1;
  }
  // 点击涟漪 + 光标柔影（画在网页上）
  const [cx, cy] = st.cxy;
  for (const cf of CLICKS(e)) { const q = (l - cf) / 18; if (q < 0 || q > 1) continue; c.beginPath(); c.arc(cx, cy, 14 + 70 * ease(q), 0, Math.PI * 2); c.strokeStyle = `rgba(242,251,247,${(0.9 * (1 - q)).toFixed(3)})`; c.lineWidth = 2.5 * (1 - q) + 0.8; c.stroke(); }
  if (st.cOp > 0.01) { const off = st.cz * 120, sc = 1 + st.cz * 0.8; c.globalAlpha = st.cOp * (0.62 - st.cz * 0.7); c.drawImage(cursorShadow(), cx - 40 * sc + off * 0.5, cy - 40 * sc + off, 220 * sc, 220 * sc); c.globalAlpha = 1; }
  // 斜向淡反光
  g = c.createLinearGradient(0, 0, CW, CH); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.42, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(242,251,247,.035)'); g.addColorStop(0.6, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
  c.restore();
  st.S.t.needsUpdate = true;
}

// 窗口正面亮边：有明暗变化（左上受光最亮，右侧一道冷色次亮，其余渐隐），不是匀色白框
const RIM_VS = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const RIM_FS = `uniform vec2 uHalf; uniform float uOp; varying vec2 vP;
void main(){ vec2 d = normalize(vP / uHalf);
  float k1 = pow(max(0., dot(d, normalize(vec2(-.55, .83)))), 1.8), k2 = pow(max(0., dot(d, normalize(vec2(.95, -.1)))), 3.) * .5;
  float t = clamp(vP.x / uHalf.x * .5 + .5, 0., 1.);
  vec3 c = mix(vec3(.949, .984, .969), mix(vec3(.663, .804, .937), vec3(.831, .918, .816), t), .35);
  gl_FragColor = vec4(c, uOp * (.1 + .9 * max(k1, k2))); }`;
function ringGeo(w, hh, r, t) { const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path())); return new THREE.ShapeGeometry(s, 24); }
const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; };

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 34% 46% at 33% 50%, rgba(150,200,215,.13), rgba(134,194,180,.045) 58%, rgba(0,0,0,0) 78%)' });
  n.append(halo);
  const { r, scene, svg } = stage(n, W, H);
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.14))';
  r.toneMappingExposure = 1.05;
  // 灯
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.2); key.position.set(-6, 8, 9); scene.add(key);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 2.6); rimB.position.set(7, 3, -2); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.3); rimA.position.set(-7, -3, -1); scene.add(rimA);
  // 窗口板：石墨挤出 + 倒角
  const win = new THREE.Group(); scene.add(win);
  const bt = 0.06, bs = 0.06;
  const bodyG = new THREE.ExtrudeGeometry(rrect(BW - bs * 2, BH - bs * 2, R0 - bs), { depth: DEP - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 5, curveSegments: 24 });
  bodyG.translate(0, 0, -(DEP - bt * 2) / 2);
  { const P = bodyG.attributes.position, C = new Float32Array(P.count * 3), c0 = new THREE.Color(0x25323f), c1 = new THREE.Color(0x22363a);
    for (let i = 0; i < P.count; i++) { const c = c0.clone().lerp(c1, clamp(P.getX(i) / BW + 0.5)); C.set([c.r, c.g, c.b], i * 3); } bodyG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35, transparent: true });
  win.add(new THREE.Mesh(bodyG, bodyM));
  const rimM = new THREE.ShaderMaterial({ vertexShader: RIM_VS, fragmentShader: RIM_FS, transparent: true, depthWrite: false, uniforms: { uHalf: { value: new THREE.Vector2(BW / 2, BH / 2) }, uOp: { value: 0 } } });
  const rim = new THREE.Mesh(ringGeo(BW - 0.01, BH - 0.01, R0 - 0.005, 0.022), rimM); rim.position.z = DEP / 2 + 0.003; rim.renderOrder = 1; win.add(rim);
  // 屏幕
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthWrite: false }));
  scr.position.z = ZS; scr.renderOrder = 2; win.add(scr);
  // AI 光标：浅色实体箭头 + 深色细描边 + 一团薄荷柔光
  const sc = CUR / 18.3, ptsS = ARROW.map(p => [p[0] * sc, p[1] * sc]);
  const cur = new THREE.Group(); win.add(cur);
  const cbG = new THREE.ExtrudeGeometry(shapeOf(ptsS), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.014, bevelSegments: 4 });
  { const P = cbG.attributes.position, C = new Float32Array(P.count * 3), k0 = new THREE.Color(0xdbe9f5), k1 = new THREE.Color(0xb7e1d1);
    for (let i = 0; i < P.count; i++) { const c = k0.clone().lerp(k1, clamp(-P.getY(i) / CUR)); C.set([c.r, c.g, c.b], i * 3); } cbG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const curM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.36, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2, transparent: true });
  const olS = new THREE.Shape(); { const o = ptsS.map(([x, y]) => [x * 1.13 - 0.012, y * 1.1 + 0.03]); olS.moveTo(o[0][0], o[0][1]); for (const p of o.slice(1)) olS.lineTo(p[0], p[1]); olS.closePath(); }
  const olG = new THREE.ExtrudeGeometry(olS, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 }); olG.translate(0, 0, -0.012);
  const olM = new THREE.MeshPhysicalMaterial({ color: 0x18283a, roughness: 0.5, metalness: 0.2, transparent: true });
  const cb = new THREE.Mesh(cbG, curM), ol = new THREE.Mesh(olG, olM); cb.renderOrder = 6; ol.renderOrder = 5; cur.add(ol, cb);
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 128; { const g = gcv.getContext('2d'), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(183,225,209,.55)'); rg.addColorStop(0.5, 'rgba(169,216,222,.14)'); rg.addColorStop(1, 'rgba(169,216,222,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
  const gT = new THREE.CanvasTexture(gcv); gT.colorSpace = THREE.SRGBColorSpace;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: gT, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  glow.position.set(0.1, -0.16, -0.02); glow.renderOrder = 4; cur.add(glow);
  // 窗口脚下的落影（很淡）
  const fcv = document.createElement('canvas'); fcv.width = 512; fcv.height = 128; { const g = fcv.getContext('2d'); g.scale(1, 0.25); const rg = g.createRadialGradient(256, 256, 0, 256, 256, 250); rg.addColorStop(0, 'rgba(2,6,10,.7)'); rg.addColorStop(1, 'rgba(2,6,10,0)'); g.fillStyle = rg; g.fillRect(0, 0, 512, 512); }
  const fT = new THREE.CanvasTexture(fcv); fT.colorSpace = THREE.SRGBColorSpace;
  const foot = new THREE.Mesh(new THREE.PlaneGeometry(BW * 1.1, 1.3), new THREE.MeshBasicMaterial({ map: fT, transparent: true, depthWrite: false, toneMapped: false }));
  foot.rotation.x = -Math.PI / 2; scene.add(foot);
  const cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 200);
  // 右侧执行日志（DOM：宋体渐变，无底板）+ 竖向细线 + 状态点（SVG）
  const logs = (e.logs || []).slice(0, 5).map(String);
  const defs = svgEl('defs', {}), gid = 'abLink' + Math.round((e.f0 || 0) * 7 + e.x), lg = svgEl('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse' });
  for (const [o, cc, a] of [[0, '#a9cdef', 0], [0.55, '#a9d8de', 0.35], [1, '#d4ead0', 0.85]]) lg.append(svgEl('stop', { offset: o, 'stop-color': cc, 'stop-opacity': a }));
  defs.append(lg); svg.prepend(defs);
  const link = svgEl('line', { stroke: `url(#${gid})`, 'stroke-width': 1.5 }); svg.append(link);
  const spine = svgEl('line', { stroke: '#a9cdef', 'stroke-width': 1.5, 'stroke-linecap': 'round' }); svg.append(spine);
  const rows = logs.map(s => {
    const t = h('div', 'tx-name'); t.textContent = s; Object.assign(t.style, { position: 'absolute', opacity: '0', transformOrigin: 'left center' }); n.append(t);
    const dot = svgEl('circle', { r: 7 }), ck = svgEl('path', { fill: 'none', stroke: '#0b1f1c', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    svg.append(dot, ck); return { t, dot, ck };
  });
  svg.style.filter = 'drop-shadow(0 0 6px rgba(169,216,222,.45))';
  return { n, st: { noCenter: true, r, scene, cam, win, scr, cur, curM, olM, glow, rimM, bodyM, foot, halo, rows, link, spine, S: { c: cv.getContext('2d'), t: tx }, K: cursorKeys(e), cxy: [0, 0], cz: 0, cOp: 0 } };
}

const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',');

export function update(e, st, f, l) {
  const { r, scene, cam, win, scr, cur, curM, olM, glow, rimM, foot, halo, rows, link, spine, K } = st, W = e.w, H = e.h;
  // 窗口：第 0 帧已在画面里，0–16 抬起转正
  const intro = ease(l / 16);
  const yaw = 0.2 + 0.14 * (1 - intro) + 0.01 * Math.sin(l * 0.02), pitch = -0.045 + 0.05 * (1 - intro);
  const wx = -2.05 * (W / 1920) / (H / 930);
  win.position.set(wx, -0.1 - 0.45 * (1 - intro), 0); win.rotation.set(pitch, yaw, 0);
  foot.position.set(wx + 0.2, -0.1 - BH / 2 - 0.55, 0.6);
  r.domElement.style.opacity = String(0.45 + 0.55 * intro); halo.style.opacity = String(intro);
  rimM.uniforms.uOp.value = 0.75 * ease((l - 2) / 14);
  win.updateMatrixWorld(true);
  // 光标（贴图像素 → 窗口局部坐标）
  const [cx, cy] = cursorAt(K, l);
  const press = Math.max(...CLICKS(e).map(cf => l >= cf - 3 ? Math.exp(-Math.pow((l - cf) / 4, 2)) : 0));
  const cOp = ease((l - T.cur) / 10), cz = 0.22 - 0.15 * press + 0.18 * (1 - ease((l - T.cur) / 14));
  st.cxy = [cx, cy]; st.cz = cz; st.cOp = cOp;
  const loc = (u, v, z) => new THREE.Vector3((u / CW - 0.5) * SW, (0.5 - v / CH) * SH, z);
  cur.position.copy(loc(cx, cy, ZS + cz)); cur.rotation.set(0.14, -0.06, 0.03); cur.scale.setScalar(1 - 0.08 * press);
  curM.opacity = cOp; olM.opacity = cOp; glow.material.opacity = cOp * (0.7 + 0.5 * press); cur.visible = cOp > 0.002;
  drawScreen(st, e, l);
  // 相机：轻推近 + 跟一点聚焦区
  const F = st.F, fc = F ? [F.r[0] + F.r[2] / 2, F.r[1] + F.r[3] / 2] : [CW / 2, CH / 2];
  const fw = win.localToWorld(loc(fc[0], fc[1], ZS));
  const look = new THREE.Vector3(0.06 * (fw.x - wx), 0.06 * fw.y, 0);
  const d = 16.4 - 0.5 * ease(l / 200);
  cam.position.set(look.x + 0.25, look.y + 0.35, d); cam.lookAt(look); cam.updateMatrixWorld();
  scene.updateMatrixWorld();
  r.render(scene, cam);
  // ── 执行日志 ──
  const N = rows.length; if (!N) return;
  const narrow = W < 1400, x0 = narrow ? W * 0.62 : W * 0.665, sp = narrow ? 80 : 98, top = H / 2 - (N - 1) * sp / 2;
  const fsOn = narrow ? 40 : 48, fsOff = narrow ? 30 : 34;
  let curIdx = -1;
  rows.forEach((rw, i) => {
    const s0 = STAGE[i], s1 = i + 1 < N ? STAGE[i + 1] : 1e9;
    const vis = ease((l - s0 + 2) / 10), on = clamp((l - s0) / 6) * (1 - clamp((l - s1) / 8)), dn = clamp((l - s1) / 8);
    if (l >= s0) curIdx = i;
    const y = top + i * sp, tx = x0 + 40;
    const [a, m, b] = TXG.map(g => mixc(TXD, g, on));
    Object.assign(rw.t.style, { left: tx + 'px', top: y + 'px', fontSize: (fsOff + (fsOn - fsOff) * on).toFixed(2) + 'px',
      backgroundImage: `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`,
      filter: `drop-shadow(0 3px 10px rgba(0,0,0,.6)) drop-shadow(0 0 22px rgba(169,216,222,${(0.4 * on).toFixed(3)}))`,
      transform: `translateY(-50%) translateX(${(18 * (1 - vis)).toFixed(2)}px)`, opacity: (vis * (0.62 + 0.38 * Math.max(on, 0))).toFixed(3) });
    // 状态点：进行中 = 亮实心点（呼吸）；做完 = 薄荷圆 + 勾
    const pulse = 1 + 0.18 * Math.sin(l * 0.25) * on;
    rw.dot.setAttribute('cx', x0); rw.dot.setAttribute('cy', y.toFixed(1));
    rw.dot.setAttribute('r', ((7 + 7 * dn) * pulse).toFixed(2));
    rw.dot.setAttribute('fill', dn > 0.5 ? '#86c2b4' : '#f2fbf7'); rw.dot.setAttribute('opacity', (vis * (dn > 0.5 ? 0.75 : 1)).toFixed(3));
    const q = ease((l - s1) / 8), s = 9;
    rw.ck.setAttribute('d', `M${x0 - s * 0.45},${y + s * 0.02} L${x0 - s * 0.1},${y + s * 0.34} L${x0 + s * 0.48},${y - s * 0.32}`);
    rw.ck.setAttribute('opacity', (vis * q).toFixed(3));
  });
  // 竖线：从第一行连到当前行
  const yc = top + Math.max(0, curIdx) * sp;
  spine.setAttribute('x1', x0); spine.setAttribute('x2', x0); spine.setAttribute('y1', top); spine.setAttribute('y2', yc.toFixed(1));
  spine.setAttribute('opacity', curIdx > 0 ? '0.35' : '0');
  // 屏幕聚焦区 → 当前日志：一根很淡的细线
  if (F && curIdx >= 0) {
    const p = toScreen(win.localToWorld(loc(F.r[0] + F.r[2] + 10, F.r[1] + F.r[3] / 2, ZS)), cam, W, H);
    const lv = ease((l - STAGE[curIdx]) / 10) * F.k * intro;
    link.setAttribute('x1', p[0].toFixed(1)); link.setAttribute('y1', p[1].toFixed(1)); link.setAttribute('x2', (x0 - 16).toFixed(1)); link.setAttribute('y2', yc.toFixed(1));
    const g = link.ownerSVGElement.querySelector('linearGradient');
    g.setAttribute('x1', p[0].toFixed(1)); g.setAttribute('y1', p[1].toFixed(1)); g.setAttribute('x2', (x0 - 16).toFixed(1)); g.setAttribute('y2', yc.toFixed(1));
    link.setAttribute('opacity', (0.8 * lv).toFixed(3));
  } else link.setAttribute('opacity', '0');
}
