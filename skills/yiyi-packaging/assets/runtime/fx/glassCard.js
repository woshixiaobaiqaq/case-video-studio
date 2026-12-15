// glassCard：液态玻璃卡片（一条关键结论 / 价格、数据卡“浮起来”；垫截图时当放大镜式聚焦）。
// 学自 threejs.cc「Liquid DOM」（liquid-dom-showcase.vercel.app，原作 WebGPU/WGSL、无许可证声明）：只借算法，代码自写成 GLSL。
// 做法：整块元素画布一个全屏三角形，片元里解析地算“背景”（与全局点阵对齐的细点阵 + 几团配色柔光 / 或一张图），
//   卡片内部：圆角矩形 SDF → 边带内凸方圆高度剖面 h(x)=sqrt(1-(1-x)^4) → 法线 → refract 求像素位移，
//   R/G/B 三通道用 ior±dispersion 各折射一次（细彩边），中间磨砂（点阵抹平、图用预模糊版），混白 tint，最外圈两道镜像高光。
//   卡外：只输出柔光 / 图（预乘 alpha），点阵由页面底色给，卡片下方一圈软投影。
// 逐帧状态只由帧号决定：入场“圆点 → 胶囊 → 卡片”、扫光（光向角）、放大镜移动全是 f 的解析函数。
// 参数：card {w,h,cx,cy}（元素内像素，默认居中）、radius、bezel、thickness、ior、dispersion、tint、frost、
//       grow [fa,fb]、sweep [fa,fb]、lens {from:[cx,cy], to:[cx,cy], f:[fa,fb]}、
//       img（images 键，可选；imgBox [x,y,w,h] 元素内像素，等比铺满；dim 卡片中部压暗，垫图时默认 0.5）、orbs [{x,y,r,color,a}]（不给图时的背景色团）、
//       title / value / note（卡内文字）、textAt（文字出现帧）。en 不再显示（2.1.0：不放英文小标签，也不放黄色短横条）。
// 2.1.0（2026-11-22 审美样张 批次1/glassCard 移植）：默认外观换成 3D 实体玻璃板——
//   一块有厚度的磨砂玻璃斜着浮在一张“格子盘”上方：先把没有玻璃的场景渲到一张图上，玻璃按法线偏移去采样它（自写折射 + 磨砂 + 边缘亮边，
//   不用 MeshPhysicalMaterial.transmission，软件渲染下那个会成灰板）；卡上的字画成贴图贴在玻璃正面，大数字是宋体浅色渐变，单位小号灰字挂在右下。
//   盘面：cols×rows 个小格，颜色从左到右沿“浅雾蓝 → 薄荷绿”色阶过渡；前沿几枚发亮的小片是被讲的那几格，上方一层同色柔光。
//   暖白主光带柔和阴影（玻璃在盘面上有落影）+ 冷色轮廓光。
//   新增可选参数 board { cols, rows, labels:[每列一个中文名], lit:发亮小片数 }；card.w/h 只取宽高比，radius / thickness / ior / dispersion / tint 仍然生效。
//   旧的 2D 液态玻璃写法保留给三种情况：appearance:"pastel-overlay"、垫图（img）、放大镜（lens）；或显式写 look:"flat"。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, stage, isPastelOverlay, TEXT } from '../three3d.js';

const TEX = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'glassCard' && e.img && !TEX[e.img]) {
    const t = await L.loadAsync('assets/' + e.img + '.jpg');
    // 预模糊一份：卡片中部磨砂时采样它（只在加载时做一次，不逐帧模糊）
    const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.filter = `blur(${Math.max(6, Math.round(im.width / 90))}px)`; g.drawImage(im, 0, 0);
    TEX[e.img] = { sharp: t, blur: new THREE.CanvasTexture(c) };
  }
}

const css = document.createElement('style');
css.textContent = `.gcTxt{position:absolute;display:flex;flex-direction:column;justify-content:center;padding:0 64px;box-sizing:border-box;pointer-events:none}
/* 字体颜色走公共文字规范（.tx-name / .tx-num / .tx-note），这里只留行距 */
.gcTxt .t{margin-top:14px}
.gcTxt .v{margin-top:10px}
.gcTxt .nt{margin-top:16px}`;
document.head.append(css);

