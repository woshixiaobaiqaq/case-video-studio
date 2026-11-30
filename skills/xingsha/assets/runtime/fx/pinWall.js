// pinWall：针板显形（金属针阵按文字 / 数字轮廓凸起，波纹式从原点扩散）。
// 学自 threejs.cc「Pinscreen」（miaai-lab 051-pinscreen.html，原生 WebGL 点精灵）：canvas 写字 → 每根针取周围 alpha 均值做高度图；
// 点精灵内部重建半球法线，算漫反射 + 64 次幂高光 + 拉丝反光，映射到“黑 → 灰 → 亮银”色带。
// 视频版改动：用 THREE.Points + ShaderMaterial（一次 draw call）；高度用阻尼弹簧解析解按帧号算出，梯度每帧在 CPU 上差分。
// 2.1.0 外观按审美规范 r5：针板 = 深雾蓝 → 深青绿的哑光针（从左到右连续过渡），凸起的字 = 同方向的雾蓝 → 薄荷亮针，高光近白；不再有金色和灰银色。
// 字默认用统一文字规范的宋体（最粗一档，细笔画在针距下才立得住）；上方说明 = 一行苹方细体小字，没有底板。
// 参数：text（可用 \n 换行）、pitch（针距 px）、origin [x,y]（波纹起点 0–1）、ripple（波纹扫过整面的秒数）、at（相对 f0 的揭示帧）、out（收回的整片帧号）、
//       fill（字宽占面板比例，默认 0.8）、dy、seed、light、label { text }（上方一行说明）。
//       font（默认规范宋体）；新增可选 weight（默认 900）。颜色是可选覆盖：tint（凸起针的亮色）、tint2（凸起针的中间色）。停用：label.en、label.color。
import { THREE, clamp, ease, h, stage, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 阻尼弹簧解析解（代替逐帧积分），t 单位秒，0 → 1 带过冲
const springAt = (t, w = 9, z = 0.42) => { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); };
const raw = c => { const n = parseInt(String(c).slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'pinWall') await document.fonts.load(`${e.weight ?? 900} 200px ${e.font || TEXT.serif}`, e.text);
}

