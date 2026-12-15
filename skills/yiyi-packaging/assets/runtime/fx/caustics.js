// caustics：焦散光地面（讲“流动 / 现金流 / 流量”时的底；水下情绪镜头；“沉下去研究”的比喻；章节转场）。
// 学自 threejs.cc「Koi Pond, Noon」（解析迭代法：坐标自扰动 3 次，累加 1/length，再 1.17-c^1.4 取 8 次方）
// 和「Caustic Volume」/ akella「Caustic」（RGB 三色色散的思路）。只学公式思路，代码自写。
// 画面：俯 35° 看一块放倒的地面，亮网在近处最亮、远处被指数雾压暗；上方几道斜光柱、少量悬浮微粒；中心一圈光池。
// 2.1.0 外观（2026-11-22 审美规范 r5）：亮网从画面左侧的雾蓝连续过渡到右侧的薄荷，池底是同色系深色（不再有棕 / 金 / 琥珀）；光池中心是最亮的近白薄荷（被讲的那个点），
// 标注 = 一根细线从光池中心引出 + 一行中文（统一文字 .tx-name）；地面铺满元素框（雾放淡），四边渐隐。
// 全部是时间的解析函数（t = l/30*speed），没有模拟状态，正反 seek 一致。
//
// 参数（括号内为默认值；帧号相对 f0）：
//   palette('teal') 'teal' 雾蓝→薄荷（默认）| 'blue' 整体偏雾蓝 | 'gold' 旧名保留，现在是更亮的近白薄荷版（不再是金色）；color/base/hi 可单独覆盖亮网色/底色/高光色（给了 color 就不做左右渐变）
//   speed(0.42) 流速；density(1.15) 网格密度；tilt(35) 俯角；res(0.6) 内部分辨率倍率；glow(1) 亮度
//   dispersion(false) 三色色散（成本 ×3）；rays(true) 斜光柱；motes(160) 悬浮微粒数；seed(5)
//   fadeIn(14) 亮网渐亮帧数；dolly(0.012) 相机每帧前推量
//   title 可选标注文字，chipF(30) 出现帧，chipX(0.66) / chipY(0.3) 文字位置（元素内比例）；en / chipColor 不再使用
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const srgb = hex => { const c = new THREE.Color(); c.setStyle(hex, THREE.SRGBColorSpace); const o = {}; c.getRGB(o, THREE.SRGBColorSpace); return new THREE.Vector3(o.r, o.g, o.b); };
const PAL = {
  teal: { base: '#0e2a36', color: '#86c2b4', colorL: '#6f9be0', hi: '#e6fff1' },
  gold: { base: '#10303a', color: '#b7e1d1', colorL: '#a9cdef', hi: '#f2fbf7' },
  blue: { base: '#0d2238', color: '#7fbcc4', colorL: '#7fa8dc', hi: '#e4f1ff' },
};

