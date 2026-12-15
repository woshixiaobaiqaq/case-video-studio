// surface3d：数据起伏曲面（讲二维数据的“热点在哪”：7 天 × 24 小时的发帖效果、地区 × 月份、品类 × 价格段；也可做“机会地形图”）。
// 学自 threejs.cc「World Cup Data Portraits」（wc26.bogachev.fr 的 heroBlanket）：数据格排成网格，以中值为零（一半凸起一半下陷），
// 格内用四邻格平滑插值，像一床被子。顶点只有几千个，每帧按“出现帧”把高度从 0 长出来，纯由帧号决定；flatShading 不逐帧算法线。
// 2.1.0 外观按审美规范 r5：曲面做成有厚度的实体（四周有侧壁，像切下来的一块地形），放在石墨底座上；颜色按高度沿色阶连续过渡——
//       低处是深雾蓝、高处是亮薄荷，峰值所在的格最亮并带同色柔光；格线贴着曲面走；暖白主光出柔和阴影。
//       峰值 = 一根细线 + 无底板大数，低谷 = 一根虚线 + 一行暗一档的中文。横版默认把长的那一维（列）横着摆。
// 参数：grid（行 × 列）、rowLabels、colLabels、sub、cell、cellZ、amp、gamma、center、grow [起, 止]、peak { text, value }、low { text }、
//       yaw、orbit、tilt、flat（true = 折面，默认平滑）、lo / hi（可选，把低处 / 高处的颜色往它偏一些）。停用：mid、fov、dist、lookY、lookZ、en。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, svgEl, stage, toScreen } from '../three3d.js';

