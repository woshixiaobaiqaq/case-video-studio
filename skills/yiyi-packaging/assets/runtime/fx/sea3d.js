// sea3d：风格化海面 · 蓝海 / 红海（讲“蓝海 vs 红海”、市场规模、出海、风口；章节转场）。
// 学自 threejs.cc「Caustic Volume」的水面波函数：若干正弦波叠加，深水色散 ω=√(g·k)，波长几何级数递减，
// 方向按黄金角 2.39996 错开，慢波弯曲波峰（不再是直条纹），同一函数给出高度和斜率 → 法线 → Schlick 菲涅尔；
// 画面参考「Eleven Miles Out」日落海面。不用法线贴图、不用反射 pass，代码自写。
// 一个参数切换状态：palette:'blue'（平静、雾蓝、一条孤帆）| 'red'（浪高、浪尖泛白、深青绿、船挤满海面）。
// 2.1.0 外观（2026-11-22 审美规范 r5）：两种状态都收在“雾蓝 → 薄荷”这一组里，不再用红色海面和金色 / 琥珀光路；“红海”靠浪高、浪花、船的拥挤程度
// 和偏青绿的深色来讲，不靠红色。太阳和光路是近白薄荷；主角那条船（第 0 条）是近白薄荷的实体，其余船是深色剪影；
// 标注 = 一根细线从主角船引出 + 一行中文（统一文字 .tx-name）；天空不再透出黑底，四边渐隐。
// morph 关键帧让同一镜头里从蓝海变红海；标注文字同步换成“红海”。全部是帧号的解析函数，正反 seek 一致。
//
// 参数（括号内为默认值；帧号相对 f0）：
//   palette('blue') 起始配色 'blue' | 'red'；morph([]) 形如 [[60,'red',24]]：第 60 帧起用 24 帧变成红海
//   waves(12) 波数 ≤16；amp(1) 总振幅倍率（红海自动 ×1.8）；speed(1)；seed(5)
//   horizon(0.38) 地平线在元素内的高度比例；camH(2.2) 相机高度；sun({az:12, el:4}) 太阳方位/仰角（度）
//   boats({blue:1, red:14}) 两种配色下海面上的船数（红海越挤越多）；res(0.75) 内部分辨率倍率
//   labels({blue:['蓝海'], red:['红海']}) 标注文字（第二项英文不显示），设 false 关闭；chipF(16) 出现帧；chipY 可选，文字的高度比例（默认跟着主角船，在它左上方）
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const srgb = hex => { const c = new THREE.Color(); c.setStyle(hex, THREE.SRGBColorSpace); const o = {}; c.getRGB(o, THREE.SRGBColorSpace); return new THREE.Vector3(o.r, o.g, o.b); };
const PAL = {
  blue: { deep: '#132c48', skyH: '#93c4ee', skyT: '#0d1c2e', core: '#f2fbf7', glow: '#a9cdef', amp: 1.0, bend: 0.6, foam: 0.0 },
  red: { deep: '#123a36', skyH: '#a2dcc4', skyT: '#0c2422', core: '#f2fbf7', glow: '#b7e1d1', amp: 1.8, bend: 1.5, foam: 0.6 },
};
const MAXW = 16;

