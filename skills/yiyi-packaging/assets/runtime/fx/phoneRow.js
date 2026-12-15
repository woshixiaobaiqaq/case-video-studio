// phoneRow：多台手机并列（讲“一个工具做出好几款 App / 几个成品摆在一起”，最后点出赚钱的那一款）。
// 动作参考 动效模板库「四手机并列：应用生成能力演示」（motion-652fa397，只看了节奏和构图），代码自写。
// 画面：3–4 台石墨机身的手机立在一条弧形石墨展台上，每台脚下一道托槽，整排微微向镜头内收。
//   开场（第 0 帧起就在画面里）：手机依次从展台上立起、屏幕依次点亮；
//   之后每台屏幕各自推进自己的内容，节拍错开（记账一行行入账、打卡圆环走满、睡眠柱一根根长高、菜谱卡片往上滑），四台亮度相同；
//   focusAt 起被讲的那台离开托槽前移、转正、略放大，屏幕最亮，背后起一团同色光晕；其余后退、整机和屏幕压暗一档；镜头轻推过去；
//   最后一根细线从它右上角引出一行中文（note，写字幕里没有的新信息，比如收入）。
// 造型（和 device3d / phoneDesk 区分）：机身是深石墨色金属中框（不是浅色哑光渐变机身），直边小圆角、窄边框、屏幕顶部单个打孔摄像头（不是药丸）；
//   正面一圈亮边沿周长从左上亮到右下渐隐（加色混合的顶点色，不是匀色白框）；整排中框颜色沿展台从雾蓝过渡到薄荷。
// 参数：x, y, w, h；apps（3–4 项）[{ name, kind, value?, items? }]，kind ∈ list（记账，items=[[名称, 金额]…]，value=合计数字）
//       | ring（打卡，value=天数）| bars（柱图，value=大数字，items=[一行说明]）| feed（卡片流，items=[卡片标题…]）；
//       可选 images（与 apps 对齐的 images 键数组，null 表示不用；有图时那台屏幕显示真实截图，长图缓慢下滑）；
//       focus（被讲的是第几台，0 起，默认最后一台）、note（被讲那台旁边的一行中文）、focusAt（相对帧，默认 120）。
// 默认时长 210 帧（focusAt 120 + 前移 26 + 标注 20 + 停留）；150–240 都可以。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'phoneRow') for (const k of (Array.isArray(e.images) ? e.images : [])) if (k && !IMG[k]) IMG[k] = (await L.loadAsync('assets/' + k + '.jpg')).image;
}

// ───────── 小工具 ─────────
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function rrect(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
function rr(c, x, y, w, hh, r) { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function cover(c, img, x, y, w, hh, off = 0) { const s = w / img.width, ih = img.height * s; if (ih <= hh) { const s2 = Math.max(w / img.width, hh / img.height), iw2 = img.width * s2, ih2 = img.height * s2; c.drawImage(img, x + (w - iw2) / 2, y + (hh - ih2) / 2, iw2, ih2); } else c.drawImage(img, x, y - (ih - hh) * off, w, ih); }
const SERIF = sz => `400 ${sz}px ${TEXT.serif}`, SANS = sz => `${TEXT.sansWeight} ${sz}px ${TEXT.sans}`;
function gradText(c, x0, x1) { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; }
const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const rampCss = t => { const cs = RAMP.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))); t = clamp(t, 0, 0.999) * 4; const k = Math.floor(t), u = t - k; return cs[k].map((v, i) => Math.round(v + (cs[k + 1][i] - v) * u)); };
const rgba = (a, op) => `rgba(${a[0]},${a[1]},${a[2]},${op})`;

// ───────── 尺寸（世界单位） ─────────
const PW = 1.5, PH = 3.18, PR = 0.2, PD = 0.15, BZ = 0.055;             // 手机：宽、高、圆角、厚、窄边框
const SW = PW - BZ * 2, SH = PH - BZ * 2, CW = 600, CH = Math.round(CW * SH / SW);
const ARC_R = 14, STEP = 1.9, LIFT = 0.4;                              // 弧形展台半径、机位间距（弧长）、手机底边离地高度
const TILT = -0.07;                                                      // 手机略后仰

