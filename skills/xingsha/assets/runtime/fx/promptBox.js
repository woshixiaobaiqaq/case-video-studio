// promptBox：提示词输入框（讲“他只给 AI 打了一句话，结果就出来了”：一条输入条展开成问题框，提示词逐字打出，按下发送，下方结果的雏形依次亮起）。
// 动作参考 动效模板库 V017「搜索胶囊扩成多行问题框」、V135「输入条展开 → 提交后回答展开」；代码自写，不用其配色和英文文案。
// 做法：
//   · 输入框 = 一块有厚度的磨砂玻璃板（圆角矩形挤出 + 圆倒角）。两遍渲染：先把板后面的同色柔光渲到一张图上，
//     玻璃按解析法线（圆角板的 SDF 梯度，倒角处平滑）去偏移采样并做圆盘模糊 → 磨砂；石墨底色 + 菲涅尔细亮边 + 一点镜面高光。
//     板的尺寸每帧按帧号重算几何：圆点 → 短胶囊 → 横向拉长 → 纵向长成多行问题框；发送后收成一行、上移、暗一档。
//   · 提示词：宋体浅色渐变，画在贴在玻璃正面的贴图上，按帧号决定打到第几个字；光标按帧号闪（不用计时器）。
//   · 发送键：玻璃右下角一枚圆形实体按钮（薄荷色、清漆），按下 = 下沉 + 缩一点 + 一圈亮边向外扩散淡出。
//   · 结果：一排石墨实体卡片从下方浮起，依次亮起；卡面上的“雏形”（落地页 / 定价 / 样图 / 文字）按进度一块块出现；
//     被讲的那张（focus）最亮、略靠前、背后一层同色柔光，其余同色暗一档。可用 img 吃素材（结果卡里放真实截图，自上而下显影）。
// 吃素材：results[i].img 写 input.json 里 images 的键；同时在元素上写 "images": [这些键]（构建脚本按元素级 images 拷图进工程）。
// 参数：x, y, w, h（元素框）；prompt（中文提示词，必填；可写 \n 手动换行，自动折行时标点不放行首）；results（结果卡数组：字符串或 { title, img?, kind? }，kind = page | price | image | text）；
//       focus（最亮的结果卡下标，默认中间那张）；时间参数都是相对 f0 的帧数：typeAt（开始打字，默认 32）、typeSpeed（每个字几帧，默认按字数自动）、
//       sendAt（按发送，默认打完后 10 帧）、resultAt（第一张结果亮起，默认 sendAt+16）。
// 全部状态只由帧号决定：不用时钟、不用 Math.random；贴图只在“打到第几个字 / 显影到第几档”变化时重画（结果只取决于帧号）。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const TEX = {};
const norm = r => (typeof r === 'string' ? { title: r } : (r || {}));
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'promptBox') {
    const s = String(e.prompt || '') + (e.results || []).map(r => norm(r).title || '').join('') + '…';
    await document.fonts.load(`400 80px ${TEXT.serif}`, s).catch(() => {});
    for (const r of (e.results || []).map(norm)) if (r.img && !TEX[r.img]) TEX[r.img] = await L.loadAsync('assets/' + r.img + '.jpg').catch(() => null);   // 没拷进工程时退回画雏形
  }
}