const COMMON = `
uniform float uPixH, uPixW;
float edgeF(){ float y = gl_FragCoord.y / uPixH, x = gl_FragCoord.x / uPixW; return smoothstep(0.0, 0.1, y) * smoothstep(0.0, 0.1, 1.0 - y) * smoothstep(0.0, 0.06, x) * smoothstep(0.0, 0.06, 1.0 - x); }   // 上下边缘渐隐（代替 CSS mask，后者在截图时很贵）
uniform vec3 uSkyH, uSkyT, uCore, uGlow, uSun;
vec3 skyCol(vec3 d){
  float el = max(d.y, 0.0);
  vec3 c = mix(uSkyH * 0.8, uSkyT, pow(smoothstep(0.0, 0.32, el), 0.7));
  return c + uSkyH * 0.55 * exp(-el * 70.0);                // 贴地平线一圈亮带
}
vec3 sunCol(vec3 d){
  float g = max(dot(d, uSun), 0.0);
  return uCore * (pow(g, 5000.0) * 4.0) + uGlow * (pow(g, 220.0) * 0.5 + pow(g, 12.0) * 0.14);
}`;
const SKY_V = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SKY_F = COMMON + `
varying vec3 vW;
void main(){
  vec3 d = normalize(vW - cameraPosition);
  float a = (1.0 - 0.25 * smoothstep(0.15, 0.6, d.y)) * smoothstep(-0.08, -0.02, d.y);   // 天空铺满（天顶是深一档的同色，不透出黑底）；地平线以下交给海面
  vec3 s = sunCol(d);
  vec3 col = 1.0 - exp(-(skyCol(d) * a + s) * 1.25);
  float aa = clamp(max(a, max(s.r, s.g)), 0.0, 1.0) * edgeF();
  gl_FragColor = vec4(col * edgeF(), aa);
}`;
const WAVES = `
uniform vec4 uW[${MAXW}];      // (kx, kz, ω, 初相)
uniform float uA[${MAXW}];     // 振幅
uniform float uT, uAmp, uBend;
uniform int uN;
// 返回 (高度, ∂h/∂x, ∂h/∂z)；fp = 像素在地面上的足迹，短于足迹的波淡出（防远处闪烁）
vec3 waves(vec2 p, int nMax, float fp){
  vec3 w = vec3(0.0);
  for (int i = 0; i < ${MAXW}; i++){
    if (i >= nMax || i >= uN) break;
    vec2 kd = uW[i].xy; float k = length(kd);
    vec2 side = vec2(-kd.y, kd.x) / k;
    float kb = 0.37 * k, pb = kb * dot(side, p) + 0.9 * uT + 7.1 * float(i);
    float ph = dot(kd, p) - uW[i].z * uT + uW[i].w + uBend * sin(pb);
    float att = 1.0 - smoothstep(0.25, 1.0, k * fp / 3.14159);
    w += uA[i] * uAmp * att * vec3(sin(ph), cos(ph) * (kd + uBend * kb * cos(pb) * side));
  }
  return w;
}`;
const SEA_V = WAVES + `
varying vec3 vW; varying vec2 vP;
void main(){
  vec2 p = position.xz;
  float hgt = waves(p, 5, 0.0).x;                            // 顶点只叠最大的 5 条波
  vec4 w = modelMatrix * vec4(p.x, hgt, p.y, 1.0);
  vW = w.xyz; vP = p;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SEA_F = WAVES + COMMON + `