function makePhone(scene, r, tint) {
  const g = new THREE.Group(); scene.add(g);
  // 中框：深石墨金属，颜色随机位取色阶后压到很暗（金属反射环境，侧边自然有明暗）
  const frameG = new THREE.ExtrudeGeometry(rrect(PW - 0.02, PH - 0.02, PR - 0.01), { depth: PD - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 3, curveSegments: 20 });
  frameG.translate(0, 0, -(PD - 0.02) / 2);
  const frameM = new THREE.MeshPhysicalMaterial({ color: tint.clone().multiplyScalar(0.26), roughness: 0.45, metalness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.5, envMapIntensity: 0.14 });
  const frame = new THREE.Mesh(frameG, frameM); frame.castShadow = true; g.add(frame);
  // 前玻璃（黑，带清漆高光）
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(PW - 0.035, PH - 0.035, PR - 0.02), 20), new THREE.MeshPhysicalMaterial({ color: 0x05090d, roughness: 0.3, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.12 }));
  glass.position.z = PD / 2 + 0.002; g.add(glass);
  // 正面亮边：沿周长左上最亮、右下渐隐（加色混合，黑 = 不显示；线性值按 2.2 次方给，渐隐才看得出来）
  const pts = rrect(PW - 0.012, PH - 0.012, PR - 0.006).getSpacedPoints(160), cols = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => { const d = (-p.x / PW + p.y / PH) * 0.5 + 0.5, k = Math.pow(smooth(0.42, 1, d), 2.2); const c = tint.clone().lerp(new THREE.Color(0xf2fbf7), 0.55).multiplyScalar(k); cols.set([c.r, c.g, c.b], i * 3); });
  const rimG = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p.x, p.y, 0))); rimG.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const rimM = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const rim = new THREE.LineLoop(rimG, rimM); rim.position.z = PD / 2 + 0.004; rim.renderOrder = 3; g.add(rim);
  // 侧键（右侧一长一短）
  const keyM = new THREE.MeshPhysicalMaterial({ color: tint.clone().multiplyScalar(0.26), roughness: 0.45, metalness: 0.6, envMapIntensity: 0.14 });
  for (const [y, hh] of [[0.78, 0.5], [0.2, 0.32]]) { const k = new THREE.Mesh(new RoundedBoxGeometry(0.035, hh, 0.07, 2, 0.015), keyM); k.position.set(PW / 2 + 0.008, y, 0); g.add(k); }
  // 屏幕：canvas 贴图，不走色调映射
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
  scr.position.z = PD / 2 + 0.006; scr.renderOrder = 2; g.add(scr);
  return { g, scr, cv, c: cv.getContext('2d'), t, rimM, mats: [frameM, keyM], tint };
}

// 托槽：一道石墨小台阶托住手机底边
function makeCradle(scene, tint) {
  const m = new THREE.MeshPhysicalMaterial({ color: tint.clone().multiplyScalar(0.16).lerp(new THREE.Color(0x0b1015), 0.5), roughness: 0.5, metalness: 0.4, clearcoat: 0.3, envMapIntensity: 0.3 });
  const g = new THREE.Group(); scene.add(g);
  const lip = new THREE.Mesh(new RoundedBoxGeometry(PW + 0.24, 0.16, 0.5, 2, 0.05), m); lip.position.set(0, 0.08, 0.06); lip.castShadow = true; lip.receiveShadow = true; g.add(lip);
  return { g, m };
}

