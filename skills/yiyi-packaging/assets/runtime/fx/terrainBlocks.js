// terrainBlocks：地形方块柱沙盘（讲“地区差异 / 分布 / 哪里高哪里低”，像一块立体沙盘）。
// 学自 threejs.cc「Topographical Explorer」（按格取平均高程 → InstancedMesh 方柱，setColorAt 色带）与 Minimaps。
// 合规：只用程序生成的中性岛屿高度图（种子随机 fbm + 径向衰减），不带任何真实国家/地区轮廓、国界或真实高程数据（规避审图风险）。
// 动画：柱子按到中心的距离依次升起（轻微回弹），镜头解析式慢转；正交相机。代码自写。
// 2.1.0 外观（2026-11-22 审美规范 r5，参照 city3d）：一块深雾蓝托盘上的哑光实体方柱，暖白主光打出柔和落地阴影 + 冷色轮廓光；
// 颜色按高度在色阶上连续过渡（低处雾蓝 → 高处薄荷），海面是同色系深色薄片；被讲的那个点（第一个非 small 的标注）周围一小片是最亮的近白薄荷并带一团柔光，不再有金色山头；
// 标注 = 一根细线 + 一行中文（统一文字：被讲的 .tx-name 实线实心点，small 的 .tx-name dim 虚线空心点）。
// 参数：cols(≤70)、rows(≤90)、hScale、gap、seed、freq、rise {start, dur, each, from:'edge'}、yaw、spin、tilt、zoom(1.0)、
//       ramp [低 … 高]（颜色，可选覆盖）、sea（海面色，可选覆盖）、pins [{ at:'peak'|'low'|[u,v], text, f, dx, dy, small }]。停用：pins[].en、pins[].color。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function vnoise2(seed) { const R = rng(seed), N = 64, v = Array.from({ length: N * N }, R);
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), g = (a, b) => v[((b & 63) * N) + (a & 63)];
    return (g(i, j) * (1 - sx) + g(i + 1, j) * sx) * (1 - sy) + (g(i, j + 1) * (1 - sx) + g(i + 1, j + 1) * sx) * sy; }; }
