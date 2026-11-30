// glassIcon：玻璃图标揭示（“今天讲的工具叫 X”：产品 / App 亮相、点名，1–2 秒的短揭示）。
// 学自 threejs.cc「WebGPU Icon Reveal」（felixturner.github.io/icon-reveal-webgpu，无许可证声明）：只借“超椭球玻璃 + 折射率退到 1”的思路，代码自写成 GLSL。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“平面图标贴图 + 玻璃折射点阵”作废，图标换成一块实体：
//   · 图标：有厚度的方圆实体（超椭圆挤出 + 倒角），顶点色沿左下 → 右上在“浅雾蓝 → 薄荷绿”色阶上连续过渡，磨砂质感；
//     正面是一枚凸起的近白星芒（或 glyph 文字 / img 图片贴在正面）；整块略侧着身，下方地面接一团柔和落影，身后一层同色淡光
//   · 玻璃：先把没有玻璃的场景渲到一张图上，玻璃按法线偏移去采样它（自写折射 + 磨砂 + 边缘细亮边，不用 transmission）
//   · 光：暖白主光带柔和阴影 + 冷色轮廓光
//   · 标注：细线 + 一行中文，放在图标右侧
// 动作沿用旧版：一颗厚玻璃圆片压在还没亮的图标上 → 圆片长大、变成方圆 → 折射率退到 1、磨砂散去，图标亮起来 → 一圈波纹荡开 → 出标注。
// 逐帧状态只由帧号决定。
// 参数：size [起, 终]（玻璃半宽像素；终值 = 图标半宽，默认 [170, 300]）、shape [2, 4.69]、morph [fa,fb]、ior [1.8, 1.0]、iorFade [fa,fb]、ripple（帧）、
//       img（images 键，可选，贴在图标正面）、glyph（一个字，可选）、label { text, f, x?, y? }、iconX / iconY（图标中心，元素内像素）、
//       colors [c1, c2]（图标渐变两端的可选覆盖，不给就用规范色阶）。
//       不再使用：dispersion、hue、range（不做彩色色散）；label.en / label.color 不显示。
import { THREE, clamp, ease, h, stage, chip, leader, setLeader, toScreen, TEXT } from '../three3d.js';

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'glassIcon' && e.img && !TEX[e.img]) TEX[e.img] = await L.loadAsync('assets/' + e.img + '.jpg');
}

const SHAPE_END = 4.69;
const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const sqPts = (r, p, n = 160) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return new THREE.Vector2(r * Math.sign(c) * Math.pow(Math.abs(c), 2 / p), r * Math.sign(s) * Math.pow(Math.abs(s), 2 / p)); });

