// aurora3d：极光幕（章节转场、情绪段、“灵感/机会出现的那一刻”、片尾留白）。
// 学自 threejs.cc「Aurora over Skjervøy Sound」（MiaAI-Lab 单文件全屏着色器）：帘幕高度剖面 exp(-hn*len)+1.1*exp(-hn*30)、
// 三层竖条噪声、斑块噪声、1-exp(-x) 色调压缩。原作是全屏光线步进（SwiftShader 下每帧数秒），这里改成“网格帘带”：
// 3 条细分帘带在顶点着色器里按折叠噪声弯曲，片元只算一次 shade()，加性混合；倒影是同一组帘带镜像后压暗。
// 只学思路、自己重写。2.1.0 外观（2026-11-22 审美规范 r5）：帘幕沿横向从雾蓝过渡到薄荷，顶部收到深一档的雾蓝，亮度压到能看出色相（不再冲成一片白）；
// 帘幕比画面宽、两端渐隐，铺满元素框；山脊是深雾蓝剪影；山脚那盏灯改成近白薄荷（被讲的那个点），标注 = 一根细线 + 一行中文；四边渐隐融进底图。
// 每帧状态只由帧号决定（时间 = l/30），噪声是哈希值噪声，星星用种子随机；正反 seek 一致。
//
// 参数（括号内为默认值；帧号一律相对 f0）：
//   curtains(3) 帘幕条数 ≤4；enter([0,18,34]) 各帘幕开始展开的帧；unroll(40) 展开用多少帧
//   speed(1) 条纹流动速度；act(0.4) 活跃度（越大越亮越高）；res(0.75) 内部分辨率倍率；gain(1) 帘幕亮度倍率；pitch(16) 镜头仰角；fov(64)
//   colors {base:'#86c2b4'（帘幕右侧底色）, baseL:'#8fb8e6'（左侧底色，只给 base 时两侧同色）, top:'#6f97c6', haze:'#7fbcc4'}；ridge(true) 山脊剪影；reflect(true) 水面倒影
//   lamp(true) 山脚一盏近白薄荷的小灯（标注的落点）；stars(260) 星星数；seed(3)
//   surge [[帧, x]] 在帘幕横向位置 x（0–1）触发一次增亮波；title 可选标注文字（统一文字 .tx-name，一根细线从小灯引出）；chipAt 文字位置（元素内比例坐标，默认在小灯右下方的水面上）；chipF(50) 出现帧；en / chipColor 不再使用
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 颜色直接按 sRGB 数值送进着色器（自写着色器不走 three 的色彩管理）
const srgb = hex => { const c = new THREE.Color(); c.setStyle(hex, THREE.SRGBColorSpace); const o = {}; c.getRGB(o, THREE.SRGBColorSpace); return new THREE.Vector3(o.r, o.g, o.b); };

const NOISE = `
float hash1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); return mix(hash1(i), hash1(i + 1.0), f * f * (3.0 - 2.0 * f)); }`;

// 顶点：uv.x = 沿帘方向 s，uv.y = 高度 hn。帘带底边斜放（右高左低），水平方向按三层折叠噪声弯进纵深。
const VERT = NOISE + `
uniform float uPh, uK, uSpan, uH, uZ, uY0, uSlope, uFold;
varying float vS, vHn, vGraze;
float fold(float s){
  return uFold * ((n1(s * 4.2 + uPh * 0.16 + uK * 7.0) - 0.5) * 2.0
       + (n1(s * 9.0 - uPh * 0.27 + uK * 3.0) - 0.5) * 0.5
       + (n1(s * 14.0 + uPh * 0.5 + uK * 11.0) - 0.5) * 0.16);
}
vec3 at(float s, float hn){
  return vec3((s - 0.5) * uSpan, uY0 + uSlope * (s - 0.5) + hn * uH * (0.85 + 0.3 * n1(s * 3.1 + uK * 5.0)), uZ + fold(s) * uSpan * 0.22 - pow(s - 0.5, 2.0) * uSpan * 0.35);
}
void main(){
  float s = uv.x, hn = uv.y;
  vec3 p = at(s, hn), q = at(s + 0.002, hn);
  vec2 tg = normalize(q.xz - p.xz), nr = vec2(-tg.y, tg.x);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec3 vd = normalize(cameraPosition - wp.xyz);
  vGraze = 1.0 / (abs(dot(vec3(nr.x, 0.0, nr.y), vd)) + 0.3);   // 帘幕侧面对镜头时更亮 → 折痕高光
  vS = s; vHn = hn;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const EDGE = `uniform float uPixH, uPixW;