function ramp(stops, t, out) { const n = stops.length - 1, x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)); return out.copy(stops[i]).lerp(stops[i + 1], x - i); }
const softBack = q => { q = clamp(q); const c = 1.1; return 1 + (c + 1) * Math.pow(q - 1, 3) + c * Math.pow(q - 1, 2); };   // 比公共 back 收敛的回弹

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.22))';
  const C = Math.min(e.cols ?? 40, 70), Rw = Math.min(e.rows ?? 54, 90), hS = e.hScale ?? 10, seed = e.seed ?? 9;
  // 中性岛屿高度图：fbm + 径向衰减 + 种子扰动的边缘
  const nz = vnoise2(seed), nz2 = vnoise2(seed + 17), cells = [];
  let hmax = 0;
  for (let j = 0; j < Rw; j++) for (let i = 0; i < C; i++) {
    const u = (i + 0.5) / C * 2 - 1, v = (j + 0.5) / Rw * 2 - 1, fq = e.freq ?? 0.11, fx = i * fq, fy = j * fq;
    const fb = nz(fx, fy) * 0.55 + nz(fx * 2.1, fy * 2.1) * 0.28 + nz(fx * 4.3, fy * 4.3) * 0.12 + nz(fx * 8.7, fy * 8.7) * 0.05;
    const edge = 1 - Math.pow(u / 0.9, 2) - Math.pow(v / 0.94, 2) + (nz2(fx * 1.3, fy * 1.3) - 0.5) * 0.9;
    const m = edge * 0.6 + (fb - 0.5) * 0.9, land = m > 0.08;
    const hh = land ? Math.pow(Math.max(0, m - 0.08), 1.25) * (0.55 + fb) : 0;
    if (hh > hmax) hmax = hh;
    cells.push({ i, j, u, v, land, hh, d: Math.hypot(u, v) });
  }
  cells.forEach(c => { c.hh = c.land ? Math.max(0.12, c.hh / hmax * hS) : 0.06; });
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.12, clearcoat: 0.3, clearcoatRoughness: 0.5, envMapIntensity: 0.5 });
  const inst = new THREE.InstancedMesh(geo, mat, cells.length);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); inst.frustumCulled = false; inst.castShadow = true; inst.receiveShadow = true;   // 柱高逐帧变，包围球不可靠
  // 色阶：低处雾蓝 → 高处薄荷（中等明度，靠光打亮）；旧参数 ramp / sea 作可选覆盖
  const stops = (e.ramp || ['#34587f', '#4f76a8', '#6394c6', '#66a6b0', '#76b4a0', '#97c096']).map(c => new THREE.Color(c)), sea = new THREE.Color(e.sea || '#12263a'), col = new THREE.Color();
  const baseCol = cells.map(c => c.land ? ramp(stops, Math.pow(c.hh / hS, 0.7) * 0.92 + (c.u + 1) * 0.04, col).clone() : sea.clone());
  cells.forEach((c, k) => inst.setColorAt(k, baseCol[k]));
  scene.add(inst);
  const tray = new THREE.Mesh(new RoundedBoxGeometry(C + 1.6, 0.6, Rw + 1.6, 3, 0.25), new THREE.MeshPhysicalMaterial({ color: 0x0e1a28, roughness: 0.62, metalness: 0.12, clearcoat: 0.25 }));
  tray.position.y = -0.3; tray.receiveShadow = true; tray.castShadow = true; scene.add(tray);
  const te = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(C + 1.6, 0.6, Rw + 1.6)), new THREE.LineBasicMaterial({ color: 0xa9cdef, transparent: true, opacity: 0.45 })); te.position.y = -0.3; scene.add(te);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(C * 8, Rw * 8), new THREE.ShadowMaterial({ opacity: 0.38 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.6; ground.receiveShadow = true; scene.add(ground);
  const ext = Math.hypot(C, Rw) / 2 + 4, yaw0 = e.yaw ?? -0.7, sxs = Math.sin(yaw0) < 0 ? -1 : 1;
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.7); key.position.set(-0.8 * sxs * ext * 1.5, 0.85 * ext * 1.5, 0.75 * ext * 1.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: ext * 5 }); key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(30 * sxs, 14, -30); scene.add(rim);
  // 标注：at=[u,v]（0–1，格网内相对位置）、'peak'（最高格）或 'low'（中部最低的陆地格）
  const peakIdx = cells.reduce((m, c, k) => c.hh > cells[m].hh ? k : m, 0);
  const lowIdx = cells.reduce((m, c, k) => c.land && c.d < 0.55 && (m < 0 || c.hh < cells[m].hh) ? k : m, -1);
  const WHITE = new THREE.Color(0xf2fbf7);
  let heroPin = null;
  const pins = (e.pins || []).map(p => {
    let k = p.at === 'low' && lowIdx >= 0 ? lowIdx : peakIdx; if (Array.isArray(p.at)) { const i = Math.round(p.at[0] * (C - 1)), j = Math.round(p.at[1] * (Rw - 1)); k = j * C + i; }
    const c = h('div', 'tx-name' + (p.small ? ' dim' : ''), esc(p.text)); c.style.position = 'absolute'; n.append(c);
    const ln = svgEl('line', p.small ? { stroke: '#a9cdef', 'stroke-width': 1.2, 'stroke-dasharray': '4 6', 'stroke-linecap': 'butt' } : { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' });
    const dot = svgEl('circle', p.small ? { r: 3.5, fill: 'none', stroke: '#a9cdef', 'stroke-width': 1.2 } : { r: 4.5, fill: '#f2fbf7' }); svg.append(ln, dot);
    const pin = { p, k, c, ln, dot }; if (!p.small && !heroPin) heroPin = pin; return pin;
  });
  // 被讲的那一小片：以标注格为中心、半径 2.6 格内的陆地格，越近越白
  const hero = [];
  let glow = null;
  if (heroPin) {
    const hc = cells[heroPin.k];
    cells.forEach((c, k) => { const d = Math.hypot(c.i - hc.i, c.j - hc.j); if (c.land && d < 2.6) hero.push({ k, w: 1 - 0.3 * d, on: baseCol[k].clone().lerp(WHITE, 0.92 * (1 - d / 3.4)).multiplyScalar(1.1) }); });
    const gv = document.createElement('canvas'); gv.width = gv.height = 256; const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(190,232,226,0.5)'); gr.addColorStop(0.4, 'rgba(169,216,222,0.16)'); gr.addColorStop(1, 'rgba(169,216,222,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
    glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gv), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, transparent: true, opacity: 0 }));
    glow.scale.set(C * 0.2, C * 0.2, 1); glow.position.set(hc.i - C / 2 + 0.5, hc.hh + 0.5, hc.j - Rw / 2 + 0.5); scene.add(glow);
  }
  // 正交相机：对整段镜头转动范围取外接，保证不出画
  const asp = e.w / e.h, cam = new THREE.OrthographicCamera(-asp, asp, 1, -1, -500, 500), spin = e.spin ?? 0.0015, dur = e.f1 - e.f0;
  const place = yaw => { const d = 100; cam.position.set(Math.sin(yaw) * d, d * (e.tilt ?? 1.0), Math.cos(yaw) * d); cam.lookAt(0, hS * 0.15, 0); cam.updateMatrixWorld(); };
  let fr = 0;
  for (let s = 0; s <= 4; s++) { place(yaw0 + spin * dur * s / 4);
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-0.6, hS * 0.7]) { const v = new THREE.Vector3(x * (C + 1.6) / 2, y, z * (Rw + 1.6) / 2).applyMatrix4(cam.matrixWorldInverse); fr = Math.max(fr, Math.abs(v.x) / asp, Math.abs(v.y)); } }
  fr *= e.zoom ?? 1.0; Object.assign(cam, { left: -fr * asp, right: fr * asp, top: fr, bottom: -fr }); cam.updateProjectionMatrix();
  return { n, st: { noCenter: true, r, scene, cam, inst, cells, C, Rw, pins, place, heroPin, hero, baseCol, glow, col, dummy: new THREE.Object3D(), cur: new Float32Array(cells.length) } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, inst, cells, C, Rw, pins, place, heroPin, hero, baseCol, glow, col, dummy, cur } = st, W = e.w, H = e.h, gap = e.gap ?? 0.1;
  r.domElement.style.opacity = String(ease(l / 10));
  const R = e.rise || {}, g0 = e.f0 + (R.start ?? 10), spread = R.dur ?? 40, each = R.each ?? 14;
  cells.forEach((c, k) => {
    const q = c.land ? (f - g0 - (R.from === 'edge' ? 1 - c.d : c.d) * spread) / each : 1;
    const hh = c.land ? Math.max(0.06, c.hh * (q <= 0 ? 0 : softBack(q))) : c.hh;
    cur[k] = hh;
    dummy.position.set(c.i - C / 2 + 0.5, 0, c.j - Rw / 2 + 0.5); dummy.scale.set(1 - gap, hh, 1 - gap); dummy.updateMatrix(); inst.setMatrixAt(k, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  if (heroPin) {   // 被讲的那一小片在标注出现时变成近白薄荷
    const hq = ease((f - (heroPin.p.f ?? (e.f0 + 70)) + 4) / 12);
    for (const o of hero) inst.setColorAt(o.k, col.copy(baseCol[o.k]).lerp(o.on, hq));
    inst.instanceColor.needsUpdate = true;
    glow.material.opacity = 0.55 * hq; glow.visible = hq > 0; glow.position.y = cur[heroPin.k] + 0.5;
  }
  place((e.yaw ?? -0.7) + l * (e.spin ?? 0.0015));
  r.render(scene, cam);
  pins.forEach(({ p, k, c, ln, dot }) => {
    const cl = cells[k], t0 = p.f ?? (e.f0 + 70), s = toScreen(new THREE.Vector3(cl.i - C / 2 + 0.5, cur[k], cl.j - Rw / 2 + 0.5), cam, W, H);
    const dx = p.dx ?? 150, dy = p.dy ?? -150, right = dx >= 0, lx = clamp(s[0] + dx, 30, W - 30), ly = clamp(s[1] + dy, 40, H - 40);
    const dr = ease((f - t0) / 10), q = ease((f - t0 - 5) / 10), op = p.small ? 0.7 : 1;
    for (const [kk, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (lx - s[0]) * dr, y2: s[1] + (ly - s[1]) * dr, opacity: dr > 0 ? op : 0 })) ln.setAttribute(kk, String(v));
    dot.setAttribute('cx', String(s[0])); dot.setAttribute('cy', String(s[1])); dot.setAttribute('opacity', dr > 0 ? String(op) : '0');
    Object.assign(c.style, { display: q > 0 ? '' : 'none', left: (lx + (right ? 14 : -14)) + 'px', top: ly + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(q * (p.small ? 0.62 : 1)) });
  });
}
