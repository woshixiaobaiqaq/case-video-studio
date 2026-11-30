// fanOut：一个输入分裂多面板（讲“AI 同时开好几个子任务并行调研 / 批量处理，最后汇成一个结论”）。
// 动作参考 动效模板库 V232「Wide Research｜广泛研究」的“一个问题分给很多工作，再回到一张结果表”；代码自写，不用其配色、版式和英文。
// 画面：
//   · 输入条 = 一块有厚度的磨砂玻璃条（石墨底 + 菲涅尔细亮边 + 一道扫光），上面一句中文任务（宋体渐变）。第一帧就在画面里。
//   · 分裂：条上先亮起 N-1 道竖向裂缝光，随后整条连字一起裂成 N 段 —— 每段玻璃带着它那一截原句飞出去，
//     在空中把那截字换成子任务名，变成一块面板的玻璃抬头；抬头下面展开一块石墨实体面板（略呈内凹弧形排开，有纵深）。
//   · 并行：每块面板里同时推进：小走势图从左往右画出（或 img 吃素材：截图自上而下显影）、底部进度条 + 百分比；
//     各自速度不同，完成时抬头亮一下、背后一团柔光，读数（宋体渐变）+ 一行指标名淡入。
//   · 汇总：面板按名次依次飞向中央、缩小并融入一张磨砂玻璃结论卡（最亮的主角）；卡上是排序表（名称 + 横条 + 读数），
//     每块面板落入的那一刻，它那一行填上；最后结论标题淡入，被讲的那一行（focus）最亮，其余同色暗一档。
// 参数：x, y, w, h（元素框）；input（中文任务原句，必填）；tasks（子任务数组，3–6 个：字符串或 { title, value?, score?, img? }；
//       value 为读数文字如 "41%"，score 为排序用数值，默认取 value 里的数字）；result（结论卡标题，必填）；metric（指标名，如“预估毛利”，可选）；
//       focus（结论卡里最亮的那一行 = tasks 下标，默认 score 最大的）；
//       时间参数（相对 f0 的帧数，可选）：splitAt（裂开，默认 30）、mergeAt（开始汇总，默认最后一块完成后 10 帧）。
// 吃素材：tasks[i].img 写 input.json 里 images 的键，同时在元素上写 "images": [这些键]。
// 全部状态只由帧号决定：不用时钟、不用 Math.random（走势图用种子随机）；贴图只在“进度档位”变化时重画（结果只取决于帧号），可正反 seek。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const TEX = {};
const norm = t => (typeof t === 'string' ? { title: t } : (t || {}));
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'fanOut') {
    const s = String(e.input || '') + (e.tasks || []).map(t => { const q = norm(t); return (q.title || '') + (q.value || ''); }).join('') + String(e.result || '') + String(e.metric || '') + '0123456789%.…';
    await document.fonts.load(`400 80px ${TEXT.serif}`, s).catch(() => {});
    await document.fonts.load(`${TEXT.sansWeight} 40px ${TEXT.sans}`, s).catch(() => {});
    for (const t of (e.tasks || []).map(norm)) if (t.img && !TEX[t.img]) TEX[t.img] = await L.loadAsync('assets/' + t.img + '.jpg').catch(() => null);
  }
}

const PX = 260;                               // 贴图：每个世界单位多少像素
const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const HH = 0.84, PB = 3.0, PH = HH + PB, DEPTH = 0.2, BEV = 0.07, CR = 0.26;
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const rampHex = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)), k = t - i, a = parseInt(RAMP[i].slice(1), 16), b = parseInt(RAMP[i + 1].slice(1), 16);
  const m = s => Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * k); return `#${[16, 8, 0].map(s => m(s).toString(16).padStart(2, '0')).join('')}`; };