// ── 审美基座小工具（2.1.0）：写法与 three3d.js 里 bars3d 用的一致；那边没有导出，数据类模块各带一份 ──
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const RAMP_MID = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));   // 规范色阶的中等明度版（防 ACES 冲白）
const DEEP0 = new THREE.Color(0x1c3a5c), DEEP1 = new THREE.Color(0x1b4a44), WHITE = new THREE.Color(0xf2fbf7);
// t：色阶位置 0..1（雾蓝→薄荷）；k：1 = 规范色，越小越靠同色系深色
const mkRamp = stops => (t, k = 1) => { t = clamp(t); const n = stops.length - 1, x = t * n, i = Math.min(n - 1, Math.floor(x)), L = stops[i].clone().lerp(stops[i + 1], x - i); return k >= 1 ? L : DEEP0.clone().lerp(DEEP1, t).lerp(L, k); };
const rampCol = mkRamp(RAMP_MID);
const matte = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, ...o });
const rbox = (w, hh, d, rad = 0.02, seg = 1) => new RoundedBoxGeometry(w, hh, d, seg, Math.min(rad, hh / 2.2, w / 2.2, d / 2.2));
function mergeBoxes(list) {   // 很多小零件并成一个几何（位置 + 法线 + 顶点色）
  let nv = 0; const gs = list.map(o => { const g = o.g.index ? o.g.toNonIndexed() : o.g; nv += g.attributes.position.count; return g; });
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let vo = 0;
  list.forEach((o, q) => { const p = gs[q].attributes.position, nm = gs[q].attributes.normal, c = o.c;
    for (let i = 0; i < p.count; i++, vo++) { P[vo * 3] = p.getX(i) + o.x; P[vo * 3 + 1] = p.getY(i) + o.y; P[vo * 3 + 2] = p.getZ(i) + o.z; Nn[vo * 3] = nm.getX(i); Nn[vo * 3 + 1] = nm.getY(i); Nn[vo * 3 + 2] = nm.getZ(i); C[vo * 3] = c ? c.r : 1; C[vo * 3 + 1] = c ? c.g : 1; C[vo * 3 + 2] = c ? c.b : 1; } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 正交相机取景：把一组世界点的包围盒放进画布里的 rect=[x0,y0,x1,y1]（像素）
function fitOrtho(cam, pts, W, H, rect) {
  cam.updateMatrixWorld(); const R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  for (const p of pts) { const q = p.clone().sub(cam.position), a = q.dot(R), b = q.dot(U); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const [x0, y0, x1, y1] = rect, s = Math.max((a1 - a0) / (x1 - x0), (b1 - b0) / (y1 - y0)), cx = (a0 + a1) / 2, cy = (b0 + b1) / 2, px = (x0 + x1) / 2, py = (y0 + y1) / 2;
  cam.left = cx - px * s; cam.right = cx + (W - px) * s; cam.top = cy + py * s; cam.bottom = cy - (H - py) * s; cam.updateProjectionMatrix();
  return { s, l: px - (a1 - a0) / 2 / s, r: px + (a1 - a0) / 2 / s, t: py - (b1 - b0) / 2 / s, b: py + (b1 - b0) / 2 / s };
}
// 暖白主光（出柔和阴影）+ 冷色轮廓光；camYaw：相机绕 y 的方位角，灯跟着相机摆，主光始终从左前上方来
function softLights(scene, r, ext, camYaw = 0.528, keyI = 3.0, rimI = 1.1, far = 34) {
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ky = camYaw - 1.21, ry = camYaw + 1.83, kd = far / 34;
  const key = new THREE.DirectionalLight(0xfff4e2, keyI); key.position.set(Math.sin(ky) * 7.97 * kd, 9 * kd, Math.cos(ky) * 7.97 * kd); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, rimI); rim.position.set(Math.sin(ry) * 8.5, 2.5, Math.cos(ry) * 8.5); scene.add(rim);
  return { key, rim };
}
// 同色柔光片（加色）
function glowMat(op = 0) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), gr = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(120,214,214,1)'); gr.addColorStop(0.35, 'rgba(96,190,214,.4)'); gr.addColorStop(1, 'rgba(96,190,214,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, depthTest: false });
}
// 细线标注：1.5px 亮薄荷实线 + 起点小圆点；on=0 时是暗一档的虚线
function tline(svg) { const pl = svgEl('polyline', { fill: 'none', 'stroke-linejoin': 'round' }); const dot = svgEl('circle', {}); svg.append(pl, dot); return { pl, dot }; }
function setTline(L, pts, draw, on = 1, op = 1) {
  draw = clamp(draw); let len = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); len += d; }
  let left = len * draw; const out = [pts[0]];
  for (let i = 1; i < pts.length && left > 0; i++) { const d = seg[i - 1]; if (d <= left || d === 0) { out.push(pts[i]); left -= d; } else { const k = left / d; out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]); left = 0; } }
  const col = on > 0.5 ? '#d4ead0' : '#a9cdef', a = (0.5 + 0.5 * on) * op * (draw > 0 ? 1 : 0), A = (el, o) => { for (const k in o) el.setAttribute(k, String(o[k])); };
  A(L.pl, { points: out.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' '), stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': on > 0.5 ? 'none' : '4 6', opacity: a.toFixed(4) });
  A(L.dot, { cx: pts[0][0].toFixed(2), cy: pts[0][1].toFixed(2), r: (3 + 1.5 * on).toFixed(2), fill: on > 0.5 ? '#f2fbf7' : 'none', stroke: col, 'stroke-width': 1.2, opacity: a.toFixed(4) });
}
// 大数：数字用 .tx-num，前后缀用 .tx-unit，上方小字用 .tx-note；没有任何底板。返回 { d, w }（w 为估算像素宽）
function readout(text, title, fs) {
  const m = String(text).match(/^([^\d+\-.]*)([\d.,+\-]+)(.*)$/), pre = m ? m[1] : '', big = m ? m[2] : String(text), suf = m ? m[3] : '';
  const us = Math.max(18, Math.round(fs * 0.27)), ns = Math.max(18, Math.round(fs * 0.17));
  const d = h('div', '', `${title ? `<div class="tx-note" style="font-size:${ns}px;margin:0 0 ${Math.round(fs * 0.03)}px .12em">${esc(title)}</div>` : ''}<div style="display:flex;align-items:baseline;white-space:nowrap">${pre ? `<span class="tx-unit" style="font-size:${us}px;margin-right:.12em">${esc(pre)}</span>` : ''}<span class="tx-num" style="font-size:${fs}px">${esc(big)}</span>${suf ? `<span class="tx-unit" style="font-size:${us}px;margin-left:.16em">${esc(suf)}</span>` : ''}</div>`);
  d.style.position = 'absolute';
  const wide = ch => ch.charCodeAt(0) > 255;
  const w = [...big].reduce((s, ch) => s + (/[\d+\-]/.test(ch) ? 0.5 : /[.,]/.test(ch) ? 0.24 : 0.98), 0) * fs + [...pre + suf].reduce((s, ch) => s + (wide(ch) ? 1.12 : 0.66), 0) * us + (pre ? 0.12 * us : 0) + (suf ? 0.16 * us : 0);
  return { d, w };
}
const boxAt = (el, o) => Object.assign(el.style, o);
// ── 小工具结束 ──