const MAXO = 4;
const FRAG = `
precision highp float;
uniform vec2 uRes;            // 画布像素
uniform vec3 uDots;           // 元素在页面的 x、y，点阵横向滚动量（与全局 #bg.dots 对齐）
uniform vec4 uRect;           // 卡片中心 xy、半宽半高（像素，左上为原点）
uniform float uRadius, uBezel, uThick, uIor, uDisp, uTint, uLight, uFrost, uShow, uDim;
uniform vec4 uOrb[${MAXO}];   // 色团：x, y, 半径, 强度
uniform vec3 uOrbC[${MAXO}];
uniform float uUseImg;
uniform vec4 uImgBox;         // 图片框 x, y, w, h（像素）
uniform vec2 uImgS;           // 等比铺满（cover）时的 uv 缩放
uniform sampler2D uImg, uImgBlur;

float sdR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// 凸方圆剖面：返回 (高度, 斜率)
vec2 squircle(float x){ float u = 1. - clamp(x, 0., 1.); float s = max(1. - pow(u, 4.), 1e-4); return vec2(sqrt(s), 2. * pow(u, 3.) / sqrt(s)); }
vec2 disp(vec3 n, float ior, float hh){ vec3 r = refract(vec3(0., 0., -1.), n, 1. / max(ior, 1.0001)); return r.xy / max(-r.z, 1e-3) * hh * uThick; }

// 背景层（不含点阵）：预乘 rgb + a；k=1 取磨砂版
vec4 layer(vec2 px, float k){
  vec4 o = vec4(0.);
  for (int i = 0; i < ${MAXO}; i++){
    vec2 d = (px - uOrb[i].xy) / max(uOrb[i].z * (1. + .35 * k), 1.);
    float g = exp(-dot(d, d) * 1.6) * uOrb[i].w;
    o.rgb += uOrbC[i] * g; o.a += g * .9;
  }
  o.a = clamp(o.a, 0., 1.); o.rgb = min(o.rgb, vec3(1.));
  if (uUseImg > .5){
    vec2 q = (px - uImgBox.xy) / uImgBox.zw;
    vec2 t = (q - .5) * uImgS + .5;
    float inb = step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.);
    vec3 im = mix(texture2D(uImg, vec2(t.x, 1. - t.y)).rgb, texture2D(uImgBlur, vec2(t.x, 1. - t.y)).rgb, k);
    o = mix(o, vec4(im, 1.), inb);
  }
  return o;
}
// 页面点阵（#070707 底、#3a3a3a 点、22×20.5 栅格）；k=1 时抹平成均值
float dots(vec2 px, float k){
  vec2 q = px + uDots.xy + vec2(uDots.z, 0.);
  vec2 c = mod(q, vec2(22., 20.5)) - vec2(11., 10.25);
  float dd = smoothstep(1.5, 1.1, length(c));
  return mix(.027 + .2 * dd, .03, k);
}
vec3 full(vec2 px, float k){
  vec4 L = layer(px, k);
#ifdef PASTEL_OVERLAY
  vec3 mist = mix(vec3(.81, .91, .98), vec3(.81, .95, .89), clamp(px.x / uRes.x, 0., 1.));
  return mist * (1. - L.a) + L.rgb;
#else
  return vec3(dots(px, k)) * (1. - L.a) + L.rgb;
#endif
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
#ifdef PASTEL_OVERLAY
  vec4 outside = vec4(0.);
#else
  vec4 outside = layer(px, 0.);
#endif
  vec2 p = px - uRect.xy;
  float d = sdR(p, uRect.zw, uRadius);
#ifndef PASTEL_OVERLAY
  // 卡片下方软投影
  float sh = (1. - smoothstep(-20., 70., sdR(p - vec2(0., 26.), uRect.zw, uRadius))) * .55 * uShow;
  outside.a = outside.a + sh * (1. - outside.a);
#endif
  float fill = (1. - smoothstep(-1., 1., d)) * step(.001, uShow);
  if (fill <= 0.) { gl_FragColor = outside; return; }
  vec2 e = vec2(1., 0.);
  vec2 g = normalize(vec2(sdR(p + e.xy, uRect.zw, uRadius) - sdR(p - e.xy, uRect.zw, uRadius),
                          sdR(p + e.yx, uRect.zw, uRadius) - sdR(p - e.yx, uRect.zw, uRadius)) + 1e-6);   // 朝外
  float inward = -d, bz = min(uBezel, min(uRect.z, uRect.w) * .9);
  vec2 hs = squircle(inward / bz);
  float hh = inward > bz ? 1. : hs.x, sl = inward > bz ? 0. : hs.y;
  vec3 n = normalize(vec3(g * sl, 1.));
  float k = uFrost * smoothstep(bz * .3, bz * 1.5, inward);   // 边带清晰（能看到被弯折的点阵）、中部磨砂
  // 符号：负号 = 边带把卡外的背景弯进来（液态玻璃的观感）
  vec3 col = vec3(full(px - disp(n, uIor + uDisp, hh), k).r,
                  full(px - disp(n, uIor, hh), k).g,
                  full(px - disp(n, uIor - uDisp, hh), k).b);
  col *= 1. - uDim * k;          // 垫截图时卡片中部压暗，保证卡内白字可读
  col = mix(col, vec3(1.), uTint);
  // 顶部一层很淡的反光，底部略压暗：玻璃有厚度
  col += .05 * (1. - smoothstep(-uRect.w, uRect.w * .2, p.y));
#ifndef PASTEL_OVERLAY
  col *= 1. - .12 * smoothstep(0., uRect.w, p.y);
#endif
  vec2 L = vec2(cos(uLight), sin(uLight));
  float rim = 1. - smoothstep(0., bz * .45, inward);
  float spec = pow(max(dot(g, L), 0.), 6.) + .55 * pow(max(dot(g, -L), 0.), 6.);
  col += spec * rim * .6 + rim * .05;
  col += (1. - smoothstep(0., 1.6, abs(inward - 1.2))) * .12;   // 一圈细亮边
  col = clamp(col, 0., 1.);
#ifdef PASTEL_OVERLAY
  float faceAlpha = .52 + .18 * rim;
  gl_FragColor = mix(outside, vec4(col * faceAlpha, faceAlpha), fill * uShow);
#else
  gl_FragColor = mix(outside, vec4(col, 1.), fill * uShow);
#endif
}`;