const FLOOR_V = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const EDGE = `uniform float uPixH, uPixW;
float edgeF(){ float y = gl_FragCoord.y / uPixH, x = gl_FragCoord.x / uPixW; return smoothstep(0.0, 0.1, y) * smoothstep(0.0, 0.09, 1.0 - y) * smoothstep(0.0, 0.06, x) * smoothstep(0.0, 0.06, 1.0 - x); }   // 上下边缘渐隐（代替 CSS mask，后者在截图时很贵）
`;
const FLOOR_F = EDGE + `
uniform float uT, uDen, uGlow, uFade, uFogK, uCore;
uniform vec3 uBase, uNet, uNetL, uHi;
uniform vec2 uFocus;
varying vec3 vW;
// 解析焦散：同一时间 t 下逐像素迭代，结果只由 (坐标, t) 决定
float caustic(vec2 q, float T){
  vec2 p = q - 250.0, i = p;
  float c = 1.0, inten = 0.005;
  for (int n = 0; n < 3; n++){
    float t = T * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c = 1.17 - pow(c / 3.0, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.0);
}
void main(){
  vec2 q = vW.xz * uDen;
#ifdef DISP
  vec3 cc = vec3(caustic(q, uT - 0.035), caustic(q, uT), caustic(q, uT + 0.035));
  float c = cc.g;
#else
  float c = caustic(q, uT); vec3 cc = vec3(c);
#endif
  float d = length(vW - cameraPosition);
  float fog = exp(-pow(max(d - 6.0, 0.0) * uFogK, 1.6));
  float pool = exp(-dot(vW.xz - uFocus, vW.xz - uFocus) * 0.012);   // 中心光池
  vec3 nc = mix(uNetL, uNet, smoothstep(0.15, 0.85, gl_FragCoord.x / uPixW));   // 左雾蓝 → 右薄荷
  vec3 net = mix(nc * 2.2, uHi * 1.6, smoothstep(0.3, 0.9, c));
#ifdef DISP
  net = mix(nc * 2.2, uHi * 1.6, smoothstep(0.3, 0.9, cc));
#endif
  float core = exp(-dot(vW.xz - uFocus, vW.xz - uFocus) * 0.5) * uCore;   // 光池中心：近白薄荷
  vec3 col = uBase * (0.75 + 0.9 * pool) + nc * 0.1 + net * cc * (0.7 + 1.6 * pool) * uGlow * uFade + uHi * core * (0.5 + 1.5 * c);
  col = 1.0 - exp(-col * 1.35);
  float a = (0.35 + 0.65 * fog) * (0.78 + 0.22 * pool) * edgeF();
  col *= 0.3 + 0.7 * fog;
  gl_FragColor = vec4(col * a, a);   // 预乘输出（画布本身是预乘的），远处压暗但不透成一片空黑
}`;
const RAY_V = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RAY_F = EDGE + `uniform float uA; uniform vec3 uC; varying vec2 vUv;
void main(){ float s = sin(3.14159 * vUv.x); float a = s * s * (0.3 + 0.7 * vUv.y) * smoothstep(0.0, 0.1, vUv.y) * uA * edgeF(); vec3 c = uC * a; gl_FragColor = vec4(c, a * 0.5); }`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const res = clamp(e.res ?? 0.6, 0.3, 1); r.setSize(Math.round(e.w * res), Math.round(e.h * res), false);
  const pixH = { value: Math.round(e.h * res) }, pixW = { value: Math.round(e.w * res) };   // 内部画布像素高度，用于边缘渐隐
  const P = Object.assign({}, PAL[e.palette] || PAL.teal); for (const k of ['base', 'color', 'hi']) if (e[k]) P[k] = e[k]; if (e.color) P.colorL = e.color;
  const R = rng(e.seed ?? 5);

  // 地面：放倒的大平面，着色器里算焦散；预乘 alpha 混合
  const floorM = new THREE.ShaderMaterial({ vertexShader: FLOOR_V, fragmentShader: FLOOR_F, transparent: true, depthWrite: false,
    defines: e.dispersion ? { DISP: 1 } : {},
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT: { value: 0 }, uDen: { value: e.density ?? 1.35 }, uGlow: { value: e.glow ?? 1 }, uFade: { value: 0 }, uFogK: { value: 0.026 }, uCore: { value: 0 }, uNetL: { value: srgb(P.colorL) }, uPixW: pixW,
      uBase: { value: srgb(P.base) }, uNet: { value: srgb(P.color) }, uHi: { value: srgb(P.hi) }, uFocus: { value: new THREE.Vector2(0, -6) }, uPixH: pixH } });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorM); floor.rotation.x = -Math.PI / 2; floor.position.z = -30; scene.add(floor);

  // 斜光柱：几块加性竖片，从上方斜插到地面，亮度随时间缓慢起伏
  const rays = [];
  if (e.rays !== false) {
    const rc = srgb(P.hi).lerp(srgb(P.color), 0.5);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.ShaderMaterial({ vertexShader: RAY_V, fragmentShader: RAY_F, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { uA: { value: 0 }, uC: { value: rc }, uPixH: pixH, uPixW: pixW } });
      const w = 1.6 + R() * 2.8, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 18), m);
      mesh.position.set(-8 + i * 4.2 + (R() - 0.5) * 2, 8, -8 - R() * 12); mesh.rotation.z = -0.32 + (R() - 0.5) * 0.08; mesh.rotation.y = (R() - 0.5) * 0.5;
      mesh.renderOrder = 2; scene.add(mesh); rays.push({ m, ph: R() * 6.28, w: 0.25 + R() * 0.35, k: 0.35 + R() * 0.4 });
    }
  }
  // 悬浮微粒：位置 = 初值 + 速度 × t，在盒子里取模循环（解析式）
  const NM = e.motes ?? 160, mp = new Float32Array(NM * 3), mot = [];
  for (let i = 0; i < NM; i++) mot.push([(R() - 0.5) * 30, R() * 10, -2 - R() * 26, (R() - 0.5) * 0.15, 0.08 + R() * 0.12]);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const moteM = new THREE.PointsMaterial({ color: new THREE.Color(P.hi), size: 0.09, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const motes = new THREE.Points(mg, moteM); motes.frustumCulled = false; motes.renderOrder = 3; scene.add(motes);

  let c = null;
  if (e.title) { const tx = h('div', 'tx-name', esc(e.title)); tx.style.position = 'absolute'; n.append(tx);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }), dot = svgEl('circle', { r: 4.5, fill: '#f2fbf7' }); svg.append(ln, dot);
    c = { tx, ln, dot, p: new THREE.Vector3(0, 0, -6) }; }
  const cam = new THREE.PerspectiveCamera(e.fov || 52, e.w / e.h, 0.1, 300);
  return { n, st: { noCenter: true, r, scene, cam, floorM, rays, mot, mg, moteM, c } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, floorM, rays, mot, mg, moteM, c } = st, W = e.w, H = e.h;
  const t = l / 30, T = t * (e.speed ?? 0.42) * 3 + 10;
  r.domElement.style.opacity = String(ease(l / 10));
  const U = floorM.uniforms; U.uT.value = T; U.uFade.value = 0.15 + 0.85 * ease(l / (e.fadeIn ?? 14));
  U.uCore.value = c ? ease((l - (e.chipF ?? 30) + 6) / 14) : 0;
  for (const y of rays) y.m.uniforms.uA.value = y.k * 0.9 * (0.55 + 0.45 * Math.sin(t * y.w * 2 + y.ph)) * ease((l - 6) / 24);
  const P = mg.attributes.position;
  mot.forEach((m, i) => { P.setXYZ(i, m[0] + Math.sin(t * 0.6 + i) * 0.3 + m[3] * t, ((m[1] + m[4] * t) % 10 + 10) % 10, m[2]); });
  P.needsUpdate = true; moteM.opacity = 0.7 * ease((l - 4) / 20);
  const tilt = (e.tilt ?? 35) * Math.PI / 180, z = 8 - l * (e.dolly ?? 0.012), hgt = 9;
  cam.position.set(0, hgt, z); cam.lookAt(0, 0, z - hgt / Math.tan(tilt)); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (c) {
    const f0 = e.chipF ?? 30, dr = ease((l - f0) / 10), q = ease((l - f0 - 5) / 10);
    const s = toScreen(c.p, cam, W, H), tx = (e.chipX ?? 0.66) * W, ty = (e.chipY ?? 0.3) * H, right = tx >= s[0];
    for (const [k, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (tx - s[0]) * dr, y2: s[1] + (ty - s[1]) * dr, opacity: dr > 0 ? 1 : 0 })) c.ln.setAttribute(k, String(v));
    c.dot.setAttribute('cx', String(s[0])); c.dot.setAttribute('cy', String(s[1])); c.dot.setAttribute('opacity', dr > 0 ? '1' : '0');
    Object.assign(c.tx.style, { display: q > 0 ? '' : 'none', left: (tx + (right ? 14 : -14)) + 'px', top: ty + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(q) });
  }
}