float edgeF(){ float y = gl_FragCoord.y / uPixH, x = gl_FragCoord.x / uPixW; return smoothstep(0.0, 0.1, y) * smoothstep(0.0, 0.09, 1.0 - y) * smoothstep(0.0, 0.07, x) * smoothstep(0.0, 0.07, 1.0 - x); }   // 上下边缘渐隐（代替 CSS mask，后者在截图时很贵）
`;
const FRAG = NOISE + EDGE + `
uniform float uPh, uK, uAct, uRev, uRefl, uGain;
uniform vec3 uBase, uBaseL, uTop, uSurge;   // uSurge = (横向位置, 已过秒数, 强度)
varying float vS, vHn, vGraze;
void main(){
  float ss = vS * 15.0 + uK * 4.0, hn = vHn, ph = uPh, k = uK, act = uAct;
  float ac = min(act, 1.0);
  float tall = n1(ss * 0.9 - ph * 0.5 + k * 3.3);
  float ry = n1(ss * 7.0 + ph * 1.3 + k * 31.0) * 0.5 + n1(ss * 19.0 - ph * 2.1 + k * 13.0) * 0.32 + n1(ss * 47.0 + ph * 3.0) * 0.18;
  ry = mix(0.55, ry * ry * 3.6, 0.62 + 0.3 * ac);
  float pt = smoothstep(0.16, 0.6, n1(ss * 0.42 + ph * 0.33 + k * 41.0) + act * 0.4);
  float len = mix(8.5, 2.4, tall * (0.5 + 0.5 * ac));
  float prof = smoothstep(0.0, 0.012, hn) * (exp(-hn * len) + 1.1 * exp(-hn * 30.0)) + 0.5 * exp(-hn * 90.0);
  float up = smoothstep(0.12, 0.6, hn) * (0.15 + 0.85 * n1(ss * 0.6 + ph * 0.4 + k * 77.0)) * (0.38 + 0.55 * act);
  vec3 bs = mix(uBaseL, uBase, smoothstep(0.3, 0.7, vS + (n1(ss * 0.3 + k * 9.0) - 0.5) * 0.12));   // 横向：雾蓝 → 薄荷
  vec3 c = mix(bs * 2.2, uTop * 2.0, clamp(up * 1.6 + smoothstep(0.1, 0.7, hn) * 0.5, 0.0, 1.0));
  c += vec3(0.86, 1.0, 0.94) * exp(-hn * 26.0) * 0.4;            // 底边近白薄荷的亮线
  float sg = uSurge.z > 0.0 ? uSurge.z * exp(-pow((abs(vS - uSurge.x) - uSurge.y * 0.44) * 9.0, 2.0)) * exp(-uSurge.y * 0.9) : 0.0;
  float rev = 1.0 - smoothstep(uRev * 1.3 - 0.3, uRev * 1.3, vS);   // 从左往右展开
  float a = prof * ry * pt * min(vGraze, 2.2) * (1.0 - smoothstep(0.75, 1.0, hn)) * (1.0 + 1.6 * sg) * rev * uGain * smoothstep(0.0, 0.08, vS) * smoothstep(0.0, 0.08, 1.0 - vS);
  if (uRefl > 0.0) a *= uRefl * (0.45 + 0.55 * n1(gl_FragCoord.y * 0.45 + ph * 2.0));   // 倒影：压暗 + 横向水纹
  vec3 col = 1.0 - exp(-c * a * 0.9);
  col *= edgeF();
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)) * 0.6);
}`;

function ridgeH(x, R) {   // 脊噪声：(1-|2n-1|)^2 叠 6 层
  let y = 0, a = 1, fq = 0.018;
  for (let o = 0; o < 6; o++) { const v = R(x * fq + o * 17.3); y += a * Math.pow(1 - Math.abs(2 * v - 1), 2); a *= 0.5; fq *= 2.1; }
  return y;
}
function vnoise(seed) {   // JS 侧 1D 值噪声（种子表）
  const R = rng(seed), T = Float32Array.from({ length: 512 }, R);
  return x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return T[i & 511] * (1 - s) + T[(i + 1) & 511] * s; };
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const res = clamp(e.res ?? 0.75, 0.3, 1); r.setSize(Math.round(e.w * res), Math.round(e.h * res), false);
  const pixH = { value: Math.round(e.h * res) }, pixW = { value: Math.round(e.w * res) };   // 所有着色器共用：内部画布像素高度，用于边缘渐隐
  const col = Object.assign({ base: '#86c2b4', top: '#6f97c6', haze: '#7fbcc4' }, e.colors || {}); col.baseL ??= e.colors?.base ? col.base : '#8fb8e6';
  const seed = e.seed ?? 3, R = rng(seed);

  // 地平线辉光（CSS，几乎零成本）；位置在 update 首帧按相机算
  const haze = h('div'); Object.assign(haze.style, { position: 'absolute', left: '0', width: '100%', height: '520px', pointerEvents: 'none',
    background: `radial-gradient(60% 50% at 38% 50%, ${col.haze}66, transparent 70%)` });
  n.prepend(haze);

  // 星星：种子随机，静态 + 缓慢淡入
  const NS = e.stars ?? 260, sp = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) { const az = (R() - 0.5) * 1.6, el = 0.12 + R() * 0.75, d = 600; sp.set([Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const starM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uOp: { value: 0 }, uSize: { value: 2.6 * res }, uPixH: pixH, uPixW: pixW },
    vertexShader: `uniform float uSize; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize; }`,
    fragmentShader: EDGE + `uniform float uOp; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, d) * uOp * edgeF(); gl_FragColor = vec4(vec3(0.83, 0.92, 0.94) * a, a); }` });
  scene.add(new THREE.Points(sg, starM));

  // 帘带：每条一个 ShaderMaterial（uniform 各自独立），天空一份、倒影一份共用同一几何
  const geo = new THREE.PlaneGeometry(1, 1, 320, 1);
  const NC = Math.min(e.curtains ?? 3, 4);
  const layout = [   // 每条帘：纵深 z、底边高度 y0、斜率（右高左低）、高度、跨度、折叠幅度
    { z: -150, y0: 20, sl: 62, H: 185, span: 560, fold: 0.42 },
    { z: -190, y0: 44, sl: 52, H: 215, span: 640, fold: 0.45 },
    { z: -240, y0: 16, sl: 80, H: 235, span: 760, fold: 0.4 },
    { z: -280, y0: 64, sl: 44, H: 235, span: 820, fold: 0.45 }];
  const mk = (L, k, refl) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uPh: { value: 0 }, uK: { value: k }, uSpan: { value: L.span }, uH: { value: L.H }, uZ: { value: L.z }, uY0: { value: L.y0 }, uSlope: { value: L.sl }, uFold: { value: L.fold },
      uAct: { value: 0.4 }, uRev: { value: 0 }, uRefl: { value: refl }, uGain: { value: (e.gain ?? 1) * (0.5 - k * 0.06) }, uBase: { value: srgb(col.base) }, uBaseL: { value: srgb(col.baseL) }, uPixW: pixW, uTop: { value: srgb(col.top) }, uSurge: { value: new THREE.Vector3(0.5, 0, 0) }, uPixH: pixH } });
  const sky = new THREE.Group(), mir = new THREE.Group(); mir.scale.y = -1; scene.add(sky);
  if (e.reflect !== false) scene.add(mir);
  const curtains = [];
  for (let k = 0; k < NC; k++) {
    const L = layout[k], a = new THREE.Mesh(geo, mk(L, k, 0)), b = new THREE.Mesh(geo, mk(L, k, 0.2));
    a.frustumCulled = b.frustumCulled = false; sky.add(a); mir.add(b); curtains.push([a.material, b.material]);
  }

  // 山脊剪影：近黑色不透明，左高右低；倒影由镜像组自然遮挡
  if (e.ridge !== false) {
    const vn = vnoise(seed + 11), N = 260, pos = [];
    for (let i = 0; i < N; i++) {
      const x0 = -190 + 380 * i / (N - 1), x1 = -190 + 380 * (i + 1) / (N - 1);
      const env = x => 0.35 + 0.65 * Math.exp(-Math.pow((x + 40) / 70, 2));
      const y0 = 1 + 13 * env(x0) * ridgeH(x0, vn) / 1.6, y1 = 1 + 13 * env(x1) * ridgeH(x1, vn) / 1.6;
      pos.push(x0, -0.2, 0, x1, -0.2, 0, x1, y1, 0, x0, -0.2, 0, x1, y1, 0, x0, y0, 0);
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // 深雾蓝剪影（不是纯黑），四边跟着帘幕一起渐隐
    const rm = c => new THREE.ShaderMaterial({ transparent: true, uniforms: { uC: { value: srgb(c) }, uPixH: pixH, uPixW: pixW },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: EDGE + `uniform vec3 uC; void main(){ float e = edgeF(); gl_FragColor = vec4(uC * e, e); }` });
    const ridge = new THREE.Mesh(rg, rm('#0b1a28')); ridge.position.z = -120; scene.add(ridge);
    const rr = new THREE.Mesh(rg, rm('#07121c')); rr.position.z = -120; rr.scale.y = -0.8; scene.add(rr);
  }

  // 山脚一盏近白薄荷的小灯（被讲的那个点）+ 水面竖向倒影条，给画面一个人的尺度
  let lamp = null;
  if (e.lamp !== false) {
    lamp = h('div'); lamp.innerHTML = '<i></i><b></b>';
    Object.assign(lamp.style, { position: 'absolute', width: '0', height: '0' });
    Object.assign(lamp.firstChild.style, { position: 'absolute', left: '-30px', top: '-30px', width: '60px', height: '60px', borderRadius: '50%', background: 'radial-gradient(circle, #ffffff 0, #f2fbf7 10%, rgba(183,225,209,.5) 30%, rgba(169,216,222,.14) 52%, transparent 72%)' });
    Object.assign(lamp.lastChild.style, { position: 'absolute', left: '-2px', top: '10px', width: '4px', height: '90px', background: 'linear-gradient(rgba(212,234,208,.75), transparent)', filter: 'blur(1.5px)' });
    n.append(lamp);
  }
  // 标注：一根细线 + 一行中文（统一文字）
  let c = null;
  if (e.title) {
    const tx = h('div', 'tx-name', esc(e.title)); tx.style.position = 'absolute'; n.append(tx);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }); svg.append(ln);
    c = { tx, ln };
  }

  const cam = new THREE.PerspectiveCamera(e.fov || 64, e.w / e.h, 0.5, 2000);
  cam.position.set(0, 3, 0); cam.lookAt(0, 3 + Math.tan((e.pitch ?? 16) * Math.PI / 180) * 150, -150); cam.updateMatrixWorld();
  const hz = toScreen(new THREE.Vector3(0, 3, -1e5), cam, e.w, e.h)[1];
  haze.style.top = (hz - 260) + 'px';
  const lampP = toScreen(new THREE.Vector3(-46, 0.6, -120), cam, e.w, e.h);
  return { n, st: { noCenter: true, r, scene, cam, curtains, starM, haze, lamp, lampP, c } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, curtains, starM, haze, lamp, lampP, c } = st, W = e.w, H = e.h;
  const t = l / 30, sp = e.speed ?? 1;
  r.domElement.style.opacity = String(ease(l / 14));
  const enter = e.enter || [0, 18, 34], un = e.unroll ?? 40, act0 = e.act ?? 0.4;
  const act = act0 + 0.11 * Math.sin(t * 0.47) + 0.06 * Math.sin(t * 1.3 + 1.7);
  // 增亮波：取最近一次已触发的 surge
  let sx = 0.5, sa = 0, sz = 0;
  for (const [sf, x] of (e.surge || [])) if (l >= sf) { sx = x; sa = (l - sf) / 30; sz = 1; }
  curtains.forEach((pair, k) => {
    const rev = ease((l - (enter[k] ?? k * 16)) / un);
    for (const m of pair) { const U = m.uniforms; U.uPh.value = t * 0.5 * sp; U.uAct.value = act * (0.6 + 0.4 * rev); U.uRev.value = rev; U.uSurge.value.set(sx, sa, sz); }
  });
  starM.uniforms.uOp.value = 0.6 * ease(l / 30);
  haze.style.opacity = String(0.9 * ease((l - 6) / 30));
  r.render(scene, cam);
  if (lamp) {
    const q = clamp((l - 24) / 12);
    Object.assign(lamp.style, { left: lampP[0] + 'px', top: lampP[1] + 'px', opacity: String(q * (0.85 + 0.15 * Math.sin(t * 2.1))) });
  }
  if (c) {
    const f0 = e.chipF ?? 50, dr = ease((l - f0) / 10), q = ease((l - f0 - 5) / 10);
    const ax = lamp ? lampP[0] : W * 0.42, ay = lamp ? lampP[1] - 8 : H * 0.78;
    const at = e.chipAt ? [e.chipAt[0] * W, e.chipAt[1] * H] : [ax + 190, ay + 86], right = at[0] >= ax;
    for (const [k, v] of Object.entries({ x1: ax, y1: ay, x2: ax + (at[0] - ax) * dr, y2: ay + (at[1] - ay) * dr, opacity: dr > 0 ? 1 : 0 })) c.ln.setAttribute(k, String(v));
    Object.assign(c.tx.style, { display: q > 0 ? '' : 'none', left: (at[0] + (right ? 14 : -14)) + 'px', top: at[1] + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(q) });
  }
}
