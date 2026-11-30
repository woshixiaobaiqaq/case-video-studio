// modelRace：多模型对比（讲“同一个问题交给几个 AI 模型，比谁答得好”）。
// 动作参考 动效模板库 motion-b99bb97e（Model Council：一个问题分给多个模型并行作答，再对照、选出结论）的“共同输入 → 并行结果 → 对照”；代码、配色、文案全部自写。
// 和 prismSplit（一束光散成几路去向）、taskTree（任务树递归拆分）、speedCompare（两条轨道比快慢）区分：这里的主角是几张并排的“答案卡”，比的是答得好不好。
// 画面：斜一点的正面镜头，整组物体浮在空中，脚下一片柔和落影。
//   · 左边：一块石墨实体“问题板”（暗色渐变、亮边有明暗变化），板上宋体渐变写这个问题；右沿一颗发光出口
//   · 中间：从出口长出一根发光细管，分叉成 3 条（2–4 条均可）弧线，同时落到右边每张答案卡的左沿
//   · 右边：答案卡竖排，磨砂玻璃（自写折射：先把身后场景渲到图上，按法线偏移 + 圆盘模糊采样）、菲涅尔亮边；
//     卡上：模型名（宋体）、一行答案（宋体渐变）+ 一行补充（苹方细体）、右侧大号得分、底部一条评分槽
// 动作（相对帧，默认 7 秒 210 帧）：第 0 帧起问题板和几张空卡就在画面里 → 出口亮一下，细管同时长向每张卡 →
//   各卡并行“思考”（管里光脉冲流向卡、评分槽里一道光来回扫），各自用时不同，谁先想完谁先出答案：答案逐行升起、评分槽填到得分、分数跳到终值 →
//   pick：最优那张卡迎向镜头、最亮、背后柔光，它的细管全亮；其余卡、管、字暗一档并略后退。
// 每帧状态只由帧号决定（不累加、不读时钟），可正反 seek；无随机。
// 参数：x, y, w, h；question（问题，一句中文，过长自动折成两行）；
//   models（2–4 个，每个 { name, answer, score, img? }：name 模型泛称如“模型甲”，不写品牌；answer 字符串或 [结论, 补充]；score 0–100；
//          img 可选，images 里的键，卡左侧放一张方形缩略图吃素材）；
//   可选：best（最优的下标，默认得分最高的）、pick（选中的整片帧号，默认 f0+140）、
//         think（每个模型想多久，相对帧数组，默认按下标取 [62, 48, 80, 56]）。不写颜色字段。
// 搭素材：垫底（素材压暗虚化，元素居中）为主；整屏单独出现也成立。
import { THREE, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const PX = 300;                                   // 贴图里每个场景单位的像素
const CW = 6.7, CH = 2.1, CT = 0.16, CR = 0.2;    // 答案卡
const QW = 3.1, QH = 2.5, QT = 0.34, QR = 0.26;   // 问题板
const GAP = 0.26, VFOV = 24, PAD = 0.3;
const IMG = {};

export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'modelRace') for (const m of (e.models || [])) if (m && m.img && !IMG[m.img]) {
    const t = await L.loadAsync('assets/' + m.img + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; IMG[m.img] = t;
  }
}

function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 亮边：外圆角矩形挖掉内圆角矩形；颜色雾蓝 → 薄荷，透明度沿“左上亮、右下暗”渐隐（不是一圈匀色白框）
function rimGeo(w, hh, r, t) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 24), P = g.attributes.position, C = new Float32Array(P.count * 4);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = clamp(P.getX(i) / w + 0.5), v = clamp(P.getY(i) / hh + 0.5), c = a.clone().lerp(b, u);
    const al = clamp(0.12 + 0.95 * Math.pow(v, 1.6) * (1 - 0.55 * u) + 0.35 * Math.pow(1 - u, 3) * v);
    C[i * 4] = c.r; C[i * 4 + 1] = c.g; C[i * 4 + 2] = c.b; C[i * 4 + 3] = al;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 4)); return g;
}
// 圆角厚板（挤出 + 倒角），顶点色沿 x（略带 y）在两色间渐变
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.05, r * 0.6), g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w + 0.5 + P.getY(i) / hh * 0.15)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const phys = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.4, transparent: true, ...o });
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });

let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.62)'); g.addColorStop(0.42, 'rgba(150,181,216,.18)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};
let SWEEP = null;   // 评分槽里来回扫的一道光（横向渐隐）
const sweepTex = () => {
  if (SWEEP) return SWEEP;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 16; const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(169,205,239,0)'); g.addColorStop(0.7, 'rgba(183,225,209,.55)'); g.addColorStop(0.96, 'rgba(242,251,247,1)'); g.addColorStop(1, 'rgba(242,251,247,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 16); SWEEP = new THREE.CanvasTexture(cv); SWEEP.colorSpace = THREE.SRGBColorSpace; return SWEEP;
};
let SHADOW = null;
const shadowTex = () => {
  if (SHADOW) return SHADOW;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d');
  let g = c.createRadialGradient(256, 256, 0, 256, 256, 236); g.addColorStop(0, 'rgba(150,200,215,.16)'); g.addColorStop(0.5, 'rgba(134,194,180,.04)'); g.addColorStop(1, 'rgba(134,194,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  g = c.createRadialGradient(256, 256, 0, 256, 256, 170); g.addColorStop(0, 'rgba(2,6,10,.9)'); g.addColorStop(0.6, 'rgba(2,6,10,.42)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512); SHADOW = new THREE.CanvasTexture(cv); SHADOW.colorSpace = THREE.SRGBColorSpace; return SHADOW;
};

// 一行字 → 贴图平面；serif 无 color 时用 TEXT 渐变；返回 { mesh, w, h, pad }（场景单位），mesh 原点在字的中心
function textPlane(r, str, { size, serif = true, color, maxW = 99, track = 0 }) {
  const fs = size * PX, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const font = serif ? `400 ${fs}px ${TEXT.serif}` : `${TEXT.sansWeight} ${fs}px ${TEXT.sans}`;
  c.font = font; c.letterSpacing = `${fs * track}px`;
  const tw = c.measureText(String(str)).width, padX = fs * 0.18, Wp = Math.min(Math.ceil(maxW * PX), Math.ceil(tw + padX * 2)), Hp = Math.ceil(fs * 1.42);
  cv.width = Wp; cv.height = Hp; c.font = font; c.letterSpacing = `${fs * track}px`; c.textBaseline = 'alphabetic';
  if (serif && !color) { const g = c.createLinearGradient(padX, 0, Wp - padX, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); c.fillStyle = g; }
  else c.fillStyle = color || TEXT.note;
  c.fillText(String(str), padX, Hp * 0.75, Wp - padX * 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const w = Wp / PX, hh = Hp / PX;
  return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, hh), basic({ map: t, opacity: 0 })), w, h: hh, pad: padX / PX };
}
// 得分：宋体渐变大数字 + 苹方细体“分”，右对齐；数值变了才重画
function scoreCanvas(r) {
  const cv = document.createElement('canvas'); cv.width = Math.round(1.9 * PX); cv.height = Math.round(1.05 * PX);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cv.width / PX, cv.height / PX), basic({ map: t, opacity: 0 }));
  return { cv, t, mesh, w: cv.width / PX, h: cv.height / PX, v: null };
}
function drawScore(S, v) {
  if (S.v === v) return; S.v = v;
  const c = S.cv.getContext('2d'), W = S.cv.width, H = S.cv.height; c.clearRect(0, 0, W, H);
  const fu = 0.28 * PX, fn = 0.86 * PX, base = H * 0.8, padR = 0.06 * PX;
  c.font = `${TEXT.sansWeight} ${fu}px ${TEXT.sans}`; c.letterSpacing = `${fu * 0.1}px`; const uw = c.measureText('分').width;
  c.fillStyle = TEXT.unit; c.textBaseline = 'alphabetic'; c.fillText('分', W - padR - uw, base);
  c.font = `400 ${fn}px ${TEXT.serif}`; c.letterSpacing = `${-fn * 0.04}px`; const s = String(v), nw = c.measureText(s).width, x0 = W - padR - uw - 0.08 * PX - nw;
  const g = c.createLinearGradient(x0, 0, x0 + nw, H * 0.3); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]);
  c.fillStyle = g; c.fillText(s, x0, base);
  S.t.needsUpdate = true;
}

