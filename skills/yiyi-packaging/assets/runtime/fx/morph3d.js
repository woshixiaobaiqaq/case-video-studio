// morph3d：粒子聚形（几万颗细沙从散开的云团聚成数字 / 汉字 / 几何形，再换下一个形）。
// 学自 threejs.cc「Orbital Garden」（每个点在所有形状里有固定身份）和「Ten Billion Years」（多形态 attribute 一次塞进、只改权重；冲击波 R = age*速度）。代码自写。
// 2.1.0（2026-11-22 审美样张 批次1/morph3d 移植）：旧的“加色发光点 + 灰云 → 黄字”外观作废，换成
//   · 沙粒：普通混合的实心小圆点，大小有四档；笔画中心最密最亮（接近白），往边缘变稀变暗，字有体积感
//   · 颜色：沿左右方向从浅雾蓝连续过渡到薄荷绿；还散着的粒子是同色暗一档。shape.color / e.color 只作可选覆盖
//   · 景深：离焦平面越远弥散圆越大（远处、贴近镜头的粒子是虚的大光斑）
//   · 环境：地面一层向远处退的散沙（字正下方压暗成落影）、空中零散粒子、几颗贴近镜头的大虚粒
//   · 聚拢顺序：左边先到位，右边和随机一部分最后沿弧线飘进来；镜头略偏左上俯看
//   · 画布外加一圈柔和的同色光晕，四边渐隐（不露出元素框的边）；冲击波只推动、提亮粒子，那一圈可见的亮环默认不画（显式给 ring 颜色才画，很淡）
// 正反 seek：最多 4 个形状一次写进 aP0–aP3（xyz + 明暗 tone），update 只改 uniform，不在换段时改 attribute。
// 参数兼容旧 input：count、seed、morphDur、stagger、burst、size、depth、spin、shapes[{f,kind,text,font,italic,fit,fitH,size,color,label}]、shocks、shockSpeed、ring。
//   en 不显示；label 仍可用但默认示例不放（只是复述口播的标注不要加）；gray / second 不再使用。
import { THREE, clamp, ease, back, esc, h, stage, toScreen, TEXT } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name（字号内联），不再各写一套
const nameTag = (text, size) => h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px">${esc(text)}</div>`);


function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 十六进制色 → sRGB 三元组（ShaderMaterial 直接输出，不经色彩管理）
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
const MAXN = 40000, FONT = `600 400px ${TEXT.sans}`;   // 粒子拼出的字是物体本身：苹方

document.head.append(h('style', '', `.x3 canvas.mp3d{filter:drop-shadow(0 0 18px rgba(169,216,222,.30))}`));

export async function init(plan) {
  const txt = plan.elements.filter(e => e.type === 'morph3d').flatMap(e => (e.shapes || []).filter(s => s.kind === 'text').map(s => [s.font || FONT, s.text]));
  for (const [font, t] of txt) await document.fonts.load(font, t).catch(() => {});
  await document.fonts.ready;
}

