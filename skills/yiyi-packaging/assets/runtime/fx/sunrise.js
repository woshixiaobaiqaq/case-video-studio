// sunrise：日出天穹（“新的开始 / 转折 / 从 0 到 1 / 一天过去”的章节画面）。
// 学自 threejs.cc「Sky and Sun Shader · Three.js WebGL」（three 官方 webgl_shaders_sky）：Preetham 解析天空，只有 sunPosition / rayleigh / mie 几个输入。
// 用 three r160 的 Sky.js（vendor/Sky.js，MIT）；片元末尾加一步调色，海面是自写解析波 + 太阳反光带。
// 2.1.0 外观（2026-11-22 审美规范 r5）：整片天收到“雾蓝 → 薄荷”——冷区压向雾蓝，原来橙黄的暖区（地平线、日晕）压向薄荷，日轮是近白薄荷；不再出现橙、黄、琥珀。
// 海面深雾蓝、反光带近白薄荷；标注 = 一根细线从太阳引出 + 一行中文（统一文字 .tx-name）。画布四边用 CSS 渐隐融进底图；每帧只按帧号插值仰角，无状态。
// 参数：el [起, 止] 仰角、az、rise [起, 止]、rayleigh / mie / mieG / turbidity、exposure(0.3)、gradeAmt(0.94) 调色强度、topFade / bottomFade / sideFade(0.05)、sea、camH、pitch、fov、seed、
//       text 标注文字、chipAt 出现帧、chipDx(190) / chipDy(120) 文字相对太阳的右移 / 上移像素。停用：en、color、grade:'natural'（会带回橙黄，不再支持）。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';
import { Sky } from '../vendor/Sky.js';

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const GRADE = `
  { float lum = dot(retColor, vec3(.2126, .7152, .0722));
    float warm = clamp((retColor.r - retColor.b) / (retColor.r + retColor.b + 1e-4) * 1.6, -1., 1.) * .5 + .5;
    vec3 tint = mix(vec3(.30, .47, .72), mix(vec3(.40, .68, .66), vec3(.80, .95, .86), smoothstep(.6, 1., warm)), smoothstep(.35, .75, warm));   // 冷区雾蓝 → 暖区薄荷 → 最亮近白薄荷
    retColor = mix(retColor, (lum * 1.5 + .012) * tint, uGrade); }
  gl_FragColor = vec4( retColor, 1.0 );`;