// 弧形展台：环形扇面竖直挤出，圆心在镜头一侧（两端离镜头更近，整排面朝镜头内收）；顶面颜色左雾蓝 → 右薄荷（压得很暗）
const arcPt = (R, t, y) => new THREE.Vector3(R * Math.sin(t), y, ARC_R - R * Math.cos(t));
function makePlinth(scene, span) {
  const a = span / ARC_R / 2 + 0.035, rF = ARC_R - 0.8, rB = ARC_R + 1.0, s = new THREE.Shape(), M = 48;
  for (let i = 0; i <= M; i++) { const t = -a + 2 * a * i / M; i ? s.lineTo(rB * Math.sin(t), rB * Math.cos(t)) : s.moveTo(rB * Math.sin(t), rB * Math.cos(t)); }
  for (let i = M; i >= 0; i--) { const t = -a + 2 * a * i / M; s.lineTo(rF * Math.sin(t), rF * Math.cos(t)); }
  const bv = 0.06, geo = new THREE.ExtrudeGeometry(s, { depth: LIFT - bv * 2, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 8 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, bv, ARC_R);            // 形状 (R sinθ, R cosθ) → (x, z = ARC_R − R cosθ)，挤出方向朝上
  const P = geo.attributes.position, C = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const [cr, cg, cb] = rampCss(P.getX(i) / span + 0.5), k = 0.07; C.set([cr / 255 * k, cg / 255 * k, cb / 255 * k], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.35, envMapIntensity: 0.25 });
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; scene.add(mesh);
  // 前沿一道亮线：中间亮、两端渐隐
  const K = 120, pts = [], cols = new Float32Array((K + 1) * 3);
  for (let i = 0; i <= K; i++) { const u = i / K, t = -a + 2 * a * u; pts.push(arcPt(rF - bv * 0.5, t, LIFT + 0.002)); const k = Math.pow(Math.sin(Math.PI * u), 2.2) * 0.55, [cr, cg, cb] = rampCss(u); cols.set([cr / 255 * k, cg / 255 * k, cb / 255 * k], i * 3); }
  const lg = new THREE.BufferGeometry().setFromPoints(pts); lg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const edge = new THREE.Line(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); scene.add(edge);
  return { mesh, m, edge };
}

// ───────── 屏幕内容（600 宽的画面坐标） ─────────
const DEF = {
  list: { name: '记账本', value: 1284, items: [['咖啡', '$4.5'], ['打车', '$12'], ['超市', '$46'], ['房租', '$900']] },
  ring: { name: '打卡日历', value: 21 },
  bars: { name: '睡眠记录', value: 7.5, items: ['多睡 40 分钟'] },
  feed: { name: '菜谱助手', items: ['番茄牛腩', '香煎三文鱼', '牛油果吐司', '咖喱鸡饭'] },
};
const KINDS = ['list', 'ring', 'bars', 'feed'];