// 文字采样：Canvas2D 写字 → 取笔画内的像素并分出 中心 / 中间 / 边缘 三档 → 按种子随机抽 n 个点（边缘抽得少，中心最密最亮）
// 每点 4 个数：x, y, z, tone（0–1，越大越亮）；按包围盒缩放到 fitW×fitH（世界单位）内，居中
function sampleText(s, n, R, fitW, fitH) {
  const W = 1600, H = 640, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.font = s.font || FONT;
  const tw = g.measureText(s.text).width, k = Math.min(1, W * 0.94 / (tw || 1));
  g.setTransform(k, 0, s.italic ? -0.18 * k : 0, k, W / 2, H / 2);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(s.text, 0, 0);
  const a = g.getImageData(0, 0, W, H).data, A = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : a[(y * W + x) * 4 + 3], pix = [];
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (A(x, y) > 120) {
    pix.push(x, y, 0); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const out = new Float32Array(n * 4); if (!pix.length) return { out, minY: 0 };
  const bh = y1 - y0 + 2, d1 = Math.max(2, Math.round(bh * 0.012)), d2 = Math.max(4, Math.round(bh * 0.03));
  const near = (x, y, d) => A(x - d, y) < 120 || A(x + d, y) < 120 || A(x, y - d) < 120 || A(x, y + d) < 120 || A(x - d * .7 | 0, y - d * .7 | 0) < 120 || A(x + d * .7 | 0, y + d * .7 | 0) < 120;
  for (let i = 0; i < pix.length; i += 3) pix[i + 2] = near(pix[i], pix[i + 1], d1) ? 2 : near(pix[i], pix[i + 1], d2) ? 1 : 0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sc = Math.min(fitW / (x1 - x0 + 2), fitH / bh), NC = pix.length / 3;
  const gauss = () => (R() + R() + R() + R() - 2) / 2;
  for (let i = 0; i < n; i++) {
    let j = 0, e = 0;
    for (let t = 0; t < 12; t++) { j = (R() * NC | 0) * 3; e = pix[j + 2]; if (R() >= [0, 0.3, 0.66][e]) break; }
    out[i * 4] = (pix[j] - cx + (R() - 0.5) * 2) * sc + gauss() * 0.009; out[i * 4 + 1] = (cy - pix[j + 1] + (R() - 0.5) * 2) * sc + gauss() * 0.009; out[i * 4 + 2] = gauss() * 0.075;
    out[i * 4 + 3] = [0.78, 0.42, 0.08][e] + R() * [0.22, 0.3, 0.3][e];
  }
  return { out, minY: -(y1 - y0) / 2 * sc };
}

// 几何形：都用同一组种子 (u,v,w)，保证每个点在各形状里身份固定。cloud 的 tone 取负数 = “还散着”（同色暗一档）
function sampleShape(s, n, seeds, R, vw, vh) {
  const out = new Float32Array(n * 4), sz = s.size || 1;
  for (let i = 0; i < n; i++) {
    const u = seeds[i * 3], v = seeds[i * 3 + 1], w = seeds[i * 3 + 2];
    let x, y, z, tone;
    if (s.kind === 'ring') {                       // 光环：圆环 + 管径高斯
      const th = u * Math.PI * 2, g = R() + R() + R() - 1.5, rr = vh * 0.3 * sz + g * 0.06;
      x = Math.cos(th) * rr; y = Math.sin(th) * rr; z = (R() - 0.5) * 0.12; tone = clamp(0.95 - Math.abs(g) * 1.1 + (w - 0.5) * 0.2, 0.05, 1);
    } else if (s.kind === 'sphere') {              // 球壳（斐波那契分布）
      const yy = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - yy * yy), th = i * 2.39996323, k = vh * 0.32 * sz * (0.97 + 0.06 * w);
      x = Math.cos(th) * rr * k; y = yy * k; z = Math.sin(th) * rr * k; tone = 0.2 + 0.7 * w;
    } else {                                        // cloud：散开的椭球云团，越外越稀
      const th = u * Math.PI * 2, ph = Math.acos(2 * v - 1), rr = Math.pow(w, 0.6);
      x = Math.sin(ph) * Math.cos(th) * rr * vw * 0.5; y = Math.cos(ph) * rr * vh * 0.46; z = Math.sin(ph) * Math.sin(th) * rr * 1.2; tone = -(0.3 + 0.7 * (1 - rr) * (0.4 + 0.6 * u));
    }
    out[i * 4] = x; out[i * 4 + 1] = y; out[i * 4 + 2] = z; out[i * 4 + 3] = tone;
  }
  return out;
}

