// meadow：风吹草场 / 生长（讲“增长 / 从 0 到 1 / 复利 / 自然流量”，田园情绪段）。
// 学自 threejs.cc「Wind Meadow」（davidpwalter 单文件）：实例化草叶 + 整片共用一个风场 windAt()（两层沿风向不同速度滚动的 fbm 拍频，阵风成片推进），
// 弯曲 bend·t² 越往叶尖越弯。改写：原作 12 万根 + Math.random → 种子随机、默认 1.4 万根（SwiftShader 预算）；只在镜头视锥里撒草；
// “生长” = 叶高乘 ease((l - delay)/dur)，delay 按到中心距离，草从中心向外长出一圈。代码自写。
// 2.1.0 外观（2026-11-22 审美规范 r5）：草场从画面左侧的雾蓝连续过渡到右侧的薄荷，根部是同色系深色；远处的雾、地平线逆光、天空都收在雾蓝到薄荷里（不再有琥珀 / 黄 / 棕）；
// 地平线以上补一层深雾蓝的天色，不留空黑；有标注时，生长中心那一小丛草是近白薄荷（被讲的点），一根细线引到天空里的一行中文（统一文字 .tx-name）。
// 参数：count、radius、bladeH、bladeW、seed、near、res、wind {angle, speed, scale, gust}、grow {start, dur, spread, z, from}、cam {h, pitch, fov}、push、topFade、bottomFade、sideFade(0.05)、
//       colors {root, tip（右侧叶尖）, tipL（左侧叶尖，只给 tip 时两侧同色）, light, ground}（都是可选覆盖）、text 标注文字、chipAt 出现帧、chipX(0.62) / chipY(0.2) 文字位置比例。停用：en、color。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function vnoise(seed) { const R = rng(seed + 991), v = Array.from({ length: 4096 }, R);
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), g = (a, b) => v[((b & 63) << 6) | (a & 63)];
    return (g(i, j) * (1 - sx) + g(i + 1, j) * sx) * (1 - sy) + (g(i, j + 1) * (1 - sx) + g(i + 1, j + 1) * sx) * sy; }; }
const sfbm = (vn, x, y) => vn(x, y) * 0.6 + vn(x * 2.1 + 5.3, y * 2.1 + 5.3) * 0.3 + vn(x * 4.3 + 9.1, y * 4.3 + 9.1) * 0.1;
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const VS = `attribute vec3 aOff; attribute vec2 aSc; attribute float aPh, aTint, aDelay, aWind;
uniform float uT, uL, uDur, uAng, uGust, uTanH; uniform vec3 uHero;
varying float vT, vW, vTint, vD, vX, vHero;
void main(){
  float t = position.y, g = clamp((uL - aDelay) / uDur, 0., 1.); g = 1. - pow(1. - g, 3.);
  float hh = aSc.y * g, w = aWind;                                   // 风场每根草算一次（JS 侧），不在每个顶点重复算
  float bend = (.1 + w * w * uGust * .85 + .06 * sin(uT * 2.3 + aPh)) * (.4 + .6 * g);
  vec2 wd = vec2(cos(uAng), sin(uAng)), side = vec2(cos(aOff.z), sin(aOff.z));
  float wid = aSc.x * pow(1. - t, .8) * (.3 + .7 * g);
  vec3 p = vec3(aOff.x, 0., aOff.y) + vec3(side.x, 0., side.y) * position.x * wid;
  p += vec3(wd.x, 0., wd.y) * hh * bend * t * t * .9;
  p.y += hh * t * (1. - .28 * bend * bend * t * t);
  vT = t; vW = w; vTint = aTint; vX = clamp(aOff.x / (-aOff.y * uTanH) * .5 + .5, 0., 1.);
  vec2 hd = aOff.xy - uHero.xy; vHero = uHero.z * exp(-dot(hd, hd) / .7);
  vec4 mv = modelViewMatrix * vec4(p, 1.); vD = -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS = `uniform vec3 uRoot, uTip, uTipL, uLight, uHi; uniform float uFar, uOp; varying float vT, vW, vTint, vD, vX, vHero;
