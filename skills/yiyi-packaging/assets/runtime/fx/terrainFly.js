// terrainFly：程序地形飞越 / 等高线地形（讲“探索新赛道 / 起伏 / 版图”，最高峰插一个标签）。
// 学自 threejs.cc「Procedural Terrain」（域扭曲 3 层 simplex fbm + pow(|e|,2)·sign(e) 平谷尖峰，噪声域平移 = 飞越）
// 与「QuickMap — Contour View」（黑底等高线）。按技术笔记建议：高度在 JS 侧一次烘焙成表，每帧只做双线性查表，峰值标签与画面完全一致。
// 片元：fwidth 等高线（每 5 条一条主线）、远处渐隐。代码自写。
// 2.1.0 外观（2026-11-22 审美规范 r5）：从“黑底线框”改成实体哑光地形——颜色按高度在色阶上连续过渡（谷底深雾蓝 → 山腰雾蓝 → 山顶薄荷），
// 暖白主光 + 冷色轮廓光按面法线打出明暗；等高线是地形上的细亮线（同色亮一档）；被讲的那座峰顶是最亮的近白薄荷实体（不再用黄）；
// 远处压进深雾蓝的雾里再渐隐，四边渐隐；标注 = 一根细线 + 一行中文（统一文字 .tx-name）。
// 参数：style 'contour' | 'wire'（加一层网格线）、size、depth、segX、segZ、seed、freq、warpFreq、warpStrength、strength、speed、step、grid、cam {h, pitch(-25), fov}、
//       topFade、bottomFade、sideFade(0.05)、ramp [谷底, 山腰, 山顶, 峰尖]（可选覆盖）、minor / major 等高线颜色（可选覆盖）、hiColor 峰顶颜色（可选覆盖）、
//       peakTag { f, text, at, rings, dx(150), dy(170), side 'r'|'l' }。停用：peakTag.en / peakTag.color。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 2D simplex（Gustavson 公共算法），排列表用种子随机打乱
function simplex(seed) {
  const R = rng(seed), p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]], F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return (x, y) => {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2, x0 = x - i + t, y0 = y - j + t;
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1, x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2, ii = i & 255, jj = j & 255;
    let n = 0;
    for (const [dx, dy, gi] of [[x0, y0, P[ii + P[jj]] & 7], [x1, y1, P[ii + i1 + P[jj + j1]] & 7], [x2, y2, P[ii + 1 + P[jj + 1]] & 7]]) {
      let tt = 0.5 - dx * dx - dy * dy; if (tt > 0) { tt *= tt; n += tt * tt * (G[gi][0] * dx + G[gi][1] * dy); }
    }
    return 70 * n;
  };
}

const VS = `attribute float aH; varying vec3 vW; varying float vH, vD;
void main(){ vec3 p = vec3(position.x, aH, position.z); vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vH = aH;
  vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS = `uniform vec3 uMinor, uMajor, uHiC, uC0, uC1, uC2, uC3, uHaze; uniform float uStep, uHi, uNear, uFar, uWire, uOp, uGrid, uHmax; uniform vec2 uPeak;