const COMMON = `
vec3 rampc(float t){ return t < .5 ? mix(vec3(.50,.66,.88), vec3(.60,.82,.90), t*2.) : mix(vec3(.60,.82,.90), vec3(.76,.92,.80), t*2. - 1.); }   // 从左到右：雾蓝 → 薄荷
vec3 toneC(vec3 b, float t){ return t < 0. ? b * mix(.22, .62, -t)                                                    // 还散着的：同色暗一档
  : mix(mix(b*.30, b, smoothstep(0., .6, t)), vec3(.96,1.,.98), smoothstep(.7, 1., t)*.8); }                           // 聚成的：笔画中心最亮
`;
const VS = `
attribute vec4 aP0; attribute vec4 aP1; attribute vec4 aP2; attribute vec4 aP3; attribute vec3 aSeed;
uniform vec4 uWF; uniform vec4 uWT;
uniform float uMorph, uStagger, uBurst, uTime, uSize, uDepth, uShockSpeed, uFocus, uPx, uSpan, uCoc;
uniform float uShock[4];
uniform vec3 uCF, uCT; uniform vec2 uOv;
varying vec3 vCol; varying float vA, vS;
${COMMON}
void main(){
  vec4 A4 = aP0*uWF.x + aP1*uWF.y + aP2*uWF.z + aP3*uWF.w;
  vec4 B4 = aP0*uWT.x + aP1*uWT.y + aP2*uWT.z + aP3*uWT.w;
  vec3 A = A4.xyz, B = B4.xyz;
  // 到位顺序：左边先到，最右一段和随机的一部分最后到
  float xn = clamp(B.x / uSpan + .5, 0., 1.), tail = max(0., xn - .72) / .2;
  float delay = (.3*xn + .55*tail*tail + .95*aSeed.y*aSeed.y*aSeed.y) / 2.33;
  float pr = clamp(uMorph*(1.0+uStagger) - delay*uStagger, 0.0, 1.0);
  float m = 1.0 - pow(1.0 - pr, 2.6);
  vec3 p = mix(A, B, m);
  // 途中半炸开 + 旋涡 + 向上拱起，路线是弧线
  float b = sin(3.14159*m) * uBurst;
  vec3 dir = normalize(p + vec3(sin(aSeed.x*62.83), cos(aSeed.y*62.83), sin(aSeed.z*62.83))*0.65 + vec3(0.001));
  p += dir * b * (0.5 + aSeed.z*1.6);
  float sw = b*0.8*sin(aSeed.y*3.0 + 1.0);
  p.xy = mat2(cos(sw), sin(sw), -sin(sw), cos(sw)) * p.xy;
  p.y += b * 0.7;
  // 呼吸 + z 向起伏 + 微漂
  float l = length(p.xy);
  p *= 1.0 + 0.010*sin(l*5.0 - uTime*0.9 + aSeed.z*3.0);
  p.z += uDepth*sin(p.x*2.3 + uTime*0.6)*cos(p.y*2.2 - uTime*0.4);
  p += 0.006*vec3(sin(uTime*1.3 + aSeed.x*40.0), cos(uTime*1.1 + aSeed.y*40.0), 0.0);
  // 冲击波：波前经过时径向外推并提亮
  float sh = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uShock[i];
    if (age < 0.0 || age > 2.2) continue;
    float d = length(p.xy) + 0.001;
    float q = (d - age*uShockSpeed) / (0.10 + age*0.35);
    float ring = exp(-q*q), amp = exp(-age*2.4);
    p.xy += p.xy/d * ring*amp*0.10;
    sh += ring*amp;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  float big = aSeed.x > .985 ? 2.6 : aSeed.x > .9 ? 1.7 : aSeed.x > .55 ? 1.05 : .7;
  float base = big * uSize * uPx / d;                       // 粒子本身的屏幕直径
  float coc = max(0.0, abs(d - uFocus) / d * uCoc - 1.2);   // 离焦越远，弥散圆越大
  float s = max(1.6, base + coc); gl_PointSize = min(s, 60.0);
  vS = coc / s;
  float h = clamp(p.x / (uSpan*1.14) + .5, 0., 1.); vec3 rc = rampc(h);
  float tA = A4.w, tB = B4.w;
  vCol = mix(toneC(mix(rc, uCF, uOv.x), tA), toneC(mix(rc, uCT, uOv.y), tB), m) + vec3(.9)*min(sh, 1.0)*0.5;
  float aA = tA < 0. ? .32 + .38*(-tA) : mix(.72, .97, smoothstep(.1, .8, tA));
  float aB = tB < 0. ? .32 + .38*(-tB) : mix(.72, .97, smoothstep(.1, .8, tB));
  vA = mix(aA, aB, m) * (1.0 - .3*sin(3.14159*m)) * clamp((base*base + 2.0) / (s*s), 0.1, 1.0) * (1.0 + vS*1.6) + sh*0.3;
}`;
const FS = `
uniform vec2 uRes;
varying vec3 vCol; varying float vA, vS;
void main(){
  float d = length(gl_PointCoord - .5) * 2.; float a = 1. - smoothstep(mix(.55,.15,vS), 1., d);
  vec2 q = gl_FragCoord.xy / uRes;
  float ef = smoothstep(0., .07, q.x) * smoothstep(0., .07, 1. - q.x) * smoothstep(0., .14, q.y) * smoothstep(0., .09, 1. - q.y);
  gl_FragColor = vec4(vCol, a * min(vA, 1.) * ef);
}`;
// 环境粒子：地面散沙、空中零散粒子、贴近镜头的大虚粒（位置固定；aux = 大小, 透明度, tone；aSh = 落影系数）
const EVS = `
attribute vec3 aux; attribute float aSh;
uniform float uSize, uFocus, uPx, uSpan, uCoc, uForm;
varying vec3 vCol; varying float vA, vS;
${COMMON}
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
  float base = aux.x * uSize * uPx / d;
  float coc = max(0.0, abs(d - uFocus) / d * uCoc - 1.2);
  float s = max(1.6, base + coc); gl_PointSize = min(s, 60.0);
  vS = coc / s;
  vCol = toneC(rampc(clamp(position.x / (uSpan*1.14) + .5, 0., 1.)), aux.z);
  vA = aux.y * (1.0 - .92*aSh*uForm) * clamp((base*base + 2.0) / (s*s), 0.1, 1.0) * (1.0 + vS*1.6);
}`;
// 冲击波亮环（全区一个四边形，最多 4 环）
const RVS = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const RFS = `
varying vec2 vP; uniform float uShock[4]; uniform float uShockSpeed; uniform vec3 uRing; uniform vec2 uRes;
void main(){
  vec2 sp = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy);
  float edgeFade = smoothstep(0.0, 120.0, min(sp.x, sp.y));
  float d = length(vP), a = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uShock[i];
    if (age < 0.0 || age > 2.2) continue;
    float q = (d - age*uShockSpeed) / (0.012 + age*0.02);
    float amp = exp(-age*2.0) * smoothstep(0.0, 0.08, age);
    a += (exp(-q*q) + exp(-q*q*0.06)*0.25) * amp;
  }
  gl_FragColor = vec4(uRing, clamp(a, 0.0, 1.0)*0.3*edgeFade);
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h); r.domElement.classList.add('mp3d');
  const N = Math.min(e.count || 30000, MAXN), R = rng(e.seed ?? 7);
  const fov = 35, dist = 6, vh = 2 * dist * Math.tan(fov * Math.PI / 360), vw = vh * e.w / e.h;
  const shapes = [...(e.shapes || [{ f: e.f0, kind: 'cloud' }])].sort((a, b) => a.f - b.f).slice(0, 4);
  const seeds = new Float32Array(N * 3); for (let i = 0; i < seeds.length; i++) seeds[i] = R();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  const meta = []; let floorY = -vh * 0.3;
  for (let k = 0; k < 4; k++) {
    const s = shapes[Math.min(k, shapes.length - 1)];
    let arr, minY = -vh * 0.3;
    if (s.kind === 'text') ({ out: arr, minY } = sampleText(s, N, rng((e.seed ?? 7) * 31 + k), vw * (s.fit ?? 0.84), vh * (s.fitH ?? 0.6)));
    else arr = sampleShape(s, N, seeds, R, vw, vh);
    geo.setAttribute('aP' + k, new THREE.BufferAttribute(arr, 4));
    if (k < shapes.length) { const ov = s.color || e.color; meta.push({ ...s, minY, form: s.kind === 'cloud' ? 0 : 1, ov: ov ? 1 : 0, col: hex3(ov || '#a9d8de') }); if (s.kind !== 'cloud') floorY = Math.min(floorY, minY); }
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  const S = vw * 0.84 / 6.5;                                   // 样张里两个字约 6.5 个单位宽，这里按元素框换算
  const cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 100);
  const shared = { uSize: { value: 0.0165 * S * (e.size ?? 2.6) / 2.6 }, uFocus: { value: dist }, uPx: { value: e.h / (2 * Math.tan(fov * Math.PI / 360)) }, uSpan: { value: vw * 0.84 }, uCoc: { value: 30 * e.h / 980 }, uRes: { value: new THREE.Vector2(e.w, e.h) } };
  const uShock = { value: [-1, -1, -1, -1] }, uShockSpeed = { value: e.shockSpeed ?? vh * 0.5 };
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: false,
    uniforms: { ...shared,
      uWF: { value: new THREE.Vector4(1, 0, 0, 0) }, uWT: { value: new THREE.Vector4(1, 0, 0, 0) },
      uMorph: { value: 1 }, uStagger: { value: (e.stagger ?? 0.4) * 3 }, uBurst: { value: 0 }, uTime: { value: 0 }, uDepth: { value: e.depth ?? 0.06 },
      uShock, uShockSpeed, uCF: { value: new THREE.Vector3() }, uCT: { value: new THREE.Vector3() }, uOv: { value: new THREE.Vector2() },
    },
  });
  // 环境粒子：地面散沙 + 空中零散粒子 + 贴近镜头的大虚粒，按离镜头从远到近排好
  const FY = floorY - 0.42 * S, P = [], asp = e.w / e.h, XR = 7.5 * S * Math.max(1, asp / 1.1);
  const NF = Math.round(N * 0.22), NA = Math.round(N * 0.035);
  for (let i = 0; i < NF; i++) {
    const x = (R() - 0.5) * 2 * XR, z = (-6 + R() * 11.5) * S, xs = x / S, zs = z / S;
    const sh = Math.exp(-((xs - 0.5) * (xs - 0.5)) / 9 - ((zs + 0.5) * (zs + 0.5)) / 0.9), pool = Math.exp(-(xs * xs) / (30 * asp) - (zs * zs) / 16);
    P.push(x, FY + R() * 0.02, z, 0.6 + R() * 0.7, 0.14 + 0.7 * pool, -(0.3 + R() * 0.6), sh);
  }
  for (let i = 0; i < NA; i++) P.push((R() - 0.5) * 2 * XR, FY + (0.3 + R() * 6.2) * S, (-7 + R() * 12) * S, 0.7 + R() * 1.1, 0.3 + R() * 0.35, -(0.35 + R() * 0.65), 0);
  for (let i = 0; i < 90; i++) { const t = R(); P.push((-3.5 + t * 9 + (R() - 0.5) * 2.4) * S * asp / 1.1, (-1.4 + t * 3.6 + (R() - 0.5) * 2.2) * S, (1.2 + R() * 2.6) * S, 1.2 + R() * 1.6, 0.8, 0.45 + R() * 0.5, 0); }
  const ne = P.length / 7, idx = Array.from({ length: ne }, (_, i) => i), cy0 = Math.sin(0.226), cz0 = Math.cos(0.226);
  const dep = i => P[i * 7] * Math.sin(-0.173) * cz0 + P[i * 7 + 1] * cy0 + P[i * 7 + 2] * Math.cos(-0.173) * cz0;   // 沿镜头方向的坐标，越大越近
  const dv = idx.map(dep); idx.sort((a, b) => dv[a] - dv[b] || a - b);
  const pos = new Float32Array(ne * 3), aux = new Float32Array(ne * 3), ash = new Float32Array(ne);
  idx.forEach((s, d) => { pos.set(P.slice(s * 7, s * 7 + 3), d * 3); aux.set(P.slice(s * 7 + 3, s * 7 + 6), d * 3); ash[d] = P[s * 7 + 6]; });
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); eg.setAttribute('aux', new THREE.BufferAttribute(aux, 3)); eg.setAttribute('aSh', new THREE.BufferAttribute(ash, 1));
  const envMat = new THREE.ShaderMaterial({ vertexShader: EVS, fragmentShader: FS, transparent: true, depthWrite: false, depthTest: false, uniforms: { ...shared, uForm: { value: 0 } } });
  const env = new THREE.Points(eg, envMat); env.frustumCulled = false; env.renderOrder = 0; scene.add(env);
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
  const ringMat = new THREE.ShaderMaterial({ vertexShader: RVS, fragmentShader: RFS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uShock, uShockSpeed, uRing: { value: hex3(e.ring || '#a9d8de') }, uRes: { value: new THREE.Vector2(e.w, e.h) } } });
  if (e.ring) { const ring = new THREE.Mesh(new THREE.PlaneGeometry(vw * 1.1, vh * 1.1), ringMat); ring.renderOrder = -1; scene.add(ring); }
  // 每个形状可带一行中文标注（成形后在形状下方出现）；不带底板，不显示英文
  for (const m of meta) if (m.label) { m.chip = nameTag(m.label, 40); m.chip.style.transformOrigin = 'center top'; n.append(m.chip); }
  const dur = e.morphDur ?? 36;
  const shocks = e.shocks ?? meta.filter((m, i) => i > 0 && m.form).map(m => m.f + Math.round(dur * 0.8));
  return { n, st: { noCenter: true, r, scene, cam, mat, envMat, meta, dur, shocks, dist, lookY: -0.2 * S } };
}

const ONE = [new THREE.Vector4(1, 0, 0, 0), new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 0, 1)];

export function update(e, st, f, l) {
  const { r, scene, cam, mat, envMat, meta, dur, shocks, dist, lookY } = st, U = mat.uniforms, t = l / 30;
  r.domElement.style.opacity = String(ease(l / 8));
  // 当前段：最后一个 f<=当前帧的形状；第 0 个形状是初始态
  let i = 0; for (let k = 0; k < meta.length; k++) if (f >= meta[k].f) i = k;
  const a = meta[Math.max(0, i - 1)], b = meta[i], p = i === 0 ? 1 : clamp((f - b.f) / dur);
  U.uWF.value.copy(ONE[Math.max(0, i - 1)]); U.uWT.value.copy(ONE[i]);
  U.uMorph.value = p;
  U.uCF.value.copy(a.col); U.uCT.value.copy(b.col); U.uOv.value.set(a.ov, b.ov);
  U.uBurst.value = (e.burst ?? 0.35) * (i === 0 ? 0 : 1);
  U.uTime.value = t;
  envMat.uniforms.uForm.value = a.form + (b.form - a.form) * ease(p * 1.3 - 0.3);   // 字聚成以后地面才有落影
  for (let k = 0; k < 4; k++) U.uShock.value[k] = k < shocks.length ? (f - shocks[k]) / 30 : -1;
  // 镜头：样张的角度（略偏左、带一点俯视），缓慢左右摆
  const yaw = -0.173 + 0.09 * Math.sin(t * 0.35) + (e.spin ?? 0) * l, pitch = 0.226 + 0.02 * Math.sin(t * 0.27);
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, lookY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, lookY, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  meta.forEach((m, k) => {
    if (!m.chip) return;
    const next = meta[k + 1], tin = m.f + dur * 0.85, q = clamp((f - tin) / 9), out = next ? clamp((f - next.f) / 6) : 0;
    const s = toScreen(new THREE.Vector3(0, m.minY - 0.12, 0), cam, e.w, e.h);
    m.chip.style.display = q > 0 && out < 1 ? '' : 'none';
    Object.assign(m.chip.style, { left: s[0] + 'px', top: Math.min(s[1] + 18, e.h - 110) + 'px', transform: `translateX(-50%) scale(${0.35 + 0.65 * back(q)})`, opacity: String(clamp((f - tin) / 4) * (1 - out)) });
  });
}