// 贴在图标正面的图 / 字（透明底，裁成方圆）
function faceCanvas(e) {
  const TS = 512, c = document.createElement('canvas'); c.width = c.height = TS; const g = c.getContext('2d'), R = TS / 2;
  if (e.img && TEX[e.img]) {
    g.beginPath(); sqPts(R - 2, SHAPE_END).forEach((p, i) => i ? g.lineTo(R + p.x, R - p.y) : g.moveTo(R + p.x, R - p.y)); g.closePath(); g.clip();
    const im = TEX[e.img].image, s = Math.max(TS / im.width, TS / im.height);
    g.drawImage(im, (TS - im.width * s) / 2, (TS - im.height * s) / 2, im.width * s, im.height * s);
  } else {
    const lg = g.createLinearGradient(TS * 0.2, 0, TS * 0.8, TS * 0.2); lg.addColorStop(0, '#ffffff'); lg.addColorStop(1, '#dff5ee');
    g.fillStyle = lg; g.shadowColor = 'rgba(10,30,50,.4)'; g.shadowBlur = 20; g.shadowOffsetY = 8;
    g.font = `${TS * 0.56}px ${TEXT.serif}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.glyph, R, R + TS * 0.03);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const VERT = `
uniform float uHalf, uPow, uDepth, uRound;
varying vec3 vN; varying vec2 vL;
float C(float a, float e){ float c = cos(a); return sign(c) * pow(abs(c), e); }
float S(float a, float e){ float s = sin(a); return sign(s) * pow(abs(s), e); }
void main(){
  float th = uv.x * 6.2831853, ph = (uv.y - .5) * 3.1415927, f = 2. / uPow;
  vec3 p = vec3(uHalf * C(ph, uRound) * C(th, f), uHalf * C(ph, uRound) * S(th, f), uDepth * S(ph, uRound) + uDepth + .004);
  vec3 n = normalize(vec3(C(ph, 2. - uRound) * C(th, 2. - f) / uHalf, C(ph, 2. - uRound) * S(th, 2. - f) / uHalf, S(ph, 2. - uRound) / max(uDepth, 1e-4)));
  vL = p.xy / uHalf;
  vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const FRAG = `precision highp float;
uniform sampler2D uScene; uniform vec2 uRes;
uniform float uIor, uThick, uFrost, uHaze, uRip, uPowF, uFresnel;
varying vec3 vN; varying vec2 vL;
float sqR(vec2 d, float p){ return pow(pow(abs(d.x), p) + pow(abs(d.y), p), 1. / p); }
void main(){
  vec3 Nn = normalize(vN); if (Nn.z < 0.) Nn = -Nn;
  // 波纹：环形偏移 + 一道亮环（半径与衰减都是帧号的解析函数）
  float sr = sqR(vL, uPowF), ripple = 0.;
  if (uRip > 0. && uRip < 1.){ float R = .15 + 1.0 * uRip; ripple = exp(-pow((sr - R) / .09, 2.)) * (1. - uRip); }
  vec2 rd = normalize(vL + 1e-5);
  vec2 off = -Nn.xy * (uIor - 1.) * uThick + rd * ripple * 16.;
  vec2 q = gl_FragCoord.xy + off; float sp2 = exp2(uFrost) * .6;          // 预乘 alpha；磨砂 = 取更模糊的一级，再错开 5 点平均抹掉块状
  vec4 s = (texture2D(uScene, q / uRes, uFrost) * 2. + texture2D(uScene, (q + vec2(sp2, sp2)) / uRes, uFrost) + texture2D(uScene, (q + vec2(-sp2, sp2)) / uRes, uFrost) + texture2D(uScene, (q + vec2(sp2, -sp2)) / uRes, uFrost) + texture2D(uScene, (q - vec2(sp2, sp2)) / uRes, uFrost)) / 6.;
  vec3 col = s.rgb; float a = s.a;
  col = col * (1. - uHaze * .45) + vec3(.40, .62, .66) * uHaze * .30; a = a + (1. - a) * uHaze * .8;   // 磨砂玻璃自己的一层雾蓝
  vec3 R = reflect(vec3(0., 0., -1.), Nn);
  float sp = smoothstep(.86, .97, dot(R, normalize(vec3(-.55, .75, .55)))) * .5 + smoothstep(.9, .99, dot(R, normalize(vec3(.7, -.35, .6)))) * .16;
  float fr = pow(1. - max(Nn.z, 0.), 3.) * uFresnel;
  float add = sp + fr + ripple * .2;
  col += vec3(.80, .96, .93) * add; a = clamp(a + add, 0., 1.);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene, svg } = stage(n, W, H);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const s1 = (e.size || [170, 300])[1];                      // 每个世界单位多少像素：图标半宽 = 1 个单位
  const cx = e.iconX ?? (e.label ? W * 0.42 : W / 2), cy = e.iconY ?? H * 0.44, pitch = 0.16;
  const cam = new THREE.OrthographicCamera(-cx / s1, (W - cx) / s1, cy / s1, -(H - cy) / s1, 0.1, 200);
  cam.position.set(0, Math.sin(pitch) * 40, Math.cos(pitch) * 40); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.18, clearcoat: 0.7, clearcoatRoughness: 0.3, envMapIntensity: 0.6, ...o });
  // 图标实体：超椭圆挤出 + 倒角
  const D = 0.26, BV = 0.035, grp = new THREE.Group(); scene.add(grp);
  const tg = new THREE.ExtrudeGeometry(new THREE.Shape(sqPts(1 - BV, SHAPE_END)), { depth: D - BV * 2, bevelEnabled: true, bevelThickness: BV, bevelSize: BV, bevelSegments: 3, curveSegments: 1 });
  tg.translate(0, 0, -D / 2 + BV);
  { const p = tg.attributes.position, c = new Float32Array(p.count * 3), A = e.colors ? new THREE.Color(e.colors[0]) : null, B = e.colors ? new THREE.Color(e.colors[1] || e.colors[0]) : null;
    for (let i = 0; i < p.count; i++) { const t = 0.5 + 0.34 * p.getX(i) + 0.16 * p.getY(i), col = A ? A.clone().lerp(B, t).multiplyScalar(0.8) : ramp(t, 0.86); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    tg.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const tileM = M(0xffffff, { vertexColors: true, emissive: 0x7fc4c0, emissiveIntensity: 0 });
  const tile = new THREE.Mesh(tg, tileM); tile.castShadow = true; tile.receiveShadow = true; grp.add(tile);
  // 正面：凸起的星芒，或贴图 / 字
  let embM = null, faceM = null;
  if ((e.img && TEX[e.img]) || e.glyph) {
    faceM = new THREE.MeshBasicMaterial({ map: faceCanvas(e), transparent: true, depthWrite: false, toneMapped: false });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(e.img ? 2 : 1.7, e.img ? 2 : 1.7), faceM); f.position.z = D / 2 + 0.004; grp.add(f);
  } else {
    const k = 0.6, q = 0.12 * k, sh = new THREE.Shape(); sh.moveTo(0, k);
    sh.bezierCurveTo(q, q, q, q, k, 0); sh.bezierCurveTo(q, -q, q, -q, 0, -k); sh.bezierCurveTo(-q, -q, -q, -q, -k, 0); sh.bezierCurveTo(-q, q, -q, q, 0, k);
    embM = M(0xd2ebe6, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2, emissive: 0xa9d8de, emissiveIntensity: 0 });
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2, curveSegments: 16 }), embM);
    star.position.z = D / 2; star.castShadow = true; grp.add(star);
  }
  // 身后的同色淡光 + 地面落影
  const gv = document.createElement('canvas'); gv.width = gv.height = 256; const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(169,216,222,.5)'); gr.addColorStop(0.45, 'rgba(150,181,216,.15)'); gr.addColorStop(1, 'rgba(150,181,216,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
  const gt = new THREE.CanvasTexture(gv); gt.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.45), new THREE.MeshBasicMaterial({ map: gt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.z = -2; halo.quaternion.copy(cam.quaternion); scene.add(halo);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.42 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.32; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-3.2, 9, 5.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 30 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  // 外圈波纹：一根方圆细线向外扩散后消失
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(sqPts(1, SHAPE_END).map(p => new THREE.Vector3(p.x, p.y, 0))), new THREE.LineBasicMaterial({ color: 0xbfe6e0, transparent: true, opacity: 0, depthWrite: false })); grp.add(ring);
  // 玻璃：折射采样“没有玻璃的场景”
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const gU = { uScene: { value: rt.texture }, uRes: { value: new THREE.Vector2(W, H) }, uHalf: { value: 1 }, uPow: { value: 2 }, uDepth: { value: 0.3 }, uRound: { value: 0.24 },
    uIor: { value: 1.8 }, uThick: { value: 100 }, uFrost: { value: 0 }, uHaze: { value: 0 }, uRip: { value: 0 }, uPowF: { value: 2 }, uFresnel: { value: 0.35 } };
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), new THREE.ShaderMaterial({ uniforms: gU, vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: THREE.NoBlending, depthWrite: false }));
  glass.frustumCulled = false; glass.renderOrder = 9; glass.position.z = D / 2 + 0.07; grp.add(glass);
  let lab = null, ln = null; if (e.label && e.label.text) { lab = chip(e.label.text, null, ''); n.append(lab); ln = leader(svg); }
  return { n, st: { noCenter: true, r, scene, cam, grp, glass, gU, rt, tileM, embM, faceM, halo, ring, lab, ln, s1, cx, cy, v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, grp, glass, gU, rt, tileM, embM, faceM, halo, ring, lab, ln, s1, v } = st, W = e.w, H = e.h, f0 = e.f0;
  const [s0] = e.size || [170, 300];                        // 半宽像素
  const [p0, p1] = e.shape || [2, SHAPE_END];
  const [m0, m1] = e.morph || [f0 + 6, f0 + 32];
  const [i0, i1] = e.ior || [1.8, 1.0];
  const [fa, fb] = e.iorFade || [f0 + 26, f0 + 50];
  const rip = e.ripple ?? f0 + 48;
  r.domElement.style.opacity = String(ease(l / 8));
  // 玻璃圆片：入场缓出 → 长大、变方 → 折射率退到 1、磨砂散去
  const pop = ease(l / 10), mq = ease((f - m0) / Math.max(1, m1 - m0)), iq = ease((f - fa) / Math.max(1, fb - fa));
  const half = Math.max((s0 / s1 + (1.012 - s0 / s1) * mq) * (0.6 + 0.4 * pop), 0.01), pw = p0 + (p1 - p0) * mq;
  gU.uHalf.value = half; gU.uPow.value = pw; gU.uPowF.value = pw;
  gU.uDepth.value = half * (0.5 + (0.045 - 0.5) * iq);       // 厚透镜 → 薄片
  gU.uIor.value = i0 + (i1 - i0) * iq;
  gU.uThick.value = half * s1 * (0.55 - 0.2 * iq);
  gU.uFrost.value = 3.4 * (1 - iq); gU.uHaze.value = 0.55 * (1 - iq);
  gU.uFresnel.value = 0.55 - 0.3 * iq;
  gU.uRip.value = f >= rip ? clamp((f - rip) / 26) : 0;
  // 图标：一开始没亮（暗一档），玻璃清掉的同时亮起来；整块略侧身、微微摆动
  const sway = 1 - 0.6 * iq, lit = 0.42 + 0.58 * iq;
  grp.rotation.set(-0.05 + 0.05 * Math.sin(l / 26) * sway, -0.34 - 0.10 * Math.cos(l / 31) * sway + 0.03 * Math.sin(l / 53), 0);
  grp.scale.setScalar(0.9 + 0.1 * pop);
  tileM.color.setScalar(lit); tileM.emissiveIntensity = 0.1 * iq;
  if (embM) { embM.color.set(0xd2ebe6).multiplyScalar(lit); embM.emissiveIntensity = 0.3 * iq; }
  if (faceM) faceM.color.setScalar(lit);
  halo.material.opacity = 0.7 * iq;
  const rq = f >= rip ? clamp((f - rip) / 34) : 0;
  ring.scale.setScalar(1.04 + 0.6 * ease(rq)); ring.material.opacity = rq > 0 && rq < 1 ? 0.7 * (1 - rq) : 0; ring.visible = ring.material.opacity > 0;
  // 先渲没有玻璃的场景，再让玻璃去采样它
  glass.visible = false;
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  glass.visible = true;
  r.render(scene, cam);
  if (lab) {
    const L = e.label, t = L.f ?? rip + 4, q = clamp((f - t - 3) / 9), dr = clamp((f - t) / 7);
    const a = toScreen(grp.localToWorld(v.set(0.8, 0.62, 0.14)), cam, W, H);
    const lx = L.x ?? Math.min(W - 12 - lab.offsetWidth, a[0] + 230), ly = L.y ?? Math.max(60, a[1] - 60);
    setLeader(ln, [[a[0], a[1]], [lx - 44, ly], [lx - 8, ly]], '', dr, dr > 0 ? 0.95 : 0);
    lab.style.display = f >= t + 3 ? '' : 'none';
    Object.assign(lab.style, { left: lx + 'px', top: ly + 'px', opacity: String(clamp(q * 2)), transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(q)})` });
  }
}