varying vec3 vW; varying float vH, vD;
void main(){
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.) n = -n;
  float t = clamp(vH / uHmax * .9 + .3, 0., 1.) * 3.;                 // 高度 → 色阶位置
  vec3 base = t < 1. ? mix(uC0, uC1, t) : t < 2. ? mix(uC1, uC2, t - 1.) : mix(uC2, uC3, t - 2.);
  float hi = smoothstep(uHi - uStep * .4, uHi + uStep * .4, vH) * (1. - smoothstep(1.6, 2.6, length(vW.xz - uPeak)));       // 被讲的峰顶
  base = mix(base, uHiC, hi);
  float lam = clamp(dot(n, normalize(vec3(-.5, .7, .4))), 0., 1.), rim = pow(clamp(dot(n, normalize(vec3(.65, .2, -.6))), 0., 1.), 2.);
  vec3 col = base * (.2 + 1.0 * lam) * vec3(1.03, 1., .95) + vec3(.35, .55, .85) * rim * .22 * (1. - hi) + uHiC * hi * .12;
  float k = vH / uStep, fk = max(fwidth(k), 1e-4);
  float line = 1. - smoothstep(.4, 1.3, abs(fract(k - .5) - .5) / fk);
  float idx = floor(k + .5), major = 1. - step(.5, abs(mod(idx, 5.)));
  col = mix(col, mix(uMinor, uMajor, major), line * mix(.22, .6, major) * (1. - uWire * .5) * (1. - hi * .6));
  vec2 gq = vW.xz / uGrid, gw = abs(fract(gq - .5) - .5) / max(fwidth(gq), 1e-4);
  col += uMinor * (1. - smoothstep(.5, 1.4, min(gw.x, gw.y))) * uWire * .3;
  float fog = smoothstep(uNear * .55, uFar, vD);
  col = mix(col, uHaze, fog * .85);
  float a = 1. - smoothstep(uNear, uFar, vD);
  gl_FragColor = vec4(col, a * uOp);
  #include <colorspace_fragment>
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const sf = e.sideFade ?? 0.05, mask = `linear-gradient(180deg, transparent 0, #000 ${(e.topFade ?? 0.1) * 100}%, #000 ${(1 - (e.bottomFade ?? 0.1)) * 100}%, transparent 100%), linear-gradient(90deg, transparent 0, #000 ${sf * 100}%, #000 ${(1 - sf) * 100}%, transparent 100%)`;
  Object.assign(r.domElement.style, { maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });   // 四边渐隐融进点阵底
  const SW = e.size || 22, D = e.depth || 30, NX = Math.min(e.segX || 150, 200), NZ = Math.min(e.segZ || 200, 260);
  const dx = SW / NX, dz = D / NZ, speed = e.speed ?? 2.2, dur = (e.f1 - e.f0) / 30, rows = NZ + Math.ceil(speed * dur / dz) + 4;
  // 烘焙高度表：域扭曲 fbm + 平谷尖峰
  const sn = simplex(e.seed ?? 3), sw = simplex((e.seed ?? 3) + 101), fq = e.freq ?? 0.12, wf = e.warpFreq ?? 0.5, ws = e.warpStrength ?? 1.4;
  const Hm = new Float32Array((NX + 1) * rows); let hmax = 1e-6;
  for (let j = 0; j < rows; j++) for (let i = 0; i <= NX; i++) {
    let x = (i * dx - SW / 2), z = j * dz;
    x += sw(x * fq * wf, z * fq * wf) * ws; z += sw(z * fq * wf + 7.3, x * fq * wf - 3.1) * ws;
    let v = sn(x * fq, z * fq) / 2 + sn(x * fq * 2, z * fq * 2) / 4 + sn(x * fq * 4, z * fq * 4) / 8 + sn(x * fq * 8, z * fq * 8) / 18;
    v = Math.pow(Math.abs(v), 2) * Math.sign(v) * 4; Hm[j * (NX + 1) + i] = v; if (v > hmax) hmax = v;
  }
  const S = (e.strength ?? 2.4) / hmax; for (let i = 0; i < Hm.length; i++) Hm[i] *= S;
  const geo = new THREE.PlaneGeometry(SW, D, NX, NZ); geo.rotateX(-Math.PI / 2);
  geo.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  const RP = (Array.isArray(e.ramp) && e.ramp.length >= 4 ? e.ramp : ['#1a3858', '#5f8cc4', '#7fbcc4', '#b4e2c4']).map(c => new THREE.Color(c));
  const U = { uMinor: { value: new THREE.Color(e.minor || '#a9cdef') }, uMajor: { value: new THREE.Color(e.major || '#d4ead0') }, uHiC: { value: new THREE.Color(e.hiColor || '#f2fbf7') },
    uC0: { value: RP[0] }, uC1: { value: RP[1] }, uC2: { value: RP[2] }, uC3: { value: RP[3] }, uHaze: { value: new THREE.Color('#0c1c2c') }, uHmax: { value: e.strength ?? 2.4 }, uPeak: { value: new THREE.Vector2(1e6, 1e6) }, uStep: { value: e.step ?? 0.12 }, uHi: { value: 1e9 },
    uNear: { value: D * 0.6 }, uFar: { value: D * 0.98 }, uWire: { value: e.style === 'wire' ? 1 : 0 }, uOp: { value: 0 }, uGrid: { value: e.grid ?? 0.6 } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, transparent: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; scene.add(mesh);
  const C = e.cam || {}, cam = new THREE.PerspectiveCamera(C.fov || 50, e.w / e.h, 0.05, 200);
  const ch = C.h ?? (e.strength ?? 2.4) * 1.75, pitch = THREE.MathUtils.degToRad(C.pitch ?? -25);
  cam.position.set(0, ch, D / 2 + 1); cam.lookAt(0, ch + Math.tan(pitch) * 10, D / 2 + 1 - 10); cam.updateMatrixWorld();
  // 峰值标签：在 tag 出现那一刻、画面中段找最高格（同一张表 → 与画面一致）
  let peak = null; const T = e.peakTag;
  if (T) {
    const off0 = speed * clamp(((T.f ?? e.f0 + 60) - e.f0) / 30, 0, dur), sMid = Math.min(off0 + D * (T.at ?? 0.42), (rows - 2) * dz - 3);   // T.f 是整片帧号；早于 f0 或晚于 f1 时夹到片段内，避免找不到峰
    let best = -1e9;
    for (let j = Math.max(0, Math.floor((sMid - 3) / dz)); j < Math.min(rows, Math.ceil((sMid + 3) / dz)); j++)
      for (let i = Math.round(NX * 0.25); i <= Math.round(NX * 0.75); i++) { const v = Hm[j * (NX + 1) + i]; if (v > best) { best = v; peak = { i, j, v }; } }
    if (!peak) peak = { i: Math.round(NX / 2), j: Math.max(0, Math.round(sMid / dz)), v: Hm[Math.max(0, Math.round(sMid / dz)) * (NX + 1) + Math.round(NX / 2)] };
    U.uHi.value = peak.v - (e.step ?? 0.12) * (T.rings ?? 2.2);
    const c = h('div', 'tx-name', esc(T.text)); c.style.position = 'absolute'; n.append(c); peak.c = c;
    peak.ln = svgEl('line', { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' }); peak.dot = svgEl('circle', { r: 4.5, fill: '#f2fbf7' }); svg.append(peak.ln, peak.dot);
  }
  return { n, st: { noCenter: true, r, scene, cam, geo, U, Hm, NX, NZ, rows, dx, dz, D, SW, speed, peak } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, geo, U, Hm, NX, NZ, rows, dz, D, SW, speed, peak } = st, W = e.w, H = e.h;
  const off = speed * l / 30, base = off / dz, j0 = Math.floor(base), fr = base - j0;
  const A = geo.attributes.aH.array, rise = ease(l / 24);
  // PlaneGeometry 行序：第 0 行在 z=-D/2（远端）。远端对应更大的地形坐标 s。
  for (let rz = 0; rz <= NZ; rz++) {
    const jj = Math.min(rows - 2, j0 + (NZ - rz)), o0 = jj * (NX + 1), o1 = o0 + NX + 1;
    for (let i = 0; i <= NX; i++) A[rz * (NX + 1) + i] = (Hm[o0 + i] * (1 - fr) + Hm[o1 + i] * fr) * rise;
  }
  geo.attributes.aH.needsUpdate = true;
  U.uOp.value = ease(l / 12);
  if (peak) U.uPeak.value.set(peak.i * st.dx - SW / 2, D / 2 - (peak.j * dz - off));   // 只有被讲的那座峰顶变白
  r.render(scene, cam);
  if (peak) {
    const T = e.peakTag, t0 = T.f ?? e.f0 + 60, zw = D / 2 - (peak.j * dz - off), xw = peak.i * st.dx - SW / 2;
    const s = toScreen(new THREE.Vector3(xw, peak.v * rise, zw), cam, W, H), vis = zw > -D / 2 && zw < D / 2 && s[1] > 0 && s[1] < H;
    const right = (T.side || (s[0] < W * 0.55 ? 'r' : 'l')) === 'r', ly = Math.max(70, s[1] - (T.dy ?? 170)), lx = clamp(s[0] + (right ? 1 : -1) * (T.dx ?? 150), 40, W - 40);
    const dr = vis ? ease((f - t0) / 10) : 0, q = vis ? ease((f - t0 - 5) / 10) : 0;
    for (const [k, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (lx - s[0]) * dr, y2: s[1] + (ly - s[1]) * dr, opacity: dr > 0 ? 1 : 0 })) peak.ln.setAttribute(k, String(v));
    peak.dot.setAttribute('cx', String(s[0])); peak.dot.setAttribute('cy', String(s[1])); peak.dot.setAttribute('opacity', dr > 0 ? '1' : '0');
    Object.assign(peak.c.style, { display: q > 0 ? '' : 'none', left: (lx + (right ? 14 : -14)) + 'px', top: ly + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(q) });
  }
}