const txGrad = (c, x0, x1) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; };
const rr = (c, x, y, w, hh, r) => { r = Math.max(0, Math.min(r, w / 2, hh / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
function rrShape(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2; r = Math.min(r, x, y) - 1e-4;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s;
}
function slabGeo(w, hh, r, d = DEPTH, b = BEV) {
  const g = new THREE.ExtrudeGeometry(rrShape(w - 2 * b, hh - 2 * b, r - b), { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 16 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
}
// 每次重画前把 2D 上下文状态复位（lineCap 等会跨次残留，导致正反 seek 不一致）
const reset2d = c => { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.lineWidth = 1; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
const canvasTex = (cv, r) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
const basic = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...o });
function glowCanvas(a0 = 0.6, sx = 2) {
  const cv = document.createElement('canvas'); cv.width = 256 * sx; cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, `rgba(255,255,255,${a0})`); g.addColorStop(0.5, `rgba(255,255,255,${a0 * 0.3})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.setTransform(sx, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in'; const lg = c.createLinearGradient(0, 0, 256 * sx, 0); lg.addColorStop(0, RAMP[0]); lg.addColorStop(0.5, RAMP[2]); lg.addColorStop(1, RAMP[4]); c.fillStyle = lg; c.fillRect(0, 0, 256 * sx, 256);
  return cv;
}

// ───── 磨砂玻璃着色（两遍渲染：先把玻璃后面的东西渲到图上，玻璃按圆角板 SDF 法线偏移 + 圆盘模糊采样）─────
const GVS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec3 uHalf; uniform float uR, uB, uOff, uBright, uBlur, uSweep, uOp; uniform vec3 uCamO, uLightO; uniform mat3 uNM; varying vec3 vP;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float sdf(vec3 p){ float d2 = sdRR(p.xy, uHalf.xy - uB, max(uR - uB, 1e-3)); float dz = abs(p.z) - (uHalf.z - uB); vec2 w = max(vec2(d2, dz), 0.); return length(w) + min(max(d2, dz), 0.) - uB; }
vec4 tap(vec2 uv){ vec4 acc = vec4(0.); for (int i = 0; i < 20; i++){ float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + .5) / 20.); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * uBlur / res); } return acc / 20.; }
void main(){
  const float e = .004;
  vec3 n = normalize(vec3(sdf(vP + vec3(e,0,0)) - sdf(vP - vec3(e,0,0)), sdf(vP + vec3(0,e,0)) - sdf(vP - vec3(0,e,0)), sdf(vP + vec3(0,0,e)) - sdf(vP - vec3(0,0,e))) + 1e-6);
  vec3 v = normalize(uCamO - vP), nv = normalize(uNM * n);
  vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - nv.xy * uOff);
  float ndv = max(dot(n, v), 0.), fres = pow(1. - ndv, 2.4);
  float spec = pow(max(dot(n, normalize(uLightO + v)), 0.), 80.);
  float gx = clamp(vP.x / (2. * uHalf.x) + .5, 0., 1.), gy = clamp(vP.y / (2. * uHalf.y) + .5, 0., 1.);
  vec3 tint = mix(vec3(.30, .43, .60), vec3(.37, .58, .52), gx);
  vec3 col = vec3(.012, .016, .022) * (.7 + .6 * gy) + acc.rgb * mix(vec3(1.), tint * 2.2, .45) * .9;
  float face = smoothstep(.9, .995, n.z);
  float lip = (1. - face) * smoothstep(.25, .7, n.z) * (.35 + .65 * gy) * (.55 + .45 * (1. - abs(gx - .35)));   // 细亮边：上亮下暗、左上最亮，不是匀色白框
  col += tint * (fres * 1.0 + lip * .9) * uBright + spec * (1. - .75 * face) * vec3(1.5, 1.55, 1.55) * uBright;
  col += tint * .06 * gy * face;
  float sx = vP.x / (2. * uHalf.x) + .5 + (gy - .5) * .35;
  col += tint * .6 * exp(-pow((sx - uSweep) / .05, 2.)) * face;
  float a = clamp(.6 + acc.a * .3 + fres * .6 + lip * .5 + spec, 0., 1.) * uOp;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ───── 面板内容：走势图（或截图）+ 读数 + 进度条；p = 进度 0..1，vq = 读数显现 0..1 ─────
function drawPanel(c, W, H, k, p, vq, metric) {
  reset2d(c); c.clearRect(0, 0, W, H);
  { const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(20,29,39,.9)'); bg.addColorStop(1, 'rgba(9,13,18,.92)'); rr(c, 0, 0, W, H, 0.06 * PX); c.fillStyle = bg; c.fill();
    const eg = c.createLinearGradient(0, 0, W * 0.6, H); eg.addColorStop(0, rgba(RAMP[1], 0.32 + 0.3 * vq)); eg.addColorStop(0.5, rgba(RAMP[3], 0.08)); eg.addColorStop(1, rgba(RAMP[4], 0.02));
    rr(c, 1.5, 1.5, W - 3, H - 3, 0.06 * PX); c.strokeStyle = eg; c.lineWidth = 2.5; c.stroke(); }
  const pad = 0.17 * PX, cx = pad, cy = 0.24 * PX, cw = W - 2 * pad, ch = 1.1 * PX, col = rampHex(k.t), col2 = rampHex(Math.min(1, k.t + 0.25));
  const im = k.task.img && TEX[k.task.img] && TEX[k.task.img].image;
  if (im) {                                   // 吃素材：截图按进度自上而下显影，前沿一道细亮线
    const a = im.width / im.height, A0 = cw / ch; let sw = im.width, sh = im.height, sx = 0, sy = 0;
    if (a > A0) { sw = im.height * A0; sx = (im.width - sw) / 2; } else { sh = im.width / A0; sy = (im.height - sh) / 2; }
    const rv = ease(clamp(p / 0.85)); c.save(); rr(c, cx, cy, cw, ch, 0.06 * PX); c.clip(); c.fillStyle = 'rgba(150,181,216,.08)'; c.fillRect(cx, cy, cw, ch);
    c.beginPath(); c.rect(cx, cy, cw, ch * rv); c.clip(); c.drawImage(im, sx, sy, sw, sh, cx, cy, cw, ch); c.restore();
    if (rv > 0 && rv < 1) { c.fillStyle = RAMP[4]; c.globalAlpha = 0.9; c.fillRect(cx, cy + ch * rv - 1.5, cw, 3); c.globalAlpha = 1; }
  } else {                                    // 走势图：两根很淡的参考线 + 面积 + 折线 + 亮头
    c.strokeStyle = 'rgba(210,215,222,.10)'; c.lineWidth = 2; for (const g of [0.33, 0.66]) { c.beginPath(); c.moveTo(cx, cy + ch * g); c.lineTo(cx + cw, cy + ch * g); c.stroke(); }
    const P = k.pts, M = P.length, u = p * (M - 1), n = Math.floor(u), fr = u - n, pts = [];
    for (let i = 0; i <= Math.min(n, M - 1); i++) pts.push([cx + cw * i / (M - 1), cy + ch * (1 - P[i])]);
    if (n < M - 1 && fr > 0) pts.push([cx + cw * u / (M - 1), cy + ch * (1 - (P[n] + (P[n + 1] - P[n]) * fr))]);
    if (pts.length > 1) {
      const ag = c.createLinearGradient(0, cy, 0, cy + ch); ag.addColorStop(0, rgba(col, 0.36)); ag.addColorStop(1, rgba(col, 0));
      c.beginPath(); c.moveTo(pts[0][0], cy + ch); for (const q of pts) c.lineTo(q[0], q[1]); c.lineTo(pts[pts.length - 1][0], cy + ch); c.closePath(); c.fillStyle = ag; c.fill();
      const lg = c.createLinearGradient(cx, 0, cx + cw, 0); lg.addColorStop(0, col); lg.addColorStop(1, col2);
      c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.strokeStyle = lg; c.lineWidth = 5; c.lineJoin = c.lineCap = 'round'; c.stroke();
      const hd = pts[pts.length - 1], hg = c.createRadialGradient(hd[0], hd[1], 0, hd[0], hd[1], 26); hg.addColorStop(0, 'rgba(242,251,247,.95)'); hg.addColorStop(0.35, rgba(col2, 0.5)); hg.addColorStop(1, rgba(col2, 0));
      c.fillStyle = hg; c.fillRect(hd[0] - 26, hd[1] - 26, 52, 52);
    }
  }
  // 读数 + 指标名（完成后淡入）
  if (k.task.value && vq > 0) {
    c.globalAlpha = vq; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    const fs = 0.66 * PX; c.font = `400 ${fs}px ${TEXT.serif}`; const tw = c.measureText(String(k.task.value)).width;
    c.fillStyle = txGrad(c, pad, pad + tw); c.fillText(String(k.task.value), pad, cy + ch + 0.2 * PX + fs * 0.82 + (1 - ease(vq)) * 0.12 * PX);
    c.globalAlpha = 1;
  }
  // 进度条（整宽）+ 百分比（在条的右上方）
  const py = H - 0.3 * PX, th = 0.08 * PX, tw = cw;
  rr(c, pad, py - th / 2, tw, th, th / 2); c.fillStyle = 'rgba(150,181,216,.16)'; c.fill();
  if (p > 0) { const g = c.createLinearGradient(pad, 0, pad + tw, 0); g.addColorStop(0, RAMP[0]); g.addColorStop(1, RAMP[4]); rr(c, pad, py - th / 2, Math.max(th, tw * p), th, th / 2); c.fillStyle = g; c.fill(); }
  c.font = `${TEXT.sansWeight} ${0.27 * PX}px ${TEXT.sans}`; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillStyle = TEXT.unit; c.globalAlpha = 0.6 + 0.4 * (p >= 1 ? 1 : 0);
  c.fillText(Math.round(p * 100) + '%', W - pad, py - 0.17 * PX); c.globalAlpha = 1; c.textAlign = 'left';
}

// ───── 结论卡：标题 + 指标名 + 排序表；fills[r] = 第 r 行填上的程度，hq = 标题显现 ─────
function drawResult(c, W, H, L, rows, fills, hq, maxS) {
  reset2d(c); c.clearRect(0, 0, W, H);
  const pad = 0.5 * PX;
  if (hq > 0) {
    c.globalAlpha = hq; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; const fs = 0.62 * PX; c.font = `400 ${fs}px ${TEXT.serif}`;
    c.shadowColor = 'rgba(4,10,16,.55)'; c.shadowBlur = 0.12 * PX; c.shadowOffsetY = 0.02 * PX;
    c.fillStyle = txGrad(c, pad, pad + c.measureText(L.result).width); c.fillText(L.result, pad, L.top + fs * 0.86 + (1 - ease(hq)) * 0.1 * PX);
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
    c.globalAlpha = 1;
  }
  if (L.metric) { c.font = `${TEXT.sansWeight} ${0.25 * PX}px ${TEXT.sans}`; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillStyle = TEXT.note; c.globalAlpha = 0.85 * ease(clamp(fills[0] * 2));
    c.fillText(L.metric, W - pad, L.top + 0.62 * PX * 0.86); c.globalAlpha = 1; c.textAlign = 'left'; }
  // 标题下一根细线：两端渐隐
  const ly = L.top + L.titleH, lg = c.createLinearGradient(pad, 0, W - pad, 0); lg.addColorStop(0, rgba(RAMP[1], 0)); lg.addColorStop(0.2, rgba(RAMP[1], 0.45)); lg.addColorStop(0.8, rgba(RAMP[4], 0.45)); lg.addColorStop(1, rgba(RAMP[4], 0));
  c.fillStyle = lg; c.globalAlpha = ease(clamp(fills[0] * 2)); c.fillRect(pad, ly, W - 2 * pad, 2); c.globalAlpha = 1;
  const nameW = L.nameW, bx = pad + nameW, bw = W - pad - bx - L.valW, rh = L.rowH;
  rows.forEach((row, r) => {
    const q = fills[r]; if (q <= 0) return;
    const y = ly + L.gap + r * rh + rh / 2, on = row.on * L.hl;
    if (on > 0) {                              // 被讲的那一行：一层很淡的同色光带（左右渐隐，无边框）
      const bg = c.createLinearGradient(pad * 0.4, 0, W - pad * 0.4, 0); bg.addColorStop(0, rgba(RAMP[2], 0)); bg.addColorStop(0.25, rgba(RAMP[2], 0.13 * on)); bg.addColorStop(0.75, rgba(RAMP[3], 0.13 * on)); bg.addColorStop(1, rgba(RAMP[3], 0));
      c.fillStyle = bg; c.fillRect(pad * 0.4, y - rh * 0.46, W - pad * 0.8, rh * 0.92);
    }
    const a = ease(q), dimA = 1 - (1 - 0.62) * L.hl * (1 - row.on);   // 结论出来后，非主角行暗一档
    c.globalAlpha = a * dimA; c.textBaseline = 'middle'; c.textAlign = 'left';
    const fs = (0.34 + 0.04 * on) * PX; c.font = `400 ${fs}px ${TEXT.serif}`;
    c.fillStyle = row.on && L.hl > 0.5 ? txGrad(c, pad, pad + c.measureText(row.title).width) : (L.hl > 0 ? TEXT.dim : txGrad(c, pad, pad + c.measureText(row.title).width));
    c.fillText(row.title, pad, y + 2, nameW - 0.2 * PX);
    const th = (0.13 + 0.04 * on) * PX, len = bw * clamp(row.s / maxS, 0.04, 1) * ease(clamp(q * 1.15));
    rr(c, bx, y - th / 2, bw, th, th / 2); c.fillStyle = 'rgba(150,181,216,.10)'; c.fill();
    const g = c.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, RAMP[0]); g.addColorStop(1, row.on ? '#f2fbf7' : RAMP[3]);
    c.globalAlpha = a * (row.on ? 1 : 1 - 0.45 * L.hl); rr(c, bx, y - th / 2, Math.max(th, len), th, th / 2); c.fillStyle = g; c.fill();
    if (row.value) { c.globalAlpha = a * dimA; c.textAlign = 'right'; const vf = (0.34 + 0.04 * on) * PX; c.font = `400 ${vf}px ${TEXT.serif}`; const vw = c.measureText(row.value).width;
      c.fillStyle = row.on && L.hl > 0.5 ? txGrad(c, W - pad - vw, W - pad) : TEXT.dim; c.fillText(row.value, W - pad, y + 2); c.textAlign = 'left'; }
    c.globalAlpha = 1;
  });
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05;
  const buf = r.getDrawingBufferSize(new THREE.Vector2()), pr = buf.x / W;
  const root = new THREE.Group(); scene.add(root);
  const tasks = (e.tasks && e.tasks.length ? e.tasks : ['子任务一', '子任务二', '子任务三']).map(norm).slice(0, 6), N = tasks.length;
  tasks.forEach((t, i) => { t.s = Number.isFinite(+t.score) ? +t.score : (parseFloat(String(t.value ?? '').replace(/[^\d.\-]/g, '')) || N - i); });
  const focus = e.focus != null ? clamp(Math.round(e.focus), 0, N - 1) : tasks.reduce((b, t, i) => (t.s > tasks[b].s ? i : b), 0);
  const order = tasks.map((t, i) => i).sort((a, b) => tasks[b].s - tasks[a].s || a - b), rank = []; order.forEach((i, rk) => { rank[i] = rk; });
  const maxS = Math.max(...tasks.map(t => t.s), 1e-6);

  const PW = Math.min(2.5, (10.9 - (N - 1) * 0.3) / N), G0 = 0.05, BW = N * PW + (N - 1) * G0, BY = 0.15, c0 = (N - 1) / 2;
  const glassMats = [];
  const rt = new THREE.WebGLRenderTarget(buf.x, buf.y, { type: THREE.HalfFloatType, samples: 4 });
  const mkGlass = (w, hh, rad, d = DEPTH) => {
    const m = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
      uniforms: { tScene: { value: rt.texture }, res: { value: buf.clone() }, uHalf: { value: new THREE.Vector3(w / 2, hh / 2, d / 2) }, uR: { value: rad }, uB: { value: BEV }, uOff: { value: 0.05 }, uBright: { value: 1 }, uSweep: { value: -1 }, uBlur: { value: 11 * pr }, uOp: { value: 1 },
        uCamO: { value: new THREE.Vector3() }, uLightO: { value: new THREE.Vector3() }, uNM: { value: new THREE.Matrix3() } } });
    const g = new THREE.Mesh(slabGeo(w, hh, rad, d), m); g.renderOrder = 2; glassMats.push(g); return g;
  };
  const glassFront = [];                     // 只在第二遍画的（玻璃和贴在玻璃上的字）

  // ---------- 输入条：整条玻璃 + 原句（整句一张图，裂开后每段贴自己那一截）----------
  const bar = new THREE.Group(); bar.position.set(0, BY, 0); root.add(bar);
  const barGlass = mkGlass(BW, HH, CR); bar.add(barGlass); glassFront.push(barGlass);
  const icv = document.createElement('canvas'); icv.width = Math.ceil(BW * PX); icv.height = Math.ceil(HH * PX);
  { const c = icv.getContext('2d'), s = String(e.input || ''); let fs = 0.4 * PX; c.font = `400 ${fs}px ${TEXT.serif}`; const mw = (BW - 1.0) * PX, tw0 = c.measureText(s).width; if (tw0 > mw) { fs *= mw / tw0; c.font = `400 ${fs}px ${TEXT.serif}`; }
    const tw = c.measureText(s).width, x0 = (icv.width - tw) / 2; c.textBaseline = 'middle'; c.fillStyle = txGrad(c, x0, x0 + tw); c.fillText(s, x0, icv.height / 2 + fs * 0.04); }
  const itex = canvasTex(icv, r);
  const barText = new THREE.Mesh(new THREE.PlaneGeometry(BW, HH), basic(itex)); barText.position.z = DEPTH / 2 + 0.004; barText.renderOrder = 4; bar.add(barText); glassFront.push(barText);
  const barGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(glowCanvas(0.55), r), { blending: THREE.AdditiveBlending, opacity: 0 })); barGlow.position.set(0, BY - 0.05, -0.8); barGlow.scale.set(BW + 3.6, HH + 3.0, 1); root.add(barGlow);
  // 裂缝光：N-1 道竖向细光
  const seams = []; for (let i = 1; i < N; i++) { const x = -BW / 2 + i * (PW + G0) - G0 / 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.035, HH * 0.98), new THREE.MeshBasicMaterial({ color: 0xe9fbf4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.position.set(x, 0, DEPTH / 2 + 0.008); m.renderOrder = 5; bar.add(m); glassFront.push(m);
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(0.5, HH * 1.9), basic(canvasTex(glowCanvas(0.9, 1), r), { blending: THREE.AdditiveBlending, opacity: 0 })); gm.position.set(x, 0, DEPTH / 2 + 0.01); gm.renderOrder = 5; bar.add(gm); glassFront.push(gm);
    seams.push({ m, gm, i, d: Math.abs(i - N / 2) }); }

  // ---------- 面板：玻璃抬头（原句那一截 → 子任务名）+ 石墨面板体 + 内容贴图 ----------
  const bodyMat = () => new THREE.MeshPhysicalMaterial({ color: 0x0b1016, roughness: 0.42, metalness: 0.35, clearcoat: 0.75, clearcoatRoughness: 0.32, envMapIntensity: 0.35, transparent: true });
  const BH = PB + 0.08, bodyGeo = new RoundedBoxGeometry(PW, BH, 0.14, 4, 0.08); bodyGeo.translate(0, -BH / 2, 0);   // 顶端藏在抬头下沿后面一点：抬头圆角处不露角，也不透出横向亮边
  const panels = tasks.map((task, i) => {
    const g = new THREE.Group(); root.add(g);
    const u = N > 1 ? (i - c0) / c0 : 0;
    const home = { x: (i - c0) * (PW + 0.3), y: 1.5, z: 0.8 * u * u, ry: -0.26 * u };
    const start = { x: -BW / 2 + PW / 2 + i * (PW + G0), y: BY, z: 0 };
    const glass = mkGlass(PW, HH, CR); g.add(glass); glassFront.push(glass);
    // 原句那一截：同一张图，UV 只取这一段
    const x0 = (start.x - PW / 2 + BW / 2) / BW, x1 = (start.x + PW / 2 + BW / 2) / BW, pg = new THREE.PlaneGeometry(PW, HH), uv = pg.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) < 0.5 ? x0 : x1);
    const piece = new THREE.Mesh(pg, basic(itex)); piece.position.z = DEPTH / 2 + 0.004; piece.renderOrder = 4; g.add(piece); glassFront.push(piece);
    // 子任务名
    const tcv = document.createElement('canvas'); tcv.width = Math.ceil(PW * PX); tcv.height = Math.ceil(HH * PX);
    { const c = tcv.getContext('2d'), s = String(task.title || ''); let fs = 0.4 * PX; c.font = `400 ${fs}px ${TEXT.serif}`; const mw = (PW - 0.36) * PX, w0 = c.measureText(s).width; if (w0 > mw) { fs *= mw / w0; c.font = `400 ${fs}px ${TEXT.serif}`; }
      const tw = c.measureText(s).width, xx = (tcv.width - tw) / 2; c.textBaseline = 'middle'; c.fillStyle = txGrad(c, xx, xx + tw); c.fillText(s, xx, tcv.height / 2 + fs * 0.04); }
    const title = new THREE.Mesh(new THREE.PlaneGeometry(PW, HH), basic(canvasTex(tcv, r), { opacity: 0 })); title.position.z = DEPTH / 2 + 0.005; title.renderOrder = 4; g.add(title); glassFront.push(title);
    // 面板体：从抬头后面往下展开
    const bodyG = new THREE.Group(); bodyG.position.set(0, -HH / 2 + 0.08, -0.2); g.add(bodyG);
    const bm = bodyMat(), body = new THREE.Mesh(bodyGeo, bm); bodyG.add(body);
    const fcv = document.createElement('canvas'); fcv.width = Math.round((PW - 0.04) * PX); fcv.height = Math.round(PB * PX);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(PW - 0.04, PB), basic(canvasTex(fcv, r))); face.position.set(0, -0.08 - PB / 2 + 0.03, 0.073); face.renderOrder = 3; bodyG.add(face);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(PW * 2.6, PH * 1.5), basic(canvasTex(glowCanvas(0.7, 1), r), { blending: THREE.AdditiveBlending, opacity: 0 })); halo.position.set(0, HH / 2 - PH / 2, -0.7); g.add(halo);
    // 走势：种子随机游走，整体向上
    const rnd = mulb(9173 + i * 131 + String(task.title || '').length * 17), pts = []; let v = 0.12 + rnd() * 0.15;
    for (let k = 0; k < 16; k++) { v = clamp(v + (rnd() - 0.36) * 0.16 + 0.03, 0.06, 0.94); pts.push(v); }
    const dur = 54 + Math.round(rnd() * 30);
    return { i, task, g, glass, piece, title, bodyG, bm, face, fcv, fc: fcv.getContext('2d'), halo, home, start, u, pts, dur, t: N > 1 ? i / (N - 1) : 0.5, key: '' };
  });

  // ---------- 结论卡：磨砂玻璃（最亮的主角）+ 排序表 ----------
  const rowH = 0.6, titleH = 1.08, top = 0.44, gap = 0.22;
  const RW = Math.min(8.8, Math.max(7.2, PW * N * 0.86)), RH = top + titleH + gap + N * rowH + 0.34;
  const resG = new THREE.Group(); resG.position.set(0, 0.05, 0.3); root.add(resG);
  const resGlass = mkGlass(RW, RH, 0.34, 0.26); resG.add(resGlass); glassFront.push(resGlass);
  const rcv = document.createElement('canvas'); rcv.width = Math.ceil(RW * PX); rcv.height = Math.ceil(RH * PX);
  const resFace = new THREE.Mesh(new THREE.PlaneGeometry(RW, RH), basic(canvasTex(rcv, r))); resFace.position.z = 0.135; resFace.renderOrder = 4; resG.add(resFace); glassFront.push(resFace);
  const resGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(glowCanvas(0.7), r), { blending: THREE.AdditiveBlending, opacity: 0 })); resGlow.position.set(0, -0.1, -0.6); resGlow.scale.set(RW + 4.5, RH + 3.2, 1); resG.add(resGlow);
  const rows = order.map(i => ({ i, title: String(tasks[i].title || ''), value: tasks[i].value != null ? String(tasks[i].value) : '', s: tasks[i].s, on: i === focus ? 1 : 0 }));
  const meas = document.createElement('canvas').getContext('2d'); meas.font = `400 ${0.38 * PX}px ${TEXT.serif}`;
  const nameW = Math.max(...rows.map(q => meas.measureText(q.title).width)) + 0.4 * PX, valW = Math.max(...rows.map(q => meas.measureText(q.value).width), 0) + 0.4 * PX;
  const RL = { result: String(e.result || ''), metric: e.metric ? String(e.metric) : '', top: top * PX, titleH: titleH * PX, gap: gap * PX, rowH: rowH * PX, nameW, valW, hl: 0 };
  const rowY = rk => RH / 2 - (top + titleH + gap + rk * rowH + rowH / 2);   // 行中心（结论卡局部 y）

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.5); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(6, 2.5, -6); scene.add(rim);
  // ---------- 镜头：按 11.6×7.2 的设计框取景 ----------
  const S = Math.min(W / 11.6, H / 7.2), visH = H / S, cam = new THREE.PerspectiveCamera(18, W / H, 0.5, 200);
  const dist = visH / 2 / Math.tan(9 * Math.PI / 180); cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // ---------- 时间轴（相对 f0） ----------
  const T = { split: e.splitAt ?? 30 };
  T.fly = i => T.split + 6 + Math.round(Math.abs(i - c0) * 3);
  T.work = i => T.fly(i) + 16;
  T.done = i => T.work(i) + panels[i].dur;
  const lastDone = Math.max(...panels.map(p => T.done(p.i)));
  T.merge = e.mergeAt ?? lastDone + 10;
  T.go = i => T.merge + 8 + rank[i] * 4;            // 按名次依次飞入结论卡
  T.land = i => T.go(i) + 17;
  T.head = Math.max(...panels.map(p => T.land(p.i))) + 2;
  return { n, st: { noCenter: true, r, scene, cam, root, rt, bar, barGlass, barText, barGlow, seams, panels, resG, resGlass, resFace, rcv, rc: rcv.getContext('2d'), resGlow, rows, RL, rowY, RW, RH, maxS, glassMats, glassFront, key, T, N, BW, PW, rkey: '', m4: new THREE.Matrix4() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, root, rt, bar, barGlass, barText, barGlow, seams, panels, resG, resGlass, resFace, rcv, rc, resGlow, rows, RL, rowY, RW, RH, maxS, glassMats, glassFront, key, T, N, m4 } = st;
  r.domElement.style.opacity = String(ease(l / 3));
  const metric = e.metric ? String(e.metric) : '';
  // ---------- 输入条：第一帧就在；扫光一遍；裂缝光从中间往两边亮起 ----------
  const ls = l - T.split, a0 = back(clamp(l / 10));
  bar.visible = ls < 0; bar.scale.setScalar(Math.max(0.01, (0.9 + 0.1 * a0) * (1.22 - 0.22 * ease(clamp((ls + 12) / 12))))); bar.position.y = 0.15 + 0.05 * Math.sin(l / 30);
  const bu = barGlass.material.uniforms; bu.uOp.value = clamp(l / 4 + 0.25); bu.uBright.value = 1 + 0.5 * clamp((l - T.split + 12) / 12);
  const sw = (l - 3) / 22; bu.uSweep.value = sw >= 0 && sw <= 1 ? -0.3 + 1.6 * ease(sw) : -1;
  barText.material.opacity = clamp(l / 4 + 0.3);
  barGlow.material.opacity = 0.7 * clamp(l / 8 + 0.2) * (1 - ease(clamp((ls + 4) / 30)));
  for (const s of seams) { const q = clamp((l - (T.split - 14) - s.d * 2) / 9); s.m.material.opacity = q * 0.95; s.m.scale.y = Math.max(0.01, ease(q)); s.gm.material.opacity = q * 0.55 * (1 + 0.6 * Math.sin(Math.min(1, q) * Math.PI)); }
  // ---------- 面板 ----------
  const mq = l - T.merge;
  for (const p of panels) {
    const i = p.i, tf = l - T.fly(i), fq = ease(clamp(tf / 22)), crack = ease(clamp(ls / 6));
    // 位置：裂开（向两边让出缝）→ 飞到弧形位置（中段向镜头凸出一点）
    const sx = p.start.x + (i - (N - 1) / 2) * 0.16 * crack;
    let x = sx + (p.home.x - sx) * fq, y = p.start.y + (p.home.y - p.start.y) * fq, z = p.home.z * fq + 0.6 * Math.sin(Math.PI * fq), ry = p.home.ry * fq, sc = 1;
    let op = 1;
    // 汇总：飞向结论卡里自己那一行，缩小、转正、淡出
    // 汇总：① 全部面板同时把面板体收回抬头、整体往镜头前抬；② 按名次依次飞向结论卡里自己那一行，缩小、转正、淡出
    const A = ease(clamp(mq / 10)), gq = clamp((l - T.go(i)) / 18), ge = gq * gq * (3 - 2 * gq);
    y += 0.12 * A; z += 1.5 * A;
    if (gq > 0) {
      const rk = rows.findIndex(q => q.i === i), tx = -RW / 2 + 0.5 + st.PW * 0.45 / 2, ty = resG.position.y + rowY(rk), tz = resG.position.z + 0.35;
      x += (tx - x) * ge; y += (ty - y) * ge; z += (tz - z) * ge + 0.5 * Math.sin(Math.PI * gq); ry *= 1 - ge; sc = 1 - 0.55 * ge; op = 1 - ease(clamp((gq - 0.6) / 0.4));
    }
    const fold = 1 - A;
    p.g.visible = ls >= 0 && op > 0.002;
    p.g.position.set(x, y, z); p.g.rotation.set(0, ry, 0); p.g.scale.setScalar(Math.max(0.01, sc));
    // 抬头字：原句那一截 → 子任务名
    const xf = clamp((tf - 4) / 12);
    p.piece.material.opacity = (1 - ease(xf)) * op; p.title.material.opacity = ease(xf) * op;
    // 面板体展开
    const uq = clamp((tf - 12) / 16), ue = back(uq);
    p.bodyG.scale.set(1, Math.max(0.001, ue * fold), 1); p.bodyG.visible = uq > 0 && fold > 0.01; p.bm.opacity = clamp(uq * 3) * Math.min(1, fold * 2); p.face.material.opacity = clamp(uq * 2.5) * fold * fold;
    // 进度（单调：q + 小幅起伏）
    const q = clamp((l - T.work(i)) / p.dur), prog = q >= 1 ? 1 : clamp(q + 0.03 * Math.sin(3 * Math.PI * q + i) * 4 * q * (1 - q));
    const dl = l - T.done(i), vq = clamp(dl / 12), flash = dl >= 0 ? Math.exp(-dl / 10) : 0;
    const qp = Math.round(prog * 200), qv = Math.round(vq * 24), k2 = qp + '_' + qv;   // 只按档位画（画的值也取档位值），保证正反 seek 一致
    if (uq > 0 && k2 !== p.key) { drawPanel(p.fc, p.fcv.width, p.fcv.height, p, qp / 200, qv / 24, metric); p.face.material.map.needsUpdate = true; p.key = k2; }
    const gu = p.glass.material.uniforms; gu.uOp.value = op; gu.uBright.value = 1 + 0.6 * clamp((-ls + 4) / 4) * (ls < 4 ? 1 : 0) + 0.9 * flash + 0.15 * vq;
    const psw = (dl + 2) / 14; gu.uSweep.value = psw >= 0 && psw <= 1 ? -0.3 + 1.6 * ease(psw) : -1;
    p.halo.material.opacity = (0.55 * flash + 0.14 * vq) * op;
  }
  // ---------- 结论卡 ----------
  const rq = clamp((mq - 6) / 14), re = back(rq);   // 面板先收起、往前飞，结论卡再从中间浮出
  resG.visible = rq > 0; resG.scale.setScalar(Math.max(0.01, 0.9 + 0.1 * re));
  resGlass.material.uniforms.uOp.value = clamp(rq * 1.4);
  const fills = rows.map(q => Math.round(clamp((l - T.land(q.i) + 2) / 10) * 20) / 20), hq = Math.round(clamp((l - T.head) / 14) * 20) / 20;
  RL.hl = Math.round(ease(clamp((l - T.head - 6) / 14)) * 20) / 20;
  const hsw = (l - T.head - 4) / 18;
  resGlass.material.uniforms.uSweep.value = hsw >= 0 && hsw <= 1 ? -0.3 + 1.6 * ease(hsw) : -1;
  resGlass.material.uniforms.uBright.value = 1 + 0.25 * RL.hl;
  resFace.material.opacity = clamp(rq * 1.4);
  resGlow.material.opacity = 0.42 * ease(rq) + 0.18 * RL.hl;
  const rk = fills.map(v => Math.round(v * 20)).join('') + '_' + Math.round(hq * 20) + '_' + Math.round(RL.hl * 20);
  if (rq > 0 && rk !== st.rkey) { drawResult(rc, rcv.width, rcv.height, RL, rows, fills, hq, maxS); resFace.material.map.needsUpdate = true; st.rkey = rk; }
  // ---------- 整体姿态：微俯视，缓慢漂移 ----------
  root.rotation.set(-0.06 + 0.012 * Math.sin(l / 50), 0.05 * Math.sin(l / 70) - 0.04 * ease(l / 200), 0);
  root.updateMatrixWorld(true);
  for (const g of glassMats) {
    const u = g.material.uniforms; m4.copy(g.matrixWorld).invert();
    u.uCamO.value.copy(cam.position).applyMatrix4(m4);
    u.uLightO.value.copy(key.position).normalize().transformDirection(m4);
    u.uNM.value.getNormalMatrix(m4.multiplyMatrices(cam.matrixWorldInverse, g.matrixWorld));
  }
  // 第一遍：不带玻璃和玻璃上的字 → 图；第二遍：正式画面
  const vis = glassFront.map(o => o.visible);
  glassFront.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  glassFront.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
