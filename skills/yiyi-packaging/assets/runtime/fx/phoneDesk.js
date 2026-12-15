// phoneDesk：手机派活、电脑执行、结果回到手机（讲“人在外面用手机给 AI 派任务，家里电脑自动干完，手机收到结果”）。
// 动作参考 动效模板库「Claude computer use / Kimi Work 远程控制」两个模板（只看了节奏和构图），代码自写。
// 画面：左前方一台浮起的实体手机，右后方一台放在地面上的笔记本，中间留空。
//   手机输入框里打出任务 → 发出变成气泡 → 一束光沿弧线从手机飞到电脑 → 电脑屏幕上逐步亮起执行步骤（执行中那步最亮，完成的降一档带勾）
//   → 一束光沿弧线回到手机 → 手机弹出完成结果，此时手机最亮。被讲的设备屏幕亮、背后有一团同色光晕，另一台降一档。
// 材质：两台设备都是哑光实体机身，颜色沿一个方向在雾蓝 → 薄荷色阶上过渡，正面一圈细亮边；屏幕是黑玻璃上的磨砂深色界面（canvas 贴图，不走色调映射）；
//   键盘是一颗颗小键帽；暖白主光带柔和落地阴影 + 冷色轮廓光。光束 = 渐粗渐亮的彗尾 + 亮点（SVG），走 3D 弧线投影，不是直线虚线。
// 参数：x, y, w, h；task（手机上派的任务，一句中文）；steps（电脑上的执行步骤，2–4 条，每条一行中文）；done（手机收到的结果，一行中文）；
//       可选 img（images 键，真实截图贴到手机屏幕，上面压暗后照常显示气泡）、imgB（images 键，真实截图贴到电脑屏幕，步骤窗口浮在上面）；
//       可选 typeDur（打字帧数，默认 30）、stepDur（每步帧数，默认 30）。时间全部相对 f0。
// 默认时长（3 步）：0–12 入场，12–42 打字，48 发出，50–78 光束去，86 起每 30 帧一步，178–202 光束回，202 起手机弹出结果；元素 f1 建议 ≥ f0+232。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const IMG = {};
let UID = 0;
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'phoneDesk') for (const k of [e.img, e.imgB]) if (k && !IMG[k]) IMG[k] = (await L.loadAsync('assets/' + k + '.jpg')).image;
}

// ───────── 时间线（相对 f0） ─────────
function timing(e) {
  const n = Math.max(1, (e.steps || []).length), sd = e.stepDur ?? 30, t = {};
  t.type0 = 12; t.type1 = t.type0 + (e.typeDur ?? 30); t.send = t.type1 + 6;
  t.go0 = t.send + 2; t.go1 = t.go0 + 28; t.s0 = t.go1 + 8; t.sd = sd; t.n = n; t.sEnd = t.s0 + n * sd;
  t.bk0 = t.sEnd + 2; t.bk1 = t.bk0 + 24; t.done = t.bk1;
  return t;
}

