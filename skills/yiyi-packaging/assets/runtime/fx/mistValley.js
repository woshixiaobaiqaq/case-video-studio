// mistValley：雾谷层峦（情绪段 / “前路不明、信息差、看不清的机会” / 章节转场：雾升起盖满画面）。
// 学自 threejs.cc「Custom Height Fog」「Fog Scattering」（three 官方 WebGPU 例：地面雾带 + 距离雾，雾顶被噪声抬压成丝）
// 与极光案例的 ridge() 脊噪声（1-|2n-1| 多层叠加）。按技术笔记的省钱做法：不做 3D 地形 + 体积雾，
// 改成 N 层山脊剪影（JS 预算轮廓）+ 每层底部雾化 + 2 条噪声雾带 + 可选“雾升起”幕；正交相机按像素铺。代码自写。
// 2.1.0 外观（2026-11-22 审美规范 r5）：层峦从远处的雾蓝连续过渡到近处的薄荷再压到深雾蓝（不再是灰绿和纯黑），同一层从左到右略偏蓝 → 偏绿；雾是蓝青色；
// 天空铺到画面顶部，四边渐隐；那轮日 / 月是近白薄荷（被讲的那个点）；标注 = 一根细线从它引出 + 一行中文（统一文字 .tx-name）。
// 参数：layers(7)、seed、ridgeAmp、top、bottom、push、drift、bandsAfter、fogBand {drift, op}、rise [起, 止]、bottomFade、topFade(0.1)、sideFade(0.05)、
//       sun {color, x, y, r} | false、near / far / fog（颜色，可选覆盖；默认按规范色阶）、text 标注文字、chipAt 出现帧、chipX / chipY 文字位置比例（默认在日轮左上方）。停用：en、color。
import { THREE, clamp, ease, esc, h, svgEl, stage, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function noise1(seed) { const R = rng(seed), v = Array.from({ length: 512 }, R); return x => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return v[i & 511] * (1 - k) + v[(i + 1) & 511] * k; }; }