uniform vec3 uDeep; uniform float uFoam, uPix, uAmpSum;
varying vec3 vW; varying vec2 vP;
void main(){
  vec3 V = cameraPosition - vW; float d = length(V); V /= d;
  float fp = d * d * uPix / max(cameraPosition.y, 0.5);
  vec3 w = waves(vP, ${MAXW}, fp);
  vec3 n = normalize(vec3(-w.y, 1.0, -w.z));
  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 5.0);
  vec3 rd = reflect(-V, n); rd.y = abs(rd.y);
  float crest = smoothstep(0.25, 1.0, w.x / max(uAmpSum, 1e-3));
  vec3 body = uDeep * (1.0 + 1.6 * crest) + uSkyH * 0.07;
  float g = max(dot(rd, uSun), 0.0);
  vec3 col = mix(body, skyCol(rd) * 0.6, F)
           + uCore * pow(g, 700.0) * 7.0 + uGlow * (pow(g, 60.0) * 0.5 + pow(g, 8.0) * 0.08);   // 近白薄荷的碎光路
  col += vec3(0.86, 0.96, 0.92) * uFoam * crest * crest * 0.45;  // 红海浪尖泛白
  float haze = 1.0 - exp(-d * 0.003);
  col = mix(col, uSkyH * 0.9, haze * 0.7);
  col = 1.0 - exp(-col * 1.25);
  float e = edgeF();
  gl_FragColor = vec4(col * e, e);   // 预乘输出
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const res = clamp(e.res ?? 0.75, 0.3, 1), RW = Math.round(e.w * res), RH = Math.round(e.h * res); r.setSize(RW, RH, false);
  const R = rng(e.seed ?? 5), NW = Math.min(e.waves ?? 12, MAXW);

  // 波表：波长从 16 到 0.45 按几何级数，方向绕风向按黄金角摆动，振幅按坡度一致（a·k ≈ 常数）
  const W = [], A = [], amps = [];
  for (let i = 0; i < MAXW; i++) {
    const len = 16 * Math.pow(0.45 / 16, i / Math.max(1, NW - 1)), k = 2 * Math.PI / len;
    const dir = -Math.PI / 2 + 0.85 * Math.sin(i * 2.39996) + (R() - 0.5) * 0.4;   // 大致朝镜头涌来
    W.push(new THREE.Vector4(k * Math.cos(dir), k * Math.sin(dir), Math.sqrt(9.81 * k), R() * 6.283));
    const a = i < NW ? 0.085 / k * (0.6 + 0.8 * R()) : 0; A.push(a); amps.push({ kx: k * Math.cos(dir), kz: k * Math.sin(dir), w: Math.sqrt(9.81 * k), ph: W[i].w, a });
  }
  const sun = e.sun || {}, az = (sun.az ?? 12) * Math.PI / 180, el = (sun.el ?? 4) * Math.PI / 180;
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const P0 = PAL[e.palette] || PAL.blue;
  const uni = { uSkyH: { value: srgb(P0.skyH) }, uSkyT: { value: srgb(P0.skyT) }, uCore: { value: srgb(P0.core) }, uGlow: { value: srgb(P0.glow) }, uSun: { value: sunDir }, uPixH: { value: RH }, uPixW: { value: RW } };
  const skyM = new THREE.ShaderMaterial({ vertexShader: SKY_V, fragmentShader: SKY_F, uniforms: uni, side: THREE.BackSide, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyM); sky.renderOrder = -1; scene.add(sky);

  // 海面网格：梯形铺在视锥里，近密远疏（深度按 v^2.2 分布）
  const camH = e.camH ?? 2.2, NX = 140, NZ = 170, pos = new Float32Array((NX + 1) * (NZ + 1) * 3), idx = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const v = j / NZ, z = 4 - Math.pow(v, 2.2) * 700, hw = 12 + Math.abs(z) * 0.62;
    pos.set([(i / NX - 0.5) * 2 * hw, 0, z], (j * (NX + 1) + i) * 3);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, b, c, b, d, c); }   // 逆时针朝上
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setIndex(idx);
  const fov = e.fov || 50;
  const seaM = new THREE.ShaderMaterial({ vertexShader: SEA_V, fragmentShader: SEA_F, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: Object.assign(uni, { uW: { value: W }, uA: { value: A }, uT: { value: 0 }, uAmp: { value: 1 }, uBend: { value: P0.bend }, uN: { value: NW },
      uDeep: { value: srgb(P0.deep) }, uFoam: { value: P0.foam }, uPix: { value: (fov * Math.PI / 180) / RH }, uAmpSum: { value: A.slice(0, 5).reduce((s, v) => s + v, 0) } }) });
  const sea = new THREE.Mesh(sg, seaM); sea.frustumCulled = false; scene.add(sea);

  // 船：深色剪影（船身 + 三角帆），随最大 5 条波起伏；蓝海一条孤帆，红海挤满
  const bc = Object.assign({ blue: 1, red: 14 }, e.boats || {}), NB = Math.max(bc.blue, bc.red);
  const hullG = new THREE.BoxGeometry(1.4, 0.32, 0.5), sailG = new THREE.BufferGeometry();
  sailG.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0.16, 0, -0.05, 2.0, 0, 0.62, 0.2, 0, -0.12, 0.16, 0.01, -0.12, 1.5, 0.01, -0.62, 0.22, 0.01], 3));
  const boatM = new THREE.MeshBasicMaterial({ color: 0x0a1c24, side: THREE.DoubleSide, fog: false });
  const heroM = new THREE.MeshBasicMaterial({ color: 0xf2fbf7, side: THREE.DoubleSide, fog: false, toneMapped: false });   // 主角船：近白薄荷
  const boats = [];
  for (let i = 0; i < NB; i++) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(hullG, i ? boatM : heroM), new THREE.Mesh(sailG, i ? boatM : heroM));
    // 第 0 条在光路上（视觉主角），其余散在两侧纵深
    const zz = i === 0 ? -34 : -18 - R() * 70, x = i === 0 ? Math.tan(az) * 34 * 0.85 : (R() - 0.5) * 2 * (6 + Math.abs(zz) * 0.5);
    g.traverse(o => { o.renderOrder = 1; }); g.position.set(x, 0, zz); g.rotation.y = (R() - 0.5) * 1.2; scene.add(g);
    boats.push({ g, x, z: zz, ph: R() * 6.28 });
  }

  const labels = e.labels === false ? null : Object.assign({ blue: ['蓝海'], red: ['红海'] }, e.labels || {});
  const chips = {}; let ln = null;
  if (labels) {
    for (const k of ['blue', 'red']) { const c = h('div', 'tx-name', esc([].concat(labels[k])[0])); c.style.position = 'absolute'; n.append(c); chips[k] = c; }
    ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }); svg.append(ln);
  }

  const cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 2000);
  // 地平线放在 horizon 比例处：俯角 = atan((0.5 - horizon)·2·tan(fov/2))
  const pitch = Math.atan((0.5 - (e.horizon ?? 0.38)) * 2 * Math.tan(fov * Math.PI / 360));
  return { n, st: { noCenter: true, r, scene, cam, camH, pitch, seaM, uni, boats, amps, bc, chips, ln, top: new THREE.Vector3() } };
}