function drawTime(S, v) {
  if (S.v === v) return; S.v = v;
  const c = S.cv.getContext('2d'), W = S.cv.width, H = S.cv.height, fs = 0.24 * PX; c.clearRect(0, 0, W, H);
  c.font = `${TEXT.sansWeight} ${fs}px ${TEXT.sans}`; c.letterSpacing = `${fs * 0.08}px`; c.fillStyle = TEXT.note; c.textBaseline = 'alphabetic';
  c.fillText(`用时 ${v} 秒`, fs * 0.1, H * 0.7); S.t.needsUpdate = true;
}
// 磨砂玻璃：第一遍把身后的场景渲到图上，玻璃按法线偏移 + 圆盘模糊去采样；菲涅尔亮边 + 主光高光；颜色沿 x 雾蓝 → 薄荷。uLift 选中变亮，uDim 落选压暗
const GVS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec2 uSize; uniform vec3 lightV; uniform float uLift, uDim, uDone, uOp; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec4 tap(vec2 uv){ vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 16.0); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * 0.011 * vec2(res.y / res.x, 1.0)); }
  return acc / 16.0; }
void main(){
  vec3 n = normalize(vN), v = normalize(vV); vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - n.xy * 0.05);
  float ndv = max(dot(n, v), 0.0), fres = pow(1.0 - ndv, 2.4);
  float spec = pow(max(dot(n, normalize(lightV + v)), 0.0), 80.0);
  float gx = clamp(vP.x / uSize.x + 0.5, 0.0, 1.0), gy = clamp(vP.y / uSize.y + 0.5, 0.0, 1.0);
  vec3 tint = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), gx);
  vec3 deep = mix(vec3(0.07, 0.15, 0.24), vec3(0.065, 0.19, 0.17), gx);
  float k = (0.55 + 0.25 * uDone + 0.9 * uLift) * (1.0 - 0.6 * uDim);
  vec3 col = acc.rgb * tint * (0.5 - 0.25 * uDim) + tint * 0.035 * uLift + deep * (0.26 + 0.2 * gy) * k + tint * (0.02 + 0.06 * uLift) * gy + fres * tint * (0.45 + 0.6 * uLift) * (1.0 - 0.5 * uDim) + spec * vec3(0.9, 1.0, 1.0) * (1.0 - 0.6 * uDim) + tint * 0.08 * pow(gy, 5.0) * uLift;
  gl_FragColor = vec4(col, uOp * clamp(0.8 + fres + spec, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 发光细管：u = 0 在问题板出口、1 在答案卡。uDraw 长到哪；uP 光脉冲强度（流向卡）；uI 整体亮度
const TVS = 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const TFS = `uniform vec3 uC; uniform float uDraw, uI, uP, uPh, uGlow, uOp; varying vec2 vUv; varying vec3 vN;
void main(){
  float u = vUv.x; if (u > uDraw) discard;
  float sh = abs(vN.z);
  float head = exp(-pow((uDraw - u) / .05, 2.)) * (1. - step(.999, uDraw));
  float p = 0.; for (int k = 0; k < 3; k++){ float c = fract(uPh + float(k) / 3.); p += exp(-pow((u - c) / .045, 2.)) * smoothstep(0., .1, c) * smoothstep(1., .9, c); }
  float hot = head * 1.1 + p * uP;
  if (uGlow > .5){
    float a = (uI * .14 + hot * .5) * pow(sh, 1.6);
    gl_FragColor = vec4(mix(uC, vec3(1.), .35 * hot), clamp(a * uOp, 0., 1.));
  } else {
    vec3 c = uC * uI * (.5 + .5 * sh) + vec3(.92, 1., .97) * hot;
    gl_FragColor = vec4(c, uOp);
  }
  #include <colorspace_fragment>
}`;
function mkTube(parent, rad, glow, col) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { uC: { value: col.clone() }, uDraw: { value: 0 }, uI: { value: 1 }, uP: { value: 0 }, uPh: { value: 0 }, uGlow: { value: glow ? 1 : 0 }, uOp: { value: 1 } },
    vertexShader: TVS, fragmentShader: TFS, transparent: true, depthWrite: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.frustumCulled = false; m.renderOrder = glow ? 3 : 1; m.userData.rad = rad; parent.add(m); return m;
}
const LINE_C = ['#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'].map(c => new THREE.Color(c));
const lineCol = t => { t = clamp(t) * 3; const i = Math.min(2, Math.floor(t)); return LINE_C[i].clone().lerp(LINE_C[i + 1], t - i); };
// 问题折行：≤ 11 字一行，否则在中间附近（优先标点后）断成两行
function wrapQ(q) {
  q = String(q || ''); if (q.length <= 11) return [q];
  let cut = Math.ceil(q.length / 2); const m = q.slice(0, cut + 3).search(/[，,、？?：:][^，,、？?：:]*$/);
  if (m > q.length * 0.3 && m < q.length * 0.72) cut = m + 1;
  return [q.slice(0, cut), q.slice(cut)];
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 44% 50% at 58% 50%, rgba(150,200,215,.11), rgba(134,194,180,.04) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;

  const models = (Array.isArray(e.models) && e.models.length ? e.models : [{ name: '模型甲', answer: '—', score: 70 }]).slice(0, 4)
    .map(m => ({ name: String(m.name ?? ''), ans: (Array.isArray(m.answer) ? m.answer : [m.answer]).filter(s => s != null && s !== '').map(String).slice(0, 2), score: Math.round(clamp(+m.score || 0, 0, 100)), img: m.img, time: m.time != null && isFinite(+m.time) ? Math.round(+m.time) : null }));
  const N = models.length;
  let best = Number.isInteger(e.best) ? clamp(e.best, 0, N - 1) : models.reduce((b, m, i) => m.score > models[b].score ? i : b, 0);

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.4); key.position.set(-5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.0); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.9); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 整组：斜一点（右侧更靠近镜头，答案卡是主角） ----------
  const rig = new THREE.Group(); rig.rotation.set(0.0, -0.2, 0); scene.add(rig);
  const rowY = i => ((N - 1) / 2 - i) * (CH + GAP);
  const cardX = 2.35, qX = -5.75;

  // ---------- 问题板：石墨实体 + 有明暗变化的亮边 + 宋体渐变的问题 + 右沿出口 ----------
  const qg = new THREE.Group(); qg.position.set(qX, 0, 0); qg.rotation.y = 0.12; rig.add(qg);
  const qBodyM = phys({ roughness: 0.42, metalness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.3, envMapIntensity: 0.5 });
  qg.add(new THREE.Mesh(slabGeo(QW, QH, QT, QR, 0x1a2c42, 0x183a37), qBodyM));
  const qRim = new THREE.Mesh(rimGeo(QW - 0.02, QH - 0.02, QR - 0.01, 0.02), basic({ vertexColors: true, opacity: 0 })); qRim.position.z = QT / 2 + 0.003; qg.add(qRim);
  const qLines = wrapQ(e.question).map(s => textPlane(r, s, { size: 0.36, maxW: QW - 0.3 }));
  const qLH = 0.56, qTop = (qLines.length - 1) * qLH / 2;
  qLines.forEach((L, i) => { L.mesh.position.set(-QW / 2 + 0.3 - L.pad + L.w / 2, qTop - i * qLH, QT / 2 + 0.012); L.mesh.renderOrder = 5; L.y0 = L.mesh.position.y; qg.add(L.mesh); });
  const portM = new THREE.MeshPhysicalMaterial({ color: 0x93c4ee, roughness: 0.3, metalness: 0.05, clearcoat: 1, emissive: 0x7fbcc4, emissiveIntensity: 0.3, transparent: true });
  const port = new THREE.Mesh(new THREE.SphereGeometry(0.15, 40, 20), portM); port.position.set(QW / 2 + 0.02, 0, 0); qg.add(port);
  const portGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); portGlow.position.set(QW / 2 + 0.02, 0, -0.05); qg.add(portGlow);

  // ---------- 答案卡 ----------
  const cards = models.map((m, i) => {
    const g = new THREE.Group(); g.position.set(cardX, rowY(i), 0); rig.add(g);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.9, CH * 3.4), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); glow.position.z = -0.45; g.add(glow);
    const gm = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
      uniforms: { tScene: { value: null }, res: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(CW, CH) }, lightV: { value: new THREE.Vector3(0, 0, 1) }, uLift: { value: 0 }, uDim: { value: 0 }, uDone: { value: 0 }, uOp: { value: 0 } } });
    const glass = new THREE.Mesh(slabGeo(CW, CH, CT, CR, 0xffffff, 0xffffff), gm); g.add(glass);
    const rimM = basic({ vertexColors: true, opacity: 0 });
    const rimMesh = new THREE.Mesh(rimGeo(CW - 0.01, CH - 0.01, CR - 0.005, 0.016), rimM); rimMesh.position.z = CT / 2 + 0.004; g.add(rimMesh);
    const z = CT / 2 + 0.012;
    // 可选缩略图（吃素材）
    let thumb = null, tx0 = -CW / 2 + PAD + 0.04;
    if (m.img && IMG[m.img]) {
      const S = CH - PAD * 2, tex = IMG[m.img], ia = (tex.image.width || 1) / (tex.image.height || 1);
      const t2 = tex.clone(); t2.needsUpdate = true; if (ia > 1) { t2.repeat.set(1 / ia, 1); t2.offset.set((1 - 1 / ia) / 2, 0); } else { t2.repeat.set(1, ia); t2.offset.set(0, (1 - ia) / 2); }
      const sh = new THREE.ShapeGeometry(rrect(S, S, 0.12), 12); { const uv = sh.attributes.uv, P = sh.attributes.position; for (let k = 0; k < uv.count; k++) uv.setXY(k, P.getX(k) / S + 0.5, P.getY(k) / S + 0.5); }
      thumb = new THREE.Mesh(sh, basic({ map: t2, opacity: 0 })); thumb.position.set(-CW / 2 + PAD + S / 2, 0, z); thumb.renderOrder = 5; g.add(thumb);
      tx0 = -CW / 2 + PAD + S + 0.3;
    }
    const left = (L, y) => { L.mesh.position.set(tx0 - L.pad + L.w / 2, y, z); L.mesh.renderOrder = 6; L.y0 = y; g.add(L.mesh); return L; };
    const sc = scoreCanvas(r), scoreW = 1.9;
    const txtMax = CW / 2 - PAD - scoreW - tx0 + 0.25;
    const name = left(textPlane(r, m.name, { size: 0.3, maxW: txtMax }), CH / 2 - PAD - 0.17);
    const a0 = m.ans[0] ? left(textPlane(r, m.ans[0], { size: 0.42, maxW: txtMax }), CH / 2 - PAD - 0.73) : null;
    const a1 = m.ans[1] ? left(textPlane(r, m.ans[1], { size: 0.24, serif: false, color: 'rgba(214,222,226,.92)', maxW: txtMax, track: 0.06 }), CH / 2 - PAD - 1.2) : null;
    // 用时：模型名右侧一行小字，思考时往上跳，想完定住
    const tm = { cv: document.createElement('canvas'), v: null }; tm.cv.width = Math.round(2.4 * PX); tm.cv.height = Math.round(0.42 * PX);
    tm.t = new THREE.CanvasTexture(tm.cv); tm.t.colorSpace = THREE.SRGBColorSpace; tm.t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
    tm.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.42), basic({ map: tm.t, opacity: 0 })); tm.mesh.position.set(tx0 - name.pad + name.w + 0.12 + 1.2, name.y0 - 0.01, z); tm.mesh.renderOrder = 6; g.add(tm.mesh);
    // 思考中：答案位置三颗光点依次呼吸
    const dots = [0, 1, 2].map(k => {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), basic({ color: new THREE.Color(0xa9cdef).lerp(new THREE.Color(0xd4ead0), k / 2), opacity: 0 })); d.position.set(tx0 + 0.12 + k * 0.3, CH / 2 - PAD - 0.73, z); d.renderOrder = 6; g.add(d);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); gl.position.copy(d.position); gl.position.z -= 0.002; gl.renderOrder = 6; g.add(gl);
      return { d, gl };
    });
    sc.mesh.position.set(CW / 2 - PAD + 0.06 - sc.w / 2, 0.16, z); sc.mesh.renderOrder = 6; g.add(sc.mesh);
    // 评分槽：暗凹槽 + 渐变填充（左端锚定）+ 思考时一道扫光
    const bw = CW / 2 - PAD - tx0, by = -CH / 2 + PAD + 0.02, bh = 0.075;
    const groove = new THREE.Mesh(slabGeo(bw, bh + 0.04, 0.02, (bh + 0.04) / 2, 0x0a1219, 0x0a1614), phys({ roughness: 0.6, metalness: 0.2, clearcoat: 0.2, opacity: 0 })); groove.position.set(tx0 + bw / 2, by, z - 0.004); g.add(groove);
    const fg = new THREE.PlaneGeometry(1, bh); fg.translate(0.5, 0, 0);
    { const P = fg.attributes.position, C = new Float32Array(P.count * 3); for (let k = 0; k < P.count; k++) { const c = lineCol(P.getX(k)); C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; } fg.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
    const fill = new THREE.Mesh(fg, basic({ vertexColors: true, opacity: 0 })); fill.position.set(tx0, by, z + 0.008); fill.renderOrder = 6; g.add(fill);
    const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); tip.position.set(tx0, by, z + 0.01); tip.renderOrder = 7; g.add(tip);
    const sweep = new THREE.Mesh(new THREE.PlaneGeometry(1.4, bh), basic({ map: sweepTex(), opacity: 0, blending: THREE.AdditiveBlending })); sweep.position.set(tx0, by, z + 0.009); sweep.renderOrder = 7; g.add(sweep);
    // 细管
    const tube = mkTube(rig, 0.028, false, lineCol(i / Math.max(1, N - 1))), tglow = mkTube(rig, 0.12, true, lineCol(i / Math.max(1, N - 1)));
    return { i, m, g, glow, tm, dots, glass, gm, rimM, thumb, name, a0, a1, sc, groove, fill, tip, sweep, tube, tglow, bw, tx0, by, y0: rowY(i) };
  });
  // 整组落影（在最下面一张卡的下方）
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.2), basic({ map: shadowTex(), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -2;
  shadow.position.set(-0.6, rowY(N - 1) - CH / 2 - 0.9, -0.2); rig.add(shadow);

  // ---------- 镜头：按整组包围盒取景 ----------
  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 300), tn = Math.tan(VFOV / 2 * Math.PI / 180);
  rig.updateMatrixWorld(true);
  const pts = []; for (const x of [qX - QW / 2, cardX + CW / 2]) for (const y of [rowY(0) + CH / 2, rowY(N - 1) - CH / 2]) pts.push(new THREE.Vector3(x, y, 0).applyMatrix4(rig.matrixWorld));
  const ctr = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  let dist = 30;
  for (let it = 0; it < 6; it++) {
    cam.position.set(ctr.x, ctr.y + dist * 0.1, ctr.z + dist); cam.lookAt(ctr); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1; for (const p of pts) { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const k = Math.max((x1 - x0) / 2 / 0.9, (y1 - y0) / 2 / 0.83); dist *= k;
  }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, ctr, dist, rig, qg, qBodyM, qRim, qLines, port, portM, portGlow, cards, shadow, best, N, cardX, qX, key, rt,
    v: new THREE.Vector3(), bs: new THREE.Vector2() } };
}

