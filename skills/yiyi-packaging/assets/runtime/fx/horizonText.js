// horizonText：地平线微粒换字（开场金句、章节转折、一句话重大发布）。
// 动作参考 动效模板库 模板 motion-a1c471ae（弧形地平线 + 中心光 + 上升微粒，文案在同一落点替换）；代码自写，不用其配色、字形和英文。
// 画面：低机位看一颗巨大的星球，弧形地平线压在画面下部三分之一，地平线中间背后透出一团柔光（雾蓝 → 近白薄荷），
//   亮边从正中向两侧渐暗（不是匀色白线），星球表面是带细纹理的石墨暗面，接一层很淡的前向散射光。
//   地平线上铺着一层发微光的细尘；轮到哪一句，那一句的细尘就从地面升起、边飞边收拢，聚成一行宋体渐变中文；
//   字落定时地平线的光“吸一口气”亮一下（focus 那一句亮得最多、字大一档），微粒褪成字边的一圈细闪，实字浮出。
//   换句时实字先化开，微粒从左到右被一阵上升气流带走、散成余烬；下一句的细尘已经在地面升起（句间有呼吸，不硬切）。
//   全程有零星的小微粒从地平线中心往上飘，背景一直在动；最后一句不散，留到元素结束。
// 参数：x, y, w, h；lines（1–3 句中文，每句建议 4–10 个字，一行放下）；
//   focus（可选，第几句是重点，0 起，默认最后一句：字大一档、落定时地平线光最亮）；
//   gap（可选，每句占的帧数，默认按时长自动 = (时长 − 24) / 句数）；rise（可选，升起聚字用的帧数，默认 26）；
//   size（可选，字号 px，默认按框宽和最长一句自动，最大 120）；textY（可选，字的中线在框内的高度比例，默认 0.40）；
//   horizon（可选，地平线顶点在框内的高度比例，默认 0.70）；sky（可选，天空底色不透明度 0–1，默认 0.78；叠在压暗素材上可调低）；seed。
// 帧号：全部相对 f0；建议时长 150–240 帧（3 句约 240 帧，2 句约 170 帧）。全部状态只由帧号决定，可正反 seek。
import { THREE, clamp, h, stage, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
const FONT = (px) => `400 ${px}px ${TEXT.serif}`;
const FOV = 35, ZT = 12;            // 文字所在平面离镜头的距离

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'horizonText') await document.fonts.load(FONT(120), (e.lines || []).join('')).catch(() => {});
}

