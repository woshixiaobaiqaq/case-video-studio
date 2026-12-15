// lockNotify：锁屏通知（讲“AI 在手机上主动推结果、半夜订单 / 收款通知一条条进来”）。
// 动作参考 动效模板库 motion-6deb74b6（锁屏上一问一答两条通知）的节奏和构图；代码、配色、文案全部自写。
// 画面：一台石墨色实体手机（深石墨机身、平直侧边、正面一圈有明暗变化的细亮边）斜侧着浮在左侧，锁屏是暗色雾蓝 → 深青绿壁纸、
//   一行日期 + 宋体大时钟（暗一档）。通知是真正浮在屏幕上方的磨砂玻璃薄板（有厚度、有亮边）：
//   每条从手机顶部外面落下、略微越出机身轮廓，落到最上面一格；旧的往下挤，暗一档、后退；第四条起的旧通知收进底下，只露一道边。
//   最新一条最亮，背后一团同色柔光。写了 total 时，手机右侧有一个“到账累计”读数（一行小字 + 宋体大数字 + 一根细线连到最新那条），
//   每来一条就把这条的金额滚进去。
// 逐帧状态只由帧号决定（不累加、不读时钟），可正反 seek；无随机。
// 参数：x, y, w, h；notes（通知数组，2–6 条，按到达先后；每条 { text, amount?, app? }，也可直接写字符串）；
//   可选：total { label, value }（到账累计：label 一行小字，value 最终值如 "$2,486"；起点 = 最终值 − 各条 amount 之和）、
//         clock（锁屏时间，默认 "02:14"）、date（日期行，默认 "11月25日 星期二"）、app（默认 app 名，默认“收款助手”）、
//         icon（'coin' 默认 | 'bag' | 'chat'）、img（images 键：真实截图当锁屏壁纸，压暗虚化）、
//         start（第一条到达，相对 f0，默认 14）、gap（相邻两条间隔帧数，默认 28）。
// 搭素材：垫底（素材压暗虚化）或叠加（画布透明，放在素材留白一侧）；img 吃素材当壁纸。
import { THREE, RoundedBoxGeometry, clamp, ease, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'lockNotify' && e.img && !IMG[e.img]) IMG[e.img] = (await L.loadAsync('assets/' + e.img + '.jpg')).image;
}

// ───────── 尺寸（世界单位） ─────────
const PW = 3.0, PH = 6.2, PD = 0.26, PR = 0.46, IN = 0.13;        // 机身
const SW = PW - IN * 2, SH = PH - IN * 2, SR = PR - IN;
const SCW = 720, SCH = Math.round(SCW * SH / SW), SPX = SCW / SW;   // 锁屏贴图
const CW = 3.0, CH = 1.0, CT = 0.07, CR = 0.2;                     // 通知卡
const CCW = 1024, CCH = Math.round(CCW * CH / CW);
const Y0 = 0.4, STEP = 1.12;                                         // 第一格中心（屏幕局部 y）、格距
const FACE = PD / 2;
const VFOV = 24;

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 亮边：圆角环，加色混合；顶点亮度随位置变（左上迎光最亮，右下渐隐），颜色沿 x 雾蓝 → 薄荷 —— 不是匀色白框
function rimGeo(w, hh, r, t, lx = -0.35, ly = 0.85, floor = 0.08) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 28), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / (w / 2), v = P.getY(i) / (hh / 2), k0 = clamp(0.5 + 0.5 * (lx * u + ly * v));
    const k = floor + (1 - floor) * Math.pow(k0, 1.8), c = a.clone().lerp(b, clamp(u * 0.5 + 0.5)).multiplyScalar(k);
    C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
const add = (o = {}) => basic({ blending: THREE.AdditiveBlending, vertexColors: true, ...o });