const sm = t => t * t * (3 - 2 * t);

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, wide = W / H > 1.3;
  const grid = e.grid, ROWS = grid.length, COLS = grid[0].length, SUB = e.sub || 4, CELL = e.cell ?? 0.9, AMP = e.amp ?? 3.2;
  // 行沿 x，列沿 z
  const CZ = e.cellZ ?? CELL * Math.min(1, 1.8 * ROWS / COLS), XW = ROWS * CELL, ZD = COLS * CZ;
  const flat = grid.flat(), vmin = Math.min(...flat), vmax = Math.max(...flat), gam = e.gamma ?? 0.78;
  const norm = v => Math.pow((v - vmin) / (vmax - vmin || 1), gam);
  const sorted = flat.map(norm).sort((a, b) => a - b), mid = e.center === 'min' ? 0 : sorted[Math.floor(sorted.length / 2)];
  const cellH = grid.map(row => row.map(v => (norm(v) - mid) * AMP));
  const hAt = (i, j) => cellH[clamp(i, 0, ROWS - 1)][clamp(j, 0, COLS - 1)];
  const sample = (fx, fz) => {   // 在格心之间做平滑双线性插值
    const u = fx - 0.5, v = fz - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), a = sm(u - i0), b = sm(v - j0);
    return (hAt(i0, j0) * (1 - a) + hAt(i0 + 1, j0) * a) * (1 - b) + (hAt(i0, j0 + 1) * (1 - a) + hAt(i0 + 1, j0 + 1) * a) * b;
  };
  let pi = 0, pj = 0, qi = 0, qj = 0; for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) { if (cellH[i][j] > cellH[pi][pj]) { pi = i; pj = j; } if (cellH[i][j] < cellH[qi][qj]) { qi = i; qj = j; } }
  const NX = ROWS * SUB + 1, NZ = COLS * SUB + 1, V = NX * NZ;
  const pos = new Float32Array(V * 3), col = new Float32Array(V * 3), H0 = new Float32Array(V), F0 = new Float32Array(V);
  const hmax = Math.max(...cellH.flat()), hmin = Math.min(...cellH.flat()), g0 = e.grow || [e.f0 + 8, e.f0 + 50], YF = hmin - 0.5;
  const tLo = e.lo ? new THREE.Color(e.lo) : null, tHi = e.hi ? new THREE.Color(e.hi) : null;
  for (let a = 0; a < NX; a++) for (let b = 0; b < NZ; b++) {
    const k = a * NZ + b, fx = a / SUB, fz = b / SUB, y = sample(fx, fz), t = clamp((y - hmin) / (hmax - hmin || 1));
    pos[k * 3] = -XW / 2 + fx * CELL; pos[k * 3 + 2] = ZD / 2 - fz * CZ; H0[k] = y;
    const c = rampCol(0.08 + 0.92 * t, 0.16 + 0.7 * Math.pow(t, 1.2));
    if (tLo && t < 0.5) c.lerp(tLo, 0.3 * (1 - t * 2)); if (tHi && t > 0.5) c.lerp(tHi, 0.3 * (t * 2 - 1));
    const near = Math.exp(-(((fx - pi - 0.5) / 1.3) ** 2 + ((fz - pj - 0.5) / 1.6) ** 2));   // 峰值格附近再提亮
    c.lerp(WHITE, 0.16 * near * t).multiplyScalar(1 + 0.08 * near);
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    F0[k] = g0[0] + (fx / ROWS * 0.35 + fz / COLS * 0.65) * (g0[1] - g0[0]);   // 从一角往另一角依次长出
  }
  const idx = []; for (let a = 0; a < NX - 1; a++) for (let b = 0; b < NZ - 1; b++) { const k = a * NZ + b; idx.push(k, k + 1, k + NZ, k + 1, k + NZ + 1, k + NZ); }
  const sphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(XW, ZD, AMP * 2));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.boundingSphere = sphere;
  const g = new THREE.Group(); scene.add(g);
  const surf = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, flatShading: e.flat === true, roughness: 0.6, clearcoat: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.6 }));
  surf.castShadow = surf.receiveShadow = true; g.add(surf);
  // 侧壁：沿四条边一圈，从曲面边缘落到底（顶点 = 上沿 + 下沿）
  const ring = []; for (let a = 0; a < NX; a++) ring.push(a * NZ); for (let b = 1; b < NZ; b++) ring.push((NX - 1) * NZ + b); for (let a = NX - 2; a >= 0; a--) ring.push(a * NZ + NZ - 1); for (let b = NZ - 2; b >= 1; b--) ring.push(b);
  const RN = ring.length, sp = new Float32Array(RN * 6), scol = new Float32Array(RN * 6), si = [];
  ring.forEach((k, q) => { sp.set([pos[k * 3], 0, pos[k * 3 + 2], pos[k * 3], YF, pos[k * 3 + 2]], q * 6); for (let c = 0; c < 3; c++) { scol[q * 6 + c] = col[k * 3 + c] * 0.5; scol[q * 6 + 3 + c] = col[k * 3 + c] * 0.14 + 0.012; } const p = q * 2, nx = ((q + 1) % RN) * 2; si.push(p, p + 1, nx, nx, p + 1, nx + 1); });
  const sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage)); sgeo.setAttribute('color', new THREE.BufferAttribute(scol, 3)); sgeo.setIndex(si); sgeo.boundingSphere = sphere;
  const skirt = new THREE.Mesh(sgeo, matte(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.5, clearcoat: 0.5, side: THREE.DoubleSide })); skirt.castShadow = true; g.add(skirt);
  // 上沿细亮边 + 格线（贴着曲面走）
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RN + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage)); rgeo.boundingSphere = sphere;
  const rim = new THREE.Line(rgeo, new THREE.LineBasicMaterial({ color: 0xcfeee6, transparent: true, opacity: 0.6 })); g.add(rim);
  const gl = []; for (let a = SUB; a < NX - 1; a += SUB) for (let b = 0; b < NZ - 1; b++) gl.push(a * NZ + b, a * NZ + b + 1);
  for (let b = SUB; b < NZ - 1; b += SUB) for (let a = 0; a < NX - 1; a++) gl.push(a * NZ + b, (a + 1) * NZ + b);
  const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gl.length * 3), 3).setUsage(THREE.DynamicDrawUsage)); lgeo.boundingSphere = sphere;
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.2, depthWrite: false })); g.add(lines);
  // 石墨底座
  const base = new THREE.Mesh(rbox(XW + 0.7, 0.2, ZD + 0.7, 0.06, 2), matte(0x0e1216)); base.position.y = YF - 0.1; base.castShadow = base.receiveShadow = true; g.add(base);
  const be = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(XW + 0.71, 0.205, ZD + 0.71)), new THREE.LineBasicMaterial({ color: 0xeef0ea, transparent: true, opacity: 0.28 })); be.position.y = YF - 0.1; g.add(be);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = YF - 0.205; ground.receiveShadow = true; scene.add(ground);
  const glow = new THREE.Sprite(glowMat()); scene.add(glow);
  // 相机：正交斜俯视；横版默认从行的一端看过去，让列（长的一维）横着铺满
  const yaw0 = e.yaw ?? (wide && ZD > XW ? 1.02 : 0.38), orbit = e.orbit ?? 0.0006, el = (e.tilt ?? (wide ? 30 : 34)) * Math.PI / 180, span = Math.max(1, (e.f1 ?? e.f0 + 180) - e.f0);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200), CY = (YF + hmax) / 2;
  const setCam = yaw => { cam.position.set(Math.sin(yaw) * Math.cos(el) * 40, CY + Math.sin(el) * 40, Math.cos(yaw) * Math.cos(el) * 40); cam.lookAt(0, CY, 0); cam.updateMatrixWorld(); };
  setCam(yaw0 + orbit * span / 2);
  const fit = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { fit.push(new THREE.Vector3(sx * (XW / 2 + 0.35), YF - 0.2, sz * (ZD / 2 + 0.35))); fit.push(new THREE.Vector3(sx * XW / 2, hmax * 0.7, sz * ZD / 2)); }
  fitOrtho(cam, fit, W, H, [W * 0.06, H * 0.2, W * 0.94, H * 0.88]);
  softLights(scene, r, Math.hypot(XW, ZD) / 2 + 3, yaw0, 3.0, 1.1, 60);
  // 轴标签：行名排在左手一端，列名排在靠近镜头的一边
  const sy = Math.sin(yaw0), cy = Math.cos(yaw0), zEnd = sy >= 0 ? 1 : -1, across = Math.abs(sy) > 0.7, xEdge = across ? Math.sign(sy) : -Math.sign(cy || 1);
  const mkLab = (t, p, tr) => { const d = h('div', 'tx-note', esc(t)); Object.assign(d.style, { position: 'absolute', transform: tr, fontSize: clamp(H * 0.027, 18, 26) + 'px' }); n.append(d); return { d, p }; };
  const rowL = (e.rowLabels || []).map((t, i) => t ? mkLab(t, new THREE.Vector3(-XW / 2 + (i + 0.5) * CELL, YF - 0.2, zEnd * (ZD / 2 + 0.6)), across ? 'translate(-100%,-50%)' : 'translate(-50%,0)') : null).filter(Boolean);
  const colL = Object.entries(e.colLabels || {}).map(([j, t]) => mkLab(t, new THREE.Vector3(xEdge * (XW / 2 + 0.55), YF - 0.2, ZD / 2 - (+j + 0.5) * CZ), across ? 'translate(-50%,4px)' : 'translate(-100%,-50%)'));
  const pk = e.peak || {}, ro = readout(pk.value ?? grid[pi][pj], pk.text, Math.round(clamp(H * 0.15, 44, 150))); n.append(ro.d);
  let low = null; if (e.low && e.low.text) { low = h('div', 'tx-name dim', esc(e.low.text)); Object.assign(low.style, { position: 'absolute', fontSize: clamp(H * 0.048, 30, 46) + 'px' }); n.append(low); }
  const cellPos = (i, j) => new THREE.Vector3(-XW / 2 + (i + 0.5) * CELL, 0, ZD / 2 - (j + 0.5) * CZ);
  return { n, st: { noCenter: true, r, scene, cam, setCam, yaw0, orbit, geo, sgeo, rgeo, lgeo, gl, ring, RN, H0, F0, V, glow, rowL, colL, val: ro.d, estW: ro.w, low, Lp: tline(svg), Ll: low ? tline(svg) : null,
    peakP: cellPos(pi, pj), peakH: cellH[pi][pj], peakF: g0[0] + ((pi + 0.5) / ROWS * 0.35 + (pj + 0.5) / COLS * 0.65) * (g0[1] - g0[0]), lowP: cellPos(qi, qj), lowH: cellH[qi][qj], g0 } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, setCam, yaw0, orbit, geo, sgeo, rgeo, lgeo, gl, ring, RN, H0, F0, V, glow, rowL, colL, val, estW, low, peakP, peakH, peakF, lowP, lowH, g0 } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const P = geo.attributes.position.array, LP = lgeo.attributes.position.array, SP = sgeo.attributes.position.array, RP = rgeo.attributes.position.array;
  for (let k = 0; k < V; k++) P[k * 3 + 1] = H0[k] * ease((f - F0[k]) / 16);
  for (let q = 0; q < gl.length; q++) { const k = gl[q]; LP[q * 3] = P[k * 3]; LP[q * 3 + 1] = P[k * 3 + 1] + 0.012; LP[q * 3 + 2] = P[k * 3 + 2]; }
  for (let q = 0; q <= RN; q++) { const k = ring[q % RN]; if (q < RN) SP[q * 6 + 1] = P[k * 3 + 1]; RP[q * 3] = P[k * 3]; RP[q * 3 + 1] = P[k * 3 + 1] + 0.006; RP[q * 3 + 2] = P[k * 3 + 2]; }
  if (e.flat !== true) geo.computeVertexNormals();
  geo.attributes.position.needsUpdate = lgeo.attributes.position.needsUpdate = sgeo.attributes.position.needsUpdate = rgeo.attributes.position.needsUpdate = true;
  setCam(yaw0 + l * orbit); cam.zoom = 1 + 0.03 * ease(l / 200); cam.updateProjectionMatrix();
  const pq = ease((f - peakF) / 16);
  glow.position.set(peakP.x, peakH * pq + 0.2, peakP.z); glow.scale.set(4.2, 3.4, 1); glow.material.opacity = 0.18 * pq;
  r.render(scene, cam);
  const lab = clamp((f - g0[0]) / 10).toFixed(4);
  for (const L of [...rowL, ...colL]) { const s = toScreen(L.p, cam, W, H); boxAt(L.d, { left: s[0].toFixed(2) + 'px', top: s[1].toFixed(2) + 'px', opacity: lab }); }
  // 峰值：细线竖直向上引出，大数落在线头的一侧
  const tv = g0[1] + 10, ps = toScreen(peakP.clone().setY(peakH + 0.04), cam, W, H), q = ease((f - tv - 3) / 10);
  const ty = Math.max(H * 0.085, ps[1] - H * 0.25), leftSide = ps[0] > W * 0.5, ex = leftSide ? ps[0] - 46 : ps[0] + 46;
  setTline(st.Lp, [[ps[0], ps[1]], [ps[0], ty], [ex, ty]], (f - tv) / 9, 1);
  boxAt(val, { display: f >= tv + 3 ? '' : 'none', left: leftSide ? '' : (ex + 20).toFixed(2) + 'px', right: leftSide ? (W - ex + 20).toFixed(2) + 'px' : '', top: ty.toFixed(2) + 'px', transform: `translateY(-62%) translateY(${(16 * (1 - q)).toFixed(3)}px)`, opacity: clamp((f - tv - 3) / 7).toFixed(4) });
  if (low) {
    const t0 = tv + 12, s = toScreen(lowP.clone().setY(lowH + 0.02), cam, W, H), q2 = ease((f - t0 - 3) / 10), ly = Math.max(H * 0.06, s[1] - H * 0.2), rightSide = s[0] < W * 0.5, lx = rightSide ? s[0] + 40 : s[0] - 40;
    setTline(st.Ll, [[s[0], s[1]], [s[0], ly], [lx, ly]], (f - t0) / 9, 0);
    boxAt(low, { display: f >= t0 + 3 ? '' : 'none', left: rightSide ? (lx + 14).toFixed(2) + 'px' : '', right: rightSide ? '' : (W - lx + 14).toFixed(2) + 'px', top: ly.toFixed(2) + 'px', transform: `translateY(-50%) translateY(${(12 * (1 - q2)).toFixed(3)}px)`, opacity: (clamp((f - t0 - 3) / 7) * 0.62).toFixed(4) });
  }
}