const VS = `
attribute vec2 aP; attribute vec3 aD; attribute float aR;
uniform vec2 uRes; uniform float uPitch;
varying vec3 vD; varying float vR; varying float vPx; varying vec2 vPos;
void main(){
  float hgt = aD.x;
  vec2 c = aP / uRes - .5;
  vec2 par = (vec2(-.5, -.64) + c * vec2(.5, .42)) * uPitch * .86;   // 视差：凸起越高偏移越多
  vec2 p = aP + par * hgt;
  vD = aD; vR = aR; vPos = aP;
  vPx = uPitch * .875 * (1. + .15 * hgt) + 2.;
  gl_PointSize = vPx;
  gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., .5 - .45 * clamp(hgt, 0., 1.2), 1.);
}`;
const FS = `
uniform vec3 uL, uTint, uTintB, uTint2, uTint2B; uniform vec2 uRes, uLamp; uniform float uTop, uOp;
varying vec3 vD; varying float vR; varying float vPx; varying vec2 vPos;
void main(){
  vec2 q = (gl_PointCoord * 2. - 1.) * ((vPx + 2.) / vPx);
  float r = length(q); if (r > 1.) discard;
  vec3 n = normalize(vec3(-vD.yz * 2.6 + q * (.16 + .34 * r), 1.));
  vec3 L = normalize(uL);
  float diff = max(dot(n, L), 0.);
  float sp = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 64.);
  float ang = atan(q.y, q.x) - atan(L.y, L.x) + (vR - .5) * .9;
  float bow = pow(abs(cos(ang)), 7.) * smoothstep(.05, .55, r) * (1. - .5 * r);   // 拉丝反光
  float b = .05 + .7 * pow(diff, 1.25) + 1.25 * sp + bow * (.05 + .22 * diff);
  vec2 uv = vPos / uRes;
  b *= 1. - .7 * smoothstep(.15, 1.05, distance(uv * vec2(1., uRes.y / uRes.x), uLamp * vec2(1., uRes.y / uRes.x)));   // 台灯衰减
  float gx = clamp(uv.x * .85 + uv.y * .15, 0., 1.);                                // 颜色沿左 → 右连续过渡
  vec3 c0 = vec3(.02, .045, .07), c1 = mix(vec3(.11, .227, .361), vec3(.106, .29, .267), gx) * 1.25, c2 = mix(vec3(.37, .52, .72), vec3(.4, .64, .58), gx);
  vec3 col = b < .5 ? mix(c0, c1, b * 2.) : mix(c1, c2, min(1., (b - .5) * 2.)) + vec3(max(0., b - 1.) * .6);
  float lift = smoothstep(.12, .8, vD.x);
  // 凸起的字：同色深色 → 雾蓝/青绿 → 浅雾蓝/浅薄荷 → 近白高光
  vec3 t2 = mix(uTint2, uTint2B, gx), t1 = mix(uTint, uTintB, gx);
  vec3 a0 = t2 * .3, a1 = t2, a2 = t1, a3 = vec3(.95, .985, .97);
  vec3 gold = b < .4 ? mix(a0, a1, b / .4) : b < .85 ? mix(a1, a2, (b - .4) / .45) : mix(a2, a3, min(1., (b - .85) / .6));
  gold += a3 * sp * .5;
  col = mix(col * .74, gold, lift);                                                  // 平针压暗；凸起处是亮色浮字
  col *= 1. - .55 * smoothstep(.72, 1., r);                                          // 针头边缘压暗
  float ed = min(min(vPos.x, uRes.x - vPos.x), min(vPos.y - uTop, uRes.y - vPos.y));
  gl_FragColor = vec4(col, uOp * smoothstep(0., 70., ed));                           // 面板四边柔和收边
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, pitch = e.pitch || 9, top = e.label ? 130 : 0;
  const cols = Math.floor(W / pitch), rows = Math.floor((H - top) / pitch), N = cols * rows;
  const ox = (W - cols * pitch) / 2 + pitch / 2, oy = top + (H - top - rows * pitch) / 2 + pitch / 2;
  // 1) canvas 写字 → 高度图（字宽占面板 80%）
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  const lines = String(e.text).split('\n'), font = `${e.weight ?? 900} 100px ${e.font || TEXT.serif}`, fontAt = px => font.replace('100px', px + 'px');
  ctx.font = font;
  const wid = Math.max(...lines.map(s => ctx.measureText(s).width));
  const fs = Math.min(100 * W * (e.fill ?? 0.8) / wid, (H - top) * 0.72 / lines.length / 1.08);
  ctx.font = fontAt(fs); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(lines[0]), asc = m.actualBoundingBoxAscent, des = m.actualBoundingBoxDescent, lh = fs * 1.08;
  const cy = top + (H - top) / 2 + (e.dy ?? 0);
  lines.forEach((s, i) => ctx.fillText(s, W / 2, cy + (i - (lines.length - 1) / 2) * lh + (asc - des) / 2));
  const img = ctx.getImageData(0, 0, W, H).data;
  const MAP = new Float32Array(N), P = new Float32Array(N * 2), D = new Float32Array(N * 3), RR = new Float32Array(N), dist = new Float32Array(N);
  const R = rng(e.seed ?? 3), org = e.origin || [0.5, 0.5], half = Math.floor(pitch / 2);
  let dmax = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i, px = ox + i * pitch, py = oy + j * pitch;
    let s = 0, c = 0;
    for (let y = Math.round(py) - half; y <= Math.round(py) + half; y++) for (let x = Math.round(px) - half; x <= Math.round(px) + half; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue; s += img[(y * W + x) * 4 + 3]; c++;
    }
    MAP[k] = sstep(0.08, 0.9, s / Math.max(1, c) / 255);
    P[k * 2] = px; P[k * 2 + 1] = py; RR[k] = R();
    dist[k] = Math.hypot(px - org[0] * W, py - (top + org[1] * (H - top))); dmax = Math.max(dmax, dist[k]);
  }
  for (let k = 0; k < N; k++) dist[k] /= dmax;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('aP', new THREE.BufferAttribute(P, 2));
  geo.setAttribute('aR', new THREE.BufferAttribute(RR, 1));
  const aD = new THREE.BufferAttribute(D, 3); aD.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aD', aD);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: true, depthWrite: true,
    uniforms: { uRes: { value: new THREE.Vector2(W, H) }, uPitch: { value: pitch }, uL: { value: new THREE.Vector3() }, uTint: { value: raw(e.tint || '#a9cdef') }, uTintB: { value: raw(e.tint || '#d4ead0') }, uTint2: { value: raw(e.tint2 || '#6f9fd8') }, uTint2B: { value: raw(e.tint2 || '#78bca8') },
      uLamp: { value: new THREE.Vector2() }, uTop: { value: top }, uOp: { value: 0 } } });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  let lab = null; if (e.label) { lab = h('div', 'tx-unit', ''); lab.textContent = e.label.text || ''; Object.assign(lab.style, { position: 'absolute', fontSize: '44px', letterSpacing: '.2em' }); n.append(lab); }
  return { n, st: { noCenter: true, r, scene, cam, mat, aD, MAP, dist, HG: new Float32Array(N), cols, rows, N, lab, top } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, mat, aD, MAP, dist, HG, cols, rows, N, lab } = st;
  const at = e.at ?? 12, rip = (e.ripple ?? 0.9) * 30, out = e.out;      // at：相对 f0 的揭示起点（帧）；ripple：波纹扫过整面所需秒数
  const t0 = l - at;
  for (let k = 0; k < N; k++) {
    const d = dist[k];
    let v = MAP[k] * springAt((t0 - d * rip) / 30);
    if (out !== undefined) v *= 1 - springAt((f - out - d * rip * 0.6) / 30, 10, 0.7);
    const fr = t0 / rip - d;                                               // 波前：所有针被轻轻顶起一次
    v += 0.2 * Math.exp(-fr * fr / 0.006) * (t0 > 0 ? 1 : 0);
    HG[k] = v;
  }
  const D = aD.array;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    const hl = HG[i > 0 ? k - 1 : k], hr = HG[i < cols - 1 ? k + 1 : k], hu = HG[j > 0 ? k - cols : k], hd = HG[j < rows - 1 ? k + cols : k];
    D[k * 3] = HG[k]; D[k * 3 + 1] = (hr - hl) * 0.5; D[k * 3 + 2] = (hd - hu) * 0.5;
  }
  aD.needsUpdate = true;
  const L = e.light || [-0.5, -0.64, 0.6], sw = 0.22 * Math.sin(l / 70);  // 光源缓慢摆动，高光在针面上滑过
  mat.uniforms.uL.value.set(L[0] + sw, L[1] + sw * 0.4, L[2]);
  mat.uniforms.uLamp.value.set(0.36 + sw * 0.4, 0.3);
  mat.uniforms.uOp.value = ease(l / 10);
  r.render(scene, cam);
  if (lab) {
    const q = ease((l - at - 6) / 10);
    lab.style.display = q > 0 ? '' : 'none';
    Object.assign(lab.style, { left: '50%', top: '40px', transform: `translateX(-50%) translateY(${(10 * (1 - q)).toFixed(2)}px)`, opacity: String(q) });
  }
}
