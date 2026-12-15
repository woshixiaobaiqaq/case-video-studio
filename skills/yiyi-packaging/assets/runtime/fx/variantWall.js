// variantWall：一图生成变体墙（讲“传一张产品图，AI 一口气出几十上百张不同尺寸、不同风格的投放图”）。
// 动作参考 动效模板库「Runway Agent 新能力 · 由少量结果拉远成大量变体」（motion-7f4c8c30）与「Ad Studio · 数量变化要有物体对应」（motion-9fc27ae8）。代码自写，不用其配色和英文文案。
// 画面：
//   · 第 1 帧起画面中间就是那张原图：一张有厚度的石墨实体卡，卡面是产品照（默认画一瓶护肤精华；写 img 时用真实图），背后一团同色柔光，最亮。
//     开头一道斜向柔光扫过原图（“AI 读图”）。
//   · 镜头慢慢拉远，原图四周一圈接一圈长出它的变体：瀑布流排法、同宽不同比例（横版 16:9、方图 1:1、4:5、3:4、2:3、竖版 9:16），
//     每张都是同一件产品换了背景、构图、裁切和一行中文卖点（新品首发 / 限时八折 / ¥89 …），从墙里浮出来、轻微回弹落位。
//   · 墙面是向后微弯的弧面，越往外越暗、越往后，边缘自然消失在黑里；变体整体比原图暗一档，刚长出时亮一下再退暗。
//   · 卡的亮边沿对角线由亮到几乎透明渐隐（不是匀色白框）。
//   · 右下角一个无底板读数：大数字随长出的卡片数从 0 数到 num，下面一行单位（num / unit 不写就不显示）。
// 参数：x, y, w, h（元素框）；num（最终张数，可选，如 126）；unit（数字下面一行中文，可选，如 "张投放图 · 6 种尺寸"）；
//       img（可选，input.json 里 images 的键：原图和全部变体都用这张图，按变体换裁切和色调；元素上同时写 "images": [键]）；
//       words（可选，变体卡上轮换的中文卖点数组，2–6 字最好）；seed（可选，排布随机种子，默认 7）；
//       时间参数（相对 f0 的帧数）：growAt（第一圈开始长，默认 30）、ring（相邻两圈间隔帧，默认 20）。
// 搭素材：垫底（素材压暗虚化，元素居中铺满）或整屏独立；吃素材（img = 本案产品图或截图）。
// 全部状态只由帧号决定：不用时钟、不用 Math.random（种子随机）；卡面贴图在 build 里一次画好，update 只改位置、透明度、亮度。
import { THREE, clamp, ease, back, esc, h, stage, TEXT } from '../three3d.js';

const IMG = {};
const DEF_WORDS = ['新品首发', '限时八折', '清透一整天', '买一送一', '人气回购', '第二件半价', '会员专享', '今日直降', '温和不刺激', '夏日限定', '敏感肌可用', '直播间专享'];
const PRICES = ['¥89', '¥129', '¥59', '¥99', '¥149', '¥69'];
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'variantWall') {
    const s = (Array.isArray(e.words) ? e.words.join('') : DEF_WORDS.join('')) + PRICES.join('') + String(e.unit ?? '') + '0123456789';
    await document.fonts.load(`400 80px ${TEXT.serif}`, s).catch(() => {});
    await document.fonts.load(`${TEXT.sansWeight} 40px ${TEXT.sans}`, s).catch(() => {});
    if (e.img && !IMG[e.img]) IMG[e.img] = await L.loadAsync('assets/' + e.img + '.jpg').then(t => t.image).catch(() => null);
  }
}

const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
const lerp = (a, b, t) => a + (b - a) * t;