const hex2 = c => new THREE.Color(c);

const use3d = e => !isPastelOverlay(e) && !e.img && !e.lens && e.look !== 'flat';

export function build(e) {
  if (use3d(e)) return build3d(e);
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const r = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H, false); Object.assign(r.domElement.style, { width: W + 'px', height: H + 'px' });
  n.append(r.domElement);
  const pastel = isPastelOverlay(e);
  const C = e.card || {}, cw = C.w ?? (pastel ? W * .89 : 900), ch = C.h ?? (pastel ? H * .58 : 600);
  const orbs = (pastel ? [] : e.orbs || (e.img ? [] : [
    { x: W * 0.16, y: H * 0.3, r: 300, color: '#7fa8dc', a: 0.95 },
    { x: W * 0.9, y: H * 0.7, r: 260, color: '#7fbcc4', a: 1 },
    { x: W * 0.72, y: H * 0.22, r: 170, color: '#93c4ee', a: 0.95 },
  ])).slice(0, MAXO);
  const U = {
    uRes: { value: new THREE.Vector2(W, H) }, uDots: { value: new THREE.Vector3(e.x, e.y, 0) }, uRect: { value: new THREE.Vector4() },
    uRadius: { value: 0 }, uBezel: { value: e.bezel ?? 38 }, uThick: { value: e.thickness ?? 90 }, uIor: { value: e.ior ?? 1.5 },
    uDisp: { value: e.dispersion ?? 0.025 }, uTint: { value: e.tint ?? (pastel ? 0.14 : 0.1) }, uLight: { value: 0 }, uFrost: { value: e.frost ?? 1 }, uShow: { value: 0 }, uDim: { value: pastel ? 0 : e.dim ?? (e.img ? 0.5 : 0) }, uImgS: { value: new THREE.Vector2(1, 1) },
    uOrb: { value: Array.from({ length: MAXO }, () => new THREE.Vector4(0, 0, 1, 0)) }, uOrbC: { value: Array.from({ length: MAXO }, () => new THREE.Color(0)) },
    uUseImg: { value: e.img && TEX[e.img] ? 1 : 0 }, uImgBox: { value: new THREE.Vector4(...(e.imgBox || [60, 80, W - 120, H - 160])) },
    uImg: { value: e.img && TEX[e.img] ? TEX[e.img].sharp : null }, uImgBlur: { value: e.img && TEX[e.img] ? TEX[e.img].blur : null },
  };
  orbs.forEach((o, i) => U.uOrbC.value[i].copy(hex2(o.color)));
  if (U.uUseImg.value) {   // cover：按图片与框的宽高比裁中间
    const im = TEX[e.img].sharp.image, B = U.uImgBox.value, A = B.z / B.w, a = im.width / im.height;
    U.uImgS.value.set(a > A ? A / a : 1, a > A ? 1 : a / A);
  }
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG, defines: pastel ? { PASTEL_OVERLAY: 1 } : {},
    blending: THREE.NoBlending, depthTest: false, depthWrite: false, transparent: false });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const tri = new THREE.Mesh(geo, mat); tri.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(tri);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const txt = h('div', 'gcTxt', `${e.title ? `<div class="t tx-name" style="font-size:66px;line-height:1.1;white-space:normal">${esc(e.title)}</div>` : ''}${e.value ? `<div class="v tx-num" style="font-size:150px">${esc(e.value)}</div>` : ''}${e.note ? `<div class="nt tx-note" style="font-size:32px">${esc(e.note)}</div>` : ''}`);
  Object.assign(txt.style, { width: cw + 'px', height: ch + 'px' }); n.append(txt);
  return { n, st: { noCenter: true, r, scene, cam, U, orbs, txt, parts: [...txt.children], cw, ch } };
}