function header(c, name, on) {
  c.font = SERIF(76); c.textBaseline = 'middle'; c.fillStyle = gradText(c, 44, 44 + c.measureText(name).width); c.globalAlpha = 0.9 + 0.1 * on;
  c.fillText(name, 44, 172); c.globalAlpha = 1;
}
function drawList(c, a, t) {
  const items = a.items || DEF.list.items, n = items.length, total = a.value ?? DEF.list.value;
  const beat = i => 18 + i * 24;                         // 每 24 帧入一笔
  const got = items.reduce((s, _, i) => s + ease((t - beat(i)) / 10), 0) / n;
  c.font = SERIF(124); c.textBaseline = 'alphabetic';
  const s = '$' + Math.round(total * (0.35 + 0.65 * got)).toLocaleString('en-US');
  c.fillStyle = gradText(c, 44, 44 + c.measureText(s).width); c.fillText(s, 44, 352);
  c.fillStyle = 'rgba(169,205,239,.22)'; c.fillRect(44, 392, CW - 88, 2);
  items.forEach((it, i) => {
    const q = ease((t - beat(i)) / 12); if (q <= 0) return;
    const y = 428 + i * 162, x = 44 + 60 * (1 - q), fresh = Math.exp(-Math.max(0, t - beat(i) - 6) / 14);
    c.globalAlpha = q;
    rr(c, x, y, CW - 88, 140, 30); c.fillStyle = `rgba(28,58,92,${(0.55 + 0.35 * fresh).toFixed(3)})`; c.fill();
    c.lineWidth = 2; c.strokeStyle = `rgba(169,205,239,${(0.18 + 0.5 * fresh).toFixed(3)})`; c.stroke();
    const col = rampCss(i / Math.max(1, n - 1)); c.beginPath(); c.arc(x + 66, y + 70, 30, 0, Math.PI * 2);
    const g = c.createLinearGradient(x + 38, y + 34, x + 102, y + 98); g.addColorStop(0, rgba(col, 0.95)); g.addColorStop(1, rgba(col, 0.45)); c.fillStyle = g; c.fill();
    c.textBaseline = 'middle'; c.font = SANS(68); c.fillStyle = '#eef4f2'; c.fillText(it[0], x + 120, y + 72);
    c.font = SERIF(70); const w = c.measureText(it[1]).width; c.fillStyle = '#a9d8de'; c.fillText(it[1], x + CW - 88 - 30 - w, y + 72);
    c.globalAlpha = 1;
  });
}
function drawRing(c, a, t) {
  const days = a.value ?? DEF.ring.value, cx = CW / 2, cy = 560, R = 196;
  const p = 0.12 + 0.76 * ease((t - 14) / 80) + 0.06 * ease((t - 100) / 16);
  c.lineCap = 'round'; c.lineWidth = 40;
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.strokeStyle = 'rgba(28,58,92,.85)'; c.stroke();
  const g = c.createLinearGradient(cx - R, cy - R, cx + R, cy + R); g.addColorStop(0, '#96b5d8'); g.addColorStop(0.5, '#a9d8de'); g.addColorStop(1, '#d4ead0');
  c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); c.strokeStyle = g; c.shadowColor = 'rgba(169,216,222,.7)'; c.shadowBlur = 26; c.stroke(); c.shadowBlur = 0;
  const d = Math.max(1, Math.round(days * p / 0.94));
  c.textBaseline = 'alphabetic'; c.font = SERIF(150); const s = String(d), w = c.measureText(s).width; c.font = SANS(56); const uw = c.measureText('天').width;
  const x0 = cx - (w + uw + 10) / 2; c.font = SERIF(150); c.fillStyle = gradText(c, x0, x0 + w); c.fillText(s, x0, cy + 52);
  c.font = SANS(56); c.fillStyle = '#eef4f2'; c.fillText('天', x0 + w + 10, cy + 50);
  // 一周七格：一格一格点亮
  const lit = clamp(Math.floor((t - 10) / 13) + 1, 0, 6) + (t > 108 ? 1 : 0);
  for (let i = 0; i < 7; i++) { const x = 52 + i * 72, y = 860, on = i < lit; rr(c, x, y, 56, 56, 16); c.fillStyle = on ? rgba(rampCss(i / 6), 0.85) : 'rgba(28,58,92,.7)'; c.fill(); }
  c.font = SANS(70); c.textBaseline = 'middle'; c.fillStyle = '#d2d7de'; c.fillText('连续打卡', 52, 1020);
}
function drawBars(c, a, t) {
  const v = a.value ?? DEF.bars.value, note = (a.items || DEF.bars.items)[0] || '';
  const hs = [0.52, 0.64, 0.48, 0.7, 0.62, 0.78, 0.94], n = hs.length, x0 = 50, bw = (CW - 100) / n, base = 900, top = 470;
  c.textBaseline = 'alphabetic'; c.font = SERIF(140); const s = (v * (0.6 + 0.4 * ease((t - 10) / 90))).toFixed(1), w = c.measureText(s).width;
  c.fillStyle = gradText(c, 44, 44 + w); c.fillText(s, 44, 380); c.font = SANS(56); c.fillStyle = '#eef4f2'; c.fillText('小时', 44 + w + 12, 376);
  for (let i = 0; i < n; i++) {
    const q = back((t - 12 - i * 12) / 16); if (q <= 0) continue;
    const hh = hs[i] * (base - top) * Math.max(0, q), x = x0 + i * bw + 9, last = i === n - 1;
    const g = c.createLinearGradient(0, base - hh, 0, base); const col = rampCss(i / (n - 1));
    g.addColorStop(0, rgba(last ? [242, 251, 247] : col, last ? 0.95 : 0.7)); g.addColorStop(1, rgba(col, last ? 0.5 : 0.2));
    rr(c, x, base - hh, bw - 18, hh, 12); c.fillStyle = g; c.fill();
  }
  c.fillStyle = 'rgba(169,205,239,.25)'; c.fillRect(x0, base + 6, CW - 100, 2);
  c.globalAlpha = ease((t - 96) / 12); c.font = SANS(68); c.textBaseline = 'middle'; c.fillStyle = '#d2d7de'; c.fillText(note, 50, 1010); c.globalAlpha = 1;
}
function drawFeed(c, a, t) {
  const items = a.items || DEF.feed.items, n = items.length, CHt = 420, gap = 30, y0 = 250;
  // 每 34 帧往上滑一张卡（滑动 14 帧），停在最后一张之前
  let off = 0; for (let k = 0; k < n - 2; k++) off += ease((t - 30 - k * 34) / 14);
  c.save(); c.beginPath(); c.rect(0, 220, CW, CH - 220); c.clip();
  items.forEach((s, i) => {
    const y = y0 + (i - off) * (CHt + gap); if (y > CH || y + CHt < 200) return;
    rr(c, 44, y, CW - 88, CHt, 34); c.fillStyle = 'rgba(28,58,92,.6)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(169,205,239,.22)'; c.stroke();
    // 缩略图：浅色渐变 + 一只盘子的剪影（圆盘 + 几团食材），每张颜色在色阶上错开
    c.save(); rr(c, 44, y, CW - 88, 280, 34); c.clip();
    const col = rampCss((i * 0.31) % 1), col2 = rampCss((i * 0.31 + 0.4) % 1), g = c.createLinearGradient(44, y, CW - 44, y + 280);
    g.addColorStop(0, rgba(col, 0.55)); g.addColorStop(1, rgba(col2, 0.25)); c.fillStyle = g; c.fillRect(44, y, CW - 88, 280);
    const px = CW / 2 + (i % 2 ? 60 : -40), py = y + 150;
    c.beginPath(); c.ellipse(px, py, 150, 96, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(242,251,247,.32)'; c.fill();
    c.beginPath(); c.ellipse(px, py, 112, 70, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(12,26,36,.35)'; c.fill();
    for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(px - 50 + k * 34, py - 8 + (k % 2) * 18, 30, 22, k * 0.6, 0, Math.PI * 2); c.fillStyle = rgba(rampCss((i * 0.31 + k * 0.18) % 1), 0.75); c.fill(); }
    c.restore();
    c.font = SERIF(70); c.textBaseline = 'middle'; c.fillStyle = gradText(c, 80, 80 + c.measureText(s).width); c.fillText(s, 80, y + 352);
  });
  c.restore();
}
const DRAW = { list: drawList, ring: drawRing, bars: drawBars, feed: drawFeed };

function drawScreen(P, a, img, t, on, pow) {
  const c = P.c, W = CW, H = CH;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  c.save(); rr(c, 0, 0, W, H, 70); c.clip();
  let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0f1d2c'); g.addColorStop(0.6, '#0b1720'); g.addColorStop(1, '#0a1a1b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  g = c.createRadialGradient(W * 0.3, H * 0.18, 0, W * 0.3, H * 0.18, W * 1.1); g.addColorStop(0, 'rgba(150,181,216,.14)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (img) cover(c, img, 0, 0, W, H, clamp((t - 20) / 150));
  else { header(c, a.name ?? DEF[a.kind]?.name ?? '', on); (DRAW[a.kind] || drawList)(c, a, t); }
  // 顶部单个打孔摄像头
  c.beginPath(); c.arc(W / 2, 46, 17, 0, Math.PI * 2); c.fillStyle = '#000'; c.fill();
  c.beginPath(); c.arc(W / 2 - 4, 42, 5, 0, Math.PI * 2); c.fillStyle = 'rgba(120,150,190,.35)'; c.fill();
  // 底部横条
  rr(c, W / 2 - 90, H - 30, 180, 9, 5); c.fillStyle = 'rgba(210,215,222,.5)'; c.fill();
  c.restore();
  // 开机：从中间一条亮线展开
  if (pow < 1) { const hh = H * ease(pow); c.save(); rr(c, 0, 0, W, H, 70); c.clip(); c.fillStyle = '#060b10'; c.fillRect(0, 0, W, H / 2 - hh / 2); c.fillRect(0, H / 2 + hh / 2, W, H); c.restore(); }
  P.t.needsUpdate = true;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  // 两层光晕（DOM，画布下面）：整排一层很淡的，被讲那台一层亮的
  const mk = bg => { const d = h('div'); Object.assign(d.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', borderRadius: '50%', background: bg }); n.append(d); return d; };
  const rowHalo = mk('radial-gradient(closest-side, rgba(150,200,215,.12), rgba(134,194,180,.04) 60%, rgba(0,0,0,0))');
  const halo = mk('radial-gradient(closest-side, rgba(169,216,222,.42), rgba(150,181,216,.14) 55%, rgba(0,0,0,0))');
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.domElement.style.filter = 'drop-shadow(0 0 20px rgba(169,216,222,.14))';
  r.toneMappingExposure = 1.0; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.22));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.2); key.position.set(-5, 10, 8); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 2.4); rimB.position.set(8, 4, -6); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.6); rimA.position.set(-8, 3, -4); scene.add(rimA);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const apps = (e.apps || KINDS.map(k => ({ kind: k }))).slice(0, 4).map((a, i) => ({ kind: a.kind || KINDS[i % 4], ...a }));
  const N = apps.length, span = (N - 1) * STEP + PW;
  const plinth = makePlinth(scene, span);
  const tints = apps.map((_, i) => { const [cr, cg, cb] = rampCss(N > 1 ? i / (N - 1) : 0.5); return new THREE.Color(cr / 255, cg / 255, cb / 255); });
  const phones = apps.map((a, i) => ({ ...makePhone(scene, r, tints[i]), cr: makeCradle(scene, tints[i]) }));
  const imgs = Array.isArray(e.images) ? e.images.map(k => (k && IMG[k]) || null) : [];
  const cam = new THREE.PerspectiveCamera(24, e.w / e.h, 0.1, 100);
  const L = { pl: svgEl('polyline', { fill: 'none', stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), dot: svgEl('circle', { r: 4.5, fill: '#eafff6' }) };
  svg.append(L.pl, L.dot);
  const lab = h('div', 'tx-name', ''); lab.textContent = e.note || ''; Object.assign(lab.style, { position: 'absolute', fontSize: '60px', opacity: '0' }); n.append(lab);
  return { n, st: { noCenter: true, r, scene, cam, apps, phones, plinth, imgs, rowHalo, halo, L, lab, N } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, apps, phones, imgs, rowHalo, halo, L, lab, N } = st, W = e.w, H = e.h;
  const FI = Math.min(N - 1, Math.max(0, e.focus ?? N - 1)), FA = e.focusAt ?? 120;
  const fo = smooth(FA, FA + 26, l), fl = Math.exp(-Math.max(0, l - FA - 20) / 8) * (l >= FA + 20 ? 1 : 0);
  // 摆位：弧形展台上，各机位绕圆心排开、面朝圆心（镜头）
  const mid = (N - 1) / 2;
  phones.forEach((P, i) => {
    const me = i === FI, th0 = (i - mid) * STEP / ARC_R;
    const away = me ? 0 : Math.sign(i - FI) * 0.012 * fo;             // 其余稍向两边让开
    const th = th0 + away, rad = ARC_R - (me ? 1.3 * fo : -0.8 * fo);   // 被讲的前移，其余后退
    const rise = ease((l - i * 3) / 14), bob = me ? Math.sin(l * 0.045) * 0.03 * fo : 0;
    const lift = me ? 0.16 * fo : 0;
    P.g.position.copy(arcPt(rad, th, LIFT + 0.1 + PH / 2 - 0.4 * (1 - rise) + lift + bob));
    P.g.rotation.set(TILT * (1 - (me ? fo : 0)), -th * (me ? 1 - fo : 1) + (me ? 0.0 : 0), 0, 'YXZ');
    P.g.scale.setScalar(1 + (me ? 0.06 * fo : -0.02 * fo));
    P.cr.g.position.copy(arcPt(ARC_R, th0, LIFT)); P.cr.g.rotation.y = -th0;
    // 亮度：并列时一致；focusAt 起被讲的最亮，其余压暗一档
    const on = me ? 0.82 + 0.18 * fo : 0.82 - 0.4 * fo;
    P.on = on;
    for (const m of P.mats) { m.userData.c0 ||= m.color.clone(); m.color.copy(m.userData.c0).multiplyScalar(0.55 + 0.6 * on); }
    P.cr.m.userData.c0 ||= P.cr.m.color.clone(); P.cr.m.color.copy(P.cr.m.userData.c0).multiplyScalar(0.6 + 0.5 * on);
    P.rimM.opacity = clamp(0.3 + 0.75 * on + (me ? 0.3 * fl : 0));
    const pow = clamp((l - 2 - i * 3) / 8);
    drawScreen(P, apps[i], imgs[i], l - i * 7, on, pow);   // 各台节拍错开
    P.scr.material.color.setScalar(clamp(Math.pow(on, 2.2) + (me ? 0.3 * fl : 0), 0, 1.3));   // 屏幕不走色调映射：线性乘子按 2.2 次方给，看上去才是“暗一档”
  });
  // 镜头：整排居中，focus 后轻推、略偏向被讲那台
  const fx = phones[FI].g.position.x;
  const tx = mix(0, fx * 0.1, fo), dist = 12.3 - 0.25 * fo + 0.4 * (1 - ease(l / 30));
  cam.position.set(tx, 3.1, dist); cam.lookAt(tx, 2.02 + 0.06 * fo, 0); cam.updateMatrixWorld();
  scene.updateMatrixWorld();
  r.render(scene, cam);
  // 光晕
  const k = H / 900, place = (d, v, size, op) => { const [sx, sy] = toScreen(v, cam, W, H); Object.assign(d.style, { width: size[0] + 'px', height: size[1] + 'px', transform: `translate(${(sx - size[0] / 2).toFixed(1)}px,${(sy - size[1] / 2).toFixed(1)}px)`, opacity: op.toFixed(3) }); };
  const intro = ease(l / 12);
  place(rowHalo, new THREE.Vector3(0, 2.2, -1), [W * 0.95, 760 * k], intro * (1 - 0.5 * fo));
  place(halo, phones[FI].g.localToWorld(new THREE.Vector3(0, 0, -0.4)), [760 * k, 1040 * k], fo * (0.9 + 0.3 * fl));
  // 标注：从被讲那台朝整排中间一侧的上角引出，斜上 → 水平到一行中文；文字压在其余手机顶边之上，不盖住它们
  const lq = clamp((l - FA - 24) / 12), tq = clamp((l - FA - 30) / 12);
  if (!e.note || lq <= 0) { L.pl.setAttribute('opacity', '0'); L.dot.setAttribute('opacity', '0'); lab.style.opacity = '0'; return; }
  const right = FI <= mid, sx = right ? 1 : -1;
  const [ax, ay] = toScreen(phones[FI].g.localToWorld(new THREE.Vector3(sx * (PW / 2 + 0.01), PH / 2 - 0.55, 0)), cam, W, H);
  let top = 1e9; phones.forEach((P, i) => { if (i !== FI) top = Math.min(top, toScreen(P.g.localToWorld(new THREE.Vector3(0, PH / 2, 0)), cam, W, H)[1]); });
  const by = Math.max(56, Math.min(ay - 90, top - 64)), bx = ax + sx * 70, cx = bx + sx * 46;
  const pts = [[ax, ay], [bx, by], [cx, by]];
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  L.pl.setAttribute('points', pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
  L.pl.setAttribute('stroke-dasharray', `${len.toFixed(1)} ${len.toFixed(1)}`); L.pl.setAttribute('stroke-dashoffset', (len * (1 - ease(lq))).toFixed(1)); L.pl.setAttribute('opacity', '0.95');
  L.dot.setAttribute('cx', ax.toFixed(1)); L.dot.setAttribute('cy', ay.toFixed(1)); L.dot.setAttribute('opacity', '1');
  Object.assign(lab.style, right ? { left: (cx + 14) + 'px', right: '' } : { right: (W - cx + 14) + 'px', left: '' });
  Object.assign(lab.style, { top: by + 'px', transform: `translateY(-54%) translateX(${(sx * 16 * (1 - ease(tq))).toFixed(1)}px)`, opacity: String(clamp(tq * 1.4)) });
}