// ── 天空 + 大气 + 地平线背后的光：一个全屏四边形，按每个像素的视线解析计算（视线离星球表面的高度 → 大气辉光）
const SKY_VS = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, .9999, 1.); }`;
const SKY_FS = `
uniform vec3 uC; uniform float uR, uTan, uAsp, uGlow, uSky, uSpread; uniform vec3 uSun;
uniform vec3 cA, cB, cW, cDeep;
varying vec2 vP;
void main(){
  vec3 d = normalize(vec3(vP.x * uTan * uAsp, vP.y * uTan, -1.));
  float tc = dot(uC, d); vec3 q = d * tc - uC; float b = length(q);
  if (b < uR && tc > 0.) discard;                         // 视线打在星球上：交给星球自己画
  float hgt = max(b - uR, 0.) / uR;                       // 视线最近点离星球表面的高度（以半径为单位）
  float side = clamp(atan(d.x, -d.z) / uSpread, -3., 3.); // 视线偏离光源的横向程度
  float m = exp(-side * side * 1.6);                        // 正中最亮、两侧衰减
  vec3 tint = mix(cA, cB, smoothstep(-1.2, 1.2, side));     // 左雾蓝 → 右薄荷
  float atm = exp(-hgt / .004) * (.03 + .9 * m) + exp(-hgt / .03) * .18 * (.08 + m);
  float ang = acos(clamp(dot(d, uSun), -1., 1.));
  float core = exp(-ang * ang / .00012) * 1.2 + exp(-ang * ang / .004) * .30 + exp(-ang * ang / .05) * .13;
  vec3 glow = tint * atm * uGlow + mix(tint, cW, .7) * core * uGlow;
  float a = clamp(uSky * (1. - .35 * smoothstep(-.1, .6, vP.y)) + dot(glow, vec3(.33)), 0., 1.);
  vec3 col = cDeep * uSky + glow;
  gl_FragColor = vec4(col / max(a, 1e-3), a);
}`;
// ── 星球：石墨暗面 + 细纹理 + 亮边（菲涅尔，正中亮、两侧渐暗）+ 一层前向散射
const PL_VS = `varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const PL_FS = `
uniform vec3 uSun; uniform float uGlow, uSpread; uniform vec3 cA, cB, cW, cBase, cHi;
varying vec3 vW, vN;
float hs(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  vec3 N = normalize(vN), V = normalize(-vW);
  float ndv = clamp(dot(N, V), 0., 1.), fr = 1. - ndv;
  float side = clamp(atan(vW.x, -vW.z) / uSpread, -3., 3.), m = exp(-side * side * 1.6);
  vec3 tint = mix(cA, cB, smoothstep(-1.2, 1.2, side));
  float tex = vn(N * vec3(14., 40., 14.)) * .5 + vn(N * 37.) * .3 + vn(N * 95.) * .2;              // 地表细纹（大陆 / 云带般的明暗）
  float lim = exp(-ndv / .010), near = exp(-ndv / .06), wide = exp(-ndv / .22);
  vec3 col = cBase * (.45 + .8 * tex) * (.55 + .45 * wide) + cHi * wide * (.10 + .45 * m) * (.6 + .6 * tex);   // 地表：石墨暗面，靠近地平线带一点雾蓝
  float rim = lim * (.035 + 1.35 * m) + near * .16 * m;                               // 亮边：贴着地平线一线，正中亮、两侧渐暗
  col += mix(tint, cW, .5 * m) * rim * uGlow;
  float spill = exp(-ndv / .09) * m;                                                   // 背后光漫过地表：云带般的纹理被照亮
  col += tint * spill * (.05 + .55 * pow(tex, 2.5)) * uGlow;
  gl_FragColor = vec4(col, 1.);
}`;
// ── 微粒：每句一层，S（地面位置）→ T（字形位置），只读一个 uniform uL（这一句的相对帧）
const PT_VS = `
attribute vec3 aS, aT; attribute vec4 aR;
uniform float uL, uRise, uDisp, uPx, uSize, uHoldA, uW;
uniform vec3 cA, cB, cW;
varying vec3 vCol; varying float vA;
float io(float p){ p = clamp(p, 0., 1.); return p < .5 ? 4. * p * p * p : 1. - pow(-2. * p + 2., 3.) / 2.; }
void main(){
  float dl = aR.x * uRise * .5, u = clamp((uL - dl) / (uRise * .6), 0., 1.);
  float ex = io(u), ey = 1. - pow(1. - u, 2.4);
  vec3 p = vec3(mix(aS.x, aT.x, ex), mix(aS.y, aT.y, ey), mix(aS.z, aT.z, ex));
  float sw = sin(3.14159 * u), ph = aR.y * 6.2832;
  p.x += sin(uL * .13 + ph) * .55 * sw; p.z += cos(uL * .11 + ph) * .9 * sw; p.y += sin(uL * .09 + ph * 1.7) * .25 * sw;
  float xn = clamp(aT.x / uW * .5 + .5, 0., 1.);
  // 地面上等着的细尘：淡、闪
  float wait = 1. - step(.0001, u);
  float tw = .5 + .5 * sin(uL * .21 + ph * 3.);
  float a = mix(.95, (.05 + .16 * tw) * exp(-xn * 0. ), wait);
  // 落定后褪成字边细闪
  float formed = smoothstep(.86, 1., u);
  a = mix(a, uHoldA * (.55 + .45 * tw), smoothstep(uRise - 2., uRise + 12., uL) * formed);
  p += (aT - p) * 0. + vec3(sin(uL * .07 + ph), cos(uL * .06 + ph), 0.) * .012 * formed;
  // 散开：从左到右被上升气流带走
  float v = clamp((uL - uDisp - xn * 9. - aR.x * 4.) / 26., 0., 1.);
  float gone = step(.0001, v);
  float sp = .5 + 1.1 * fract(aR.w * 7.31);
  p += vec3((aR.w - .5) * 3.4 * v * sp + sin(aT.x * 1.7 + aT.y * 2.3 + ph) * 1.2 * v, pow(v, 1.3) * 4.4 * sp + v * .6, (aR.y - .5) * 3.2 * v);
  a = mix(a, .95 * pow(1. - v, 1.2 + aR.x * 1.6), gone);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (.55 + .9 * aR.z) * (1. + v * .9) * uPx / -mv.z;
  vec3 base = mix(cA, cB, xn);
  vCol = mix(base, cW, .55 * formed * (1. - v) + .25 * wait) * (1.15 - .15 * wait);
  vA = a;
}`;
const PT_FS = `varying vec3 vCol; varying float vA;
void main(){ vec2 c = gl_PointCoord - .5; float r = length(c); if (r > .5) discard; float k = smoothstep(.5, .0, r); gl_FragColor = vec4(vCol, vA * k * k); }`;
// ── 背景小微粒：从地平线中心往上稀疏飘（循环，只看帧号）
const AM_VS = `
attribute vec3 aS; attribute vec4 aR; uniform float uL, uPx; uniform vec3 cA, cB; varying vec3 vCol; varying float vA;
void main(){
  float ph = fract(aR.x + uL * (.0028 + .0035 * aR.y));
  vec3 p = aS + vec3(sin(ph * 5. + aR.w * 6.28) * .4 + (aR.w - .5) * ph * 7., ph * (4. + 9. * aR.z), ph * 5. * (aR.y - .2));
  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.6 + 2.2 * aR.z) * uPx / -mv.z;
  vCol = mix(cA, cB, aR.w); vA = sin(3.14159 * ph) * (.18 + .4 * aR.y) * (1. - ph * .75);
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const W = e.w, H = e.h, R0 = rng(e.seed ?? 11);
  const { r, scene } = stage(n, W, H);
  r.toneMapping = THREE.NoToneMapping;
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 500);
  const tanH = Math.tan(FOV / 2 * Math.PI / 180), ppu = H / (2 * ZT * tanH);
  const C = { cA: { value: hex3('#a9cdef') }, cB: { value: hex3('#b7e1d1') }, cW: { value: hex3('#f2fbf7') } };

  // 1) 星球：半径 RP、球心距 DP，解出俯仰角 θ 让地平线顶点落在 horizon 高度
  const RP = 40, DP = 49, k = RP / DP, s = Math.sqrt(1 - k * k);
  const hy = e.horizon ?? 0.70;
  const geo = th => { const co = new THREE.Vector3(0, Math.sin(th), Math.cos(th)), u = new THREE.Vector3(0, Math.cos(th), -Math.sin(th));
    const Cc = co.clone().multiplyScalar(-DP); const top = Cc.clone().add(co.clone().multiplyScalar(k * RP).add(u.clone().multiplyScalar(s * RP))); return { co, u, Cc, top }; };
  let lo = 0, hi = 1.5;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, g = geo(m); const sy = 0.5 - (g.top.y / -g.top.z) / tanH / 2; if (sy < hy) lo = m; else hi = m; }
  const G = geo((lo + hi) / 2), Cc = G.Cc;
  const sun = G.top.clone().add(new THREE.Vector3(0, -0.02, 0)).normalize();   // 光源方向：就在地平线顶点稍下（被星球挡住一半）
  const spread = 0.42;

  const skyU = { uC: { value: Cc }, uR: { value: RP }, uTan: { value: tanH }, uAsp: { value: W / H }, uGlow: { value: 1 }, uSky: { value: e.sky ?? 0.78 },
    uSpread: { value: spread }, uSun: { value: sun }, cDeep: { value: hex3('#070d15') }, ...C };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, transparent: true, depthWrite: false, depthTest: false }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const plU = { uSun: { value: sun }, uGlow: { value: 1 }, uSpread: { value: spread }, cBase: { value: hex3('#0b141f') }, cHi: { value: hex3('#1c3a5c') }, ...C };
  const planet = new THREE.Mesh(new THREE.SphereGeometry(RP, 160, 120), new THREE.ShaderMaterial({ uniforms: plU, vertexShader: PL_VS, fragmentShader: PL_FS }));
  planet.position.copy(Cc); planet.renderOrder = -5; scene.add(planet);

  // 地面上的点：法线 N 与“朝镜头方向”的夹角略大于地平线（在可见面上），按横向角 β 展开
  const ground = (beta, dlt, lift) => { const c = k + dlt, sn = Math.sqrt(1 - c * c);
    const N = G.co.clone().multiplyScalar(c).add(G.u.clone().multiplyScalar(sn * Math.cos(beta))).add(new THREE.Vector3(sn * Math.sin(beta), 0, 0)).normalize();
    return Cc.clone().add(N.multiplyScalar(RP + lift)); };
  const bScale = 1 / (RP * s);   // 地平线上横向 1 单位 ≈ 这么多弧度

  // 2) 文字：每句一张画好的宋体渐变字（实字）+ 从同一张字形里取样的微粒目标
  const lines = (e.lines || []).slice(0, 3).map(String), nL = Math.max(1, lines.length);
  const focus = e.focus ?? nL - 1, ty = (e.textY ?? 0.40) * H;
  const longest = Math.max(...lines.map(t => [...t].length), 1);
  const baseSize = e.size ?? Math.min(120, Math.floor(W * 0.70 / longest));
  const dpr = window.devicePixelRatio || 1;
  const layers = lines.map((t, i) => {
    const fs = Math.round(baseSize * (i === focus ? 1.12 : 1));
    // 取样（1x，白字透明底）
    const mc = document.createElement('canvas'); mc.width = W; mc.height = H; const mx = mc.getContext('2d', { willReadFrequently: true });
    mx.font = FONT(fs); mx.textAlign = 'center'; mx.textBaseline = 'middle'; mx.fillStyle = '#fff';
    const tw = mx.measureText(t).width; mx.fillText(t, W / 2, ty);
    const data = mx.getImageData(0, 0, W, H).data, pts = [];
    const x0 = Math.max(0, Math.floor(W / 2 - tw / 2 - 10)), x1 = Math.min(W, Math.ceil(W / 2 + tw / 2 + 10));
    const y0 = Math.max(0, Math.floor(ty - fs)), y1 = Math.min(H, Math.ceil(ty + fs));
    const R = rng((e.seed ?? 11) * 31 + i);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const jx = x + R() * 2, jy = y + R() * 2, ix = jx | 0, iy = jy | 0;
      if (data[(iy * W + ix) * 4 + 3] > 110) pts.push([jx, jy]);
    }
    const cap = i === focus ? 14000 : 11000;
    while (pts.length > cap) pts.splice((R() * pts.length) | 0, 1);
    const N = pts.length, aS = new Float32Array(N * 3), aT = new Float32Array(N * 3), aR = new Float32Array(N * 4);
    const halfW = W / 2 / ppu;
    pts.forEach(([px, py], j) => {
      const X = (px - W / 2) / ppu, Y = (H / 2 - py) / ppu, Z = -ZT + (R() - 0.5) * 0.12;
      aT.set([X, Y, Z], j * 3);
      const beta = clamp((X * 1.4 + (R() + R() + R() - 1.5) * 3.2) * bScale, -0.5, 0.5);
      const gp = ground(beta, 0.0006 + Math.pow(R(), 2) * 0.012, 0.03 + R() * 0.12);
      aS.set([gp.x, gp.y, gp.z], j * 3);
      aR.set([R(), R(), R(), R()], j * 4);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(aT, 3)); g.setAttribute('aT', new THREE.BufferAttribute(aT, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 3)); g.setAttribute('aR', new THREE.BufferAttribute(aR, 4));
    const U = { uL: { value: -1 }, uRise: { value: 26 }, uDisp: { value: 1e6 }, uPx: { value: ppu * dpr }, uSize: { value: 0.022 * ZT * (fs / 110) }, uHoldA: { value: 0.16 }, uW: { value: halfW * 0.8 }, ...C };
    const pm = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: PT_VS, fragmentShader: PT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pm.frustumCulled = false; scene.add(pm);
    // 实字（画在 2D 画布上，和取样同一个字形，位置严格对齐）
    const tc = document.createElement('canvas'); tc.width = W * dpr; tc.height = H * dpr;
    Object.assign(tc.style, { position: 'absolute', left: 0, top: 0, width: W + 'px', height: H + 'px', opacity: 0 });
    const tx = tc.getContext('2d'); tx.scale(dpr, dpr); tx.font = FONT(fs); tx.textAlign = 'center'; tx.textBaseline = 'middle';
    const gr = tx.createLinearGradient(W / 2 - tw / 2, ty - fs * 0.2, W / 2 + tw / 2, ty + fs * 0.2);
    gr.addColorStop(0, TEXT.grad[0]); gr.addColorStop(0.55, TEXT.grad[1]); gr.addColorStop(1, TEXT.grad[2]);
    tx.shadowColor = 'rgba(0,0,0,.6)'; tx.shadowBlur = 14; tx.shadowOffsetY = 3; tx.fillStyle = gr; tx.fillText(t, W / 2, ty);
    n.append(tc);
    return { pm, U, tc, fs };
  });

  // 3) 背景小微粒
  const NA = 420, aS = new Float32Array(NA * 3), aR = new Float32Array(NA * 4);
  for (let j = 0; j < NA; j++) { const b = (R0() - 0.5) * 0.45 * Math.pow(R0(), 1.2); const gp = ground(b, 0.0004 + R0() * 0.01, 0.1); aS.set([gp.x, gp.y, gp.z], j * 3); aR.set([R0(), R0(), R0(), R0()], j * 4); }
  const ga = new THREE.BufferGeometry(); ga.setAttribute('position', new THREE.BufferAttribute(aS, 3)); ga.setAttribute('aS', new THREE.BufferAttribute(aS, 3)); ga.setAttribute('aR', new THREE.BufferAttribute(aR, 4));
  const AU = { uL: { value: 0 }, uPx: { value: ppu * dpr }, ...C };
  const amb = new THREE.Points(ga, new THREE.ShaderMaterial({ uniforms: AU, vertexShader: AM_VS, fragmentShader: PT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  amb.frustumCulled = false; scene.add(amb);

  // 画布四边轻微渐隐，元素框小于整屏时不露硬边
  const mask = 'linear-gradient(90deg, transparent 0, #000 3%, #000 97%, transparent 100%)';
  Object.assign(r.domElement.style, { maskImage: mask, webkitMaskImage: mask });
  return { n, st: { noCenter: true, r, scene, cam, skyU, plU, layers, AU, nL, focus } };
}

// 时间轴：第 k 句在 s_k 开始升起；下一句开始前 10 帧实字化开、微粒散走；最后一句不散
function timeline(e, nL) {
  const L = (e.f1 ?? 240) - (e.f0 ?? 0), rise = e.rise ?? 26;
  const gap = e.gap ?? Math.max(rise + 30, Math.floor((L - 24) / nL));
  const s = [...Array(nL)].map((_, k) => k * gap);
  const disp = s.map((v, k) => k < nL - 1 ? s[k + 1] - 10 - v : 1e6);
  return { rise, s, disp };
}

export function update(e, st, f, l) {
  const { rise, s, disp } = timeline(e, st.nL);
  // 呼吸：常驻缓慢起伏 + 每句升起时吸气、字落定时亮一下（focus 那句最亮）
  let g = 0.92 + 0.05 * Math.sin(l * 0.07);
  s.forEach((sk, k) => {
    const lk = l - sk;
    g += 0.14 * Math.sin(Math.PI * clamp(lk / rise));
    const pk = (k === st.focus ? 0.55 : 0.26);
    g += pk * Math.exp(-Math.pow((lk - rise) / 9, 2)) + pk * 0.35 * sstep(rise, rise + 12, lk) * (1 - sstep(disp[k], disp[k] + 20, lk));
  });
  st.skyU.uGlow.value = g; st.plU.uGlow.value = g;
  st.AU.uL.value = l;
  st.layers.forEach((Ly, k) => {
    const lk = l - s[k];
    Ly.U.uL.value = lk; Ly.U.uRise.value = rise; Ly.U.uDisp.value = disp[k];
    Ly.pm.visible = lk < disp[k] + 40;
    const o = sstep(rise - 8, rise + 6, lk) * (1 - sstep(disp[k], disp[k] + 9, lk));
    const bl = (1 - o) * 10;
    Ly.tc.style.opacity = o.toFixed(4);
    Ly.tc.style.filter = o > 0.999 ? 'none' : `blur(${bl.toFixed(2)}px)`;
  });
  st.r.render(st.scene, st.cam);
}