const DEF_THINK = [62, 48, 80, 56];
export function update(e, st, f, l) {
  const { r, scene, cam, ctr, dist, rig, qg, qBodyM, qRim, qLines, port, portM, portGlow, cards, shadow, best, N, cardX, qX, key, rt, v, bs } = st;
  const f0 = e.f0 ?? 0, pick = (e.pick ?? f0 + 140) - f0;
  const send = 10, grow0 = 14, grow1 = 32;                       // 出口亮 → 细管同时长向每张卡
  const think = cards.map(c => grow1 + Math.max(12, (Array.isArray(e.think) && e.think[c.i] != null) ? +e.think[c.i] : DEF_THINK[c.i % 4]));
  r.domElement.style.opacity = String(ease(l / 6));

  // ---------- 问题板 ----------
  const qa = ease(l / 16);
  qg.position.set(qX - 0.5 * (1 - qa), 0.03 * Math.sin(l / 40), 0);
  qg.scale.setScalar(0.94 + 0.06 * back(clamp(l / 18)));
  const pk = ease((l - pick) / 22);                                // 选中进度
  qBodyM.opacity = qa; qBodyM.color.setScalar(1 - 0.35 * pk);
  qRim.material.opacity = 0.75 * ease((l - 3) / 12) * (1 - 0.45 * pk);
  qLines.forEach((L, i) => { const q = ease((l - 2 - i * 4) / 12); L.mesh.material.opacity = q * (1 - 0.45 * pk); L.mesh.position.y = L.y0 - 0.1 * (1 - q); });
  const flash = Math.exp(-Math.pow((l - send) / 6, 2));
  portM.opacity = qa; portM.emissiveIntensity = 0.3 + 1.6 * flash + 0.25 * clamp((l - grow0) / 10) * (1 - 0.5 * pk);
  port.scale.setScalar(1 + 0.3 * flash);
  portGlow.material.opacity = qa * (0.25 + 0.7 * flash) * (1 - 0.4 * pk);

  // ---------- 答案卡 ----------
  rig.updateMatrixWorld(true);
  const S0 = new THREE.Vector3(qX + QW / 2 + 0.1, 0, 0);
  for (const c of cards) {
    const i = c.i, isB = i === best, done = think[i];
    const ca = ease((l - 2 * i) / 16);                                         // 入场（第 0 帧起就在画面里）
    const lift = isB ? pk : 0, dim = isB ? 0 : pk;
    c.g.position.set(cardX + 0.6 * (1 - ca) - 0.25 * lift, c.y0 + 0.03 * Math.sin(l / 38 + i) + Math.sign(best - i) * 0.3 * dim, 1.0 * lift - 0.6 * dim);
    c.g.scale.setScalar(0.96 + 0.04 * ca + 0.05 * lift);
    const dn = ease((l - done) / 12), dflash = Math.exp(-Math.max(0, l - done) / 10) * (l >= done ? 1 : 0);
    c.gm.uniforms.uOp.value = ca; c.gm.uniforms.uDone.value = dn; c.gm.uniforms.uLift.value = lift; c.gm.uniforms.uDim.value = dim;
    c.rimM.opacity = ca * (0.42 + 0.2 * dn + 0.5 * dflash + 0.4 * lift) * (1 - 0.55 * dim);
    c.glow.material.opacity = 1.2 * lift + 0.2 * dflash;
    const running = clamp((l - grow1 + 4) / 6) * (1 - clamp((l - done) / 4));
    // 文字
    const tk = 1 - 0.55 * dim, gray = 1 - 0.25 * dim;
    c.name.mesh.material.opacity = ease((l - 4 - 2 * i) / 12) * (0.62 + 0.38 * Math.max(dn, lift)) * tk;
    for (const [L, d] of [[c.a0, 0], [c.a1, 6]]) if (L) { const q = ease((l - done - 2 - d) / 12); L.mesh.material.opacity = q * tk; L.mesh.material.color.setScalar(gray); L.mesh.position.y = L.y0 - 0.14 * (1 - q); }
    const sq = ease((l - done - 4) / 16);
    drawScore(c.sc, Math.round(c.m.score * sq));
    c.sc.mesh.material.opacity = ease((l - done) / 8) * tk; c.sc.mesh.material.color.setScalar(gray);
    if (c.thumb) c.thumb.material.opacity = ease((l - done) / 12) * (1 - 0.5 * dim);
    // 用时 + 思考光点
    const T = c.m.time != null ? c.m.time : Math.round((done - grow1) / 30 * 12), prog = clamp((l - grow1) / (done - grow1));
    drawTime(c.tm, Math.round(T * prog));
    c.tm.mesh.material.opacity = ease((l - grow1) / 8) * (0.75 + 0.25 * dn) * tk; c.tm.mesh.material.color.setScalar(gray);
    c.dots.forEach((D, k) => { const ph = (l - grow1 - k * 6) / 30 * Math.PI * 2, b = (l - grow1 - k * 6) >= 0 ? 0.5 - 0.5 * Math.cos(ph) : 0;
      D.d.material.opacity = running * (0.35 + 0.65 * b); D.d.scale.setScalar(0.8 + 0.35 * b); D.gl.material.opacity = running * 0.7 * b; });
    // 评分槽
    c.groove.material.opacity = ca;
    const fw = c.bw * (c.m.score / 100) * sq;
    c.fill.scale.x = Math.max(0.0001, fw); c.fill.material.opacity = (sq > 0 ? 0.95 : 0) * (1 - 0.45 * dim);
    c.tip.position.x = c.tx0 + fw; c.tip.material.opacity = sq > 0 ? (0.35 + 0.65 * lift) * (1 - 0.7 * dim) : 0;
    const ph = ((l - grow1) / (34 + 7 * i) + 0.31 * i) % 1, sx = c.tx0 + 0.7 + (c.bw - 1.4) * (0.5 - 0.5 * Math.cos(Math.PI * 2 * ph));
    c.sweep.position.x = sx; c.sweep.scale.x = Math.sin(Math.PI * 2 * ph) >= 0 ? 1 : -1; c.sweep.material.opacity = 0.85 * running;
    // 细管：出口 → 这张卡左沿（跟着卡走）
    const E = new THREE.Vector3(c.g.position.x - CW / 2 * c.g.scale.x + 0.05, c.g.position.y, c.g.position.z);
    const curve = new THREE.CubicBezierCurve3(S0, new THREE.Vector3(S0.x + 1.6, 0, 0), new THREE.Vector3(E.x - 1.5, E.y, E.z), E);
    for (const t of [c.tube, c.tglow]) {
      t.geometry.dispose(); t.geometry = new THREE.TubeGeometry(curve, 64, t.userData.rad, 10, false);
      const U = t.material.uniforms, draw = ease((l - grow0) / (grow1 - grow0));
      U.uDraw.value = l < grow0 ? 0 : draw * 1.001; t.visible = l >= grow0;
      U.uI.value = (0.75 + 0.25 * dn + 0.9 * lift) * (1 - 0.72 * dim);
      U.uP.value = running * 1.0 + 1.1 * lift;
      U.uPh.value = Math.max(0, l - grow1) / 34 + i * 0.17;
      U.uOp.value = 1 - 0.3 * dim;
    }
  }
  shadow.material.opacity = 0.85 * ease(l / 14);

  // ---------- 镜头：轻微推近 + 平移 ----------
  const kz = 1 - 0.05 * ease(l / 210);
  cam.position.set(ctr.x + 0.25 * Math.sin(l / 70), ctr.y + dist * kz * 0.1, ctr.z + dist * kz); cam.lookAt(ctr); cam.updateMatrixWorld();

  // ---------- 渲染：第一遍不带玻璃和卡上内容，渲到图上；第二遍正式画面 ----------
  r.getDrawingBufferSize(bs);
  if (rt.width !== bs.x || rt.height !== bs.y) rt.setSize(bs.x, bs.y);
  v.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse);
  for (const c of cards) { c.gm.uniforms.res.value.copy(bs); c.gm.uniforms.tScene.value = rt.texture; c.gm.uniforms.lightV.value.copy(v); }
  const hide = cards.flatMap(c => c.g.children), vis = hide.map(o => o.visible);
  hide.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  hide.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