function heightAt(amps, x, z, t, amp, bend) {   // JS 版的大浪高度（只用最大 5 条），给船起伏用
  let y = 0;
  for (let i = 0; i < 5; i++) {
    const w = amps[i], k = Math.hypot(w.kx, w.kz), sx = -w.kz / k, sz = w.kx / k, kb = 0.37 * k;
    const pb = kb * (sx * x + sz * z) + 0.9 * t + 7.1 * i;
    y += w.a * amp * Math.sin(w.kx * x + w.kz * z - w.w * t + w.ph + bend * Math.sin(pb));
  }
  return y;
}

export function update(e, st, f, l) {
  const { r, scene, cam, camH, pitch, seaM, uni, boats, amps, bc, chips, ln, top } = st;
  const t = l / 30 * (e.speed ?? 1);
  r.domElement.style.opacity = String(ease(l / 12));
  // 配色时间线：从 palette 出发，按 morph 关键帧依次插值（m = 红海占比）
  let m = e.palette === 'red' ? 1 : 0;
  for (const [mf, to, dur] of (e.morph || [])) if (l >= mf) { const q = ease((l - mf) / (dur || 24)), tgt = to === 'red' ? 1 : 0; m = m + (tgt - m) * q; }
  const B = PAL.blue, Rd = PAL.red, mix = (a, b) => srgb(a).lerp(srgb(b), m);
  uni.uSkyH.value.copy(mix(B.skyH, Rd.skyH)); uni.uSkyT.value.copy(mix(B.skyT, Rd.skyT));
  uni.uCore.value.copy(mix(B.core, Rd.core)); uni.uGlow.value.copy(mix(B.glow, Rd.glow));
  const U = seaM.uniforms, amp = (e.amp ?? 1) * (B.amp + (Rd.amp - B.amp) * m), bend = B.bend + (Rd.bend - B.bend) * m;
  U.uDeep.value.copy(mix(B.deep, Rd.deep)); U.uT.value = t; U.uAmp.value = amp; U.uBend.value = bend; U.uFoam.value = Rd.foam * m;
  // 船：按 m 依次出现 / 消失
  const nb = bc.blue + (bc.red - bc.blue) * m;
  boats.forEach((b, i) => {
    const s = clamp(nb - i), y = heightAt(amps, b.x, b.z, t, amp, bend);
    b.g.visible = s > 0.01; b.g.scale.setScalar((i === 0 ? 1.15 : 1) * (0.2 + 0.8 * ease(s)));
    b.g.position.y = y - 0.08; b.g.rotation.z = 0.06 * Math.sin(t * 1.3 + b.ph) * (1 + m);
  });
  cam.position.set(0, camH + 0.06 * Math.sin(t * 0.9), 0);
  cam.rotation.set(-pitch + 0.006 * Math.sin(t * 0.7), 0, 0.004 * Math.sin(t * 0.5)); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (!ln) return;
  // 标注：细线从主角船的桅顶引到左上方的文字；先画线再出字
  const f0 = e.chipF ?? 16, dr = ease((l - f0) / 10), q0 = ease((l - f0 - 5) / 10), b0 = boats[0];
  const s = toScreen(top.set(b0.x, b0.g.position.y + 2.1 * b0.g.scale.y, b0.z), cam, e.w, e.h);
  const ax = s[0], ay = s[1] - 6, tx = clamp(ax - 150, 220, e.w - 60), ty = e.chipY != null ? e.chipY * e.h : Math.max(70, ay - 150);
  for (const [k, v] of Object.entries({ x1: ax, y1: ay, x2: ax + (tx - ax) * dr, y2: ay + (ty - ay) * dr, opacity: dr > 0 ? 1 : 0 })) ln.setAttribute(k, String(v));
  for (const k of Object.keys(chips)) {
    const own = k === 'red' ? m : 1 - m, vis = clamp((own - 0.35) / 0.3), c = chips[k];
    Object.assign(c.style, { display: q0 * vis > 0 ? '' : 'none', left: (tx - 14) + 'px', top: ty + 'px', transform: 'translate(-100%,-50%)', opacity: String(q0 * vis) });
  }
}