const SEA_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const SEA_FS = `uniform vec3 uSun, uHor, uDeep, uSunC; uniform float uT, uSunI; varying vec3 vW;
void main(){
  vec3 V = normalize(vW - cameraPosition); vec2 p = vW.xz; float dist = length(vW - cameraPosition), fade = exp(-dist * .012);
  vec2 g = vec2(0.);
  for (int i = 0; i < 6; i++) { float fi = float(i), a = .9 + fi * 1.37, k = .35 * pow(1.55, fi);
    vec2 d = vec2(cos(a), sin(a)); g += d * k * .05 / (1. + fi * .6) * cos(k * dot(d, p) + uT * sqrt(9.8 * k) + fi * 2.1); }
  vec3 n = normalize(vec3(-g.x * fade, 1., -g.y * fade));
  vec3 R = reflect(V, n); float fr = .02 + .98 * pow(1. - max(dot(-V, n), 0.), 5.);
  float s = max(dot(R, uSun), 0.), spec = (pow(s, 900.) * 6. + pow(s, 60.) * .35) * uSunI;
  vec3 col = mix(uDeep, uHor, fr) + uSunC * spec;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  scene.environment = null;
  const tf = e.topFade ?? 0.2, bf = e.bottomFade ?? 0.1, sf = e.sideFade ?? 0.05, mask = `linear-gradient(180deg, transparent 0, #000 ${tf * 100}%, #000 ${(1 - bf) * 100}%, transparent 100%), linear-gradient(90deg, transparent 0, #000 ${sf * 100}%, #000 ${(1 - sf) * 100}%, transparent 100%)`;
  Object.assign(r.domElement.style, { maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });
  const sky = new Sky(); sky.scale.setScalar(450000);
  sky.material.fragmentShader = sky.material.fragmentShader.replace('uniform vec3 up;', 'uniform vec3 up;\n\t\tuniform float uGrade;').replace('gl_FragColor = vec4( retColor, 1.0 );', GRADE)
    .replace(/const float sunAngularDiameterCos = [0-9.]+;/, 'const float sunAngularDiameterCos = 0.99985;');   // 日轮放大到约 1°，竖屏里看得见
  sky.material.uniforms.uGrade = { value: clamp(e.gradeAmt ?? 0.94, 0.8, 1) };
  const SU = sky.material.uniforms; SU.turbidity.value = e.turbidity ?? 6; SU.rayleigh.value = e.rayleigh ?? 2.5; SU.mieCoefficient.value = e.mie ?? 0.006; SU.mieDirectionalG.value = e.mieG ?? 0.8;
  scene.add(sky);
  const seaU = { uSun: { value: new THREE.Vector3() }, uHor: { value: new THREE.Color() }, uDeep: { value: new THREE.Color('#0d2236') }, uSunC: { value: new THREE.Color('#e4f6ee') }, uT: { value: 0 }, uSunI: { value: 0 } };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1), new THREE.ShaderMaterial({ uniforms: seaU, vertexShader: SEA_VS, fragmentShader: SEA_FS }));
  sea.rotation.x = -Math.PI / 2; sea.visible = e.sea !== false; scene.add(sea);
  // 残夜星点：种子随机，太阳升起时淡出
  const R = rng(e.seed ?? 3), NS = 260, sp = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) { const az = (R() - 0.5) * 1.4, el = 0.12 + R() * 0.9; sp.set([Math.sin(az) * Math.cos(el) * 900, Math.sin(el) * 900, Math.cos(az) * Math.cos(el) * 900], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd4e6ea, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false })); scene.add(stars);
  const cam = new THREE.PerspectiveCamera(e.fov || 55, e.w / e.h, 0.5, 2000000);
  let c = null;
  if (e.text) { const tx = h('div', 'tx-name', esc(e.text)); tx.style.position = 'absolute'; n.append(tx);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }); svg.append(ln); c = { tx, ln }; }
  return { n, st: { noCenter: true, r, scene, cam, sky, SU, seaU, stars, c, sun: new THREE.Vector3(), hc: new THREE.Color() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, SU, seaU, stars, c, sun, hc } = st, W = e.w, H = e.h;
  const [e0, e1] = e.el || [-3.5, 6], [ra, rb] = e.rise || [e.f0, e.f0 + 120], p = clamp((f - ra) / Math.max(1, rb - ra)), q = p * p * (3 - 2 * p);   // 缓入缓出
  const el = e0 + (e1 - e0) * q, t = l / 30;
  r.domElement.style.opacity = String(ease(l / 10));
  sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(e.az ?? 0));
  SU.sunPosition.value.copy(sun);
  r.toneMappingExposure = (e.exposure ?? 0.3) * (1.2 - 0.75 * q);   // 太阳越高曝光越低，天色保持浓郁
  // 地平线色：日出前深雾蓝，随仰角变亮（给海面反射用）
  const k = clamp((el + 4) / 12);
  hc.set('#10233a').lerp(new THREE.Color('#9fd0dc'), k * 0.85).multiplyScalar(0.35 + 0.5 * k);
  seaU.uHor.value.copy(hc); seaU.uSun.value.copy(sun); seaU.uT.value = t; seaU.uSunI.value = clamp((el + 1.5) / 4);
  stars.material.opacity = 0.7 * (1 - clamp((el + 2) / 7)) * ease(l / 12);
  // 镜头：低机位、微微抬头，按帧缓慢上摇
  const ch = e.camH ?? 3, pitch = THREE.MathUtils.degToRad((e.pitch ?? 7) + 1.5 * q);
  cam.position.set(0, ch, 0); cam.lookAt(0, ch + Math.tan(pitch) * 100, 100); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (c) {
    const s = toScreen(sun.clone().multiplyScalar(1000).add(cam.position), cam, W, H), t0 = e.chipAt ?? (rb - 20), dr = ease((f - t0) / 10), cq = ease((f - t0 - 5) / 10);
    const ax = s[0] + 16, ay = s[1] - 16, tx = clamp(s[0] + (e.chipDx ?? 190), 60, W - 60), ty = clamp(s[1] - (e.chipDy ?? 120), 90, H - 80), right = tx >= s[0];
    for (const [k, v] of Object.entries({ x1: ax, y1: ay, x2: ax + (tx - ax) * dr, y2: ay + (ty - ay) * dr, opacity: dr > 0 ? 1 : 0 })) c.ln.setAttribute(k, String(v));
    Object.assign(c.tx.style, { display: cq > 0 ? '' : 'none', left: (tx + (right ? 14 : -14)) + 'px', top: ty + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(cq) });
  }
}