let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.4, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};
let SHEEN = null;
const sheenTex = () => {   // 最新一条的“磨砂亮面”：上沿一层同色亮光，往下渐隐
  if (SHEEN) return SHEEN;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(169,216,222,.30)'); g.addColorStop(0.35, 'rgba(150,181,216,.10)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 256); SHEEN = new THREE.CanvasTexture(cv); SHEEN.colorSpace = THREE.SRGBColorSpace; return SHEEN;
};
let SHADOW = null;
const shadowTex = () => {
  if (SHADOW) return SHADOW;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c = cv.getContext('2d');
  c.save(); c.translate(0, 64); c.scale(1, 0.25); c.translate(0, -64);
  let g = c.createRadialGradient(256, 64, 0, 256, 64, 256); g.addColorStop(0, 'rgba(150,200,215,.22)'); g.addColorStop(0.5, 'rgba(134,194,180,.08)'); g.addColorStop(1, 'rgba(134,194,180,0)');
  c.fillStyle = g; c.fillRect(0, -200, 512, 528);
  g = c.createRadialGradient(256, 64, 0, 256, 64, 130); g.addColorStop(0, 'rgba(2,6,10,.95)'); g.addColorStop(0.55, 'rgba(2,6,10,.55)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.fillStyle = g; c.fillRect(0, -200, 512, 528); c.restore();
  SHADOW = new THREE.CanvasTexture(cv); SHADOW.colorSpace = THREE.SRGBColorSpace; return SHADOW;
};

// ───────── canvas 小工具 ─────────
const SERIF = sz => `400 ${sz}px ${TEXT.serif}`, SANS = sz => `${TEXT.sansWeight} ${sz}px ${TEXT.sans}`;
function rr(c, x, y, w, hh, r) { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function gradText(c, x0, x1, k = 1) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  const m = s => { const [r, gg, b] = [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); return `rgba(${r},${gg},${b},${k})`; };
  g.addColorStop(0, m(TEXT.grad[0])); g.addColorStop(0.55, m(TEXT.grad[1])); g.addColorStop(1, m(TEXT.grad[2])); return g;
}
function cover(c, img, x, y, w, hh) { const s = Math.max(w / img.width, hh / img.height), iw = img.width * s, ih = img.height * s; c.drawImage(img, x + (w - iw) / 2, y + (hh - ih) / 2, iw, ih); }
const canvasTex = (r, w, hh) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return { cv, c: cv.getContext('2d'), t }; };