const PX = 260;                              // 贴图分辨率：每个世界单位多少像素（4K 下 1 单位 ≈ 200 设备像素）
const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const FS = 0.44, LH = 0.68, PADL = 0.54, BTN_R = 0.36, BTN_M = 0.52, DEPTH = 0.36, BEV = 0.09;
const SHORT_W = 5.0, EXP_W = 9.8, COL_W = 8.8, PILL_H = 1.04;
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const txGrad = (c, x0, x1) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; };
const rr = (c, x, y, w, hh, r) => { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
function rrShape(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2; r = Math.min(r, x, y) - 1e-4;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s;
}
const cornerR = hh => Math.min(hh / 2, 0.46);
function slabGeo(w, hh) {
  const g = new THREE.ExtrudeGeometry(rrShape(w - 2 * BEV, hh - 2 * BEV, cornerR(hh) - BEV), { depth: DEPTH - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 6, curveSegments: 20 });
  g.translate(0, 0, -(DEPTH - 2 * BEV) / 2); return g;
}
const canvasTex = (cv, r) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
const basic = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...o });
// 柔光贴图：椭圆径向衰减，颜色从左雾蓝到右薄荷
function glowCanvas(a0 = 0.6) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, `rgba(255,255,255,${a0})`); g.addColorStop(0.5, `rgba(255,255,255,${a0 * 0.3})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in'; const lg = c.createLinearGradient(0, 0, 512, 0); lg.addColorStop(0, RAMP[0]); lg.addColorStop(0.5, RAMP[2]); lg.addColorStop(1, RAMP[4]); c.fillStyle = lg; c.fillRect(0, 0, 512, 256);
  return cv;
}
function shadowCanvas() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(0.6, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); return cv;
}

// ───── 玻璃板着色：圆角板 SDF 求法线（倒角处连续）→ 偏移 + 圆盘模糊采样背后的图 → 石墨底 + 同色调 + 菲涅尔细亮边 + 镜面 ─────
const GVS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec3 uHalf; uniform float uR, uB, uOff, uBright, uBlur, uSweep; uniform vec3 uCamO, uLightO; uniform mat3 uNM; varying vec3 vP;
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float sdf(vec3 p){ float d2 = sdRR(p.xy, uHalf.xy - uB, max(uR - uB, 1e-3)); float dz = abs(p.z) - (uHalf.z - uB); vec2 w = max(vec2(d2, dz), 0.); return length(w) + min(max(d2, dz), 0.) - uB; }
vec4 tap(vec2 uv){ vec4 acc = vec4(0.); for (int i = 0; i < 24; i++){ float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + .5) / 24.); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * uBlur / res); } return acc / 24.; }
void main(){
  const float e = .004;
  vec3 n = normalize(vec3(sdf(vP + vec3(e,0,0)) - sdf(vP - vec3(e,0,0)), sdf(vP + vec3(0,e,0)) - sdf(vP - vec3(0,e,0)), sdf(vP + vec3(0,0,e)) - sdf(vP - vec3(0,0,e))) + 1e-6);
  vec3 v = normalize(uCamO - vP), nv = normalize(uNM * n);
  vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - nv.xy * uOff);
  float ndv = max(dot(n, v), 0.), fres = pow(1. - ndv, 2.4);
  float spec = pow(max(dot(n, normalize(uLightO + v)), 0.), 80.);
  float gx = clamp(vP.x / (2. * uHalf.x) + .5, 0., 1.), gy = clamp(vP.y / (2. * uHalf.y) + .5, 0., 1.);
  vec3 tint = mix(vec3(.30, .43, .60), vec3(.37, .58, .52), gx);        // #96b5d8 → #b7e1d1 的线性值
  vec3 col = vec3(.010, .014, .020) * (.7 + .6 * gy) + acc.rgb * mix(vec3(1.), tint * 2.2, .45) * .9;
  float face = smoothstep(.9, .995, n.z);                                  // 正面
  float lip = (1. - face) * smoothstep(.25, .7, n.z);                     // 正面外圈的一条细亮边
  col += tint * (fres * 1.1 + lip * .9) * uBright + spec * vec3(1.5, 1.55, 1.55) * uBright;
  col += tint * .05 * gy * face;                                           // 上半部一层很淡的反光：玻璃有厚度
  float sx = vP.x / (2. * uHalf.x) + .5 + (gy - .5) * .35;               // 一道斜向扫光（位置 uSweep 由帧号给）
  col += tint * .55 * exp(-pow((sx - uSweep) / .06, 2.)) * face * uBright;
  float a = clamp(.55 + acc.a * .3 + fres * .6 + lip * .5 + spec, 0., 1.);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ───── 结果卡的“雏形”：按进度 p（0..1）一块块画出来；on = 1 是被讲的那张 ─────
function drawCard(c, W, H, r, i, n, p, on) {
  const pad = 0.14 * PX, tw = W - pad * 2, th = H * 0.64, R = 0.1 * PX, t = n > 1 ? i / (n - 1) : 0.5;
  c.clearRect(0, 0, W, H);
  rr(c, 0, 0, W, H, 0.16 * PX); const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#16202b'); bg.addColorStop(1, '#0b1117'); c.fillStyle = bg; c.fill();
  const edge = c.createLinearGradient(0, 0, W, H); edge.addColorStop(0, rgba(RAMP[1], 0.22 + 0.5 * on)); edge.addColorStop(1, rgba(RAMP[4], 0.12 + 0.4 * on)); c.strokeStyle = edge; c.lineWidth = 3; rr(c, 1.5, 1.5, W - 3, H - 3, 0.16 * PX - 1.5); c.stroke();
  c.save(); rr(c, pad, pad, tw, th, R); c.fillStyle = '#0f1821'; c.fill(); c.clip();
  const q = k => clamp((p - k * 0.13) / 0.32), A = (k, a = 1) => { c.globalAlpha = a * ease(q(k)); };
  const X = u => pad + u * tw, Y = u => pad + u * th;
  const grad = (x0, y0, x1, y1, s0, s1) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, RAMP[s0]); g.addColorStop(1, RAMP[s1]); return g; };
  const bar = (x, y, w, hh, col) => { rr(c, X(x), Y(y), w * tw, hh * th, hh * th / 2); c.fillStyle = col; c.fill(); };
  const s0 = Math.round(t * 2), s1 = Math.min(4, s0 + 2);
  if (r.img && TEX[r.img] && TEX[r.img].image) {          // 吃素材：截图自上而下显影，前沿一道细亮线
    const im = TEX[r.img].image, a = im.width / im.height, A0 = tw / th; let sw = im.width, sh = im.height, sx = 0, sy = 0;
    if (a > A0) { sw = im.height * A0; sx = (im.width - sw) / 2; } else { sh = im.width / A0; sy = (im.height - sh) / 2; }
    const rv = ease(clamp(p / 0.8)); c.save(); c.beginPath(); c.rect(pad, pad, tw, th * rv); c.clip(); c.drawImage(im, sx, sy, sw, sh, pad, pad, tw, th); c.restore();
    if (rv > 0 && rv < 1) { c.globalAlpha = 0.9; c.fillStyle = RAMP[4]; c.fillRect(pad, pad + th * rv - 1.5, tw, 3); }
  } else if (r.kind === 'price') {    // 定价页：三档，中间那档高、填色
    for (let k = 0; k < 3; k++) { const mid = k === 1, x = 0.06 + k * 0.31, y0 = mid ? 0.1 : 0.2, hh = mid ? 0.82 : 0.68; A(k);
      rr(c, X(x), Y(y0), 0.27 * tw, hh * th, 0.05 * PX); c.fillStyle = mid ? grad(X(x), Y(y0), X(x + 0.27), Y(y0 + hh), s0, s1) : 'rgba(150,181,216,.12)'; c.fill();
      A(k + 1); bar(x + 0.04, y0 + 0.1, 0.13, 0.06, mid ? 'rgba(242,251,247,.95)' : rgba(RAMP[1], 0.55)); for (let j = 0; j < 3; j++) bar(x + 0.04, y0 + 0.28 + j * 0.1, 0.19 - j * 0.03, 0.035, mid ? 'rgba(28,58,92,.55)' : 'rgba(210,215,222,.28)');
      A(k + 2); bar(x + 0.04, y0 + hh - 0.17, 0.19, 0.09, mid ? 'rgba(242,251,247,.9)' : rgba(RAMP[2], 0.3)); }
  } else if (r.kind === 'image') {    // 样图：渐变底 + 一个人像剪影 + 一团柔光
    A(0); c.fillStyle = grad(X(0), Y(0), X(1), Y(1), s0, s1); c.fillRect(pad, pad, tw, th);
    A(1); const og = c.createRadialGradient(X(0.72), Y(0.28), 0, X(0.72), Y(0.28), tw * 0.42); og.addColorStop(0, 'rgba(242,251,247,.8)'); og.addColorStop(1, 'rgba(242,251,247,0)'); c.fillStyle = og; c.fillRect(pad, pad, tw, th);
    A(2, 0.62); c.fillStyle = '#1c3a5c'; c.beginPath(); c.arc(X(0.5), Y(0.44), th * 0.17, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(X(0.5), Y(1.02), tw * 0.3, th * 0.36, 0, Math.PI, 0); c.fill();
    A(3, 0.85); for (let k = 0; k < 3; k++) { rr(c, X(0.06 + k * 0.1), Y(0.84), 0.08 * tw, 0.08 * tw, 0.02 * PX); c.fillStyle = k === 0 ? 'rgba(242,251,247,.95)' : 'rgba(242,251,247,.4)'; c.fill(); }
  } else if (r.kind === 'text') {     // 一段文字回答
    for (let k = 0; k < 7; k++) { A(k * 0.6, k === 0 ? 1 : 0.9); bar(0.07, 0.1 + k * 0.115, k === 0 ? 0.5 : [0.86, 0.8, 0.84, 0.62, 0.78, 0.4][k - 1], k === 0 ? 0.07 : 0.04, k === 0 ? rgba(RAMP[4], 0.95) : 'rgba(210,215,222,.34)'); }
  } else {                            // 落地页：首屏渐变块（标题条 + 按钮）+ 正文行 + 一排小图
    A(0); rr(c, X(0.05), Y(0.06), 0.9 * tw, 0.46 * th, 0.06 * PX); c.fillStyle = grad(X(0.05), Y(0.06), X(0.95), Y(0.52), s0, s1); c.fill();
    A(1); bar(0.11, 0.17, 0.46, 0.065, 'rgba(242,251,247,.95)'); bar(0.11, 0.27, 0.32, 0.04, 'rgba(28,58,92,.5)'); bar(0.11, 0.38, 0.17, 0.065, 'rgba(28,58,92,.75)');
    A(2); for (let k = 0; k < 3; k++) bar(0.07, 0.6 + k * 0.075, [0.74, 0.62, 0.48][k], 0.035, 'rgba(210,215,222,.34)');
    A(3); for (let k = 0; k < 3; k++) { rr(c, X(0.07 + k * 0.3), Y(0.83), 0.26 * tw, 0.12 * th, 0.03 * PX); c.fillStyle = rgba(RAMP[k + 1], 0.32 + 0.2 * on); c.fill(); }
  }
  c.restore(); c.globalAlpha = 1;
  if (r.title) {                       // 卡名：被讲的 = 宋体浅色渐变；其余 = 灰、小一号、62% 透明
    const fs = (on ? 0.36 : 0.31) * PX; c.font = `400 ${fs}px ${TEXT.serif}`; c.textBaseline = 'middle';
    c.globalAlpha = (on ? 1 : 0.62) * ease(clamp((p - 0.35) / 0.3)); c.fillStyle = on ? txGrad(c, pad, pad + Math.max(c.measureText(r.title).width, tw * 0.6)) : TEXT.dim;
    c.fillText(String(r.title), pad + 0.04 * PX, pad + th + (H - pad - th) / 2, tw - 0.08 * PX); c.globalAlpha = 1;
  }
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05;
  const buf = r.getDrawingBufferSize(new THREE.Vector2()), pr = buf.x / W;
  const root = new THREE.Group(); scene.add(root);
  // ---------- 提示词排版：贪心折行，记下每个字的位置（光标用） ----------
  const prompt = [...String(e.prompt || '')], meas = document.createElement('canvas').getContext('2d');
  meas.font = `400 ${FS * PX}px ${TEXT.serif}`;
  const TW = EXP_W - 2 * PADL, TWB = EXP_W - PADL - (BTN_M + BTN_R + 0.34), lines = [[]], pos = [];   // 折行用整行宽；末行若会压到发送键就多留一行
  let lw = 0;
  const NOHEAD = '，。、；：！？）》」』”’…,.;:!?)';
  for (const ch of prompt) { if (ch === '\n') { lines.push([]); lw = 0; pos.push({ line: lines.length - 1, x0: 0, x1: 0 }); continue; } const cw = meas.measureText(ch).width; if (lw + cw > TW * PX && lines[lines.length - 1].length && !NOHEAD.includes(ch)) { lines.push([]); lw = 0; } pos.push({ line: lines.length - 1, x0: lw, x1: lw + cw }); lines[lines.length - 1].push(ch); lw += cw; }
  const NL = lines.length, lastW = lines[NL - 1].reduce((a, ch) => a + meas.measureText(ch).width, 0), EXP_H = Math.max(2.2, (NL + (lastW > TWB * PX ? 1 : 0)) * LH + 0.84);
  const mkText = (w, hh) => { const cv = document.createElement('canvas'); cv.width = Math.ceil(w * PX); cv.height = Math.ceil(hh * PX); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh).translate(w / 2, -hh / 2, 0), basic(canvasTex(cv, r))); m.renderOrder = 4; return { cv, m, c: cv.getContext('2d') }; };
  const txt = mkText(TW + FS, NL * LH), one = mkText(COL_W - PADL - (BTN_M + BTN_R + 0.34), LH);
  { // 收起后的一行：同一句提示词，放不下就截断加省略号
    const c = one.c, w = one.cv.width; c.font = `400 ${FS * PX}px ${TEXT.serif}`; c.textBaseline = 'middle'; let s = prompt.join('').replace(/\n/g, '');
    if (c.measureText(s).width > w) { while (s.length && c.measureText(s + '…').width > w) s = s.slice(0, -1); s += '…'; }
    c.fillStyle = txGrad(c, 0, w); c.fillText(s, 0, LH * PX / 2); one.m.material.map.needsUpdate = true;
  }
  // ---------- 输入框：玻璃板 + 背后柔光 + 落影 + 发送键 + 光标 ----------
  const box = new THREE.Group(); root.add(box);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(glowCanvas(), r), { blending: THREE.AdditiveBlending, opacity: 0 })); glow.position.z = -0.7; box.add(glow);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(shadowCanvas(), r), { opacity: 0 })); shadow.position.z = -0.45; box.add(shadow);
  const rt = new THREE.WebGLRenderTarget(buf.x, buf.y, { type: THREE.HalfFloatType, samples: 4 });
  const glassMat = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
    uniforms: { tScene: { value: rt.texture }, res: { value: buf.clone() }, uHalf: { value: new THREE.Vector3() }, uR: { value: 0.4 }, uB: { value: BEV }, uOff: { value: 0.05 }, uBright: { value: 1 }, uSweep: { value: -1 }, uBlur: { value: 11 * pr },
      uCamO: { value: new THREE.Vector3() }, uLightO: { value: new THREE.Vector3() }, uNM: { value: new THREE.Matrix3() } } });
  const glass = new THREE.Mesh(slabGeo(1, 1), glassMat); glass.renderOrder = 2; box.add(glass);
  txt.m.position.z = one.m.position.z = DEPTH / 2 + 0.004; box.add(txt.m, one.m);
  const caret = new THREE.Mesh(new THREE.PlaneGeometry(0.03, FS * 1.15), basic(null, { color: 0xd4ead0, transparent: true })); caret.position.z = DEPTH / 2 + 0.006; caret.renderOrder = 5; box.add(caret);
  const btn = new THREE.Group(); box.add(btn);
  { const P = [new THREE.Vector2(0, 0.07)]; for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 - k / 10 * Math.PI; P.push(new THREE.Vector2(BTN_R - 0.07 + 0.07 * Math.cos(a), 0.07 * Math.sin(a))); } P.push(new THREE.Vector2(0, -0.07));
    const g = new THREE.LatheGeometry(P, 48); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: 0x9fd6cc, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.2, emissive: 0x7fbcc4, emissiveIntensity: 0.25, envMapIntensity: 0.6 })); btn.add(m); btn.userData.m = m;
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'); c.strokeStyle = '#1c3a5c'; c.lineWidth = 22; c.lineCap = c.lineJoin = 'round';
    c.beginPath(); c.moveTo(128, 186); c.lineTo(128, 72); c.moveTo(80, 118); c.lineTo(128, 70); c.lineTo(176, 118); c.stroke();
    const icon = new THREE.Mesh(new THREE.PlaneGeometry(BTN_R * 1.35, BTN_R * 1.35), basic(canvasTex(cv, r), { opacity: 0.9 })); icon.position.z = 0.072; icon.renderOrder = 6; btn.add(icon);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(BTN_R + 0.03, 0.014, 12, 96), new THREE.MeshBasicMaterial({ color: 0xd4ead0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); ring.renderOrder = 6; btn.add(ring); btn.userData.ring = ring;
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(BTN_R * 4.2, BTN_R * 4.2), basic(canvasTex(glowCanvas(0.9), r), { blending: THREE.AdditiveBlending, opacity: 0 })); halo.position.z = 0.01; halo.renderOrder = 6; btn.add(halo); btn.userData.halo = halo; }
  // ---------- 结果卡 ----------
  const res = (e.results && e.results.length ? e.results : ['落地页']).map(norm).slice(0, 4), NR = res.length, KINDS = ['page', 'price', 'image', 'text'];
  res.forEach((x, i) => { if (!x.kind) x.kind = KINDS[i % 4]; });
  const focus = clamp(Math.round(e.focus ?? Math.floor((NR - 1) / 2)), 0, NR - 1);
  const GAP = 0.38, CWD = Math.min(3.1, (EXP_W + 0.1 - GAP * (NR - 1)) / NR), CHH = 3.7;
  const TOTAL = PILL_H + 0.55 + CHH, TOPY = TOTAL / 2 - PILL_H / 2, CARDY = -TOTAL / 2 + CHH / 2;
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0x1a232d, roughness: 0.5, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.35, envMapIntensity: 0.7 });
  const cards = res.map((x, i) => {
    const g = new THREE.Group(); root.add(g);
    const body = new THREE.Mesh(new RoundedBoxGeometry(CWD, CHH, 0.16, 4, 0.07), bodyM); g.add(body);
    const cv = document.createElement('canvas'); cv.width = Math.round(CWD * PX); cv.height = Math.round(CHH * PX);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CWD - 0.02, CHH - 0.02), basic(canvasTex(cv, r), { color: 0x000000 })); face.position.z = 0.083; face.renderOrder = 3; g.add(face);
    const on = i === focus ? 1 : 0;
    const halo = on ? new THREE.Mesh(new THREE.PlaneGeometry(CWD * 2.6, CHH * 1.7), basic(canvasTex(glowCanvas(0.75), r), { blending: THREE.AdditiveBlending, opacity: 0 })) : null;
    if (halo) { halo.position.z = -0.4; g.add(halo); }
    return { g, face, cv, c: cv.getContext('2d'), x: (i - (NR - 1) / 2) * (CWD + GAP), on, halo, r: x, i, key: -1 };
  });
  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(6, 2.5, -6); scene.add(rim);
  // ---------- 镜头：画面按 12×7.8 的设计框取景（1 单位 ≈ 元素框的 1/12 宽；物体约占框宽八成） ----------
  const S = Math.min(W / 12, H / 7.8), visH = H / S, cam = new THREE.PerspectiveCamera(18, W / H, 0.5, 200);
  const dist = visH / 2 / Math.tan(9 * Math.PI / 180); cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // ---------- 时间轴（相对 f0 的帧数） ----------
  const T = {}; T.type0 = e.typeAt ?? 32; T.cps = e.typeSpeed ?? clamp(64 / Math.max(1, prompt.length), 1.2, 3);
  T.typeEnd = T.type0 + prompt.length * T.cps; T.send = e.sendAt ?? Math.round(T.typeEnd + 10); T.res = e.resultAt ?? T.send + 16;
  return { n, st: { noCenter: true, r, scene, cam, root, box, glow, shadow, rt, glass, glassMat, txt, one, caret, btn, cards, key, pos, prompt, NL, EXP_H, TOPY, CARDY, CHH, T, gkey: '', tkey: -1, m4: new THREE.Matrix4(), v3: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, root, box, glow, shadow, rt, glass, glassMat, txt, one, caret, btn, cards, key, pos, prompt, NL, EXP_H, TOPY, CARDY, CHH, T, m4, v3 } = st;
  r.domElement.style.opacity = String(ease(l / 4));
  // ---------- 输入框尺寸：圆点 → 短胶囊 → 横向拉长 → 纵向长成问题框 → 发送后收成一行、上移 ----------
  const a0 = back(clamp((l - 2) / 9)), aw = back(clamp((l - 11) / 13)), ah = back(clamp((l - 19) / 13));
  const c0 = T.send + 8, cq = ease(clamp((f - e.f0 - c0) / 16));
  let bw = PILL_H + (SHORT_W - PILL_H) * a0, bh = PILL_H;
  bw += (EXP_W - SHORT_W) * aw; bh += (EXP_H - PILL_H) * ah;
  bw += (COL_W - bw) * cq; bh += (PILL_H - bh) * cq;
  const sc = Math.max(0.02, Math.min(1, a0 * 1.6));              // 出现的头几帧整体由小变大
  bw = Math.max(bw * sc, 0.08); bh = Math.max(bh * sc, 0.08);
  box.position.set(0, TOPY * cq, 0.12 * Math.sin(l / 40) * (1 - cq));
  box.visible = l >= 2;
  const gk = bw.toFixed(3) + '_' + bh.toFixed(3);
  if (gk !== st.gkey) { glass.geometry.dispose(); glass.geometry = slabGeo(bw, bh); st.gkey = gk; }
  glassMat.uniforms.uHalf.value.set(bw / 2, bh / 2, DEPTH / 2); glassMat.uniforms.uR.value = cornerR(bh);
  const bright = 1 - 0.5 * cq;
  glassMat.uniforms.uBright.value = bright;
  // 扫光：问题框长好后扫一遍，按下发送时再扫一遍（位置 -0.3 → 1.3，只由帧号决定）
  const sw1 = (l - 30) / 22, sw2 = (l - T.send) / 14;
  glassMat.uniforms.uSweep.value = sw2 >= 0 && sw2 <= 1 ? -0.3 + 1.6 * ease(sw2) : sw1 >= 0 && sw1 <= 1 ? -0.3 + 1.6 * ease(sw1) : -1;
  glow.scale.set(bw + 3.4, bh + 2.6, 1); glow.position.y = -0.05; glow.material.opacity = (0.75 - 0.45 * cq) * ease(clamp((l - 4) / 14));
  shadow.scale.set(bw * 1.15, bh * 1.2 + 0.6, 1); shadow.position.y = -0.32; shadow.material.opacity = 0.55 * a0;
  // ---------- 提示词：按帧号打到第几个字 ----------
  const nT = l < T.type0 ? 0 : Math.min(prompt.length, Math.floor((l - T.type0) / T.cps) + 1);
  if (nT !== st.tkey) {
    const c = txt.c, w = txt.cv.width; c.clearRect(0, 0, w, txt.cv.height); c.font = `400 ${FS * PX}px ${TEXT.serif}`; c.textBaseline = 'middle'; c.fillStyle = txGrad(c, 0, w);
    for (let i = 0; i < nT; i++) if (prompt[i] !== '\n') c.fillText(prompt[i], pos[i].x0, (pos[i].line + 0.5) * LH * PX);
    txt.m.material.map.needsUpdate = true; st.tkey = nT;
  }
  const padT = Math.min(0.42, (bh - LH) / 2), ax = -bw / 2 + PADL, ay = bh / 2 - padT;
  txt.m.position.x = one.m.position.x = ax; txt.m.position.y = one.m.position.y = ay;
  txt.m.material.opacity = ah > 0.9 ? 1 - ease(clamp((f - e.f0 - c0) / 5)) : 0; txt.m.visible = txt.m.material.opacity > 0;
  one.m.material.opacity = 0.6 * ease(clamp((f - e.f0 - c0 - 10) / 8)); one.m.visible = one.m.material.opacity > 0;
  // 光标：打字时常亮，打字前后按帧号闪（每 9 帧切换一次），发送后消失
  const typing = l >= T.type0 && l < T.typeEnd + 2, blinkOn = Math.floor(l / 9) % 2 === 0;
  caret.visible = l >= 10 && l < T.send && (typing || blinkOn);
  if (nT > 0) { const p = pos[nT - 1]; caret.position.set(ax + p.x1 / PX + 0.04, ay - (p.line + 0.5) * LH, caret.position.z); }
  else caret.position.set(ax + 0.02, ay - LH / 2, caret.position.z);
  // ---------- 发送键：按下（下沉 + 缩一点）→ 弹回；一圈亮边向外扩散淡出 ----------
  const ls = l - T.send, press = ls < 0 ? 0 : ls < 3 ? ease(ls / 3) : 1 - ease(clamp((ls - 3) / 7));
  btn.position.set(bw / 2 - BTN_M, -bh / 2 + BTN_M, DEPTH / 2 + 0.03 - 0.06 * press);
  btn.scale.setScalar(Math.max(0.01, back(clamp((l - 8) / 10)) * (1 - 0.08 * press)));
  btn.visible = l >= 8;
  const rq = clamp((ls - 1) / 16), ring = btn.userData.ring;
  ring.material.opacity = ls >= 1 ? (1 - ease(rq)) * clamp((ls - 1) / 2) : 0; ring.scale.setScalar(1 + 0.55 * ease(rq)); ring.visible = ring.material.opacity > 0;
  btn.userData.halo.material.opacity = ls >= 0 ? 0.9 * Math.sin(Math.PI * clamp(ls / 16)) : 0;
  btn.userData.m.material.emissiveIntensity = (0.25 + 0.9 * press) * (1 - 0.6 * cq);
  // ---------- 结果卡：从下方浮起，依次亮起；被讲的那张最亮、略靠前 ----------
  cards.forEach(k => {
    const t0 = T.res + k.i * 9 + (k.on ? 4 : 0), q = clamp((l - t0) / 14), p = clamp((l - t0) / 30);
    k.g.visible = q > 0;
    k.g.position.set(k.x, CARDY - 0.5 * (1 - ease(q)), (k.on ? 0.22 : 0) * ease(clamp((l - t0 - 10) / 16)));
    k.g.scale.setScalar(0.9 + 0.1 * ease(q) + (k.on ? 0.05 : 0) * ease(clamp((l - t0 - 10) / 16)));
    const lit = ease(q) * (k.on ? 1 : 0.6); k.face.material.color.setScalar(lit);
    const pk = Math.round(p * 60);
    if (pk !== k.key && q > 0) { drawCard(k.c, k.cv.width, k.cv.height, k.r, k.i, cards.length, pk / 60, k.on); k.face.material.map.needsUpdate = true; k.key = pk; }
    if (k.halo) k.halo.material.opacity = 0.75 * ease(clamp((l - t0 - 8) / 20));
  });
  // ---------- 整体姿态：微俯视、略偏航，缓慢漂移 ----------
  root.rotation.set(-0.2 + 0.015 * Math.sin(l / 55), 0.16 - 0.07 * ease(l / 180), 0);
  root.updateMatrixWorld(true);
  // 玻璃着色需要的：镜头 / 主光在板自身坐标里的位置方向，板到视空间的法线矩阵
  m4.copy(glass.matrixWorld).invert();
  glassMat.uniforms.uCamO.value.copy(cam.position).applyMatrix4(m4);
  glassMat.uniforms.uLightO.value.copy(key.position).normalize().transformDirection(m4);
  glassMat.uniforms.uNM.value.getNormalMatrix(m4.multiplyMatrices(cam.matrixWorldInverse, glass.matrixWorld));
  // 第一遍：不带玻璃和玻璃上东西的场景 → 图；第二遍：正式画面，玻璃去采样第一遍
  const front = [glass, txt.m, one.m, caret, btn], vis = front.map(o => o.visible);
  front.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  front.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