// ───────── 小工具 ─────────
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rrect(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
const RAMP = [0x5f8ac4, 0x62a8b8, 0x6fb5a0].map(c => new THREE.Color(c));   // 机身：雾蓝 → 青 → 薄荷（中等明度，防 ACES 冲白）
const rampAt = (stops, t) => { t = clamp(t, 0, 0.999) * (stops.length - 1); const k = Math.floor(t); return stops[k].clone().lerp(stops[k + 1], t - k); };
function paint(geo, fn) {   // 顶点色：fn(x,y,z) → Color
  const P = geo.attributes.position, C = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const c = fn(P.getX(i), P.getY(i), P.getZ(i)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); return geo;
}
function merge(list) {      // [{ g, x, y, z, c }] → 一个几何（位置 + 法线 + 顶点色），键帽几十颗合成一次绘制
  let nv = 0; const gs = list.map(o => { const g = o.g.index ? o.g.toNonIndexed() : o.g; nv += g.attributes.position.count; return g; });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let v = 0;
  list.forEach((o, q) => { const p = gs[q].attributes.position, nm = gs[q].attributes.normal;
    for (let i = 0; i < p.count; i++, v++) { P.set([p.getX(i) + o.x, p.getY(i) + o.y, p.getZ(i) + o.z], v * 3); N.set([nm.getX(i), nm.getY(i), nm.getZ(i)], v * 3); C.set([o.c.r, o.c.g, o.c.b], v * 3); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const matte = o => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.14, clearcoat: 0.3, clearcoatRoughness: 0.5, ...o });
const blackGlass = () => new THREE.MeshPhysicalMaterial({ color: 0x081118, roughness: 0.28, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.2 });
function screenTex(r, w, hh) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  return { cv, c: cv.getContext('2d'), t };
}
function rr(c, x, y, w, hh, r) { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function cover(c, img, x, y, w, hh) { const s = Math.max(w / img.width, hh / img.height), iw = img.width * s, ih = img.height * s; c.drawImage(img, x + (w - iw) / 2, y + (hh - ih) / 2, iw, ih); }
const SERIF = sz => `400 ${sz}px ${TEXT.serif}`, SANS = sz => `${TEXT.sansWeight} ${sz}px ${TEXT.sans}`;
function wrap(c, s, maxW) {   // 中文按字折行；多行时各行字数均分，不留单字孤行
  const ch = [...String(s || '')]; if (!ch.length) return [''];
  for (let k = Math.max(1, Math.ceil(c.measureText(ch.join('')).width / maxW)); ; k++) {
    const per = Math.ceil(ch.length / k), out = []; for (let i = 0; i < ch.length; i += per) out.push(ch.slice(i, i + per).join(''));
    if (out.every(t => c.measureText(t).width <= maxW) || per <= 1) return out;
  }
}
function gradText(c, x0, x1) { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; }
function check(c, x, y, s, col, lw) { c.beginPath(); c.moveTo(x - s * 0.42, y + s * 0.02); c.lineTo(x - s * 0.1, y + s * 0.32); c.lineTo(x + s * 0.45, y - s * 0.3); c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }

// ───────── 尺寸（世界单位） ─────────
const PW = 1.86, PH = 3.86, PR = 0.3, PD = 0.17, PIN = 0.09;           // 手机
const PSW = PW - PIN * 2, PSH = PH - PIN * 2, PCW = 720, PCH = Math.round(PCW * PSH / PSW);
const LW = 6.6, LD = 4.3, LT = 0.2, LH = 4.2, LTH = 0.13;             // 笔记本：宽、深、底座厚、屏高、屏厚
const LSW = LW - 0.42, LSH = LH - 0.46, LCW = 1600, LCH = Math.round(LCW * LSH / LSW), LK = 1;

function makePhone(scene, r) {
  const g = new THREE.Group(); scene.add(g);
  const bt = 0.05, bs = 0.05;
  const bodyG = new THREE.ExtrudeGeometry(rrect(PW - bs * 2, PH - bs * 2, PR - bs), { depth: PD - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 5, curveSegments: 24 });
  bodyG.translate(0, 0, -(PD - bt * 2) / 2);
  paint(bodyG, (x, y) => rampAt(RAMP, 0.5 - y / PH));
  const bodyM = matte({ vertexColors: true }), body = new THREE.Mesh(bodyG, bodyM); body.castShadow = true; g.add(body);
  const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rrect(PW - 0.02, PH - 0.02, PR - 0.01).getPoints(16)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.5 }));
  rim.position.z = PD / 2 + 0.003; g.add(rim);
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(PW - 0.07, PH - 0.07, PR - 0.035), 24), blackGlass()); glass.position.z = PD / 2 + 0.002; g.add(glass);
  const keyM = matte({ color: 0x6aa0c0 });
  for (const [x, y, hh] of [[PW / 2 + 0.01, 0.75, 0.55], [-PW / 2 - 0.01, 0.95, 0.32], [-PW / 2 - 0.01, 0.52, 0.32]]) { const k = new THREE.Mesh(new RoundedBoxGeometry(0.04, hh, 0.08, 2, 0.018), keyM); k.position.set(x, y, 0); g.add(k); }
  const S = screenTex(r, PCW, PCH);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(PSW, PSH), new THREE.MeshBasicMaterial({ map: S.t, transparent: true, toneMapped: false, depthWrite: false }));
  scr.position.z = PD / 2 + 0.005; scr.renderOrder = 2; g.add(scr);
  return { g, scr, S, mats: [bodyM, keyM] };
}