const LAYER_VS = 'attribute float aD; uniform float uW; varying float vD, vY, vX; void main(){ vD = aD; vY = -position.y; vX = clamp(position.x / uW, 0., 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const LAYER_FS = `uniform vec3 uCol, uFog, uRim; uniform float uFogAmt, uY0, uY1, uOp; varying float vD, vY, vX;
void main(){
  float rim = exp(-vD / 3.) * .5;                                   // 山脊一道细亮边（逆光）
  float mist = smoothstep(uY0, uY1, vY) * uFogAmt;                  // 高度雾：按绝对高度，越低越浓（雾积在谷底）
  vec3 c = mix(uCol, uFog, mist) * mix(vec3(.92, .98, 1.10), vec3(.98, 1.07, .96), vX) + uRim * rim;   // 左偏雾蓝 → 右偏薄荷
  gl_FragColor = vec4(c, uOp);
 
  #include <colorspace_fragment>
}`;
const UV_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const NOISE = `float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;
const BAND_FS = `uniform vec3 uFog; uniform float uT, uOp, uSeed; varying vec2 vUv; ${NOISE}
void main(){
  float n = fbm(vec2(vUv.x * 3.2 + uT, vUv.y * 1.6 + uSeed) + vec2(fbm(vUv * 2. + uSeed + uT * .5), 0.));
  float v = smoothstep(0., .45, vUv.y) * smoothstep(1., .5, vUv.y);  // 带状：上下都软
  float a = smoothstep(.3, .72, n) * v * uOp;
  gl_FragColor = vec4(uFog * 1.25, a);
 
  #include <colorspace_fragment>
}`;
const RISE_FS = `uniform vec3 uFog; uniform float uT, uTop, uH; varying vec2 vUv; ${NOISE}
void main(){
  float y = (1. - vUv.y) * uH;                                       // 像素 y（向下为正）
  float edge = uTop + (fbm(vec2(vUv.x * 4. + uT, uT * .3)) - .5) * 160.;
  float a = smoothstep(edge - 40., edge + 120., y) * smoothstep(0., uH * .3, y);   // 顶部仍渐隐进点阵，不出现方框
  gl_FragColor = vec4(uFog * (1. - .3 * smoothstep(edge, edge + 600., y)), a);
 
  #include <colorspace_fragment>
}`;
const SUN_FS = `uniform vec3 uC; uniform float uI; varying vec2 vUv;
void main(){ float d = length(vUv - .5) * 2.; float disc = smoothstep(.2, .18, d), glow = exp(-d * d * 5.) * .55;
  gl_FragColor = vec4(mix(uC, vec3(.95, .985, .97), disc * .75), clamp((disc + glow) * uI, 0., 1.));
  #include <colorspace_fragment>
}`;
const SKY_FS = `uniform vec3 uC; uniform float uY0, uY1, uOp; varying vec2 vUv;
void main(){ float a = smoothstep(uY0, uY1, 1. - vUv.y); gl_FragColor = vec4(uC, a * uOp);
  #include <colorspace_fragment>
}`;
const mat = (fs, U) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: UV_VS, fragmentShader: fs, transparent: true, depthTest: false, depthWrite: false });

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h), W = e.w, H = e.h;
  const cam = new THREE.OrthographicCamera(0, W, 0, -H, -100, 100); cam.position.z = 50; cam.updateMatrixWorld();
  const sf = e.sideFade ?? 0.05, mask = `linear-gradient(180deg, transparent 0, #000 ${(e.topFade ?? 0.1) * 100}%, #000 ${(1 - (e.bottomFade ?? 0.1)) * 100}%, transparent 100%), linear-gradient(90deg, transparent 0, #000 ${sf * 100}%, #000 ${(1 - sf) * 100}%, transparent 100%)`;
  Object.assign(r.domElement.style, { maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });   // 四边渐隐融进点阵
  const L = e.layers ?? 7, top = e.top ?? 0.36, bot = e.bottom ?? 0.8, amp = (e.ridgeAmp ?? 0.16) * H, seed = e.seed ?? 11;
  const near = new THREE.Color(e.near || '#0d2030'), far = new THREE.Color(e.far || '#8fb4e4'), fog = new THREE.Color(e.fog || '#4d8094');
  const FAR0 = new THREE.Color('#8fb4e4'), FAR1 = new THREE.Color('#8fd0b8');   // 默认：远层雾蓝 → 近层薄荷
  const farAt = k => fog.clone().lerp(e.far ? far : FAR0.clone().lerp(FAR1, k), 0.55).multiplyScalar(0.9), farCol = farAt(0);
  let ro = 0; const add = (m) => { m.renderOrder = ro++; scene.add(m); return m; };
  // 天空：铺到顶（越高越暗的深雾蓝），近地平线一层亮一档的雾蓝
  const sky = add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat(SKY_FS, { uC: { value: farCol.clone().multiplyScalar(0.6) }, uY0: { value: -0.35 }, uY1: { value: top + 0.06 }, uOp: { value: 0 } })));
  sky.position.set(W / 2, -H / 2, 0);
  const S = e.sun, sun = S === false ? null : add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color((S && S.color) || '#cfeee4') }, uI: { value: 0 } },
    vertexShader: UV_VS, fragmentShader: SUN_FS, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })));
  const N1 = 220, X0 = -0.2 * W, X1 = 1.2 * W, layers = [], bands = [];
  const bandAt = new Set(e.bandsAfter || [Math.floor(L * 0.35), Math.floor(L * 0.7)]);
  for (let i = 0; i < L; i++) {
    const k = L > 1 ? i / (L - 1) : 1, nz = noise1(seed * 31 + i * 7), base = (top + (bot - top) * k) * H, A = amp * (0.55 + 0.6 * k);
    const pos = new Float32Array((N1 + 1) * 2 * 3), aD = new Float32Array((N1 + 1) * 2), idx = [];
    for (let j = 0; j <= N1; j++) {
      const x = X0 + (X1 - X0) * j / N1; let y = 0, a = 1, fq = (1.6 + i * 0.35) / W * 3;
      for (let o = 0; o < 5; o++) { y += a * (1 - Math.abs(2 * nz(x * fq + o * 13.7) - 1)); a *= 0.5; fq *= 2.1; }   // 脊噪声
      const yt = base - A * (y / 1.9);
      pos.set([x, -yt, 0, x, -(H * 1.3), 0], j * 6); aD[j * 2] = 0; aD[j * 2 + 1] = H * 1.3 - yt;
      if (j < N1) { const q = j * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(aD, 1)); g.setIndex(idx);
    const col = farAt(k).lerp(near, Math.pow(k, 1.15) * 0.92);
    const m = add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uCol: { value: col }, uFog: { value: fog.clone().lerp(farCol, 0.3).multiplyScalar(0.9 - 0.35 * k) }, uRim: { value: new THREE.Color('#b7e1d1').multiplyScalar(0.3 * (1 - k) + 0.07) }, uW: { value: W },
      uFogAmt: { value: 0.8 - 0.3 * k }, uY0: { value: base - A * 0.35 }, uY1: { value: base + (bot - top) * H / Math.max(1, L - 1) * 1.5 }, uOp: { value: 1 } }, vertexShader: LAYER_VS, fragmentShader: LAYER_FS, transparent: true, depthTest: false, depthWrite: false })));
    layers.push({ m, k, base });
    if (bandAt.has(i)) {
      const b = add(new THREE.Mesh(new THREE.PlaneGeometry(W * 1.4, H * 0.22), mat(BAND_FS, { uFog: { value: fog.clone() }, uT: { value: 0 }, uOp: { value: 0 }, uSeed: { value: i * 3.7 } })));
      bands.push({ b, k, y: base + A * 0.2 });
    }
  }
  const rise = add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat(RISE_FS, { uFog: { value: fog.clone().multiplyScalar(0.8) }, uT: { value: 0 }, uTop: { value: H * 2 }, uH: { value: H } })));
  rise.position.set(W / 2, -H / 2, 0); rise.visible = !!e.rise;
  let c = null;
  if (e.text) { const tx = h('div', 'tx-name', esc(e.text)); tx.style.position = 'absolute'; n.append(tx);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }); svg.append(ln); c = { tx, ln }; }
  return { n, st: { noCenter: true, r, scene, cam, sky, sun, layers, bands, rise, c } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, sky, sun, layers, bands, rise, c } = st, W = e.w, H = e.h, t = l / 30;
  const intro = ease(l / 20), push = e.push ?? 0.22, dur = (e.f1 - e.f0), pq = clamp(l / dur), drift = e.drift ?? 14;
  const cx = W / 2, cy = H * 0.55;
  sky.material.uniforms.uOp.value = intro;
  // 镜头推进：近层放大、平移得多（视差），远层几乎不动；入场时各层从下方依次升起
  layers.forEach(({ m, k }, i) => {
    const s = 1 + push * (0.15 + 0.85 * k * k) * pq, up = (1 - ease((l - i * 2.5) / 22)) * (60 + 140 * k);
    m.scale.set(s, s, 1); m.position.set(cx - cx * s - drift * k * t, -(cy - cy * s) - up, 0);
  });
  if (sun) {
    const S = e.sun || {}, R = (S.r ?? 70) * 4.6, sy = (S.y ?? (e.top ?? 0.36) - 0.02) * H + 40 * (1 - ease(l / 40)) - 30 * pq;
    sun.scale.set(R, R, 1); sun.position.set(W * (S.x ?? 0.64), -sy, 0); sun.material.uniforms.uI.value = 0.85 * ease((l - 6) / 30);
  }
  const fb = e.fogBand || {};
  bands.forEach(({ b, k, y }, i) => {
    const s = 1 + push * (0.15 + 0.85 * k * k) * pq;
    b.position.set(W / 2 - drift * k * t * 0.5, -(cy + (y - cy) * s), 0); b.scale.set(s, 1, 1);
    b.material.uniforms.uT.value = t * (fb.drift ?? 0.2) * (i % 2 ? -1 : 1) + i; b.material.uniforms.uOp.value = (fb.op ?? 0.85) * ease((l - 10 - i * 8) / 30);
  });
  if (e.rise) {
    const [a, b] = e.rise, q = ease((f - a) / Math.max(1, b - a));
    rise.material.uniforms.uTop.value = H * 1.15 - q * H * 1.5; rise.material.uniforms.uT.value = t * 0.25;
  }
  r.render(scene, cam);
  if (c) {
    const t0 = e.chipAt ?? (e.f0 + 30), fadeOut = e.rise ? 1 - clamp((f - e.rise[0]) / 10) : 1, dr = ease((f - t0) / 10), cq = ease((f - t0 - 5) / 10) * fadeOut;
    const S = e.sun || {}, sr = (S.r ?? 70) * 0.42, ax0 = sun ? sun.position.x : W * 0.5, ay0 = sun ? -sun.position.y : H * 0.3;
    const tx = e.chipX != null ? W * e.chipX : ax0 - 190, ty = e.chipY != null ? H * e.chipY : Math.max(60, ay0 - 130), right = tx >= ax0;
    const dl = Math.hypot(tx - ax0, ty - ay0) || 1, ax = ax0 + (tx - ax0) / dl * sr, ay = ay0 + (ty - ay0) / dl * sr;   // 线从日轮边缘出发
    for (const [k, v] of Object.entries({ x1: ax, y1: ay, x2: ax + (tx - ax) * dr, y2: ay + (ty - ay) * dr, opacity: dr > 0 ? fadeOut : 0 })) c.ln.setAttribute(k, String(v));
    Object.assign(c.tx.style, { display: cq > 0 ? '' : 'none', left: (tx + (right ? 14 : -14)) + 'px', top: ty + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(cq) });
  }
}