function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 实体卡身：圆角矩形挤出 + 倒角；顶点色上浅下深（石墨里透一点雾蓝 / 薄荷）
const slabCache = new Map();
function slabGeo(w, hh, d, r) {
  const k = [w, hh, d, r].map(v => Math.round(v * 1000)).join('_'); if (slabCache.has(k)) return slabCache.get(k);
  const bv = Math.min(d * 0.4, 0.035, r * 0.6);
  const g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(0x24405e), b = new THREE.Color(0x14262a);
  for (let i = 0; i < P.count; i++) { const c = b.clone().lerp(a, clamp(P.getY(i) / hh + 0.5 - P.getX(i) / w * 0.3)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); slabCache.set(k, g); return g;
}
// 亮边：外圆角挖内圆角；顶点色沿左上 → 右下对角线由亮薄荷渐隐到几乎为黑（加色混合 = 渐隐），雾蓝 → 薄荷
const ringCache = new Map();
function ringGeo(w, hh, r, t) {
  const k = [w, hh, r, t].map(v => Math.round(v * 1000)).join('_'); if (ringCache.has(k)) return ringCache.get(k);
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 10), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / w + 0.5, v = P.getY(i) / hh + 0.5, d = clamp((u + (1 - v)) / 2);       // 0 = 左上，1 = 右下
    const k2 = Math.pow(1 - d, 1.6) * 0.95 + 0.05 + 0.25 * Math.pow(d, 6);                         // 左上亮、右下几乎透明，右下角留一点回光
    const c = a.clone().lerp(b, u).multiplyScalar(k2); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); ringCache.set(k, g); return g;
}
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });

let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.42, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};
let SWEEP = null;
const sweepTex = () => {
  if (SWEEP) return SWEEP;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, 'rgba(212,234,208,0)'); g.addColorStop(0.44, 'rgba(212,234,208,0)'); g.addColorStop(0.5, 'rgba(232,248,240,.55)'); g.addColorStop(0.56, 'rgba(212,234,208,0)'); g.addColorStop(1, 'rgba(212,234,208,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 64); SWEEP = new THREE.CanvasTexture(cv); SWEEP.colorSpace = THREE.SRGBColorSpace; return SWEEP;
};