function makeLaptop(scene, r) {
  const g = new THREE.Group(); scene.add(g);
  // 底座：顶面颜色沿左 → 右过渡
  const baseG = new RoundedBoxGeometry(LW, LT, LD, 3, 0.08); paint(baseG, x => rampAt(RAMP, x / LW + 0.5).multiplyScalar(0.92));
  const baseM = matte({ vertexColors: true }), base = new THREE.Mesh(baseG, baseM); base.position.y = LT / 2; base.castShadow = true; base.receiveShadow = true; g.add(base);
  // 键盘槽 + 一颗颗键帽（深雾蓝 → 深青绿，前沿几颗略亮）
  const well = new THREE.Mesh(new RoundedBoxGeometry(LW - 0.7, 0.02, 1.95, 2, 0.008), new THREE.MeshPhysicalMaterial({ color: 0x0c1822, roughness: 0.7 }));
  well.position.set(0, LT + 0.003, -LD / 2 + 0.32 + 0.98); g.add(well);
  const keys = [], cols = 14, kw = (LW - 0.86) / cols, D0 = new THREE.Color(0x1c3a5c), D1 = new THREE.Color(0x1b4a44);
  for (let row = 0; row < 5; row++) for (let k = 0; k < cols; k++) {
    let w = kw - 0.05, x = -LW / 2 + 0.43 + kw * (k + 0.5);
    if (row === 4) { if (k < 4 || k > 9) { } else if (k === 4) { w = kw * 6 - 0.05; x = -LW / 2 + 0.43 + kw * 7; } else continue; }
    const c = D0.clone().lerp(D1, x / LW + 0.5).lerp(new THREE.Color(0x7fa8dc), 0.16);
    keys.push({ g: new RoundedBoxGeometry(w, 0.05, 0.3, 1, 0.02), x, y: LT + 0.03, z: -LD / 2 + 0.47 + row * 0.37, c });
  }
  const keyMesh = new THREE.Mesh(merge(keys), new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.1, clearcoat: 0.2 })); keyMesh.receiveShadow = true; keyMesh.castShadow = true; g.add(keyMesh);
  const padM = matte({ color: 0x86b4cc, roughness: 0.4 }), pad = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.012, 1.05, 2, 0.006), padM); pad.position.set(0, LT + 0.004, LD / 2 - 0.82); g.add(pad);
  const edgeB = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(a * (LW / 2 - 0.05), LT + 0.002, b * (LD / 2 - 0.05)))), new THREE.LineBasicMaterial({ color: 0xeafff6, transparent: true, opacity: 0.22 })); g.add(edgeB);
  // 屏幕盖：绕后沿转轴向后仰
  const lid = new THREE.Group(); lid.position.set(0, LT, -LD / 2 + 0.06); lid.rotation.x = -0.2; g.add(lid);
  const lidG = new RoundedBoxGeometry(LW, LH, LTH, 3, 0.06); paint(lidG, (x, y) => rampAt(RAMP, x / LW * 0.8 + 0.5 - y / LH * 0.2));
  const lidMat = matte({ vertexColors: true }), lidM = new THREE.Mesh(lidG, lidMat); lidM.position.set(0, LH / 2 + 0.02, 0); lidM.castShadow = true; lid.add(lidM);
  const bez = new THREE.Mesh(new THREE.ShapeGeometry(rrect(LW - 0.1, LH - 0.1, 0.1), 8), blackGlass()); bez.position.set(0, LH / 2 + 0.02, LTH / 2 + 0.002); lid.add(bez);
  const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rrect(LW - 0.02, LH - 0.02, 0.06).getPoints(8)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.45 }));
  rim.position.set(0, LH / 2 + 0.02, LTH / 2 + 0.004); lid.add(rim);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, LW - 1.2, 16), matte({ color: 0x4c7290 })); hinge.rotation.z = Math.PI / 2; hinge.position.set(0, LT + 0.02, -LD / 2 + 0.06); g.add(hinge);
  const S = screenTex(r, LCW * LK, LCH * LK);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(LSW, LSH), new THREE.MeshBasicMaterial({ map: S.t, transparent: true, toneMapped: false, depthWrite: false }));
  scr.position.set(0, LH / 2 + 0.06, LTH / 2 + 0.006); scr.renderOrder = 2; lid.add(scr);
  return { g, lid, scr, S, mats: [baseM, lidMat, padM] };
}

