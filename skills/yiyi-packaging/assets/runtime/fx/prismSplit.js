// prismSplit：棱镜分光（讲“一个输入，多个输出”：一条内容分发到多个平台、一个能力拆成几种变现方式）。
// 学自 threejs.cc「Spectra」（Seawolf0，逐波长路径追踪）：不照搬渲染，只借“短波偏折更大”的色序；画面是解析几何 + 加性光束，无全屏后期。代码自写。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“平面三角形 + 暖白入射光 + 彩色光束 + 光斑”作废，换成一张斜俯视的小桌面：
//   · 棱镜：一根有厚度的三棱柱，磨砂玻璃质感，顶点色沿左右在“浅雾蓝 → 薄荷绿”色阶上过渡，每条棱一根细亮边，桌面上有柔和落影
//   · 输入：左边立着一张“内容卡”（面上几行字的小凸条），近白的一束光从它射向棱镜
//   · 输出：光在棱镜另一侧分成几束，颜色只在雾蓝到薄荷这一组里（上薄荷、下雾蓝，短波偏折更大排在下面）；
//     每束光落在一块立着的小屏上，光到了小屏才亮起来；光束贴着桌面有一层同色的淡光
//   · 标注：小屏右边一行中文（公共 chip），输入卡上方一行
// 坐标沿用旧版的元素内像素：prism.x / y、xEnd、yRange 指光束所在平面投到画面上的位置（正交相机、无偏航，像素与桌面坐标一一对应）。
// 参数：input { text }、outs [{ text }]、prism { x, y, size, rot }、beamIn [fa, fb]、hit、stagger、grow、xEnd、yRange [上, 下]、inAngle、
//       colors [每束光的颜色]（可选覆盖，不给就用规范色阶）、inColor（入射光颜色，可选覆盖）、elev（俯角，弧度，默认 0.72）。en 不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, chip, toScreen } from '../three3d.js';

const CSS = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const cssRamp = t => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return new THREE.Color(CSS[i]).lerp(new THREE.Color(CSS[i + 1]), t - i); };
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.4, envMapIntensity: 0.55, ...o });

const UV_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const BEAM_FS = `uniform vec3 uC; uniform float uI, uW0, uW1, uLen, uT, uSeed, uHead, uSoft, uWhite; varying vec2 vUv;
float hs(float x){ return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hs(i), hs(i + 1.), f); }
void main(){
  float u = vUv.x, v = vUv.y * 2. - 1., w = mix(uW0, uW1, u) / max(uW0, uW1);
  float core = exp(-pow(v / w, 2.) * 16.) * (1. - uSoft), halo = exp(-pow(v / w, 2.) * 2.6) * mix(.3, .5, uSoft);
  float hz = .75 + .5 * n1(u * uLen * 1.4 - uT * .7 + uSeed * 13.);          // 光束雾感：确定性噪声
  float a = (core + halo * hz) * smoothstep(uHead, uHead - .06, u) * smoothstep(0., .02, u) * uI;
  gl_FragColor = vec4(mix(uC, vec3(1.), core * uWhite), clamp(a, 0., 1.));
  #include <colorspace_fragment>
}`;
const SPOT_FS = `uniform vec3 uC; uniform float uI; varying vec2 vUv;
void main(){ float d = length(vUv - .5) * 2.; float a = (exp(-d * d * 7.) * .7 + exp(-d * d * 60.) * .7) * (1. - smoothstep(.8, 1., d)) * uI; gl_FragColor = vec4(mix(uC, vec3(1.), exp(-d * d * 60.) * .6), clamp(a, 0., 1.));
  #include <colorspace_fragment>
}`;