export function update(e, st, f, l) {
  if (st.is3d) return update3d(e, st, f, l);
  const { r, scene, cam, U, orbs, txt, parts, cw, ch } = st, W = e.w, H = e.h, C = e.card || {};
  // 点阵与页面底色同步滚动（engine：background-position = -26.4 * f / 30）
  U.uDots.value.z = 26.4 * f / 30;
  // 色团缓慢漂移（解析式）
  orbs.forEach((o, i) => U.uOrb.value[i].set(o.x + 40 * Math.sin(l / 70 + i * 2.1), o.y + 30 * Math.cos(l / 90 + i * 1.3), o.r, (o.a ?? 0.8) * ease(l / 14)));
  // 卡片位置：放大镜模式在 lens.f 区间内插值
  let cx = C.cx ?? W / 2, cy = C.cy ?? H * 0.47;
  if (e.lens) { const [fa, fb] = e.lens.f, q = ease((f - fa) / Math.max(1, fb - fa)); cx = e.lens.from[0] + (e.lens.to[0] - e.lens.from[0]) * q; cy = e.lens.from[1] + (e.lens.to[1] - e.lens.from[1]) * q; }
  // 入场：圆点 → 横向长成胶囊 → 纵向长成卡片
  const [g0, g1] = e.grow || [e.f0 + 2, e.f0 + 26], gd = Math.max(6, g1 - g0), dot = 46;
  const appear = back(clamp((f - g0) / (gd * 0.22)));
  const hw = (dot + (cw / 2 - dot) * back(clamp((f - g0 - gd * 0.18) / (gd * 0.45)))) * appear;
  const hh = (dot + (ch / 2 - dot) * back(clamp((f - g0 - gd * 0.5) / (gd * 0.5)))) * appear;
  U.uShow.value = clamp((f - g0) / 3);
  U.uRect.value.set(cx, cy, Math.max(hw, 1), Math.max(hh, 1));
  U.uRadius.value = Math.min(e.radius ?? 52, hw, hh);
  // 扫光：边缘高光的光向从左上 (-135°) 转到右下 (45°)
  const [s0, s1] = e.sweep || [e.f0 + 28, e.f0 + 64];
  U.uLight.value = (-135 + 180 * ease((f - s0) / Math.max(1, s1 - s0))) * Math.PI / 180;
  r.render(scene, cam);
  // 卡内文字：卡片长好以后逐行升起
  const t0 = e.textAt ?? (g1 - 2);
  Object.assign(txt.style, { left: (cx - cw / 2) + 'px', top: (cy - ch / 2) + 'px', display: f >= t0 ? '' : 'none' });
  parts.forEach((p, i) => { const q = ease((f - t0 - i * 4) / 10); p.style.opacity = String(q); p.style.transform = `translateY(${26 * (1 - q)}px)`; });
}

// ───────────── 3D 实体玻璃板（默认外观） ─────────────
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const ENV = 0.55;   // r160 没有 scene.environmentIntensity，改在材质上压环境光
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: ENV, ...o });
let GLOW = null;
const glowTex = () => { if (GLOW) return GLOW; const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'); const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.45, 'rgba(150,181,216,.16)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW; };