// ───────── 手机屏幕（720 宽的画面坐标） ─────────
function drawPhone(P, e, T, l, on) {
  const c = P.S.c, W = PCW, H = PCH, task = String(e.task || ''), done = String(e.done || '');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  c.save(); rr(c, 0, 0, W, H, 64); c.clip();
  let g;
  if (e.img && IMG[e.img]) { cover(c, IMG[e.img], 0, 0, W, H); c.fillStyle = 'rgba(5,10,14,.62)'; c.fillRect(0, 0, W, H); }
  else {
    g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#112033'); g.addColorStop(0.55, '#0c1a24'); g.addColorStop(1, '#0b1c1d'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createRadialGradient(W * 0.55, H * 0.34, 0, W * 0.55, H * 0.34, W * 0.95); g.addColorStop(0, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  rr(c, W / 2 - 74, 26, 148, 40, 20); c.fillStyle = '#000'; c.fill();   // 顶部挖孔
  // 输入框：发出前是屏幕中部的大输入框（逐字打出任务），发出后收成底部一条
  const typed = clamp((l - T.type0) / (T.type1 - T.type0)), sent = l >= T.send, mv = ease((l - T.send) / 9);
  c.font = SANS(54); const tl = wrap(c, task, W - 190), lh = 74;
  const bigH = Math.max(2, tl.length) * lh + 150, bigY = H * 0.5 - bigH / 2 + 40, smH = 100, smY = H - 164;
  const by = bigY + (smY - bigY) * mv, bh = bigH + (smH - bigH) * mv;
  rr(c, 36, by, W - 72, bh, 44 + 6 * mv); c.fillStyle = `rgba(169,205,239,${(0.09 - 0.03 * mv).toFixed(3)})`; c.fill();
  c.lineWidth = 2.2; c.strokeStyle = `rgba(169,205,239,${((0.3 + 0.3 * on) * (1 - 0.4 * mv)).toFixed(3)})`; c.stroke();
  if (!sent) {
    const chars = [...task], k = Math.floor(typed * chars.length + 1e-6); let left = k, lastX = 78, lastY = by + 62;
    c.textBaseline = 'middle'; c.fillStyle = '#eef4f2';
    tl.forEach((s, i) => { if (left <= 0) return; const part = [...s].slice(0, left).join(''); left -= [...s].length; c.fillText(part, 78, by + 62 + lh * i); lastX = 78 + c.measureText(part).width; lastY = by + 62 + lh * i; });
    if (Math.floor(l / 9) % 2 === 0 || (typed > 0 && typed < 1)) { c.fillStyle = '#a9d8de'; c.fillRect(lastX + 4, lastY - 28, 3.5, 56); }
  }
  const sbx = W - 96, sby = by + bh - 52 + 0 * mv, live = typed >= 1 && !sent ? 1 : 0.3, press = l >= T.send - 3 && l < T.send + 3 ? 0.86 : 1;
  c.beginPath(); c.arc(sbx, sby, 34 * press, 0, Math.PI * 2);
  g = c.createLinearGradient(sbx - 34, sby - 34, sbx + 34, sby + 34); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#b7e1d1');
  c.globalAlpha = live; c.shadowColor = 'rgba(169,216,222,.8)'; c.shadowBlur = live > 0.5 ? 24 : 0; c.fillStyle = g; c.fill(); c.shadowBlur = 0; c.globalAlpha = 1;
  c.beginPath(); c.moveTo(sbx, sby + 15); c.lineTo(sbx, sby - 14); c.moveTo(sbx - 12, sby - 3); c.lineTo(sbx, sby - 15); c.lineTo(sbx + 12, sby - 3);
  c.strokeStyle = '#0b1a24'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
  // 发出的任务气泡（右对齐，深雾蓝磨砂 + 细亮边，宋体渐变字）：从输入框的位置升到上方
  let y = H * 0.17;
  if (sent) {
    const fs = 54, blh = 72; c.font = SERIF(fs); const lines = wrap(c, task, W - 220), tw = Math.max(...lines.map(s => c.measureText(s).width));
    const bw = tw + 70, bhh = lines.length * blh + 46, bx = W - 40 - bw, yy = y + (1 - mv) * (bigY - y);
    c.globalAlpha = clamp(mv * 1.6);
    rr(c, bx, yy, bw, bhh, 36); c.fillStyle = 'rgba(28,58,92,.94)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(169,205,239,.6)'; c.stroke();
    c.fillStyle = gradText(c, bx + 35, bx + 35 + tw); c.textBaseline = 'middle';
    lines.forEach((s, i) => c.fillText(s, bx + 35, yy + 23 + blh * (i + 0.5) + 2));
    c.globalAlpha = 1; y = yy + bhh + 40;
  }
  // 等待中：三颗呼吸的小点（电脑在干活）
  if (sent && l < T.done + 2) {
    const a = clamp((l - T.send - 10) / 8) * (1 - clamp((l - T.done) / 3));
    for (let i = 0; i < 3; i++) { const b = 0.35 + 0.65 * Math.max(0, Math.sin((l - i * 5) * 0.21)); c.beginPath(); c.arc(74 + i * 32, y + 28, 9, 0, Math.PI * 2); c.fillStyle = `rgba(169,216,222,${(a * b).toFixed(3)})`; c.fill(); }
  }
  // 完成结果（左对齐，深青绿磨砂 + 亮边 + 勾），此时手机最亮
  if (l >= T.done) {
    const q = back((l - T.done) / 12), a = clamp((l - T.done) / 5), fs = 56, blh = 74;
    c.font = SERIF(fs); const lines = wrap(c, done, W - 250), tw = Math.max(...lines.map(s => c.measureText(s).width));
    const bw = tw + 150, bhh = lines.length * blh + 56, bx = 40, yy = y;
    c.save(); c.globalAlpha = a; c.translate(bx, yy); c.scale(0.7 + 0.3 * q, 0.7 + 0.3 * q); c.translate(-bx, -yy);
    c.shadowColor = 'rgba(183,225,209,.6)'; c.shadowBlur = 46;
    rr(c, bx, yy, bw, bhh, 36); c.fillStyle = 'rgba(27,74,68,.96)'; c.fill(); c.shadowBlur = 0;
    c.lineWidth = 2.5; c.strokeStyle = 'rgba(212,234,208,.85)'; c.stroke();
    const cy = yy + 28 + blh / 2; c.beginPath(); c.arc(bx + 60, cy, 26, 0, Math.PI * 2); g = c.createLinearGradient(bx + 34, cy - 26, bx + 86, cy + 26); g.addColorStop(0, '#b7e1d1'); g.addColorStop(1, '#d4ead0'); c.fillStyle = g; c.fill();
    check(c, bx + 60, cy, 28, '#0b1f1c', 5.5);
    c.fillStyle = gradText(c, bx + 108, bx + 108 + tw); c.textBaseline = 'middle';
    lines.forEach((s, i) => c.fillText(s, bx + 108, yy + 28 + blh * (i + 0.5) + 2));
    c.restore();
  }
  c.restore();
  P.S.t.needsUpdate = true;
}

// ───────── 电脑屏幕（1600 宽的画面坐标） ─────────
function drawLaptop(Lp, e, T, l, on) {
  const c = Lp.S.c, W = LCW, H = LCH, steps = e.steps || [], n = steps.length;
  c.setTransform(LK, 0, 0, LK, 0, 0); c.clearRect(0, 0, W, H);
  let g;
  if (e.imgB && IMG[e.imgB]) { cover(c, IMG[e.imgB], 0, 0, W, H); c.fillStyle = 'rgba(5,10,14,.5)'; c.fillRect(0, 0, W, H); }
  else {
    g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0c1824'); g.addColorStop(1, '#0a1a1b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createRadialGradient(W * 0.3, H * 0.35, 0, W * 0.3, H * 0.35, W * 0.7); g.addColorStop(0, 'rgba(150,181,216,.10)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  const arrive = l >= T.go1;
  // 收到任务：窗口从屏幕中间展开
  const wq = ease((l - T.go1) / 10);
  if (wq > 0) {
    const wx = 60, wy = 56, ww = W - 120, wh = H - 112;
    c.save(); c.globalAlpha = wq; c.translate(W / 2, H / 2); c.scale(0.94 + 0.06 * wq, 0.94 + 0.06 * wq); c.translate(-W / 2, -H / 2);
    rr(c, wx, wy, ww, wh, 26); c.fillStyle = 'rgba(14,27,38,.82)'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = 'rgba(169,205,239,.26)'; c.stroke();
    // 第一行：从手机来的任务（小号灰字，前面一个小手机图形）
    rr(c, wx + 52, wy + 43, 24, 42, 6); c.lineWidth = 2.4; c.strokeStyle = 'rgba(169,216,222,.75)'; c.stroke();
    c.font = SANS(40); c.textBaseline = 'middle'; c.fillStyle = 'rgba(210,215,222,.8)'; c.fillText(String(e.task || ''), wx + 100, wy + 64, ww * 0.6);
    c.fillStyle = 'rgba(169,205,239,.12)'; c.fillRect(wx + 50, wy + 118, ww - 100, 1.5);
    // 步骤：执行中那步最亮（宋体渐变、大一号、转圈 + 进度细线），完成的降一档带勾，未开始的不显示
    const rowH = Math.min(175, (wh - 260) / Math.max(3, n)), x0 = wx + 70;
    for (let i = 0; i < n; i++) {
      const a0 = T.s0 + i * T.sd, a1 = a0 + T.sd, vis = ease((l - a0) / 8);
      if (vis <= 0) continue;
      const on2 = clamp((l - a0) / 6) * (1 - clamp((l - a1) / 8)), prog = clamp((l - a0 - 2) / (T.sd - 6)), yy = wy + 215 + rowH * i + 16 * (1 - vis);
      const fs = 56 + 28 * on2, gx = x0 + 28;
      c.globalAlpha = wq * vis;
      // 状态圈
      if (l < a1) {
        c.beginPath(); c.arc(gx, yy, 26, 0, Math.PI * 2); c.lineWidth = 3.5; c.strokeStyle = 'rgba(169,205,239,.22)'; c.stroke();
        const s = l * 0.32; c.beginPath(); c.arc(gx, yy, 26, s, s + Math.PI * 1.25); c.strokeStyle = '#d4ead0'; c.lineWidth = 5; c.lineCap = 'round';
        c.shadowColor = 'rgba(169,216,222,.9)'; c.shadowBlur = 16; c.stroke(); c.shadowBlur = 0;
      } else {
        const dq = ease((l - a1) / 6); c.beginPath(); c.arc(gx, yy, 26, 0, Math.PI * 2);
        c.fillStyle = `rgba(134,194,180,${(0.25 + 0.5 * dq).toFixed(3)})`; c.fill(); check(c, gx, yy, 28 * dq + 0.01, '#0b1f1c', 5);
      }
      // 文字
      c.font = SERIF(fs); c.textBaseline = 'middle';
      const tx = x0 + 86, tw = c.measureText(String(steps[i])).width;
      if (on2 > 0.02) { c.shadowColor = `rgba(169,216,222,${(0.55 * on2).toFixed(3)})`; c.shadowBlur = 26; }
      const dimC = `rgba(174,188,203,${(0.72 - 0.1 * (1 - on2)).toFixed(3)})`;
      if (on2 > 0.5) c.fillStyle = gradText(c, tx, tx + tw); else c.fillStyle = dimC;
      c.globalAlpha = wq * vis * (on2 > 0.5 ? 1 : 0.62 + 0.38 * on2 * 2); c.fillText(String(steps[i]), tx, yy + 2); c.shadowBlur = 0;
      // 执行中：字下一根进度细线
      if (on2 > 0.02) {
        c.globalAlpha = wq * vis * on2; c.fillStyle = 'rgba(169,205,239,.16)'; c.fillRect(tx, yy + fs * 0.64, tw, 4);
        g = c.createLinearGradient(tx, 0, tx + tw, 0); g.addColorStop(0, '#a9cdef'); g.addColorStop(1, '#d4ead0'); c.fillStyle = g; c.fillRect(tx, yy + fs * 0.64, tw * prog, 4);
      }
      c.globalAlpha = 1;
    }
    // 右侧：正在生成的成果（一张文档：表格行 → 小柱图 → 完成后整张亮一下）；垫了 imgB 时不画
    if (!(e.imgB && IMG[e.imgB])) {
      const P = clamp((l - T.s0) / (T.n * T.sd)) * 3, dx = wx + ww * 0.64, dy = wy + 160, dw = ww * 0.3, dh = wh - 220;
      const lit = 0.5 + 0.5 * smooth(T.sEnd - 6, T.sEnd + 4, l) * (1 - smooth(T.bk0 + 4, T.bk1 + 10, l));
      c.globalAlpha = wq * clamp((l - T.s0 + 4) / 10);
      rr(c, dx, dy, dw, dh, 16); c.fillStyle = 'rgba(169,205,239,.05)'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = `rgba(183,225,209,${(0.18 + 0.4 * (lit - 0.5)).toFixed(3)})`; c.stroke();
      c.fillStyle = `rgba(169,205,239,${(0.35 + 0.4 * (lit - 0.5)).toFixed(3)})`; c.fillRect(dx + 30, dy + 34, dw * 0.42, 10);
      for (let k = 0; k < 6; k++) {               // 表格：一行行填进来
        const q = clamp(P * 6 - k); if (q <= 0) break;
        for (let j = 0; j < 3; j++) { const cw = (dw - 60) / 3 - 12; c.fillStyle = `rgba(169,216,222,${((0.14 + (j === 2 ? 0.1 : 0)) * (lit + 0.5)).toFixed(3)})`; c.fillRect(dx + 30 + j * (cw + 12), dy + 74 + k * 28, cw * clamp(q * 3 - j), 12); }
      }
      const bx0 = dx + 36, bb = dy + dh - 40, bw = (dw - 72) / 6, hs = [0.38, 0.52, 0.45, 0.66, 0.58, 0.92];
      for (let k = 0; k < 6; k++) {               // 小柱图：第二步长出来，最高的那根最亮
        const q = ease(clamp((P - 1) * 1.4 - k * 0.08)); if (q <= 0) continue;
        const hh = hs[k] * (dh - 300) * q, x = bx0 + k * bw + 6;
        g = c.createLinearGradient(x, bb - hh, x, bb); g.addColorStop(0, k === 5 ? '#d4ead0' : '#a9cdef'); g.addColorStop(1, k === 5 ? 'rgba(183,225,209,.5)' : 'rgba(150,181,216,.25)');
        c.globalAlpha = wq * (k === 5 ? 0.95 : 0.55) * (0.6 + 0.4 * lit); rr(c, x, bb - hh, bw - 12, hh, 4); c.fillStyle = g; c.fill();
      }
      c.globalAlpha = wq; c.fillStyle = 'rgba(169,205,239,.2)'; c.fillRect(bx0, bb + 4, dw - 72, 1.5);
      c.globalAlpha = 1;
    }
    c.restore();
  }
  // 屏幕亮边：被讲时一圈很淡的内光
  c.globalAlpha = 1;
  Lp.S.t.needsUpdate = true;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  // 两团光晕（DOM，在画布下面），跟着被讲的设备亮
  const halos = [0, 1].map(i => { const d = h('div'); Object.assign(d.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', borderRadius: '50%',
    background: i ? 'radial-gradient(closest-side, rgba(150,200,215,.20), rgba(134,194,180,.07) 55%, rgba(0,0,0,0))' : 'radial-gradient(closest-side, rgba(169,216,222,.24), rgba(150,181,216,.08) 55%, rgba(0,0,0,0))' }); n.append(d); return d; });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.domElement.style.filter = 'drop-shadow(0 0 22px rgba(169,216,222,.16))';
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-6, 11, 8); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rimB = new THREE.DirectionalLight(0x9ec9ff, 2.6); rimB.position.set(8, 4, -6); scene.add(rimB);
  const rimA = new THREE.DirectionalLight(0xa9e0d2, 1.2); rimA.position.set(-8, 2, -3); scene.add(rimA);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // 地面一片很淡的受光区（贴图），让两台设备站在同一块地上
  const fv = document.createElement('canvas'); fv.width = 512; fv.height = 256; const fc = fv.getContext('2d');
  const fg = fc.createRadialGradient(256, 256, 0, 256, 256, 250); fg.addColorStop(0, 'rgba(150,200,215,.16)'); fg.addColorStop(0.6, 'rgba(134,194,180,.05)'); fg.addColorStop(1, 'rgba(134,194,180,0)');
  fc.scale(1, 0.5); fc.fillStyle = fg; fc.fillRect(0, 0, 512, 512); const ft = new THREE.CanvasTexture(fv); ft.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(15, 7), new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, toneMapped: false })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.001, -0.2); floor.renderOrder = -1; scene.add(floor);
  const phone = makePhone(scene, r), lap = makeLaptop(scene, r);
  const cam = new THREE.PerspectiveCamera(27, e.w / e.h, 0.1, 100);
  // 光束：轨迹（很淡）+ 彗尾（18 段渐粗渐亮）+ 亮点；整体一层同色光晕
  const beam = svgEl('g', {}); beam.style.filter = 'drop-shadow(0 0 8px rgba(169,216,222,.9)) drop-shadow(0 0 22px rgba(150,200,215,.5))'; svg.append(beam);
  const trail = svgEl('polyline', { fill: 'none', stroke: '#a9cdef', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); beam.append(trail);
  const tail = Array.from({ length: 18 }, () => { const s = svgEl('line', { 'stroke-linecap': 'round' }); beam.append(s); return s; });
  const gid = 'pdGlow' + (UID++), defs = svgEl('defs', {}), rg = svgEl('radialGradient', { id: gid });
  for (const [o, c, a] of [[0, '#f2fbf7', 0.95], [0.35, '#d4ead0', 0.45], [1, '#a9cdef', 0]]) rg.append(svgEl('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }));
  defs.append(rg); svg.prepend(defs);
  const glow = svgEl('circle', { r: 30, fill: `url(#${gid})` }); beam.append(glow);
  const head = svgEl('circle', { r: 7, fill: '#f2fbf7' }); beam.append(head);
  return { n, st: { noCenter: true, r, scene, cam, phone, lap, halos, trail, tail, head, glow, T: timing(e) } };
}

// 3D 三次贝塞尔
const bez = (p0, p1, p2, p3, t) => { const u = 1 - t; return p0.clone().multiplyScalar(u * u * u).add(p1.clone().multiplyScalar(3 * u * u * t)).add(p2.clone().multiplyScalar(3 * u * t * t)).add(p3.clone().multiplyScalar(t * t * t)); };

export function update(e, st, f, l) {
  const { r, scene, cam, phone, lap, halos, trail, tail, head, glow, T } = st, W = e.w, H = e.h;
  const intro = ease(l / 14);
  r.domElement.style.opacity = String(intro);
  // 谁是主角：手机（派活）→ 电脑（执行）→ 手机（收结果）
  const pOn = 1 - smooth(T.go0 + 4, T.go1, l) + smooth(T.bk1 - 6, T.bk1 + 6, l);
  const dOn = smooth(T.go1 - 8, T.go1 + 4, l) * (1 - smooth(T.bk0 + 2, T.bk1 - 2, l));
  const pFlash = Math.exp(-Math.max(0, l - T.bk1) / 7) * (l >= T.bk1 ? 1 : 0), dFlash = Math.exp(-Math.max(0, l - T.go1) / 7) * (l >= T.go1 ? 1 : 0);
  // 摆位
  const bob = Math.sin(l * 0.045) * 0.05;
  phone.g.position.set(-3.85, 2.7 + bob - 0.5 * (1 - intro), 2.6); phone.g.scale.setScalar(1.28);
  phone.g.rotation.set(-0.05 + 0.01 * Math.sin(l * 0.02), 0.44 + 0.03 * Math.sin(l * 0.017), 0.035);
  lap.g.position.set(2.15, -0.3 * (1 - intro), -1.6);
  lap.g.rotation.set(0, -0.36, 0);
  // 镜头：先偏手机，展开看两端，最后轻推回手机
  const mid = smooth(T.go0 - 6, T.go1 + 10, l) * (1 - smooth(T.bk0, T.bk1 + 8, l)), end = smooth(T.bk1 - 4, T.bk1 + 26, l);
  const tx = -0.55 + 0.6 * mid - 0.3 * end, cz = 16.4 - 0.5 * (1 - mid) - 0.3 * end + 0.3 * (1 - intro);
  cam.position.set(tx + 0.5, 4.9, cz); cam.lookAt(tx, 2.55, -0.2); cam.updateMatrixWorld();
  // 机身：被讲的那台亮，另一台暗一档
  const dimTo = (m, k) => { m.userData.c0 ||= m.color.clone(); m.color.copy(m.userData.c0).multiplyScalar(k); };
  for (const m of phone.mats) dimTo(m, 0.55 + 0.45 * pOn);
  for (const m of lap.mats) dimTo(m, 0.42 + 0.5 * dOn);
  scene.updateMatrixWorld();
  // 屏幕内容 + 亮度（被讲的最亮，另一台暗一档）
  drawPhone(phone, e, T, l, pOn); drawLaptop(lap, e, T, l, dOn);
  phone.scr.material.color.setScalar(clamp(0.42 + 0.58 * pOn + 0.35 * pFlash, 0, 1.4) * clamp((l - 4) / 10, 0.15, 1));
  lap.scr.material.color.setScalar(clamp(0.5 + 0.5 * dOn + 0.3 * dFlash, 0, 1.4));
  r.render(scene, cam);
  // 光晕跟着设备
  const place = (d, v, size, op) => { const [sx, sy] = toScreen(v, cam, W, H); Object.assign(d.style, { width: size[0] + 'px', height: size[1] + 'px', transform: `translate(${(sx - size[0] / 2).toFixed(1)}px,${(sy - size[1] / 2).toFixed(1)}px)`, opacity: op.toFixed(3) }); };
  const k = H / 900;
  place(halos[0], phone.g.localToWorld(new THREE.Vector3(0, 0, -0.3)), [560 * k, 900 * k], intro * (0.25 + 0.75 * pOn + 0.3 * pFlash));
  place(halos[1], lap.lid.localToWorld(new THREE.Vector3(0, LH / 2, -0.3)), [1250 * k, 900 * k], intro * (0.2 + 0.8 * dOn + 0.3 * dFlash));
  // 光束：去程从手机发送键附近起飞，高弧落到电脑屏幕；回程从电脑屏幕起，弧线落回手机屏幕中部
  const pPt = (u, v) => phone.scr.localToWorld(new THREE.Vector3((u - 0.5) * PSW, (0.5 - v) * PSH, 0.02));
  const lPt = (u, v) => lap.scr.localToWorld(new THREE.Vector3((u - 0.5) * LSW, (0.5 - v) * LSH, 0.02));
  let leg = null;
  if (l >= T.go0 - 1 && l < T.go1 + 16) { const a = pPt(0.9, 0.15), b = lPt(0.3, 0.2); leg = { a, b, c1: a.clone().add(new THREE.Vector3(1.3, 2.3, -0.6)), c2: b.clone().add(new THREE.Vector3(-1.9, 2.2, 0.4)), t0: T.go0, t1: T.go1 }; }
  else if (l >= T.bk0 - 1 && l < T.bk1 + 16) { const a = lPt(0.03, 0.3), b = pPt(0.88, 0.4); leg = { a, b, c1: a.clone().add(new THREE.Vector3(-1.4, 2.0, 0.6)), c2: b.clone().add(new THREE.Vector3(2.0, 1.6, -0.2)), t0: T.bk0, t1: T.bk1 }; }
  if (!leg) { beamOff(trail, tail, head); glow.setAttribute('opacity', '0'); return; }
  const u = clamp((l - leg.t0) / (leg.t1 - leg.t0)), uu = u < 1 ? 0.5 - 0.5 * Math.cos(u * Math.PI) : 1, post = clamp((l - leg.t1) / 14), pre = clamp((l - leg.t0 + 1) / 3);
  const pt = t => toScreen(bez(leg.a, leg.c1, leg.c2, leg.b, t), cam, W, H);
  // 轨迹：从起点画到亮点，到达后慢慢淡掉
  const N = 48, tp = []; for (let i = 0; i <= N; i++) { const t = uu * i / N; tp.push(pt(t)); }
  trail.setAttribute('points', tp.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
  trail.setAttribute('opacity', (0.32 * pre * (1 - post)).toFixed(3));
  // 彗尾：亮点后面一段，越靠前越粗越亮；到达后整段收进屏幕
  const TL = 0.34 * (1 - post), segs = tail.length;
  for (let i = 0; i < segs; i++) {
    const t0 = clamp(uu - TL * (1 - i / segs)), t1 = clamp(uu - TL * (1 - (i + 1) / segs)), w = (i + 1) / segs, p0 = pt(t0), p1 = pt(t1);
    const col = w > 0.7 ? '#f2fbf7' : w > 0.4 ? '#d4ead0' : '#a9cdef';
    Object.assign(tail[i], {}); tail[i].setAttribute('x1', p0[0].toFixed(1)); tail[i].setAttribute('y1', p0[1].toFixed(1)); tail[i].setAttribute('x2', p1[0].toFixed(1)); tail[i].setAttribute('y2', p1[1].toFixed(1));
    tail[i].setAttribute('stroke', col); tail[i].setAttribute('stroke-width', (1.2 + 8 * w * w).toFixed(2)); tail[i].setAttribute('opacity', (pre * (1 - post) * Math.pow(w, 1.3)).toFixed(3));
  }
  const hp = pt(uu); head.setAttribute('cx', hp[0].toFixed(1)); head.setAttribute('cy', hp[1].toFixed(1));
  head.setAttribute('r', (7 * (1 - 0.6 * post) + 2.5 * Math.sin(Math.PI * u)).toFixed(2)); head.setAttribute('opacity', (pre * (1 - post)).toFixed(3));
  // 亮点外一团柔光；到达那一下放大散开（光“落进”屏幕）
  const land = Math.sin(Math.PI * clamp(post * 1.6));
  glow.setAttribute('cx', hp[0].toFixed(1)); glow.setAttribute('cy', hp[1].toFixed(1));
  glow.setAttribute('r', (30 + 40 * land).toFixed(1)); glow.setAttribute('opacity', (pre * Math.max(1 - post, land * 0.9)).toFixed(3));
}
function beamOff(trail, tail, head) { trail.setAttribute('opacity', '0'); head.setAttribute('opacity', '0'); for (const s of tail) s.setAttribute('opacity', '0'); }