void main(){
  vec3 c = mix(uRoot, mix(uTipL, uTip, smoothstep(.2, .8, vX + (vTint - .5) * .16)), pow(vT, 1.4)) * (.55 + .5 * vTint);   // 左雾蓝 → 右薄荷
  c = mix(c, uLight, smoothstep(.7, 1., vT) * .4 * smoothstep(uFar * .1, uFar * .5, vD) + smoothstep(.85, 1., vT) * .2);   // 逆光：远处叶尖透出浅雾蓝
  c += uHi * smoothstep(.55, .9, vW) * vT * .15;                      // 阵风亮带（浅薄荷）
  c = mix(c, vec3(.9, .97, .94), vHero * (.55 + .45 * vT));           // 被讲的那一小丛：近白薄荷
  float fog = smoothstep(uFar * .2, uFar * .9, vD);
  c = mix(c, vec3(.045, .10, .125), fog);
  gl_FragColor = vec4(c, uOp * (1. - smoothstep(uFar * .75, uFar, vD)));
  #include <colorspace_fragment>
}`;
const GROUND_FS = `uniform vec3 uC; uniform float uFar, uOp; varying vec3 vW; varying float vD;
void main(){ float a = 1. - smoothstep(uFar * .55, uFar, vD); gl_FragColor = vec4(uC * (1. - smoothstep(0., uFar, vD) * .6), a * uOp);
  #include <colorspace_fragment>
}`;
const GROUND_VS = 'varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }';
const GLOW_FS = `uniform vec3 uC; uniform float uI, uY; varying vec2 vUv;
void main(){ float d = abs(vUv.y - uY); float a = exp(-d * d * 140.) * (.6 + .4 * exp(-pow(vUv.x - .55, 2.) * 6.)) * uI;
  float sk = smoothstep(uY - .01, uY + .01, vUv.y) * exp(-(vUv.y - uY) * 2.6) * .30 * min(uI * 2., 1.);   // 地平线以上的天色：深雾蓝，越高越暗
  gl_FragColor = vec4(mix(mix(vec3(.50, .66, .86), uC, clamp(a * 2., 0., 1.)) * 1.1, vec3(.95, .98, .97), exp(-d * d * 900.) * .35), clamp(a + sk, 0., 1.)); }`;   // 中心一线近白薄荷

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const sf = e.sideFade ?? 0.05, mask = `linear-gradient(180deg, transparent 0, #000 ${(e.topFade ?? 0.18) * 100}%, #000 ${(1 - (e.bottomFade ?? 0.08)) * 100}%, transparent 100%), linear-gradient(90deg, transparent 0, #000 ${sf * 100}%, #000 ${(1 - sf) * 100}%, transparent 100%)`;
  Object.assign(r.domElement.style, { maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });
  const res = e.res ?? 0.75; r.setSize(Math.round(e.w * res), Math.round(e.h * res), false);   // 软件渲染降级：内部 0.75 倍分辨率，CSS 拉回原尺寸
  const C = e.cam || {}, cam = new THREE.PerspectiveCamera(C.fov || 50, e.w / e.h, 0.05, 300);
  const ch = C.h ?? 1.3, pitch = THREE.MathUtils.degToRad(C.pitch ?? -7);
  cam.position.set(0, ch, 0); cam.lookAt(0, ch + Math.tan(pitch) * 10, -10); cam.updateMatrixWorld();
  const N = Math.min(e.count ?? 10000, 20000), far = e.radius ?? 45, R = rng(e.seed ?? 7), bh = e.bladeH ?? 0.85, bw = e.bladeW ?? 0.09;
  const G = e.grow || {}, spread = G.spread ?? 50, gc = new THREE.Vector2(0, -(G.z ?? 9));
  // 叶片：5 段窄条 + 尖
  const seg = 5, pos = [], idx = [];
  for (let s = 0; s <= seg; s++) { const t = s / seg; if (s < seg) pos.push(-0.5, t, 0, 0.5, t, 0); else pos.push(0, 1, 0); }
  for (let s = 0; s < seg - 1; s++) { const a = s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push((seg - 1) * 2, (seg - 1) * 2 + 1, seg * 2);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const off = new Float32Array(N * 3), sc = new Float32Array(N * 2), ph = new Float32Array(N), tint = new Float32Array(N), dl = new Float32Array(N);
  const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect * 1.15;
  let dmax = 0; const ds = new Float32Array(N);
  for (let i = 0; i < N; i++) {   // 只在视锥里撒：近处密、远处疏（远处靠雾补）
    const z0 = e.near ?? 2.6, z = z0 + (far - z0) * Math.pow(R(), 1.5), x = (R() * 2 - 1) * (z * tanH + 0.6);
    off.set([x, -z, R() * Math.PI * 2], i * 3); sc.set([bw * (0.7 + 0.6 * R()), bh * (0.55 + 0.75 * R()) * (1 + z * 0.012)], i * 2);
    ph[i] = R() * 6.283; tint[i] = R(); ds[i] = Math.hypot(x - gc.x, -z - gc.y); dmax = Math.max(dmax, ds[i]);
  }
  for (let i = 0; i < N; i++) dl[i] = (G.start ?? 4) + (G.from === 'none' ? 0 : ds[i] / dmax * spread);
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3)); geo.setAttribute('aSc', new THREE.InstancedBufferAttribute(sc, 2));
  geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1)); geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 1)); geo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(dl, 1));
  const aWind = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); aWind.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aWind', aWind);
  geo.instanceCount = N;
  const Wd = e.wind || {}, cols = e.colors || {};
  const U = { uT: { value: 0 }, uL: { value: 0 }, uDur: { value: G.dur ?? 24 }, uAng: { value: Wd.angle ?? -2.5 }, uGust: { value: Wd.gust ?? 0.9 },
    uRoot: { value: new THREE.Color(cols.root || '#102c3a') }, uTip: { value: new THREE.Color(cols.tip || '#8fd0b8') }, uTipL: { value: new THREE.Color(cols.tipL || cols.tip || '#7fa8dc') }, uLight: { value: new THREE.Color(cols.light || '#a9cdef') }, uHi: { value: new THREE.Color('#d4ead0') },
    uTanH: { value: tanH / 1.15 }, uHero: { value: new THREE.Vector3(gc.x + 1.2, gc.y + 1.5, e.text ? 1 : 0) },
    uFar: { value: far }, uOp: { value: 0 } };
  const grass = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, transparent: true }));
  grass.frustumCulled = false; grass.renderOrder = 2; scene.add(grass);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(far * 3, far * 1.2), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(cols.ground || '#0c1e28') }, uFar: { value: far }, uOp: { value: 0 } }, vertexShader: GROUND_VS, fragmentShader: GROUND_FS, transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -far * 0.55; ground.renderOrder = 0; scene.add(ground);
  // 地平线后的浅雾蓝逆光 + 天色（加性，alpha 承载强度）
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(far * 3, far * 0.9), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(cols.light || '#a9d8de') }, uI: { value: 0 }, uY: { value: 0.2 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.set(0, far * 0.3, -far * 1.02); glow.renderOrder = 1; scene.add(glow);
  let c = null;
  if (e.text) { const tx = h('div', 'tx-name', esc(e.text)); tx.style.position = 'absolute'; n.append(tx);
    const ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }), dot = svgEl('circle', { r: 4.5, fill: '#f2fbf7' }); svg.append(ln, dot);
    c = { tx, ln, dot, p: new THREE.Vector3(gc.x + 1.2, bh * 1.05, gc.y + 1.5) }; }
  return { n, st: { noCenter: true, r, scene, cam, U, ground, glow, c, off, aWind, N, vn: vnoise(e.seed ?? 7) } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, U, ground, glow, c, off, aWind, N, vn } = st, W = e.w, H = e.h;
  const intro = ease(l / 14), t = l / 30, Wd = e.wind || {}, ang = Wd.angle ?? -2.5, spd = Wd.speed ?? 0.9, ws = Wd.scale ?? 0.12, dx = Math.cos(ang), dy = Math.sin(ang);
  // 风场 windAt()：两层沿风向不同速度滚动的 fbm 拍频（原作公式），按帧号解析计算
  const A = aWind.array;
  for (let i = 0; i < N; i++) { const x = off[i * 3], y = off[i * 3 + 1];
    const g = sfbm(vn, x * ws - dx * t * spd, y * ws - dy * t * spd) * 0.65 + sfbm(vn, x * ws * 2.3 + 11 - dx * t * spd * 1.7, y * ws * 2.3 + 11 - dy * t * spd * 1.7) * 0.35;
    A[i] = clamp(g); }
  aWind.needsUpdate = true;
  U.uT.value = t; U.uL.value = l; U.uOp.value = intro;
  U.uHero.value.z = c ? ease((f - (e.chipAt ?? (e.f0 + 50))) / 12) : 0;
  ground.material.uniforms.uOp.value = intro; glow.material.uniforms.uI.value = 0.5 * ease((l - 4) / 30);
  // 镜头：贴着草尖极慢地往前推
  const C = e.cam || {}, ch = C.h ?? 1.3, pitch = THREE.MathUtils.degToRad(C.pitch ?? -7), z = -(e.push ?? 0.8) * ease(l / Math.max(1, e.f1 - e.f0));
  cam.position.set(0, ch, z); cam.lookAt(0, ch + Math.tan(pitch) * 10, z - 10); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (c) {
    const t0 = e.chipAt ?? (e.f0 + 50), dr = ease((f - t0) / 10), cq = ease((f - t0 - 5) / 10);
    const s = toScreen(c.p, cam, W, H), tx = W * (e.chipX ?? 0.62), ty = H * (e.chipY ?? 0.2);
    for (const [k, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (tx - s[0]) * dr, y2: s[1] + (ty - s[1]) * dr, opacity: dr > 0 ? 1 : 0 })) c.ln.setAttribute(k, String(v));
    c.dot.setAttribute('cx', String(s[0])); c.dot.setAttribute('cy', String(s[1])); c.dot.setAttribute('opacity', dr > 0 ? '1' : '0');
    Object.assign(c.tx.style, { display: cq > 0 ? '' : 'none', left: (tx + 14) + 'px', top: ty + 'px', transform: 'translate(0,-50%)', opacity: String(cq) });
  }
}