function mkBeam(scene, color, seed, soft) {
  const g = new THREE.PlaneGeometry(1, 1); g.translate(0.5, 0, 0); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uC: { value: color.clone() }, uI: { value: 0 }, uW0: { value: 1 }, uW1: { value: 1 }, uLen: { value: 1 }, uT: { value: 0 }, uSeed: { value: seed }, uHead: { value: 0 }, uSoft: { value: soft ? 1 : 0 }, uWhite: { value: 0.16 } },
    vertexShader: UV_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, depthTest: !!soft, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.renderOrder = soft ? 2 : 10; m.frustumCulled = false; scene.add(m); return m;
}
function setBeam(m, p0, p1, y, w0, w1, head, I, t) {   // p：桌面坐标 [x, z]
  const dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz);
  m.position.set(p0[0], y, p0[1]); m.rotation.y = -Math.atan2(dz, dx); m.scale.set(L, 1, Math.max(w0, w1) * 4);
  const U = m.material.uniforms; U.uW0.value = w0; U.uW1.value = w1; U.uLen.value = L; U.uHead.value = head; U.uI.value = I; U.uT.value = t; m.visible = head > 0 && I > 0;
}
function mkSpot(scene, color, size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({ uniforms: { uC: { value: color.clone() }, uI: { value: 0 } }, vertexShader: UV_VS, fragmentShader: SPOT_FS,
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  m.renderOrder = 11; scene.add(m); return m;
}
// 立着的小屏 / 内容卡：圆角薄板 + 面上几行小凸条
function tile(w, hh, d, col, lines) {
  const g = new THREE.Group(), body = M(col.clone().multiplyScalar(0.5), { emissive: col, emissiveIntensity: 0 }), ln = M(col.clone().multiplyScalar(0.95), { emissive: col, emissiveIntensity: 0 });
  const b = new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 3, Math.min(0.05, d / 2.2)), body); b.position.y = hh / 2; b.castShadow = true; b.receiveShadow = true; g.add(b);
  lines.forEach((k, i) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w * k, hh * 0.07, 0.02, 1, 0.008), ln); m.position.set(-w * 0.38 + w * k / 2, hh * (0.76 - i * 0.17), d / 2 + 0.006); g.add(m); });
  g.userData = { body, ln }; return g;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h), W = e.w, H = e.h;
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const pr = e.prism || {}, px = pr.x ?? W * 0.3, py = pr.y ?? H * 0.47, size = pr.size ?? 300, rot = (pr.rot ?? -8) * Math.PI / 180;
  const el = e.elev ?? 0.72, s = size / 3, side = 3, PH = 1.7, hb = PH * 0.52;   // s：每个世界单位多少像素；棱镜边长固定 3 个单位
  const cam = new THREE.OrthographicCamera(-W / 2 / s, W / 2 / s, H / 2 / s, -H / 2 / s, 0.1, 200);
  cam.position.set(0, Math.sin(el) * 60, Math.cos(el) * 60); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // 元素内像素 → 光束平面（高度 hb）上的桌面坐标
  const P = ([x, y]) => [(x - W / 2) / s, (y - H / 2 + hb * Math.cos(el) * s) / (s * Math.sin(el))];
  const [cx, cz] = P([px, py]);
  const Rv = ([x, z]) => [cx + x * Math.cos(rot) - z * Math.sin(rot), cz + x * Math.sin(rot) + z * Math.cos(rot)];
  const apex = Rv([0, -side / Math.sqrt(3)]), bl = Rv([-side / 2, side / (2 * Math.sqrt(3))]), br = Rv([side / 2, side / (2 * Math.sqrt(3))]);
  const lerp2 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const hit = lerp2(bl, apex, 0.5), exit = lerp2(apex, br, 0.5);
  const ain = (e.inAngle ?? 12) * Math.PI / 180, sx = (e.startX ?? 120), start = P([sx, py]); start[1] = hit[1] - (hit[0] - start[0]) * Math.tan(ain) * 0.6;
  const outs = e.outs || [], N = outs.length;
  const xEnd = e.xEnd ?? W * 0.62, [yTop, yBot] = e.yRange || [H * 0.2, H * 0.84];
  const ends = outs.map((_, k) => P([xEnd, N > 1 ? yTop + (yBot - yTop) * k / (N - 1) : (yTop + yBot) / 2]));
  const tOf = k => N > 1 ? 1 - k / (N - 1) : 0.6;                                // 上薄荷、下雾蓝
  const beamCol = k => e.colors && e.colors[k] ? new THREE.Color(e.colors[k]) : ramp(tOf(k), 1.12);
  const solidCol = k => e.colors && e.colors[k] ? new THREE.Color(e.colors[k]).multiplyScalar(0.75) : ramp(tOf(k));
  // 棱镜：三棱柱（磨砂玻璃）+ 细亮边
  const shape = new THREE.Shape([apex, br, bl].map(p => new THREE.Vector2(p[0] - cx, -(p[1] - cz))));
  const pg = new THREE.ExtrudeGeometry(shape, { depth: PH, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }); pg.rotateX(-Math.PI / 2);
  { const p = pg.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const col = ramp(0.15 + 0.7 * (p.getX(i) / side + 0.5) + 0.15 * p.getY(i) / PH, 0.8); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } pg.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const prism = new THREE.Group(); prism.position.set(cx, 0.03, cz); scene.add(prism);
  const glass = new THREE.Mesh(pg, M(0xffffff, { vertexColors: true, transparent: true, opacity: 0.84, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.18, envMapIntensity: 0.8, emissive: 0xa9d8de, emissiveIntensity: 0.05, depthWrite: false }));
  glass.castShadow = true; glass.renderOrder = 1; prism.add(glass);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.ExtrudeGeometry(shape, { depth: PH + 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.03, 0), 30), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.8, depthTest: false }));
  edges.scale.set(1.02, 1, 1.02); edges.renderOrder = 12; prism.add(edges);
  // 输入卡 + 输出小屏
  const white = new THREE.Color(0xcfe6e6);
  const card = tile(1.05, 1.35, 0.1, white, [0.46, 0.76, 0.62, 0.7]); card.position.set(start[0], 0, start[1]); card.rotation.y = 0.5; scene.add(card);
  card.userData.body.emissiveIntensity = 0.1; card.userData.ln.emissiveIntensity = 0.5;
  const tiles = outs.map((o, k) => { const t = tile(0.9, 1.2, 0.09, solidCol(k), [[0.5, 0.74, 0.6], [0.74, 0.5], [0.4, 0.7, 0.55, 0.66], [0.62, 0.74]][k % 4]); t.position.set(ends[k][0] + 0.2, 0, ends[k][1]); t.rotation.y = -0.45; scene.add(t); return t; });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = W / s / 2 + 2, key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-5, 11, 7); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 44 }); key.shadow.radius = 8; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  // 光束（每束两层：贴着桌面的淡光 + 光束本身）
  const inCol = new THREE.Color(e.inColor || '#f2fbf7');
  const pair = (c, seed) => [mkBeam(scene, c, seed, true), mkBeam(scene, c, seed, false)];
  const beamIn = pair(inCol, 20), inner = pair(inCol, 21); for (const m of [...beamIn, ...inner]) m.material.uniforms.uWhite.value = 0.5;
  const beams = outs.map((_, k) => pair(beamCol(k), 22 + k));
  const hitSpot = mkSpot(scene, inCol, 2.4), exitSpot = mkSpot(scene, inCol, 1.8), spots = outs.map((_, k) => mkSpot(scene, beamCol(k), 1.5));
  for (const m of [hitSpot, exitSpot, ...spots]) m.quaternion.copy(cam.quaternion);
  const chips = outs.map(o => { const c = chip(o.text, null, '', N > 4 ? 'sm' : ''); n.append(c); return c; });
  let inChip = null; if (e.input && e.input.text) { inChip = chip(e.input.text, null, '', 'sm'); n.append(inChip); }
  return { n, st: { noCenter: true, r, scene, cam, hit, exit, start, ends, hb, prism, glass, edges, card, tiles, beamIn, inner, beams, hitSpot, exitSpot, spots, chips, inChip, v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, hit, exit, start, ends, hb, prism, glass, edges, card, tiles, beamIn, inner, beams, hitSpot, exitSpot, spots, chips, inChip, v } = st, W = e.w, H = e.h;
  const t = l / 30, [a, b] = e.beamIn || [e.f0 + 8, e.f0 + 22], hf = e.hit ?? b, stg = e.stagger ?? 5, gd = e.grow ?? 14;
  r.domElement.style.opacity = String(ease(l / 8));
  const pq = ease(l / 10); prism.scale.setScalar(0.9 + 0.1 * pq); card.scale.setScalar(0.85 + 0.15 * pq);
  const flick = 0.94 + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
  const both = (pr2, p0, p1, w0, w1, head, I, tt) => { setBeam(pr2[0], p0, p1, 0.012, w0 * 3.2, w1 * 3.2, head, I * 0.34, tt); setBeam(pr2[1], p0, p1, hb, w0, w1, head, I, tt); };
  both(beamIn, start, hit, 0.07, 0.09, ease((f - a) / Math.max(1, b - a)) * 1.06, 1.0 * flick, t);
  const fl = Math.exp(-Math.max(0, f - hf) / 7) * (f >= hf ? 1 : 0), lit = ease((f - hf) / 8);
  glass.material.emissiveIntensity = 0.05 + 0.2 * lit + 0.5 * fl; edges.material.opacity = 0.55 + 0.35 * lit;
  hitSpot.position.set(hit[0], hb, hit[1]); hitSpot.material.uniforms.uI.value = f >= hf ? 0.3 + 0.6 * fl : 0;
  both(inner, hit, exit, 0.06, 0.1, ease((f - hf) / 6) * 1.06, 0.55, t);
  exitSpot.position.set(exit[0], hb, exit[1]); exitSpot.material.uniforms.uI.value = 0.3 * ease((f - hf - 5) / 5);
  const o0 = hf + 6;
  const rows = [];
  beams.forEach((m, k) => {
    const s0 = o0 + k * stg, q = ease((f - s0) / gd);
    both(m, exit, ends[k], 0.045, 0.16, q * 1.06, 1.0 * flick, t + k);
    const arr = s0 + gd * 0.8, sq = ease((f - arr) / 8), T = tiles[k];
    spots[k].position.set(ends[k][0], hb, ends[k][1]); spots[k].material.uniforms.uI.value = sq * (0.32 + 0.05 * Math.sin(t * 2 + k)); spots[k].scale.setScalar(0.5 + 0.5 * sq);
    T.userData.body.emissiveIntensity = 0.02 + 0.16 * sq; T.userData.ln.emissiveIntensity = 0.5 * sq;
    T.scale.setScalar(0.88 + 0.12 * ease((l - 2 - k * 2) / 10));
    rows.push({ k, arr });
  });
  r.render(scene, cam);
  for (const { k, arr } of rows) {
    const c = chips[k], cq = clamp((f - arr - 3) / 9), s = toScreen(v.set(ends[k][0] + 0.2, 0.6, ends[k][1]), cam, W, H);
    c.style.display = cq > 0 ? '' : 'none';
    Object.assign(c.style, { left: (s[0] + 78) + 'px', top: s[1] + 'px', transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(cq)})`, opacity: String(clamp(cq * 2.2)) });
  }
  if (inChip) {
    const iq = clamp((f - a - 2) / 9), s = toScreen(v.set(start[0], 1.35, start[1]), cam, W, H); inChip.style.display = iq > 0 ? '' : 'none';
    Object.assign(inChip.style, { left: Math.max(4, s[0] - 70) + 'px', top: (s[1] - 44) + 'px', transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(iq)})`, opacity: String(clamp(iq * 2.2)) });
  }
}