const GVS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec2 uSize; uniform vec3 lightV; uniform float uOff, uDisp, uTint; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec4 tap(vec2 uv){ vec4 acc = vec4(0.0);
  for (int i = 0; i < 24; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 24.0); vec2 d = vec2(cos(a), sin(a)) * rr * 7.0 / res; acc += texture2D(tScene, uv + d); }
  return acc / 24.0; }
void main(){
  vec3 n = normalize(vN), v = normalize(vV); vec2 uv = gl_FragCoord.xy / res;
  vec2 off = -n.xy * uOff;
  vec4 acc = tap(uv + off);
  // 边缘一点色散：只在法线偏离正面的地方（圆角边）另取两次，红蓝各偏一点
  float edge = step(0.02, length(n.xy)) * step(0.0005, uDisp);
  if (edge > 0.5) { acc.r = tap(uv + off * (1.0 + uDisp * 1.2)).r; acc.b = tap(uv + off * (1.0 - uDisp * 1.2)).b; }
  float ndv = max(dot(n, v), 0.0), fres = pow(1.0 - ndv, 2.6);
  float spec = pow(max(dot(n, normalize(lightV + v)), 0.0), 90.0);
  float gx = clamp(vP.x / uSize.x + 0.5, 0.0, 1.0); vec3 tint = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), gx);
  vec3 col = acc.rgb * mix(vec3(1.0), tint, uTint) + tint * (0.05 + 0.07 * (vP.y / uSize.y + 0.5)) + fres * tint * 1.15 + spec * vec3(2.0, 2.1, 2.1);
  gl_FragColor = vec4(col, clamp(max(acc.a, 0.3) + fres + spec, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function build3d(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const R = rng(e.seed ?? 3), B = e.board || {}, C = e.card || {};
  const tex = cv => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t; };
  const glow = (w, hh) => new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  // ---------- 底下的格子盘：横版画面里把盘和卡一起加宽，物体占到元素框宽度的六成半以上 ----------
  const COLS = B.cols ?? 7, ROWS = B.rows ?? 24, BW = 5.2 * clamp((W / H) / 1.16, 1, 1.45), BD = 5.6, Z0 = -3.0;
  const cw = BW / COLS, rd = BD / ROWS;
  const baseM = M(0x10151b, { metalness: 0.45, roughness: 0.5 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(BW + 0.5, 0.14, BD + 0.9, 2, 0.05), baseM); base.position.set(0, -0.07, Z0 + BD / 2 + 0.2); base.castShadow = base.receiveShadow = true; scene.add(base);
  const num = parseFloat(String(e.value ?? '').replace(/,/g, ''));
  const NL = Math.max(0, Math.min(COLS * 4, B.lit ?? (Number.isInteger(num) && num > 0 && num <= COLS * 4 ? num : 12)));
  const perCol = Math.max(1, Math.ceil(NL / Math.max(1, COLS - 1))), litCols = Math.ceil(NL / perCol);
  const tileM = M(0xffffff, { metalness: 0.3, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const mkInst = hh => { const g = new RoundedBoxGeometry(cw - 0.07, hh, rd - 0.05, 2, 0.012); g.translate(0, hh / 2, 0); const m = new THREE.InstancedMesh(g, tileM, COLS * ROWS); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };
  const hi = mkInst(0.07), lo = mkInst(0.035), tiles = [], chips = [];
  const chipM = M(0xe6f7f1, { roughness: 0.3, clearcoat: 1, emissive: 0xb7e1d1, emissiveIntensity: 0.85 });
  const chipG = new RoundedBoxGeometry(cw * 0.42, 0.07, rd - 0.07, 2, 0.012); chipG.translate(0, 0.035, 0);
  for (let cI = 0; cI < COLS; cI++) for (let k = 0; k < ROWS; k++) {
    // 每列从后往前：前三成是空的（暗），中段前五列多半是亮格，其余零星亮格
    const sleep = k < ROWS * 0.29, work = cI < COLS - 2 && k >= ROWS * 0.375 && k < ROWS * 0.79, busy = sleep ? false : work ? R() < 0.82 : R() < 0.3;
    const hot = busy && work && R() < 0.3, tc = (cI + 0.5) / COLS + ((k >> 2) * 4 / ROWS - 0.5) * 0.12;
    const mesh = busy ? hi : lo, id = mesh.count++, x = -BW / 2 + cw * (cI + 0.5), z = Z0 + rd * (k + 0.5);
    mesh.setColorAt(id, ramp(tc, busy ? (hot ? 0.8 : 0.42) : sleep ? 0.07 : 0.16));
    tiles.push({ mesh, id, x, z, d: cI * 1.1 + (ROWS - 1 - k) * 0.28 });
    const j = ROWS - 1 - k;
    if (cI < litCols && j < perCol && cI * perCol + j < NL) { const c = new THREE.Mesh(chipG, chipM); c.position.set(x, busy ? 0.07 : 0.035, z); c.receiveShadow = true; scene.add(c); chips.push({ c, d: cI * 2 + j }); }
  }
  hi.instanceColor && (hi.instanceColor.needsUpdate = true); lo.instanceColor && (lo.instanceColor.needsUpdate = true);
  const g1 = glow(cw * Math.max(1, litCols) * 1.25, 1.9); g1.rotation.x = -Math.PI / 2; g1.position.set(-BW / 2 + cw * litCols / 2, 0.2, Z0 + BD - rd * perCol / 2); scene.add(g1);
  let labM = null;
  if (Array.isArray(B.labels) && B.labels.length) {   // 盘面前沿印的一行小字（每列一个中文名）
    const cv = document.createElement('canvas'); cv.width = 2080; cv.height = 120; const c = cv.getContext('2d'), fs = Math.min(64, 2080 / COLS * 0.6 / Math.max(1, ...B.labels.map(s => [...String(s)].length)) * 2);
    c.font = `${TEXT.sansWeight} ${fs}px ${TEXT.sans}`; c.fillStyle = TEXT.note; c.textAlign = 'center'; c.textBaseline = 'middle';
    B.labels.slice(0, COLS).forEach((s, i) => c.fillText(String(s), 2080 / COLS * (i + 0.5), 60));
    labM = new THREE.Mesh(new THREE.PlaneGeometry(BW, BW * 120 / 2080), new THREE.MeshBasicMaterial({ map: tex(cv), transparent: true, depthWrite: false, opacity: 0 })); labM.rotation.x = -Math.PI / 2; labM.position.set(0, 0.004, Z0 + BD + 0.24); scene.add(labM);
  }
  // ---------- 玻璃卡 ----------
  const CW = BW * 0.96, CH = clamp(CW * (C.h ?? 620) / (C.w ?? 900), 2.8, 3.6), CT = 0.36 * clamp((e.thickness ?? 95) / 95, 0.5, 1.6), RAD = Math.min(0.15 * (e.radius ?? 54) / 54, CT / 2 - 0.01, 0.4);
  const card = new THREE.Group(); scene.add(card);
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const glassMat = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS,
    uniforms: { tScene: { value: rt.texture }, res: { value: new THREE.Vector2(W, H) }, uSize: { value: new THREE.Vector2(CW, CH) }, lightV: { value: new THREE.Vector3() },
      uOff: { value: 0.085 * clamp(((e.ior ?? 1.5) - 1) / 0.5, 0, 2) }, uDisp: { value: e.dispersion ?? 0.025 }, uTint: { value: clamp((e.tint ?? 0.1) * 5, 0, 1) } } });
  const glass = new THREE.Mesh(new RoundedBoxGeometry(CW, CH, CT, 10, RAD), glassMat); card.add(glass);
  { const rr = (w, hh, rad, P) => { P.moveTo(-w / 2 + rad, -hh / 2); P.lineTo(w / 2 - rad, -hh / 2); P.absarc(w / 2 - rad, -hh / 2 + rad, rad, -Math.PI / 2, 0); P.lineTo(w / 2, hh / 2 - rad); P.absarc(w / 2 - rad, hh / 2 - rad, rad, 0, Math.PI / 2); P.lineTo(-w / 2 + rad, hh / 2); P.absarc(-w / 2 + rad, hh / 2 - rad, rad, Math.PI / 2, Math.PI); P.lineTo(-w / 2, -hh / 2 + rad); P.absarc(-w / 2 + rad, -hh / 2 + rad, rad, Math.PI, Math.PI * 1.5); return P; };
    const m = new THREE.Mesh(new THREE.ShapeGeometry(rr(CW, CH, RAD + 0.01, new THREE.Shape())), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); m.castShadow = true; card.add(m); }   // 影子代理：卡片在盘面上的落影
  // 卡上的字：一张贴图，分成 小字行 / 大数字 / 备注 三条，各自淡入
  const TH = 1525, TW = Math.round(TH * CW / CH), cv = document.createElement('canvas'); cv.width = TW; cv.height = TH; const c = cv.getContext('2d');
  c.textBaseline = 'alphabetic';
  if (e.title) { c.font = `${TEXT.sansWeight} 104px ${TEXT.sans}`; c.letterSpacing = '6px'; c.fillStyle = '#ffffff'; c.fillText(String(e.title), 190, 300, TW - 380); }
  if (e.value != null && e.value !== '') {
    const mt = String(e.value).match(/^\s*([+\-]?[\d.,]*\d[\d.,]*[%％+]?)\s*(.*)$/), big = mt ? mt[1] : String(e.value), unit = mt ? mt[2] : '';
    const SERIF = TEXT.serif, isNum = !!mt;
    let fs = 980; const meas = () => { c.font = `400 ${fs}px ${SERIF}`; c.letterSpacing = isNum ? `${-fs * 0.051}px` : '0px'; const a = c.measureText(big).width; c.font = `400 ${fs * 0.194}px ${SERIF}`; c.letterSpacing = '0px'; return [a, c.measureText(unit).width]; };
    let [nw, uw] = meas(); const room = TW - 300; if (nw + 30 + uw > room) { fs *= room / (nw + 30 + uw); [nw, uw] = meas(); }
    const tg = c.createLinearGradient(150, 0, 150 + Math.max(1150, nw), 0); tg.addColorStop(0, TEXT.grad[0]); tg.addColorStop(0.55, TEXT.grad[1]); tg.addColorStop(1, TEXT.grad[2]);
    c.font = `400 ${fs}px ${SERIF}`; c.letterSpacing = isNum ? `${-fs * 0.051}px` : '0px'; c.fillStyle = tg; c.shadowColor = 'rgba(169,216,222,.5)'; c.shadowBlur = 40; c.fillText(big, 150, 1270); c.shadowBlur = 0;
    if (unit) { c.font = `400 ${fs * 0.194}px ${SERIF}`; c.letterSpacing = '0px'; c.fillStyle = TEXT.note; c.fillText(unit, 150 + nw + 30, 1262); }
  }
  if (e.note) { c.font = `${TEXT.sansWeight} 70px ${TEXT.sans}`; c.letterSpacing = '4px'; c.fillStyle = 'rgba(210,215,222,.78)'; c.fillText(String(e.note), 190, 1432, TW - 380); }
  const map = tex(cv), bands = [[0, 420], [420, 1335], [1335, TH]].map(([y0, y1]) => {
    const g = new THREE.PlaneGeometry(CW, CH * (y1 - y0) / TH), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (uv.getY(i) > 0.5 ? y0 : y1) / TH);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 })); m.userData.y = CH / 2 - CH * (y0 + y1) / 2 / TH; m.position.set(0, m.userData.y, CT / 2 + 0.004); m.renderOrder = 5; card.add(m); return m; });
  // 字在玻璃背面的一层暗影：只在第一遍渲染里出现，被玻璃折射、磨砂后成为字的厚度感
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(CW, CH), new THREE.MeshBasicMaterial({ map, color: 0x000000, transparent: true, opacity: 0, depthWrite: false })); inner.position.z = -CT / 2; card.add(inner);
  // ---------- 落地阴影 + 灯 ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.5; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(3.2, 9, -4.2); key.castShadow = true; const sc = Math.max(7, BW / 2 + 3.5);
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  // ---------- 镜头：样张的俯视角度；按物体包围点自动定距离和对准点，铺到元素框约 94% ----------
  const cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 200);
  const REST = { p: new THREE.Vector3(-0.1, 1.9, -0.35), rx: -0.72, ry: 0.16 };
  card.position.copy(REST.p); card.rotation.set(REST.rx, REST.ry, 0, 'YXZ'); card.updateMatrixWorld(true);
  const pts = [];
  for (const x of [-1, 1]) for (const z of [Z0 - 0.25, Z0 + BD + 0.65]) pts.push(new THREE.Vector3(x * (BW / 2 + 0.25), 0, z));
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(new THREE.Vector3(x * CW / 2, y * CH / 2, z * CT / 2).applyMatrix4(card.matrixWorld));
  const DIR = new THREE.Vector3(-3.05, 13.05, 11.3).normalize(), look = new THREE.Vector3(0.15, 1.1, 0.5); let dist = 20;
  const v = new THREE.Vector3(), rt3 = new THREE.Vector3(), up3 = new THREE.Vector3();
  for (let it = 0; it < 14; it++) {
    cam.position.copy(look).addScaledVector(DIR, dist); cam.lookAt(look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pts) { v.copy(p).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    rt3.setFromMatrixColumn(cam.matrixWorld, 0); up3.setFromMatrixColumn(cam.matrixWorld, 1);
    const th = Math.tan(12 * Math.PI / 180) * dist;
    look.addScaledVector(rt3, (x0 + x1) / 2 * th * W / H).addScaledVector(up3, (y0 + y1) / 2 * th);
    dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / 0.94;
  }
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, rt, card, glass, glassMat, bands, inner, tiles, hi, lo, chips, g1, labM, key, REST, DIR, look, dist, o: new THREE.Object3D(), lv: new THREE.Vector3() } };
}