// 锁屏：暗色壁纸（雾蓝 → 深青绿，几道很淡的弧形光带）+ 锁 + 日期 + 大时钟（都暗一档）+ 底部两颗圆键 + 横条
function drawLock(S, e) {
  const c = S.c, W = SCW, H = SCH;
  c.clearRect(0, 0, W, H); c.save(); rr(c, 0, 0, W, H, SR * SPX); c.clip();
  if (e.img && IMG[e.img]) {
    c.filter = 'blur(10px) saturate(.7)'; cover(c, IMG[e.img], -20, -20, W + 40, H + 40); c.filter = 'none';
    c.fillStyle = 'rgba(6,12,18,.66)'; c.fillRect(0, 0, W, H);
  } else {
    let g = c.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, '#0f1d2c'); g.addColorStop(0.55, '#0b161f'); g.addColorStop(1, '#0a1b1b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    // 两道很淡的弧形光带（壁纸纹理，非主角，压在很暗的一档）
    for (const [cx, cy, R, w, a0, col] of [[W * 1.25, H * 0.95, H * 0.78, 120, 0.06, '150,181,216'], [W * -0.2, H * 1.15, H * 0.72, 90, 0.05, '134,194,180']]) {
      const rg = c.createRadialGradient(cx, cy, R - w, cx, cy, R + w); rg.addColorStop(0, `rgba(${col},0)`); rg.addColorStop(0.5, `rgba(${col},${a0})`); rg.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = rg; c.fillRect(0, 0, W, H);
    }
    g = c.createRadialGradient(W * 0.5, H * 0.2, 0, W * 0.5, H * 0.2, W * 0.9); g.addColorStop(0, 'rgba(150,181,216,.07)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  // 顶部挖孔
  rr(c, W / 2 - 66, 26, 132, 38, 19); c.fillStyle = '#000'; c.fill();
  // 小锁
  const lx = W / 2, ly = 112; c.strokeStyle = 'rgba(210,215,222,.55)'; c.lineWidth = 4; c.beginPath(); c.arc(lx, ly - 8, 11, Math.PI, 0); c.stroke();
  rr(c, lx - 16, ly - 8, 32, 24, 5); c.fillStyle = 'rgba(210,215,222,.55)'; c.fill();
  // 日期 + 大时钟（宋体渐变，暗一档）
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = SANS(52); c.fillStyle = 'rgba(210,215,222,.5)'; c.letterSpacing = '6px'; c.fillText(String(e.date ?? '11月25日 星期二'), W / 2, 204); c.letterSpacing = '0px';
  c.font = SERIF(196); const clk = String(e.clock ?? '02:14'), cw = c.measureText(clk).width;
  c.fillStyle = gradText(c, W / 2 - cw / 2, W / 2 + cw / 2, 0.42); c.letterSpacing = '-6px'; c.fillText(clk, W / 2, 386); c.letterSpacing = '0px';
  // 底部：两颗圆键（手电 / 相机的位置，不画图标）+ 横条
  for (const x of [96, W - 96]) { c.beginPath(); c.arc(x, H - 150, 46, 0, Math.PI * 2); c.fillStyle = 'rgba(169,205,239,.08)'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(169,205,239,.14)'; c.stroke(); }
  rr(c, W / 2 - 110, H - 34, 220, 9, 4.5); c.fillStyle = 'rgba(210,215,222,.4)'; c.fill();
  c.restore(); S.t.needsUpdate = true;
}

// 通知卡正面：磨砂深色底（左雾蓝右青绿，上沿一层亮面）+ 图标 + 第一行 app 名 / 时间 + 第二行内容（宋体渐变）/ 金额（宋体渐变大一档）
function iconPath(c, kind, x, y, s) {
  c.strokeStyle = '#0b1a24'; c.fillStyle = '#0b1a24'; c.lineWidth = s * 0.075; c.lineCap = 'round'; c.lineJoin = 'round';
  if (kind === 'bag') {
    rr(c, x - s * 0.3, y - s * 0.14, s * 0.6, s * 0.46, s * 0.07); c.stroke();
    c.beginPath(); c.arc(x, y - s * 0.14, s * 0.15, Math.PI, 0); c.stroke();
  } else if (kind === 'chat') {
    rr(c, x - s * 0.32, y - s * 0.26, s * 0.64, s * 0.42, s * 0.14); c.stroke();
    c.beginPath(); c.moveTo(x - s * 0.14, y + s * 0.16); c.lineTo(x - s * 0.22, y + s * 0.3); c.lineTo(x, y + s * 0.16); c.stroke();
  } else {   // coin：一枚硬币，中间两道横纹（不写货币字母）
    c.beginPath(); c.arc(x, y, s * 0.3, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x, y, s * 0.17, 0, Math.PI * 2); c.lineWidth = s * 0.05; c.stroke();
  }
}
function drawCard(K, note, age, e) {
  const c = K.S.c, W = CCW, H = CCH, rad = CR / CW * W;
  c.clearRect(0, 0, W, H); c.save(); rr(c, 0, 0, W, H, rad); c.clip();
  let g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(30,54,82,.94)'); g.addColorStop(1, 'rgba(26,64,60,.94)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(169,205,239,.16)'); g.addColorStop(0.45, 'rgba(169,216,222,.03)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // 图标
  const ix = 36, is = 124, iy = (H - is) / 2;
  rr(c, ix, iy, is, is, 36); g = c.createLinearGradient(ix, iy, ix + is, iy + is); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#b7e1d1'); c.fillStyle = g; c.fill();
  g = c.createLinearGradient(0, iy, 0, iy + is * 0.5); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fill();
  iconPath(c, e.icon || 'coin', ix + is / 2, iy + is / 2, is);
  // 第一行：app 名 · 时间
  const tx = ix + is + 36, r1 = 100, r2 = 236;
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.font = SANS(68); c.fillStyle = 'rgba(210,215,222,.92)'; c.letterSpacing = '4px';
  c.fillText(String(note.app || e.app || '收款助手'), tx, r1);
  c.textAlign = 'right'; c.fillStyle = 'rgba(174,188,203,.8)';
  c.fillText(age <= 0 ? '刚刚' : `${age}分钟前`, W - 48, r1); c.letterSpacing = '0px';
  // 第二行：内容 + 金额
  let aw = 0; const amt = String(note.amount ?? '');
  if (amt) { c.font = SERIF(124); c.letterSpacing = '-3px'; aw = c.measureText(amt).width; c.textAlign = 'right'; c.fillStyle = gradText(c, W - 48 - aw, W - 48); c.fillText(amt, W - 48, r2 + 22); c.letterSpacing = '0px'; }
  const avail = W - 48 - (aw ? aw + 40 : 0) - tx; let fs = 80; c.font = SERIF(fs);
  const body = String(note.text || ''); while (fs > 68 && c.measureText(body).width > avail) { fs -= 2; c.font = SERIF(fs); }
  const bw = Math.min(avail, c.measureText(body).width); c.textAlign = 'left'; c.fillStyle = gradText(c, tx, tx + bw); c.fillText(body, tx, r2, avail);
  c.restore(); K.S.t.needsUpdate = true;
}

const parseNum = s => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
const fmt = v => Math.round(v).toLocaleString('en-US');

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const notes = (e.notes || []).slice(0, 6).map(v => typeof v === 'string' ? { text: v } : v);
  const tot = e.total && e.total.value != null ? e.total : null;
  const px = tot ? 0.36 : 0.5;                                       // 手机在元素框里的水平位置
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: `radial-gradient(ellipse 26% 50% at ${px * 100}% 46%, rgba(150,200,215,.12), rgba(134,194,180,.04) 60%, rgba(0,0,0,0) 80%)` });
  const { r, scene, svg } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.16))';

  // 灯：暖白主光（左上前）+ 冷色轮廓光（右后，平直侧边上拉出一条冷亮线）+ 左下青绿补光
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.2); key.position.set(-6, 8, 9); scene.add(key);
  const rimL = new THREE.DirectionalLight(0x9ec9ff, 3.4); rimL.position.set(8, 3, -3); scene.add(rimL);
  const rimG = new THREE.DirectionalLight(0xa9e0d2, 1.4); rimG.position.set(-8, -2, -1); scene.add(rimG);

  // ── 手机：深石墨机身（几乎不带色，只在上下有一点雾蓝 / 青绿偏色）+ 平直侧边 + 窄倒角 ──
  const phone = new THREE.Group(); scene.add(phone);
  const bv = 0.035, bodyG = new THREE.ExtrudeGeometry(rrect(PW - bv * 2, PH - bv * 2, PR - bv), { depth: PD - bv * 2, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 3, curveSegments: 32 });
  bodyG.translate(0, 0, -(PD - bv * 2) / 2);
  { const P = bodyG.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(0x1f2a36), b = new THREE.Color(0x1b2c2b);
    for (let i = 0; i < P.count; i++) { const cc = a.clone().lerp(b, clamp(0.5 - P.getY(i) / PH)); C[i * 3] = cc.r; C[i * 3 + 1] = cc.g; C[i * 3 + 2] = cc.b; }
    bodyG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.3, metalness: 0.62, clearcoat: 0.9, clearcoatRoughness: 0.25, envMapIntensity: 0.9 });
  phone.add(new THREE.Mesh(bodyG, bodyM));
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(PW - 0.06, PH - 0.06, PR - 0.03), 32), new THREE.MeshPhysicalMaterial({ color: 0x060c12, roughness: 0.25, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
  glass.position.z = FACE + 0.002; phone.add(glass);
  const keyM = new THREE.MeshPhysicalMaterial({ color: 0x2a3644, roughness: 0.3, metalness: 0.7, clearcoat: 0.6 });
  for (const [x, y, hh] of [[PW / 2 + 0.012, 1.2, 0.85], [-PW / 2 - 0.012, 1.6, 0.48], [-PW / 2 - 0.012, 0.92, 0.48], [-PW / 2 - 0.012, 2.3, 0.24]]) {
    const k = new THREE.Mesh(new RoundedBoxGeometry(0.05, hh, 0.1, 2, 0.02), keyM); k.position.set(x, y, 0); phone.add(k);
  }
  const rim = new THREE.Mesh(rimGeo(PW - 0.004, PH - 0.004, PR - 0.002, 0.026), add({ opacity: 0 })); rim.position.z = FACE + 0.004; phone.add(rim);
  // 锁屏
  const S = canvasTex(r, SCW, SCH); drawLock(S, e);
  const scrM = basic({ map: S.t, opacity: 1, depthWrite: false });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), scrM); scr.position.z = FACE + 0.005; scr.renderOrder = 2; phone.add(scr);
  // 屏幕斜向反光（随转角移动，很淡）
  const glareCv = document.createElement('canvas'); glareCv.width = 256; glareCv.height = 256;
  { const c = glareCv.getContext('2d'), g = c.createLinearGradient(0, 0, 256, 256); g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.46, 'rgba(220,240,245,.06)'); g.addColorStop(0.52, 'rgba(220,240,245,.02)'); g.addColorStop(0.7, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }
  const glareT = new THREE.CanvasTexture(glareCv); glareT.colorSpace = THREE.SRGBColorSpace; glareT.wrapS = glareT.wrapT = THREE.ClampToEdgeWrapping;
  const glare = new THREE.Mesh(new THREE.ShapeGeometry(rrect(SW, SH, SR), 24), basic({ map: glareT, blending: THREE.AdditiveBlending }));
  { const uv = glare.geometry.attributes.uv, P = glare.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / SW + 0.5, P.getY(i) / SH + 0.5); }
  glare.position.z = FACE + 0.006; glare.renderOrder = 3; phone.add(glare);
  // 最新一条背后的柔光
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.7, CH * 2.8), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); glow.position.z = FACE + 0.01; glow.renderOrder = 4; phone.add(glow);

  // ── 通知卡：有厚度的深色玻璃薄板 + 正面贴图 + 亮边 ──
  const slabGeo = new RoundedBoxGeometry(CW, CH, CT, 3, CT * 0.45);
  const cards = notes.map((note, i) => {
    const g = new THREE.Group(); phone.add(g);
    const slabM = new THREE.MeshPhysicalMaterial({ color: 0x1a3048, roughness: 0.28, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2, transparent: true, opacity: 0, envMapIntensity: 0.8 });
    const slab = new THREE.Mesh(slabGeo, slabM); g.add(slab);
    const K = { S: canvasTex(r, CCW, CCH) };
    const faceM = basic({ map: K.S.t, opacity: 0, depthWrite: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.012, CH - 0.012), faceM); face.position.z = CT / 2 + 0.003; g.add(face);
    const sheenM = basic({ map: sheenTex(), opacity: 0, blending: THREE.AdditiveBlending }), sheen = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.02, CH - 0.02), sheenM); sheen.position.z = CT / 2 + 0.004; g.add(sheen);
    const rimM = add({ opacity: 0 }), cr = new THREE.Mesh(rimGeo(CW, CH, CR, 0.014, -0.3, 0.95, 0.06), rimM); cr.position.z = CT / 2 + 0.005; g.add(cr);
    drawCard(K, note, 0, e); K.age = 0;
    return { g, slab, slabM, face, faceM, sheen, sheenM, rimM, K, note, amt: parseNum(note.amount) };
  });

  // 落地阴影
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(PW * 2.4, PW * 0.6), basic({ map: shadowTex(), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -2; scene.add(shadow);

  // 到账累计读数：一行小字 + 宋体大数字（前缀符号用 .tx-unit）+ 一根细线连到最新那条
  let ro = null;
  if (tot) {
    const v1 = parseNum(tot.value), sum = cards.reduce((s, k) => s + (isNaN(k.amt) ? 0 : k.amt), 0);
    const m = String(tot.value).match(/^([^\d\-]*)[\d,.\-]+(.*)$/) || ['', '', ''];
    const box = h('div'); Object.assign(box.style, { position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', opacity: '0' });
    const lab = h('div', 'tx-note'); lab.textContent = String(tot.label ?? ''); Object.assign(lab.style, { fontSize: '30px', letterSpacing: '.2em', marginLeft: '6px', marginBottom: '4px' });
    const num = h('div', 'tx-num'); Object.assign(num.style, { fontSize: Math.round(clamp(H * 0.16, 96, 156)) + 'px' });
    const pre = h('span', 'tx-unit'); pre.textContent = m[1]; Object.assign(pre.style, { fontSize: '.4em', marginRight: '.1em', verticalAlign: '.55em' });
    const val = h('span'); const suf = h('span', 'tx-unit'); suf.textContent = m[2]; Object.assign(suf.style, { fontSize: '.3em', marginLeft: '.12em' });
    num.append(pre, val, suf); box.append(lab, num); n.append(box);
    const pl = svgEl('polyline', { fill: 'none', stroke: '#d4ead0', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const dot = svgEl('circle', { r: 4.5, fill: '#eafff6' }); svg.append(pl, dot);
    ro = { box, num, val, pl, dot, v1, base: isNaN(v1) ? 0 : v1 - sum, ok: !isNaN(v1) };
  }

  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200);
  return { n, st: { noCenter: true, r, scene, cam, phone, bodyM, rim, scrM, glare, glow, cards, shadow, ro, px } };
}

const lin = v => Math.pow(clamp(v), 2.2);   // 材质颜色是线性值：按 sRGB 观感压暗要先换算
const fl0 = (l, a) => Math.exp(-Math.max(0, l - a - 8) / 14);   // 刚落下时的一下闪光
// 通知卡第 s 格的位置（s 可连续：0 = 最上面最新，1、2 = 下面两格，>2 收进第三格底下只露一道边）
function slot(s) {
  const t = Math.max(0, s - 2), a = Math.min(s, 2);
  return { y: Y0 - a * STEP - t * 0.16, z: FACE + 0.24 - a * 0.05 - t * 0.04, sc: 1 - a * 0.015 - t * 0.06, k: s < 1 ? 1 - 0.56 * s : Math.max(0.2, 0.44 - 0.12 * Math.max(0, s - 1)), op: clamp(4.1 - s) };
}

export function update(e, st, f, l) {
  const { r, scene, cam, phone, bodyM, rim, scrM, glare, glow, cards, shadow, ro, px } = st, W = e.w, H = e.h;
  const N = cards.length, start = e.start ?? 14, gap = e.gap ?? 28, arr = i => start + i * gap;
  r.domElement.style.opacity = String(0.2 + 0.8 * ease(l / 10));

  // ── 手机姿态：从下方抬起，略侧向右边（朝读数），慢慢转正一点 ──
  const intro = ease(l / 18), bob = 0.05 * Math.sin(l / 30);
  const yaw = 0.34 - 0.08 * smooth(0, 200, l) + 0.18 * (1 - intro), pitch = -0.07 + 0.01 * Math.sin(l / 41);
  phone.rotation.set(pitch, yaw, 0.012, 'YXZ');
  phone.position.set(0, -0.7 * (1 - intro) + bob, 0);
  bodyM.color.setScalar(0.85 + 0.15 * intro);
  rim.material.opacity = 0.85 * ease((l - 2) / 14);
  const wake = N ? ease((l - arr(0) + 3) / 8) : 1;                  // 第一条进来时屏幕被点亮
  scrM.color.setScalar(lin(0.5 + 0.3 * wake));
  glare.material.opacity = 0.9; glare.material.map.offset.set(-yaw * 0.6, 0); glare.material.map.needsUpdate = false;

  // ── 通知卡 ──
  let k = 0; for (let i = 0; i < N; i++) if (l >= arr(i)) k = i + 1;
  let lead = null;
  cards.forEach((C, i) => {
    const a = arr(i);
    if (l < a) { C.g.visible = false; return; }
    C.g.visible = true;
    // 连续格位：之后到达的每一条把它往下挤一格（12 帧内挤完）
    let s = 0; for (let j = i + 1; j < N; j++) s += ease((l - arr(j) - 1) / 12);
    const Sl = slot(s), p = clamp((l - a) / 16), q = ease(p / 0.72);
    // 落下：从手机顶部外面、更靠近镜头的地方落进第一格，落到底轻轻一顿
    const settle = p > 0.72 ? -0.05 * Math.sin(Math.PI * clamp((p - 0.72) / 0.28)) : 0;
    const yTop = PH / 2 + 1.5;
    C.g.position.set(0, Sl.y + (yTop - Sl.y) * (1 - q) + settle, Sl.z + 0.75 * (1 - q));
    C.g.rotation.set(-0.32 * (1 - q), 0, 0);
    C.g.scale.setScalar(Sl.sc * (1 + 0.05 * (1 - q)));
    const op = ease(p * 2.4) * Sl.op;
    C.slabM.opacity = op; C.slabM.color.setHex(0x1a3048).multiplyScalar(lin(0.55 + 0.45 * Sl.k));
    C.faceM.opacity = op * clamp(1 - (s - 2) * 1.6); C.faceM.color.setScalar(lin(Sl.k));
    C.sheenM.opacity = op * clamp(1 - s) * (0.8 + 0.6 * fl0(l, a));
    const fl = fl0(l, a) * (s < 0.5 ? 1 : 0);   // 刚落下时亮边闪一下
    C.rimM.opacity = op * (0.25 + 0.6 * Sl.k + 0.4 * fl);
    C.g.renderOrder = 10 + (10 - Math.round(s)); C.face.renderOrder = 20 + (10 - Math.round(s)) * 2;
    // 时间标签：按“现在是第几条之后”重画（只在变化时画）
    const age = Math.max(0, k - 1 - i);
    if (C.K.age !== age) { drawCard(C.K, C.note, age, e); C.K.age = age; }
    if (s < 0.5) lead = { C, a, p };
  });
  if (lead) {
    const { C, a, p } = lead;
    glow.position.set(0, C.g.position.y, FACE + 0.012);
    glow.material.opacity = ease(p * 1.6) * (0.55 + 0.45 * Math.exp(-Math.max(0, l - a - 10) / 16));
  } else glow.material.opacity = 0;

  // ── 镜头：缓慢推近；有读数时手机放在左侧 ──
  const tn = Math.tan(VFOV / 2 * Math.PI / 180), dist = PH / 0.9 / (2 * tn) * (1.06 - 0.1 * smooth(0, 210, l));
  cam.setViewOffset(W, H, (0.5 - px) * W, 0, W, H);
  cam.position.set(0, 0.55, dist); cam.lookAt(0, 0.1, 0); cam.updateMatrixWorld();
  shadow.position.set(0.15, -PH / 2 - 0.35 + phone.position.y * 0.3, -0.2); shadow.material.opacity = intro * (0.9 - 0.6 * Math.abs(bob));
  scene.updateMatrixWorld();
  r.render(scene, cam);

  // ── 读数 ──
  if (ro) {
    const show = N ? ease((l - arr(0) - 6) / 12) : 0;
    let v = ro.base; cards.forEach((C, i) => { if (!isNaN(C.amt)) v += C.amt * ease((l - arr(i) - 6) / 14); });
    ro.val.textContent = ro.ok ? fmt(v) : String(e.total.value);
    // 位置：手机右侧边外，和第一格同高
    const ph = phone, edge = toScreen(ph.localToWorld(new THREE.Vector3(PW / 2 + 0.1, Y0, FACE)), cam, W, H);
    const cardR = toScreen(ph.localToWorld(new THREE.Vector3(CW / 2 + 0.02, Y0, slot(0).z)), cam, W, H);
    const bx = Math.max(edge[0] + 150, W * 0.56), by = cardR[1];
    const bh = ro.box.offsetHeight || 200, bw = ro.box.offsetWidth || 400;
    const X = Math.min(bx, W - 24 - bw);
    let pulse = 0; cards.forEach((C, i) => { pulse = Math.max(pulse, Math.exp(-Math.pow((l - arr(i) - 12) / 7, 2))); });
    Object.assign(ro.box.style, { left: X + 'px', top: (by - bh * 0.62) + 'px', opacity: String(show), transform: `translateX(${(18 * (1 - show)).toFixed(2)}px)` });
    ro.num.style.filter = `drop-shadow(0 4px 14px rgba(0,0,0,.6)) drop-shadow(0 0 ${Math.round(10 + 18 * pulse)}px rgba(169,216,222,${(0.12 + 0.3 * pulse).toFixed(3)}))`;
    // 细线：从最新一条右沿到数字左边，沿数字底线走
    const lineY = by + bh * 0.38 + 12, draw = ease((l - arr(0) - 4) / 14);
    const pts = [[cardR[0], cardR[1]], [cardR[0] + (X - cardR[0]) * 0.4, lineY], [X + bw * 0.92, lineY]];
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    ro.pl.setAttribute('points', pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
    ro.pl.setAttribute('stroke-dasharray', `${len} ${len}`); ro.pl.setAttribute('stroke-dashoffset', String(len * (1 - draw)));
    ro.pl.setAttribute('opacity', String(draw > 0 ? 0.85 : 0));
    ro.dot.setAttribute('cx', cardR[0].toFixed(1)); ro.dot.setAttribute('cy', cardR[1].toFixed(1)); ro.dot.setAttribute('opacity', String(draw > 0 ? 1 : 0));
  }
}
