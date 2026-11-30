// deckGen：一句话生成幻灯片（讲“跟 AI 说一句主题，它先出大纲，再一口气出整套页面”）。
// 动作参考 动效模板库 motion-9cb4728d（主题 → 可编辑大纲 → 成套页面）、motion-4f6f4723（一条请求展开成整套页面、合集展示规模）、
// motion-cf8b2e64（输入主题后封面、内容页成套生成）；代码自写，不用其配色和英文文案。
// 和 promptBox 的区别：这里的重点是“大纲 → 成套页面”的两次生成，不是输入框本身。
// 做法：
//   · 左：一块有厚度的磨砂玻璃大纲板（圆角板 + 圆倒角，两遍渲染：背后柔光和飞出的页面先渲到图上，玻璃按 SDF 法线偏移 + 圆盘模糊采样 → 磨砂；
//     石墨底 + 菲涅尔渐隐亮边）。第 1 帧就在：先只有主题那一截，主题逐字打出；随后大纲一条条长出来，板子跟着向下长高。
//     大纲条目前面是一粒薄荷光点（不写序号）。
//   · 右：每一条大纲依次“翻出”一页幻灯片：页面从大纲板背后、对应那一行的位置侧着飞出（侧立 → 转正、由小变大、沿弧线），
//     落进右边的扇形里（像一手牌那样绕下方一点铺开）；页面先出内容框骨架，再填标题、图表、数字。
//     页面 = 石墨实体薄板（清漆）+ 正面贴图，亮边是沿对角线渐隐的细线；每页给后一页投一层柔和落影，叠放有层次。
//   · 收尾：被讲的那一页（focus）从扇形里抽出、转正、放大、背后一层同色柔光，最亮；其余页和大纲板整体暗一档，
//     大纲里对应那一行保持亮，其余行变灰。
// 参数：x, y, w, h（元素框）；topic（一句主题，必填，最多两行）；outline（大纲数组，3–6 条，必填）：
//       字符串，或 { title（大纲那一行）, slide?（页面上的标题，默认同 title）, kind?（cover | bars | photo | number | steps | list）,
//       value?（bars 的增幅 / number 的大数字）, unit?（number 的单位）, sub?（cover 的小字）, points?（steps / list 的 2–3 个短词）, img?（photo 页吃截图） }；
//       focus（最后抽出来的那一页下标，默认中间那页）；时间参数（相对 f0 的帧数）：outlineAt（第一条大纲，默认主题打完后 12 帧）、
//       slidesAt（第一页翻出，默认最后一条大纲后 12 帧）、focusAt（抽出被讲的一页，默认最后一页落定后 8 帧）。
// 吃素材：outline[i].img 写 input.json 里 images 的键，同时在元素上写 "images": [这些键]。
// 全部状态只由帧号决定：不用时钟、不用 Math.random；贴图只在量化后的进度变化时重画（只取决于帧号）。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const TEX = {};
const norm = r => (typeof r === 'string' ? { title: r } : (r || {}));
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'deckGen') {
    const its = (e.outline || []).map(norm);
    const s = String(e.topic || '') + its.map(r => [r.title, r.slide, r.sub, r.value, r.unit, ...(r.points || [])].join('')).join('') + '…，';
    await document.fonts.load(`400 80px ${TEXT.serif}`, s).catch(() => {});
    await document.fonts.load(`300 40px ${TEXT.sans}`, s).catch(() => {});
    for (const r of its) if (r.img && !TEX[r.img]) TEX[r.img] = await L.loadAsync('assets/' + r.img + '.jpg').catch(() => null);
  }
}

const RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const PX = 200, PXS = 250;                       // 大纲板 / 页面贴图：每个世界单位多少像素
const DEPTH = 0.32, BEV = 0.08;                  // 大纲板厚度、倒角
const PW = 5.0, PADX = 0.42, TFS = 0.40, TLH = 0.56, RFS = 0.31, RLH = 0.72;   // 大纲板宽、内边距、主题字号行高、条目字号行高
const SW = 4.6, SH = 2.5875;                       // 幻灯片 16:9
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
const txGrad = (c, x0, x1) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; };
const rr = (c, x, y, w, hh, r) => { r = Math.max(0, Math.min(r, w / 2, hh / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
function rrShape(w, hh, r) {
  const s = new THREE.Shape(), x = w / 2, y = hh / 2; r = Math.min(r, x, y) - 1e-4;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s;
}
const CORNER = 0.34;
function slabGeo(w, hh) {
  const g = new THREE.ExtrudeGeometry(rrShape(w - 2 * BEV, hh - 2 * BEV, CORNER - BEV), { depth: DEPTH - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 6, curveSegments: 16 });
  g.translate(0, 0, -(DEPTH - 2 * BEV) / 2); return g;
}
const canvasTex = (cv, r) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
const basic = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, ...o });
function glowCanvas(a0 = 0.6, cool = false) {   // 椭圆柔光：左雾蓝 → 右薄荷（cool：只用雾蓝 → 浅青，大面积暗处不发黄绿）
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, `rgba(255,255,255,${a0})`); g.addColorStop(0.5, `rgba(255,255,255,${a0 * 0.3})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.setTransform(2, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in'; const lg = c.createLinearGradient(0, 0, 512, 0); lg.addColorStop(0, RAMP[0]); lg.addColorStop(0.5, cool ? RAMP[1] : RAMP[2]); lg.addColorStop(1, cool ? RAMP[2] : RAMP[4]); c.fillStyle = lg; c.fillRect(0, 0, 512, 256);
  return cv;
}
function shadowCanvas() {   // 圆角矩形的柔和落影
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 300; const c = cv.getContext('2d');
  c.filter = 'blur(22px)'; c.fillStyle = 'rgba(0,0,0,.85)'; rr(c, 60, 60, 392, 180, 20); c.fill(); return cv;
}

// ───── 玻璃板着色：圆角板 SDF 求法线 → 偏移 + 圆盘模糊采样背后的图 → 石墨底 + 同色调 + 菲涅尔渐隐亮边 + 镜面 ─────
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
  vec3 tint = mix(vec3(.30, .43, .60), vec3(.37, .58, .52), gx);
  vec3 col = vec3(.010, .014, .020) * (.7 + .6 * gy) + acc.rgb * mix(vec3(1.), tint * 2.2, .45) * .9;
  float face = smoothstep(.9, .995, n.z);
  float lip = (1. - face) * smoothstep(.25, .7, n.z);
  float fadeEdge = .12 + .88 * smoothstep(.15, .95, gy * .75 + (1. - gx) * .25);   // 亮边左上亮、右下渐隐，不是匀色白框
  col += tint * (fres * 1.0 + lip * .85) * uBright * fadeEdge + spec * vec3(1.5, 1.55, 1.55) * uBright;
  col += tint * .05 * gy * face;
  float sx = vP.x / (2. * uHalf.x) + .5 + (gy - .5) * .35;
  col += tint * .5 * exp(-pow((sx - uSweep) / .06, 2.)) * face * uBright;
  float a = clamp(.58 + acc.a * .3 + fres * .6 + lip * .5 + spec, 0., 1.);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ───── 幻灯片正面：骨架 → 内容；p 0..1，on 0..1 = 被讲程度（亮边、字色） ─────
function drawSlide(c, W, H, it, i, n, p, on) {
  const U = W / 4.0, pad = 0.24 * U, t = n > 1 ? i / (n - 1) : 0.5;
  c.clearRect(0, 0, W, H);
  rr(c, 0, 0, W, H, 0.12 * U); const bg = c.createLinearGradient(0, 0, W * 0.3, H); bg.addColorStop(0, '#17212c'); bg.addColorStop(1, '#0a1016'); c.fillStyle = bg; c.fill();
  c.save(); rr(c, 0, 0, W, H, 0.12 * U); c.clip();
  const lg = c.createRadialGradient(W * 0.1, 0, 0, W * 0.1, 0, W * 0.8); lg.addColorStop(0, rgba(RAMP[1], 0.10)); lg.addColorStop(1, rgba(RAMP[1], 0)); c.fillStyle = lg; c.fillRect(0, 0, W, H);
  c.restore();
  // 亮边：沿对角线从左上亮到右下几乎消失
  const edge = c.createLinearGradient(0, 0, W, H); edge.addColorStop(0, rgba(RAMP[1], 0.30 + 0.45 * on)); edge.addColorStop(0.5, rgba(RAMP[3], 0.10 + 0.18 * on)); edge.addColorStop(1, rgba(RAMP[4], 0.02));
  c.strokeStyle = edge; c.lineWidth = 3; rr(c, 1.5, 1.5, W - 3, H - 3, 0.12 * U - 1.5); c.stroke();
  const sk = clamp(p / 0.3), q = k => clamp((p - 0.3 - k * 0.12) / 0.3), A = (k, a = 1) => { c.globalAlpha = a * ease(q(k)); };
  const X = u => u * U, Y = u => u * U;
  const grad = (x0, y0, x1, y1, a = 1) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, rgba(RAMP[Math.round(t * 2)], a)); g.addColorStop(1, rgba(RAMP[Math.min(4, Math.round(t * 2) + 2)], a)); return g; };
  const skel = (x, y, w, hh, r = 0.05) => { c.globalAlpha = 0.9 * ease(sk) * (1 - ease(clamp((p - 0.42) / 0.3))); rr(c, X(x), Y(y), X(w), Y(hh), X(r)); c.fillStyle = 'rgba(150,181,216,.10)'; c.fill(); };
  const serif = (s, x, y, fs, a = 1, gradOn = true, align = 'left') => { c.font = `400 ${fs * U}px ${TEXT.serif}`; c.textBaseline = 'alphabetic'; c.textAlign = align; const w = c.measureText(s).width;
    c.globalAlpha *= a; c.fillStyle = gradOn ? txGrad(c, align === 'left' ? X(x) : X(x) - w, (align === 'left' ? X(x) : X(x) - w) + Math.max(w, U)) : TEXT.dim; c.fillText(s, X(x), Y(y)); c.textAlign = 'left'; return w / U; };
  const sans = (s, x, y, fs, col = TEXT.note, align = 'left') => { c.font = `300 ${fs * U}px ${TEXT.sans}`; c.textBaseline = 'alphabetic'; c.textAlign = align; c.fillStyle = col; c.fillText(s, X(x), Y(y)); c.textAlign = 'left'; };
  const head = String(it.slide || it.title || '');
  const kind = it.kind;
  if (kind === 'cover') {
    skel(0.3, 0.72, 2.1, 0.42); skel(0.3, 1.32, 1.3, 0.2); skel(2.55, 0.3, 1.2, 1.65, 0.6);
    A(0); { const cx = X(3.25), cy = Y(1.05), R = X(0.95); const g = c.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R); g.addColorStop(0, rgba(RAMP[4], 0.95)); g.addColorStop(0.55, rgba(RAMP[2], 0.55)); g.addColorStop(1, rgba(RAMP[0], 0)); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
      c.strokeStyle = rgba(RAMP[1], 0.35); c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R * 0.62, Math.PI * 0.9, Math.PI * 1.9); c.stroke(); }
    A(1); serif(head, 0.3, 1.1, 0.42);
    A(2); if (it.sub) sans(String(it.sub), 0.32, 1.55, 0.27, TEXT.unit);
    A(3); c.fillStyle = rgba(RAMP[3], 0.8); c.fillRect(X(0.32), Y(1.78), X(0.5), 3);
  } else {
    skel(0.24, 0.2, 1.5, 0.34);
    A(0); serif(head, 0.26, 0.48, 0.30, 1, true);
    if (kind === 'bars') {
      const N = 6, x0 = 0.34, bw = 0.36, gap = 0.16, base = 2.0;
      for (let k = 0; k < N; k++) skel(x0 + k * (bw + gap), 0.86, bw, base - 0.86, 0.04);
      c.globalAlpha = ease(q(0)) * 0.5; c.fillStyle = 'rgba(210,215,222,.35)'; c.fillRect(X(0.26), Y(base), X(3.3), 2);
      for (let k = 0; k < N; k++) { const g = clamp((p - 0.38 - k * 0.06) / 0.28), hh = (0.36 + 0.13 * k + (k === N - 1 ? 0.18 : 0)) * ease(g), last = k === N - 1;
        c.globalAlpha = g > 0 ? 1 : 0; rr(c, X(x0 + k * (bw + gap)), Y(base - hh), X(bw), Y(hh), X(0.04));
        const gg = c.createLinearGradient(0, Y(base - hh), 0, Y(base)); gg.addColorStop(0, rgba(RAMP[Math.min(4, 1 + Math.floor(k * 0.7))], last ? 1 : 0.55)); gg.addColorStop(1, rgba(RAMP[0], last ? 0.35 : 0.12)); c.fillStyle = gg; c.fill(); }
      A(4); if (it.value) serif(String(it.value), x0 + (N - 1) * (bw + gap) + bw, 0.84, 0.40, 1, true, 'right');
    } else if (kind === 'photo') {
      const tiles = [[0.3, 0.78, 1.0, 1.22], [1.42, 0.7, 1.16, 1.3], [2.7, 0.78, 1.0, 1.22]];
      tiles.forEach(([x, y, w, hh]) => skel(x, y, w, hh, 0.08));
      tiles.forEach(([x, y, w, hh], k) => { A(k * 0.8); const mid = k === 1; c.save(); rr(c, X(x), Y(y), X(w), Y(hh), X(0.08)); c.clip();
        const img = it.img && TEX[it.img] && TEX[it.img].image;
        if (img && mid) { const a = img.width / img.height, a0 = w / hh; let sw = img.width, sh = img.height, sx = 0, sy = 0; if (a > a0) { sw = img.height * a0; sx = (img.width - sw) / 2; } else { sh = img.width / a0; sy = (img.height - sh) / 2; } c.drawImage(img, sx, sy, sw, sh, X(x), Y(y), X(w), Y(hh)); }
        else { const g = c.createLinearGradient(X(x), Y(y), X(x + w), Y(y + hh)); g.addColorStop(0, rgba(RAMP[k + 1], mid ? 0.95 : 0.45)); g.addColorStop(1, rgba(RAMP[k + 2], mid ? 0.7 : 0.25)); c.fillStyle = g; c.fillRect(X(x), Y(y), X(w), Y(hh));
          const og = c.createRadialGradient(X(x + w * 0.75), Y(y + hh * 0.2), 0, X(x + w * 0.75), Y(y + hh * 0.2), X(w * 0.6)); og.addColorStop(0, 'rgba(242,251,247,.55)'); og.addColorStop(1, 'rgba(242,251,247,0)'); c.fillStyle = og; c.fillRect(X(x), Y(y), X(w), Y(hh));
          // 头像剪影：圆头 + 两只尖耳 + 肩
          const cx = X(x + w / 2), cy = Y(y + hh * 0.5), R = X(w * 0.2); c.fillStyle = mid ? 'rgba(28,58,92,.78)' : 'rgba(28,58,92,.55)';
          c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
          c.beginPath(); c.moveTo(cx - R * 0.95, cy - R * 0.25); c.lineTo(cx - R * 0.8, cy - R * 1.45); c.lineTo(cx - R * 0.2, cy - R * 0.9); c.closePath(); c.fill();
          c.beginPath(); c.moveTo(cx + R * 0.95, cy - R * 0.25); c.lineTo(cx + R * 0.8, cy - R * 1.45); c.lineTo(cx + R * 0.2, cy - R * 0.9); c.closePath(); c.fill();
          c.beginPath(); c.ellipse(cx, Y(y + hh) + R * 0.2, R * 1.7, R * 1.25, 0, Math.PI, 0); c.fill(); }
        c.restore(); });
    } else if (kind === 'number') {
      skel(0.26, 0.82, 1.9, 0.82); skel(2.4, 1.1, 1.36, 0.9);
      A(0.5); const vw = serif(String(it.value || ''), 0.24, 1.6, 0.86);
      A(1.2); if (it.unit) sans(String(it.unit), 0.3 + vw + 0.06, 1.6, 0.28, TEXT.unit);
      // 右下一条上扬的面积线：按进度画出
      const pts = [0.06, 0.12, 0.1, 0.22, 0.3, 0.42, 0.55, 0.72, 0.95], x0 = 2.3, x1 = 3.76, yb = 2.02, ht = 0.9, g = clamp((p - 0.5) / 0.4);
      if (g > 0) { const m = Math.max(1, Math.round(g * (pts.length - 1))); c.globalAlpha = 1;
        c.beginPath(); c.moveTo(X(x0), Y(yb)); for (let k = 0; k <= m; k++) c.lineTo(X(x0 + (x1 - x0) * k / (pts.length - 1)), Y(yb - pts[k] * ht)); c.lineTo(X(x0 + (x1 - x0) * m / (pts.length - 1)), Y(yb)); c.closePath();
        const fg = c.createLinearGradient(0, Y(yb - ht), 0, Y(yb)); fg.addColorStop(0, rgba(RAMP[3], 0.42)); fg.addColorStop(1, rgba(RAMP[1], 0)); c.fillStyle = fg; c.fill();
        c.beginPath(); for (let k = 0; k <= m; k++) { const px = X(x0 + (x1 - x0) * k / (pts.length - 1)), py = Y(yb - pts[k] * ht); k ? c.lineTo(px, py) : c.moveTo(px, py); } c.strokeStyle = rgba(RAMP[2], 0.95); c.lineWidth = 4; c.lineJoin = 'round'; c.stroke();
        const ex = X(x0 + (x1 - x0) * m / (pts.length - 1)), ey = Y(yb - pts[m] * ht); c.fillStyle = '#f2fbf7'; c.beginPath(); c.arc(ex, ey, 7, 0, Math.PI * 2); c.fill(); }
    } else if (kind === 'steps') {
      const pts = (it.points && it.points.length ? it.points : ['第一步', '第二步', '第三步']).slice(0, 3), N = pts.length, x0 = 0.6, x1 = 3.4, y = 1.25;
      for (let k = 0; k < N; k++) skel(x0 + (x1 - x0) * k / Math.max(1, N - 1) - 0.3, y - 0.3, 0.6, 0.95, 0.05);
      const g = ease(clamp((p - 0.35) / 0.5)); c.globalAlpha = 1; c.strokeStyle = 'rgba(150,181,216,.28)'; c.lineWidth = 3; c.beginPath(); c.moveTo(X(x0), Y(y)); c.lineTo(X(x1), Y(y)); c.stroke();
      c.strokeStyle = rgba(RAMP[3], 0.9); c.beginPath(); c.moveTo(X(x0), Y(y)); c.lineTo(X(x0 + (x1 - x0) * g), Y(y)); c.stroke();
      for (let k = 0; k < N; k++) { const at = k / Math.max(1, N - 1), cx = x0 + (x1 - x0) * at, lit = g >= at - 1e-3; A(k * 0.9);
        c.fillStyle = lit ? (k === 0 ? '#f2fbf7' : rgba(RAMP[1 + Math.min(2, k)], 0.95)) : '#1c3a5c'; c.beginPath(); c.arc(X(cx), Y(y), X(0.085), 0, Math.PI * 2); c.fill();
        if (lit) { c.strokeStyle = rgba(RAMP[4], 0.35); c.lineWidth = 2; c.beginPath(); c.arc(X(cx), Y(y), X(0.15), 0, Math.PI * 2); c.stroke(); }
        serif(String(pts[k]), cx, y + 0.56, 0.28, 1, k === 0, 'center'); }
    } else {   // list：三行短句，前面一粒光点
      const pts = (it.points && it.points.length ? it.points : [it.title || '']).slice(0, 3);
      pts.forEach((s, k) => { skel(0.3, 0.82 + k * 0.42, 2.6 - k * 0.3, 0.26); A(k * 0.8); c.fillStyle = k === 0 ? '#f2fbf7' : rgba(RAMP[1], 0.7); c.beginPath(); c.arc(X(0.38), Y(0.95 + k * 0.42), X(0.045), 0, Math.PI * 2); c.fill(); sans(String(s), 0.54, 1.05 + k * 0.42, 0.28, k === 0 ? TEXT.unit : TEXT.note); });
    }
  }
  c.globalAlpha = 1;
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05;
  const buf = r.getDrawingBufferSize(new THREE.Vector2()), pr = buf.x / W;
  const root = new THREE.Group(); scene.add(root);
  const KINDS = ['cover', 'bars', 'photo', 'number', 'steps', 'list'];
  const items = (e.outline && e.outline.length ? e.outline : ['开场', '问题', '方案']).map(norm).slice(0, 6);
  items.forEach((it, i) => { if (!it.kind) it.kind = KINDS[i % KINDS.length]; });
  const NI = items.length, focus = clamp(Math.round(e.focus ?? Math.floor((NI - 1) / 2)), 0, NI - 1);
  // ---------- 主题排版：贪心折行，最多两行（放不下末尾加省略号） ----------
  const meas = document.createElement('canvas').getContext('2d'); meas.font = `400 ${TFS * PX}px ${TEXT.serif}`;
  const TW = (PW - 2 * PADX) * PX, NOHEAD = '，。、；：！？）》」』”’…,.;:!?)';
  const topic = [...String(e.topic || '')], tl = [[]], tpos = []; let lw = 0;
  for (const ch of topic) { const cw = meas.measureText(ch).width; if (lw + cw > TW && tl[tl.length - 1].length && !NOHEAD.includes(ch)) { if (tl.length >= 2) break; tl.push([]); lw = 0; } tpos.push({ line: tl.length - 1, x0: lw, x1: lw + cw, ch }); tl[tl.length - 1].push(ch); lw += cw; }
  const NT = tl.length, H0 = PADX * 0.95 + NT * TLH + PADX * 0.9, HF = H0 + 0.22 + NI * RLH + 0.28;
  // ---------- 大纲板：玻璃 + 背后柔光 + 落影 + 正面文字贴图 ----------
  const S = Math.min(W / 17.2, H / 9), visH = H / S;
  const PX0 = -8.6 + 0.5 + PW / 2, TOP = 0.15 + HF / 2;     // 板中心 x、板顶 y（板向下长）
  const panel = new THREE.Group(); root.add(panel); panel.position.x = PX0;
  const pglow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(glowCanvas(0.55), r), { blending: THREE.AdditiveBlending, opacity: 0 })); pglow.position.z = -0.8; panel.add(pglow);
  const pshadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(shadowCanvas(), r), { opacity: 0 })); pshadow.position.z = -0.5; panel.add(pshadow);
  const rt = new THREE.WebGLRenderTarget(buf.x, buf.y, { type: THREE.HalfFloatType, samples: 4 });
  const glassMat = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
    uniforms: { tScene: { value: rt.texture }, res: { value: buf.clone() }, uHalf: { value: new THREE.Vector3() }, uR: { value: CORNER }, uB: { value: BEV }, uOff: { value: 0.05 }, uBright: { value: 1 }, uSweep: { value: -1 }, uBlur: { value: 12 * pr },
      uCamO: { value: new THREE.Vector3() }, uLightO: { value: new THREE.Vector3() }, uNM: { value: new THREE.Matrix3() } } });
  const glass = new THREE.Mesh(slabGeo(PW, H0), glassMat); glass.renderOrder = 2; panel.add(glass);
  const tcv = document.createElement('canvas'); tcv.width = Math.ceil(PW * PX); tcv.height = Math.ceil(HF * PX);
  const tmesh = new THREE.Mesh(new THREE.PlaneGeometry(PW, HF).translate(0, -HF / 2, 0), basic(canvasTex(tcv, r))); tmesh.renderOrder = 4; tmesh.position.z = DEPTH / 2 + 0.004; panel.add(tmesh);
  const caret = new THREE.Mesh(new THREE.PlaneGeometry(0.03, TFS * 1.1), basic(null, { color: 0xd4ead0 })); caret.position.z = DEPTH / 2 + 0.006; caret.renderOrder = 5; panel.add(caret);
  const rowY = i => TOP - (H0 + 0.22 + (i + 0.5) * RLH);     // 第 i 行在世界里的 y（板不动，只长高）
  // ---------- 幻灯片：石墨薄板 + 正面贴图 + 给下层的落影 ----------
  const bodyM = new THREE.MeshPhysicalMaterial({ color: 0x18212b, roughness: 0.45, metalness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.3, envMapIntensity: 0.7 });
  const step = Math.min(7, 30 / Math.max(1, NI - 1)), PIV = new THREE.Vector3(2.85, -10.5, 0), RAD = 11.15;
  const shTex = canvasTex(shadowCanvas(), r);
  const slides = items.map((it, i) => {
    const g = new THREE.Group(); root.add(g);
    const body = new THREE.Mesh(new RoundedBoxGeometry(SW, SH, 0.07, 4, 0.05), bodyM); g.add(body);
    const cv = document.createElement('canvas'); cv.width = Math.round(SW * PXS); cv.height = Math.round(SH * PXS);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.01, SH - 0.01), basic(canvasTex(cv, r), { color: 0x000000 })); face.position.z = 0.037; g.add(face);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(SW * 1.3, SH * 1.5), basic(shTex, { opacity: 0 })); sh.position.set(0.12, -0.16, -0.06); g.add(sh);
    const th = (i - (NI - 1) / 2) * step * Math.PI / 180;
    const slot = new THREE.Vector3(PIV.x + RAD * Math.sin(th), PIV.y + RAD * Math.cos(th), 0.14 * i);
    const halo = i === focus ? new THREE.Mesh(new THREE.PlaneGeometry(SW * 1.9, SH * 2.0), basic(canvasTex(glowCanvas(0.8, true), r), { blending: THREE.AdditiveBlending, opacity: 0 })) : null;
    if (halo) { halo.position.z = -0.5; g.add(halo); }
    return { g, body, face, sh, halo, cv, c: cv.getContext('2d'), it, i, th, slot, key: '' };
  });
  const fglow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(canvasTex(glowCanvas(0.5, true), r), { blending: THREE.AdditiveBlending, opacity: 0 }));
  fglow.position.set(PIV.x, PIV.y + RAD - 0.3, -1.4); fglow.scale.set(13, 6.5, 1); root.add(fglow);
  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.4); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  // ---------- 镜头：按 17.2×9 的设计框取景 ----------
  const cam = new THREE.PerspectiveCamera(18, W / H, 0.5, 200);
  const dist = visH / 2 / Math.tan(9 * Math.PI / 180); cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // ---------- 时间轴（相对 f0） ----------
  const T = {}; T.type0 = 4; T.cps = clamp(30 / Math.max(1, tpos.length), 1, 2.2); T.typeEnd = T.type0 + tpos.length * T.cps;
  T.row0 = e.outlineAt ?? Math.round(T.typeEnd + 12); T.rowGap = 9;
  T.sl0 = e.slidesAt ?? Math.round(T.row0 + (NI - 1) * T.rowGap + 22); T.slGap = Math.max(9, Math.round(56 / NI)); T.fly = 20;
  T.focus = e.focusAt ?? Math.round(T.sl0 + (NI - 1) * T.slGap + T.fly + 8);
  return { n, st: { noCenter: true, r, scene, cam, root, panel, pglow, pshadow, rt, glass, glassMat, tcv, tc: tcv.getContext('2d'), tmesh, caret, slides, fglow, key, items, NI, focus, tpos, NT, H0, HF, TOP, PX0, rowY, T, gkey: '', tkey: '', m4: new THREE.Matrix4() } };
}

// 大纲板文字：主题（打到第几个字）+ 条目（出现进度、亮度）
function drawPanelText(st, nT, rows) {
  const { tc: c, tcv, tpos, items, H0 } = st, W = tcv.width;
  c.clearRect(0, 0, W, tcv.height);
  c.font = `400 ${TFS * PX}px ${TEXT.serif}`; c.textBaseline = 'middle'; c.fillStyle = txGrad(c, PADX * PX, W - PADX * PX);
  const ty0 = PADX * 0.95 * PX;
  for (let i = 0; i < nT; i++) c.fillText(tpos[i].ch, PADX * PX + tpos[i].x0, ty0 + (tpos[i].line + 0.5) * TLH * PX);
  const dv = rows.div; if (dv > 0) {   // 主题下面一根细线，两头渐隐
    const y = (H0 + 0.04) * PX, x0 = PADX * PX, x1 = x0 + (W - 2 * PADX * PX) * dv, g = c.createLinearGradient(x0, 0, W - PADX * PX, 0);
    g.addColorStop(0, rgba(RAMP[1], 0)); g.addColorStop(0.2, rgba(RAMP[1], 0.45)); g.addColorStop(0.8, rgba(RAMP[3], 0.45)); g.addColorStop(1, rgba(RAMP[3], 0)); c.fillStyle = g; c.fillRect(x0, y, x1 - x0, 2);
  }
  rows.list.forEach(([a, lit], i) => {
    if (a <= 0) return;
    const y = (H0 + 0.22 + (i + 0.5) * RLH) * PX, x = (PADX + 0.36 - 0.25 * (1 - a)) * PX, s = String(items[i].title || '');
    c.globalAlpha = a;
    const dg = c.createRadialGradient(PADX * PX + 0.08 * PX, y, 0, PADX * PX + 0.08 * PX, y, 0.2 * PX); dg.addColorStop(0, rgba('#f2fbf7', 0.35 + 0.65 * lit)); dg.addColorStop(0.35, rgba(RAMP[4], 0.25 + 0.5 * lit)); dg.addColorStop(1, rgba(RAMP[4], 0));
    c.fillStyle = dg; c.beginPath(); c.arc(PADX * PX + 0.08 * PX, y, 0.2 * PX, 0, Math.PI * 2); c.fill();
    c.font = `400 ${RFS * PX}px ${TEXT.serif}`; c.textBaseline = 'middle';
    let t = s; const maxW = (PW - PADX * 2 - 0.36) * PX; if (c.measureText(t).width > maxW) { while (t.length && c.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
    c.globalAlpha = a * (0.62 * (1 - lit)); c.fillStyle = TEXT.dim; c.fillText(t, x, y);
    c.globalAlpha = a * lit; c.fillStyle = txGrad(c, x, x + Math.max(c.measureText(t).width, 2 * PX)); c.fillText(t, x, y);
    c.globalAlpha = 1;
  });
  st.tmesh.material.map.needsUpdate = true;
}

export function update(e, st, f, l) {
  const { r, scene, cam, root, panel, pglow, pshadow, rt, glass, glassMat, tmesh, caret, slides, fglow, key, NI, focus, tpos, H0, HF, TOP, rowY, T, m4 } = st;
  r.domElement.style.opacity = String(ease(l / 3));
  const fq = ease(clamp((l - T.focus) / 22));        // 收尾：抽出被讲的那页
  // ---------- 大纲板：第 1 帧就在，弹出；随条目向下长高 ----------
  const a0 = back(clamp(l / 10));
  const shown = clamp((l - T.row0 + 4) / T.rowGap, 0, NI);   // 已经长出来的行数（连续）
  const ph = H0 + (shown > 0 ? 0.22 + ease(clamp(shown / NI)) * 0 + shown * RLH + 0.28 * clamp(shown) : 0);
  const pw = PW * Math.max(0.05, Math.min(1, 0.55 + 0.45 * a0)), phh = Math.max(0.1, ph * Math.max(0.05, Math.min(1, 0.55 + 0.45 * a0)));
  const mv = ease(clamp((l - T.sl0 + 26) / 22)); panel.position.x = st.PX0 * mv; panel.scale.setScalar(1); panel.position.y = (TOP - phh / 2) * mv + 0.35 * (1 - mv);   // 大纲阶段板居中向上下长，出页前移到左边、顶对齐 panel.position.z = 0.08 * Math.sin(l / 46);
  const gk = pw.toFixed(3) + '_' + phh.toFixed(3);
  if (gk !== st.gkey) { glass.geometry.dispose(); glass.geometry = slabGeo(pw, phh); st.gkey = gk; }
  glassMat.uniforms.uHalf.value.set(pw / 2, phh / 2, DEPTH / 2);
  glassMat.uniforms.uBright.value = 1 - 0.55 * fq;
  const sw = (l - (T.sl0 - 16)) / 18; glassMat.uniforms.uSweep.value = sw >= 0 && sw <= 1 ? -0.3 + 1.6 * ease(sw) : -1;
  pglow.scale.set(pw + 3.0, phh + 2.4, 1); pglow.material.opacity = (0.55 - 0.4 * fq) * ease(clamp(l / 12));
  pshadow.scale.set(pw * 1.2, phh * 1.15, 1); pshadow.position.y = -0.3; pshadow.material.opacity = 0.5 * a0;
  tmesh.position.y = phh / 2; tmesh.position.x = 0; tmesh.visible = a0 > 0.85;
  tmesh.material.opacity = 1 - 0.35 * fq;
  // 文字状态
  const nT = l < T.type0 ? 0 : Math.min(tpos.length, Math.floor((l - T.type0) / T.cps) + 1);
  const div = Math.round(10 * ease(clamp((l - T.typeEnd - 2) / 12))) / 10;
  const rows = [];
  for (let i = 0; i < NI; i++) {
    const a = Math.round(10 * ease(clamp((l - T.row0 - i * T.rowGap) / 10))) / 10;
    const ti = T.sl0 + i * T.slGap;
    const base = 1 - ease(clamp((l - T.sl0 + 8) / 12));                          // 大纲阶段全亮，开始出页后回到暗一档
    const pulse = clamp((l - ti + 4) / 4) * (1 - ease(clamp((l - ti - 12) / 10)));   // 这一行正在出页
    const fin = i === focus ? fq : 0;
    rows.push([a, Math.round(8 * Math.max(base, pulse, fin)) / 8]);
  }
  const tk = nT + '|' + div + '|' + rows.map(x => x.join(',')).join(';');
  if (tk !== st.tkey) { drawPanelText(st, nT, { div, list: rows }); st.tkey = tk; }
  // 光标：打字时常亮，打完闪两下后消失
  const blink = Math.floor(l / 8) % 2 === 0;
  caret.visible = a0 > 0.85 && l < T.row0 && (l < T.typeEnd + 1 || blink);
  { const p = nT > 0 ? tpos[nT - 1] : null, cx = -pw / 2 + PADX + (p ? p.x1 / PX + 0.04 : 0.02), cy = phh / 2 - PADX * 0.95 - ((p ? p.line : 0) + 0.5) * TLH;
    caret.position.set(cx, cy, caret.position.z); }
  // ---------- 幻灯片：从大纲板背后、对应行的位置侧着飞出，落进扇形 ----------
  const fanC = new THREE.Vector3(2.85, 0.75, 1.6);
  slides.forEach(k => {
    const ti = T.sl0 + k.i * T.slGap, q = clamp((l - ti) / T.fly), qe = ease(q);
    k.g.visible = l >= ti;
    if (!k.g.visible) return;
    const start = new THREE.Vector3(panel.position.x + PW / 2 - 0.9, rowY(k.i), -0.45);
    const pos = start.clone().lerp(k.slot, qe); pos.z += 0.9 * Math.sin(Math.PI * qe);
    let rz = -k.th * qe, ry = -1.25 * (1 - qe), sc = 0.28 + 0.72 * qe;
    // 收尾：被讲的那页抽出来；两侧的页往外让一点
    if (k.i === focus) { pos.lerp(fanC, fq); rz *= 1 - fq; sc *= 1 + 0.26 * fq; }
    else { const side = Math.sign(k.i - focus); pos.x += side * 0.45 * fq; pos.y -= 0.12 * fq; }
    k.g.position.copy(pos); k.g.rotation.set(0.04 * (1 - qe), ry, rz); k.g.scale.setScalar(sc);
    // 亮度：刚翻出的那页最亮；下一页出来后暗一档；收尾时只有被讲的最亮
    const next = k.i < NI - 1 ? T.sl0 + (k.i + 1) * T.slGap : T.focus;
    let lit = 1 - 0.3 * ease(clamp((l - next - 2) / 10));
    lit = k.i === focus ? lit + (1 - lit) * fq : lit * (1 - 0.4 * fq);
    k.face.material.color.setScalar(lit);
    const on = k.i === focus ? Math.max(fq, lit > 0.95 ? 1 : 0) : (lit > 0.95 ? 0.6 : 0);
    const p = Math.round(40 * clamp((l - ti + 2) / 30)) / 40;
    const kk = p + '|' + Math.round(on * 4);
    if (kk !== k.key) { drawSlide(k.c, k.cv.width, k.cv.height, k.it, k.i, NI, p, on); k.face.material.map.needsUpdate = true; k.key = kk; }
    k.sh.material.opacity = 0.55 * qe;
    k.face.renderOrder = k.i === focus && fq > 0 ? 60 : 10 + 3 * k.i; k.sh.renderOrder = k.face.renderOrder - 1;
    if (k.halo) { k.halo.material.opacity = 0.85 * fq; k.halo.renderOrder = 1; }
  });
  fglow.material.opacity = 0.3 * ease(clamp((l - T.sl0) / 30)) * (1 - 0.4 * fq);
  // ---------- 整体姿态：微俯视、略偏航，缓慢漂移 ----------
  root.rotation.set(-0.06 + 0.01 * Math.sin(l / 60), 0.13 - 0.05 * ease(l / 220), 0);
  root.updateMatrixWorld(true);
  m4.copy(glass.matrixWorld).invert();
  glassMat.uniforms.uCamO.value.copy(cam.position).applyMatrix4(m4);
  glassMat.uniforms.uLightO.value.copy(key.position).normalize().transformDirection(m4);
  glassMat.uniforms.uNM.value.getNormalMatrix(m4.multiplyMatrices(cam.matrixWorldInverse, glass.matrixWorld));
  // 第一遍：不带玻璃和板上文字 → 图；第二遍：正式画面
  const front = [glass, tmesh, caret], vis = front.map(o => o.visible);
  front.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  front.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