function update3d(e, st, f, l) {
  const { r, scene, cam, rt, card, glass, glassMat, bands, inner, tiles, hi, lo, chips, g1, labM, key, REST, DIR, look, dist, o, lv } = st;
  r.domElement.style.opacity = String(ease(l / 6));
  // 盘面：小格从左后往右前一层层长出来
  for (const t of tiles) { const q = ease((l - 1 - t.d) / 8); o.position.set(t.x, 0, t.z); o.scale.set(1, Math.max(0.03, q), 1); o.updateMatrix(); t.mesh.setMatrixAt(t.id, o.matrix); }
  hi.instanceMatrix.needsUpdate = lo.instanceMatrix.needsUpdate = true;
  if (labM) labM.material.opacity = ease((l - 10) / 12);
  // 玻璃卡入场（沿用 grow 区间）：从贴着盘面的一小块，长大、抬起、立到样张里的角度
  const [g0, g1f] = e.grow || [e.f0 + 2, e.f0 + 26], gd = Math.max(6, g1f - g0);
  const a = clamp((f - g0) / gd), sx = back(clamp(a / 0.6)), sy = back(clamp((a - 0.25) / 0.75)), lift = ease(a);
  const show = f >= g0;
  card.position.set(REST.p.x, 0.5 + (REST.p.y - 0.5) * lift + 0.035 * Math.sin(l / 26), REST.p.z);
  card.rotation.set(-1.25 + (REST.rx + 1.25) * lift, REST.ry * lift, 0, 'YXZ');
  card.scale.set(Math.max(0.02, 0.12 + 0.88 * sx), Math.max(0.02, 0.1 + 0.9 * sy), 1);
  card.visible = show;
  // 卡上的字：卡片立好以后逐条升起
  const t0 = e.textAt ?? (g1f - 2); let tq = 0;
  bands.forEach((m, i) => { const q = ease((f - t0 - i * 4) / 10); m.material.opacity = q; m.position.y = m.userData.y - 0.14 * (1 - q); tq = Math.max(tq, q); });
  // 被讲的那几格：字出来以后一枚枚亮起
  const tc = t0 + 8; let cq = 0;
  for (const c of chips) { const q = clamp((f - tc - c.d * 1.2) / 7); c.c.visible = q > 0; c.c.scale.setScalar(Math.max(0.01, back(q))); cq += q; }
  g1.material.opacity = chips.length ? cq / chips.length : 0;
  // 镜头：样张角度，极慢地横移一点并推近
  const yaw = 0.035 * Math.sin(l / 70), d = dist * (1.05 - 0.05 * ease(l / 150));
  lv.copy(DIR).applyAxisAngle(o.up, yaw);
  cam.position.copy(look).addScaledVector(lv, d); cam.lookAt(look); cam.updateMatrixWorld();
  // 扫光（沿用 sweep 区间）：边缘高光的光向扫过一遍，停在主光方向
  const [s0, s1] = e.sweep || [e.f0 + 28, e.f0 + 64], sw = (1 - ease((f - s0) / Math.max(1, s1 - s0))) * -1.5;
  lv.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse);
  const cs = Math.cos(sw), sn = Math.sin(sw); glassMat.uniforms.lightV.value.set(lv.x * cs - lv.y * sn, lv.x * sn + lv.y * cs, lv.z);
  // 第一遍：不带玻璃和字的场景（带字的背面暗影）渲到图上；第二遍：正式画面，玻璃去采样第一遍
  glass.visible = false; for (const m of bands) m.visible = false; inner.visible = true; inner.material.opacity = 0.55 * tq;
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  glass.visible = true; for (const m of bands) m.visible = true; inner.visible = false;
  r.render(scene, cam);
}