// ───────── 卡面：产品照 + 一种投放版式 ─────────
const PAL = { deep0: '#1c3a5c', deep1: '#1b4a44', mid: ['#5f8fc6', '#6f9fcf', '#6fb0b8', '#6fb5a0', '#8fbf98'], lite: ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'] };
function rr(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
// 默认产品：一瓶护肤精华（瓶身渐变 + 高光条 + 深色瓶盖 + 一条标签 + 落地影）；s = 瓶高像素
function bottle(c, cx, by, s, tone = 0) {
  const w = s * 0.42, bh = s * 0.72, ch = s * 0.28, cw = w * 0.56;
  const sh = c.createRadialGradient(cx, by, 0, cx, by, w * 1.2); sh.addColorStop(0, 'rgba(0,0,0,.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.scale(1, 0.22); c.fillStyle = sh; c.beginPath(); c.arc(cx, by / 0.22, w * 1.2, 0, Math.PI * 2); c.fill(); c.restore();
  const body = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  const A = tone ? ['#bfe3d6', '#e6f4ee', '#a6d4c6', '#7fb8aa'] : ['#a9c8ea', '#e4f0fa', '#9cc2e6', '#7aa6d2'];
  body.addColorStop(0, A[3]); body.addColorStop(0.28, A[1]); body.addColorStop(0.45, A[0]); body.addColorStop(1, A[3]);
  rr(c, cx - w / 2, by - bh, w, bh, w * 0.22); c.fillStyle = body; c.fill();
  const hl = c.createLinearGradient(0, by - bh, 0, by); hl.addColorStop(0, 'rgba(255,255,255,.75)'); hl.addColorStop(1, 'rgba(255,255,255,.08)');
  rr(c, cx - w * 0.3, by - bh * 0.92, w * 0.08, bh * 0.8, w * 0.04); c.fillStyle = hl; c.fill();
  c.fillStyle = 'rgba(28,58,92,.55)'; c.fillRect(cx - w / 2 + 1, by - bh * 0.52, w - 2, bh * 0.18);
  c.fillStyle = 'rgba(242,251,247,.7)'; c.fillRect(cx - w * 0.22, by - bh * 0.445, w * 0.44, bh * 0.025);
  const cap = c.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0); cap.addColorStop(0, '#13263a'); cap.addColorStop(0.35, '#3a5f86'); cap.addColorStop(1, '#0e1c2a');
  rr(c, cx - cw / 2, by - bh - ch, cw, ch + s * 0.02, cw * 0.18); c.fillStyle = cap; c.fill();
  c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(cx - cw * 0.28, by - bh - ch * 0.9, cw * 0.08, ch * 0.75);
}
// 用真实图时：cover 裁切（z = 放大倍数，ox/oy = 偏移 -1..1）
function coverImg(c, im, x, y, w, hh, z = 1, ox = 0, oy = 0) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, s = Math.max(w / iw, hh / ih) * z;
  const dw = iw * s, dh = ih * s; c.save(); c.beginPath(); c.rect(x, y, w, hh); c.clip();
  c.drawImage(im, x + (w - dw) / 2 + ox * (dw - w) / 2, y + (hh - dh) / 2 + oy * (dh - hh) / 2, dw, dh); c.restore();
}
function gradText(c, str, x, y, fs, align = 'left', maxW = 1e9) {
  c.font = `400 ${fs}px ${TEXT.serif}`; c.textAlign = align; c.textBaseline = 'alphabetic';
  let tw = c.measureText(str).width; if (tw > maxW) { fs = Math.floor(fs * maxW / tw); c.font = `400 ${fs}px ${TEXT.serif}`; tw = c.measureText(str).width; }
  const x0 = align === 'center' ? x - tw / 2 : x;
  const g = c.createLinearGradient(x0, 0, x0 + tw, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = fs * 0.2; c.fillStyle = g; c.fillText(str, x, y); c.shadowBlur = 0;
}
// 画一张卡面；kind：0 原图；1.. 变体版式
function drawFace(W, H, kind, v, im, word, price) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const R = Math.round(Math.min(W, H) * 0.06); rr(c, 0, 0, W, H, R); c.clip();
  const land = W / H > 1.3, mn = Math.min(W, H);
  // 背景：原图 = 浅棚拍渐变；变体 = 深色同色系渐变（大面积不亮），配一块形状
  const g = c.createLinearGradient(0, 0, W * 0.4, H);
  if (kind === 0) { g.addColorStop(0, '#86a8c8'); g.addColorStop(0.55, '#5f8698'); g.addColorStop(1, '#34555a'); }
  else { const m = PAL.mid[v.hue]; g.addColorStop(0, m); g.addColorStop(0.5, v.hue % 2 ? PAL.deep1 : PAL.deep0); g.addColorStop(1, '#0c151c'); }
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (kind === 0) { const sp = c.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, W * 0.6); sp.addColorStop(0, 'rgba(226,242,236,.5)'); sp.addColorStop(1, 'rgba(212,234,208,0)'); c.fillStyle = sp; c.fillRect(0, 0, W, H); }
  else if (v.deco === 0) { c.fillStyle = PAL.lite[v.hue] + '38'; c.beginPath(); c.arc(W * (land ? 0.3 : 0.5), H * (land ? 0.5 : 0.52), mn * 0.36, 0, Math.PI * 2); c.fill(); }
  else if (v.deco === 1) { c.fillStyle = 'rgba(169,216,222,.13)'; c.beginPath(); c.moveTo(0, H * 0.75); c.lineTo(W, H * 0.45); c.lineTo(W, H); c.lineTo(0, H); c.fill(); }
  else if (v.deco === 2) { const pg = c.createLinearGradient(0, H * 0.66, 0, H); pg.addColorStop(0, 'rgba(183,225,209,.22)'); pg.addColorStop(1, 'rgba(183,225,209,.04)'); c.fillStyle = pg; c.fillRect(W * (land ? 0.08 : 0.18), H * 0.7, W * (land ? 0.4 : 0.64), H * 0.3); }
  // 产品
  if (im) {
    if (kind === 0) coverImg(c, im, 0, 0, W, H, 1, 0, 0);
    else {
      const px = land ? 0 : 0, pw = land ? W * 0.55 : W, ph = land ? H : H * 0.72, py = land ? 0 : (v.top ? H * 0.28 : 0);
      coverImg(c, im, px, py, pw, ph, v.zoom, v.ox, v.oy);
      c.globalCompositeOperation = 'color'; c.fillStyle = PAL.mid[v.hue]; c.globalAlpha = 0.6; c.fillRect(px, py, pw, ph);
      c.globalCompositeOperation = 'multiply'; c.fillStyle = v.hue % 2 ? '#4f7f78' : '#4f6f94'; c.globalAlpha = 0.5; c.fillRect(px, py, pw, ph); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }
  } else if (kind === 0) bottle(c, W * 0.5, H * 0.8, H * 0.62, 0);
  else {
    const s = (land ? H * 0.72 : Math.min(H * 0.5, W * 1.15)) * v.zoom;
    const cx = land ? W * 0.3 : W * (0.5 + v.ox * 0.12), by = land ? H * 0.86 : (v.top ? H * 0.94 : H * 0.74);
    if (v.trio && !land) { bottle(c, cx - s * 0.34, by - s * 0.02, s * 0.72, 1 - v.tone); bottle(c, cx + s * 0.34, by - s * 0.02, s * 0.72, 1 - v.tone); }
    bottle(c, cx, by, s, v.tone);
  }
  // 版式：一行中文卖点（宋体渐变）+ 价格或按钮条
  if (kind !== 0) {
    if (land) {
      const fs = Math.round(H * 0.17); gradText(c, word, W * 0.58, H * 0.42, fs, 'left', W * 0.38);
      c.font = `${TEXT.sansWeight} ${Math.round(fs * 0.62)}px ${TEXT.sans}`; c.fillStyle = 'rgba(214,224,228,.9)'; c.textAlign = 'left'; c.fillText(price, W * 0.6, H * 0.64);
      rr(c, W * 0.6, H * 0.74, W * 0.2, H * 0.09, H * 0.045); c.fillStyle = 'rgba(183,225,209,.7)'; c.fill();
    } else {
      const fs = Math.round(Math.min(W * 0.16, H * 0.11));
      const ty = v.top ? H * 0.06 + fs : H * 0.8 + fs * 0.4;
      gradText(c, word, W / 2, Math.min(ty, H - fs * 1.2), fs, 'center', W * 0.86);
      if (H / W > 1.2) {
        c.font = `${TEXT.sansWeight} ${Math.round(fs * 0.62)}px ${TEXT.sans}`; c.fillStyle = 'rgba(214,224,228,.88)'; c.textAlign = 'center';
        c.fillText(price, W / 2, v.top ? ty + fs * 0.95 : H * 0.12 + fs * 0.4);
      }
      if (H / W > 1.5) { rr(c, W * 0.3, H - fs * 0.95, W * 0.4, fs * 0.42, fs * 0.21); c.fillStyle = 'rgba(183,225,209,.65)'; c.fill(); }
    }
  }
  // 顶部一层很淡的反光（磨砂感：上亮下暗）
  const sh = c.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(242,251,247,.10)'); sh.addColorStop(0.35, 'rgba(242,251,247,0)'); c.fillStyle = sh; c.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const ASPECT = [0.5625, 1, 1.25, 1.3333, 1.5, 1.7778];   // 高 / 宽：16:9、1:1、4:5、3:4、2:3、9:16
const CWID = 1.0, GAP = 0.13, NSIDE = 7;               // 中间两列让给原图；两侧各 NSIDE 列，列宽在 0.82–1.3 之间变化
const OW = CWID * 2 + GAP, OH = OW * 1.25;              // 原图 4:5
const RX = 7.9, RY = 4.6;                                // 墙的椭圆范围

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 40% 46% at 50% 48%, rgba(150,200,215,.10), rgba(134,194,180,.035) 55%, rgba(0,0,0,0) 76%)' });
  const { r, scene } = stage(n, W, H); n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.0;
  // 画布四边柔和收掉（拉远前外圈的卡会超出元素框，不留硬切边）
  const fade = 'linear-gradient(to bottom, transparent 0, #000 60px, #000 calc(100% - 110px), transparent 100%)';
  Object.assign(r.domElement.style, { maskImage: fade, webkitMaskImage: fade });
  const im = e.img ? IMG[e.img] : null;
  const words = (Array.isArray(e.words) && e.words.length ? e.words : DEF_WORDS).map(String);
  const rnd = mulb(e.seed ?? 7);

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.0); key.position.set(-6, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.8); rim.position.set(8, 2, -3); scene.add(rim);

  const wall = new THREE.Group(); scene.add(wall);
  // 墙面是向后微弯的弧面：z = -KX·x² - KY·y²；卡面法线跟着弧面转
  const KX = 0.03, KY = 0.035;
  const place = (o, x, y) => { o.position.set(x, y, -KX * x * x - KY * y * y); o.rotation.set(-Math.atan(2 * KY * y), Math.atan(2 * KX * x), 0, 'YXZ'); o.userData.home = o.position.clone(); };
  const mkCard = (cw, chh, tex, isOrig) => {
    const g = new THREE.Group(), d = isOrig ? 0.12 : 0.07, R = Math.min(cw, chh) * 0.06;
    const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.3, envMapIntensity: 0.45, transparent: true });
    g.add(new THREE.Mesh(slabGeo(cw, chh, d, R), bodyM));
    const inset = isOrig ? 0.05 : 0.035;
    const faceM = basic({ map: tex, toneMapped: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(cw - inset * 2, chh - inset * 2), faceM); face.position.z = d / 2 + 0.002; g.add(face);
    const rimM = basic({ vertexColors: true, blending: THREE.AdditiveBlending, toneMapped: false });
    const rm = new THREE.Mesh(ringGeo(cw - 0.004, chh - 0.004, R, isOrig ? 0.016 : 0.011), rimM); rm.position.z = d / 2 + 0.004; g.add(rm);
    return { g, bodyM, faceM, rimM, face, d };
  };

  // ---------- 原图 ----------
  const PXU = 200;   // 贴图每场景单位像素（变体）；原图更清楚一些
  const orig = mkCard(OW, OH, drawFace(Math.round(OW * 300), Math.round(OH * 300), 0, {}, im), true);
  wall.add(orig.g); place(orig.g, 0, 0); orig.g.position.z += 0.45; orig.g.userData.home.z += 0.45;
  const oGlow = new THREE.Mesh(new THREE.PlaneGeometry(OW * 3.2, OH * 2.6), basic({ map: glowTex(), blending: THREE.AdditiveBlending, toneMapped: false })); oGlow.position.set(0, 0, -0.5); wall.add(oGlow);
  const sweep = new THREE.Mesh(new THREE.PlaneGeometry(OW - 0.1, OH - 0.1), basic({ map: sweepTex(), blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }));
  sweep.material.map = sweepTex().clone(); sweep.material.map.needsUpdate = true; sweep.material.map.wrapS = THREE.ClampToEdgeWrapping;
  sweep.position.z = orig.d / 2 + 0.01; orig.g.add(sweep);

  // ---------- 变体：瀑布流，中间两列从原图上下沿开始，其余列错开起点；超出椭圆就停 ----------
  const cards = [], inE = (x, y) => (x / RX) ** 2 + (y / RY) ** 2;
  const cols = []; cols.push({ x: -((OW - GAP) / 4 + GAP / 2), w: (OW - GAP) / 2, c: 1 }, { x: (OW - GAP) / 4 + GAP / 2, w: (OW - GAP) / 2, c: 1 });
  for (const sgn of [-1, 1]) { let edge = OW / 2; for (let k = 0; k < NSIDE; k++) { const cw = [0.82, 1.0, 1.3, 0.9, 1.15][Math.floor(rnd() * 5)]; cols.push({ x: sgn * (edge + GAP + cw / 2), w: cw }); edge += GAP + cw; } }
  for (const col of cols) {
    const x = col.x, CWID = col.w, center = !!col.c;
    let up = center ? OH / 2 + GAP : (rnd() - 0.5) * 0.9, dn = center ? -OH / 2 - GAP : up - GAP;
    for (let dir = 0; dir < 2; dir++) {
      for (let guard = 0; guard < 12; guard++) {
        const a = ASPECT[Math.floor(rnd() * ASPECT.length)], chh = CWID * a;
        const y = dir === 0 ? up + chh / 2 : dn - chh / 2;
        if (inE(x, y) > 1) break;
        cards.push({ x, y, cw: CWID, ch: chh, a });
        if (dir === 0) up += chh + GAP; else dn -= chh + GAP;
      }
    }
  }
  // 出生顺序：按椭圆距离分圈，一圈接一圈
  const growAt = e.growAt ?? 30, RING = e.ring ?? 20;
  cards.forEach((C, i) => {
    C.d = Math.sqrt(inE(C.x, C.y)); C.ring = Math.min(4, Math.floor(Math.max(0, C.d - 0.12) / 0.2));
    C.t = growAt + C.ring * RING + Math.round(rnd() * RING * 0.7);
    const v = { hue: Math.floor(rnd() * 5), deco: Math.floor(rnd() * 3), zoom: 0.85 + rnd() * 0.45, ox: rnd() * 2 - 1, oy: rnd() * 2 - 1, top: rnd() < 0.5, trio: rnd() < 0.3, tone: rnd() < 0.5 ? 1 : 0 };
    const tex = drawFace(Math.round(C.cw * PXU), Math.round(C.ch * PXU), 1, v, im, words[i % words.length], PRICES[i % PRICES.length]);
    const M = mkCard(C.cw, C.ch, tex, false); wall.add(M.g); place(M.g, C.x, C.y);
    Object.assign(C, M);
  });
  cards.sort((a, b) => a.t - b.t);
  const total = cards.length;

  // ---------- 读数（无底板）：大数字 + 一行单位 + 一根细线 ----------
  let ro = null;
  if (e.num != null || e.unit) {
    ro = h('div'); Object.assign(ro.style, { position: 'absolute', right: Math.round(W * 0.035) + 'px', bottom: Math.round(H * 0.06) + 'px', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' });
    const sh = h('div'); Object.assign(sh.style, { position: 'absolute', right: '-120px', bottom: '-90px', width: '640px', height: '400px', pointerEvents: 'none',
      background: 'radial-gradient(closest-side, rgba(4,9,13,.78), rgba(4,9,13,.5) 50%, rgba(4,9,13,0))' });
    const num = h('div', 'tx-num', '0'); Object.assign(num.style, { fontSize: '128px', position: 'relative' });
    const line = h('div'); Object.assign(line.style, { width: '0px', height: '1.5px', marginTop: '6px', background: 'linear-gradient(90deg,rgba(169,205,239,0),#d4ead0)', position: 'relative' });
    const unit = h('div', 'tx-unit', esc(e.unit ?? '')); Object.assign(unit.style, { fontSize: '32px', marginTop: '14px', position: 'relative' });
    ro.append(sh, num, line, unit); n.append(ro);
    ro.parts = { num, line, unit, sh };
  }
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, wall, orig, oGlow, sweep, cards, total, ro, key } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, wall, orig, oGlow, sweep, cards, total, ro } = st;
  const W = e.w, H = e.h, tn = Math.tan(15 * Math.PI / 180), asp = W / H;
  r.domElement.style.opacity = String(ease(l / 6));
  // ---------- 镜头：从原图近景拉远到整面墙 ----------
  const d0 = OH / (2 * tn * 0.6), d1 = Math.max(RX * 1.06 / (tn * asp), RY * 1.16 / tn);
  const growAt = e.growAt ?? 30, RING = e.ring ?? 20, pull = smooth((l - growAt + 12) / (RING * 5 + 30));
  const dist = lerp(d0, d1, pull), drift = 0.5 * Math.sin(l / 70);
  cam.position.set(0.3 * pull + 0.15 * drift, 0.25 + 0.35 * pull, dist); cam.lookAt(0, 0.05 * pull, 0);
  wall.rotation.set(0.05 * pull, 0.15 * pull + 0.02 * drift, 0);

  // ---------- 原图：入场 + 扫光 + 柔光 ----------
  const oa = ease(l / 14);
  orig.g.scale.setScalar((0.92 + 0.08 * back(clamp(l / 18))) * (1 + 0.1 * pull));
  orig.bodyM.opacity = oa; orig.faceM.opacity = oa; orig.rimM.opacity = oa;
  orig.faceM.color.setScalar(1);
  oGlow.material.opacity = 0.9 * ease((l - 4) / 20);
  const sw = clamp((l - 10) / 26);
  sweep.material.opacity = sw > 0 && sw < 1 ? Math.sin(Math.PI * sw) : 0;
  sweep.material.map.offset.x = 0.62 - 1.24 * sw; sweep.rotation.z = 0;

  // ---------- 变体：按出生帧从墙里浮出、回弹落位；刚出生亮一下再退暗；越外越暗 ----------
  let born = 0;
  for (const C of cards) {
    const q = clamp((l - C.t) / 14);
    if (l >= C.t + 7) born++;
    C.g.visible = q > 0;
    if (!C.g.visible) continue;
    const eq = ease(q), bq = back(q);
    const hm = C.g.userData.home;
    C.g.position.set(hm.x, hm.y, hm.z - 1.1 * (1 - eq));
    C.g.scale.setScalar(Math.max(0.01, 0.4 + 0.6 * bq));
    const fall = 1 - 0.72 * smooth((C.d - 0.3) / 0.62);                       // 外圈暗、边缘几乎消失
    const flash = Math.exp(-Math.max(0, l - C.t - 6) / 10) * clamp((l - C.t) / 6);
    const lum = (0.4 + 0.14 * flash) * fall;
    C.faceM.color.setScalar(lum); C.faceM.opacity = eq * clamp(fall * 1.6);
    C.bodyM.opacity = eq * clamp(fall * 1.6); C.bodyM.color.setScalar(0.6 + 0.4 * fall);
    C.rimM.opacity = eq * (0.32 + 0.3 * flash) * fall;
  }
  // 原图始终最亮：变体长出来以后原图的亮边、柔光再提一点
  orig.rimM.opacity = oa * (0.75 + 0.25 * smooth((l - growAt) / 40));

  // ---------- 读数：随长出的卡数从 0 数到 num ----------
  if (ro) {
    const { num, line, unit, sh } = ro.parts, t0 = growAt + RING, a = ease((l - t0) / 12);
    ro.style.opacity = String(a); ro.style.transform = `translateY(${Math.round(14 * (1 - a))}px)`;
    sh.style.opacity = String(a);
    const target = Number(e.num) || 0, frac = total ? born / total : 1;
    num.textContent = e.num != null ? String(Math.round(target * frac)) : '';
    line.style.width = Math.round(300 * ease((l - t0 - 4) / 16)) + 'px';
    unit.style.opacity = String(ease((l - t0 - 8) / 10));
  }
  r.render(scene, cam);
}
