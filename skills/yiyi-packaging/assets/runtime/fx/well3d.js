// well3d：引力井 / 网格凹陷（讲头部效应、平台虹吸、巨头吸走流量）。
// 学自 threejs.cc「Spacetime Curvature」（spacetime-one.vercel.app）：网格 + 软化势函数 y -= m/(r+0.65)，截断 -7.5；
// 原作测试粒子是数值积分（不可 seek），这里改成解析螺旋；质量随帧长出来。
// 2.1.0 外观按审美规范 r5：网格做成一张有厚度的哑光膜（深雾蓝→深青绿，四周有侧壁和细亮边），格线贴着膜面走，越靠近井底越亮；
//       质量是哑光实体球（自下而上渐变），最大的那颗最亮并带同色柔光，其余暗一档；被吸走的小球是亮薄荷色实体；主光把球的影子投在膜上。
//       标注 = 一根细线 + 一行中文（最大的质量用 .tx-name，其余用暗一档）。
// 参数：size、seg、masses [{ x, z, m, f?, text?, color?, dx?, dy? }]（color 可选，只把该球往它偏一些；en 不显示）、
//       balls { n, seed, to, f, every, dur }、yaw、spin、soft（井的软化半径，默认 1.5）；dist / camY 只用来定俯角。停用：fov、gridColor、balls.color。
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

let SOFT = 1.5;   // 软化半径：越大井越浅越宽（原作 0.65，实心膜面下球会被井壁挡住，所以放宽）
function wellH(x, z, masses) { let y = 0; for (const m of masses) { const dx = x - m.x, dz = z - m.z; y -= m.cur / (Math.sqrt(dx * dx + dz * dz) + SOFT); } return Math.max(y, -7.5); }
// 自下而上渐变的球（顶点色）
function gradSphere(t0, t1) {
  const geo = new THREE.SphereGeometry(1, 48, 32), p = geo.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const u = p.getY(i) * 0.5 + 0.5, q = rampCol(t0 + (t1 - t0) * u, 0.55 + 0.45 * u); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  SOFT = e.soft ?? 1.5;
  const W = e.w, H = e.h, size = e.size || 24, seg = Math.min(e.seg || 96, 120), NV = seg + 1, V = NV * NV, STEP = 2, YB = -1.3;
  // 膜面：顶点色预先算好“平处的颜色”和“井底的颜色”，每帧按凹陷深度插值
  const pos = new Float32Array(V * 3), col = new Float32Array(V * 3), cLo = new Float32Array(V * 3), cHi = new Float32Array(V * 3), lLo = new Float32Array(V * 3), lHi = new Float32Array(V * 3);
  for (let a = 0; a < NV; a++) for (let b = 0; b < NV; b++) {
    const k = a * NV + b, x = -size / 2 + a * size / seg, z = -size / 2 + b * size / seg, t = clamp(a / seg * 0.8 + b / seg * 0.2);
    pos[k * 3] = x; pos[k * 3 + 2] = z;
    const lo = rampCol(t, 0.1).multiplyScalar(0.3), hi = rampCol(t, 0.6).multiplyScalar(0.8), l0 = rampCol(t, 0.45).multiplyScalar(0.6), l1 = rampCol(t, 1).lerp(WHITE, 0.45);
    cLo.set([lo.r, lo.g, lo.b], k * 3); cHi.set([hi.r, hi.g, hi.b], k * 3); lLo.set([l0.r, l0.g, l0.b], k * 3); lHi.set([l1.r, l1.g, l1.b], k * 3);
  }
  const idx = []; for (let a = 0; a < seg; a++) for (let b = 0; b < seg; b++) { const k = a * NV + b; idx.push(k, k + 1, k + NV, k + 1, k + NV + 1, k + NV); }
  const sphere = new THREE.Sphere(new THREE.Vector3(), size);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx); geo.boundingSphere = sphere;
  const sheet = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.66, clearcoat: 0.2, side: THREE.DoubleSide, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  sheet.receiveShadow = true; scene.add(sheet);
  // 格线：每 STEP 格一条
  const gl = []; for (let a = 0; a < NV; a += STEP) for (let b = 0; b < seg; b++) gl.push(a * NV + b, a * NV + b + 1);
  for (let b = 0; b < NV; b += STEP) for (let a = 0; a < seg; a++) gl.push(a * NV + b, (a + 1) * NV + b);
  const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gl.length * 3), 3).setUsage(THREE.DynamicDrawUsage)); lgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gl.length * 3), 3).setUsage(THREE.DynamicDrawUsage)); lgeo.boundingSphere = sphere;
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 })); scene.add(lines);
  // 侧壁（厚度）+ 上沿细亮边
  const ring = []; for (let a = 0; a < NV; a++) ring.push(a * NV); for (let b = 1; b < NV; b++) ring.push(seg * NV + b); for (let a = seg - 1; a >= 0; a--) ring.push(a * NV + seg); for (let b = seg - 1; b >= 1; b--) ring.push(b);
  const RN = ring.length, sp = new Float32Array(RN * 6), scol = new Float32Array(RN * 6), si = [];
  ring.forEach((k, q) => { sp.set([pos[k * 3], 0, pos[k * 3 + 2], pos[k * 3], YB, pos[k * 3 + 2]], q * 6); for (let c = 0; c < 3; c++) { scol[q * 6 + c] = cHi[k * 3 + c] * 0.5; scol[q * 6 + 3 + c] = cLo[k * 3 + c] * 0.6; } const p = q * 2, nx = ((q + 1) % RN) * 2; si.push(p, p + 1, nx, nx, p + 1, nx + 1); });
  const sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage)); sgeo.setAttribute('color', new THREE.BufferAttribute(scol, 3)); sgeo.setIndex(si); sgeo.boundingSphere = sphere;
  scene.add(new THREE.Mesh(sgeo, matte(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.5, clearcoat: 0.5, side: THREE.DoubleSide })));
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RN + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage)); rgeo.boundingSphere = sphere;
  scene.add(new THREE.Line(rgeo, new THREE.LineBasicMaterial({ color: 0xcfeee6, transparent: true, opacity: 0.7 })));
  const mmax = Math.max(...e.masses.map(m => m.m)), main = e.masses.findIndex(m => m.m === mmax);
  const masses = e.masses.map((m, i) => {
    const hot = i === main, t0 = hot ? 0.5 : 0.05, tint = m.color ? new THREE.Color(m.color) : null;
    const mat = matte(tint ? new THREE.Color(0xffffff).lerp(tint, 0.3) : 0xffffff, { vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, emissive: hot ? 0x86c2b4 : 0x3b6d92, emissiveIntensity: hot ? 0.14 : 0.04 });
    if (!hot) mat.color.multiplyScalar(0.6);
    const body = new THREE.Mesh(gradSphere(t0, t0 + 0.5), mat); body.castShadow = true; scene.add(body);
    let c = null, L = null; if (m.text) { c = h('div', hot ? 'tx-name' : 'tx-name dim', esc(m.text)); Object.assign(c.style, { position: 'absolute', fontSize: (hot ? 60 : 44) * clamp(e.h / 900, 0.6, 1.3) + 'px' }); n.append(c); L = tline(svg); }
    return { ...m, cur: 0, body, c, L, hot };
  });
  const glow = new THREE.Sprite(glowMat()); scene.add(glow);
  const B = e.balls || {}, R = mulb(B.seed ?? 7), nb = B.n ?? 24;
  const ballG = new THREE.SphereGeometry(0.17, 16, 12), ballM = matte(0xa9d8ce, { roughness: 0.4, emissive: 0xb7e1d1, emissiveIntensity: 0.16 });
  const balls = Array.from({ length: nb }, (_, i) => {
    const mesh = new THREE.Mesh(ballG, ballM); mesh.castShadow = true; scene.add(mesh);
    return { mesh, r0: size * (0.22 + 0.22 * R()), th0: R() * Math.PI * 2, w: 0.8 + 0.6 * R(), f: (B.f ?? e.f0 + 40) + i * (B.every ?? 2), dur: (B.dur ?? 80) * (0.8 + 0.4 * R()), to: B.to ?? 0 };
  });
  const yaw0 = e.yaw ?? 0.55, spin = e.spin ?? 0.0018, span = Math.max(1, (e.f1 ?? e.f0 + 180) - e.f0), el = e.camY != null || e.dist != null ? Math.atan2(e.camY ?? 10, e.dist ?? 17) : 0.63;
  softLights(scene, r, size * 0.75, yaw0, 2.8, 1.2, 70);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = YB - 0.01; ground.receiveShadow = true; scene.add(ground);
  // 相机：正交斜俯视，整张膜放进元素框（dist / camY 只用来定俯角）
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  const setCam = yaw => { cam.position.set(Math.sin(yaw) * Math.cos(el) * 60, Math.sin(el) * 60 - 1, Math.cos(yaw) * Math.cos(el) * 60); cam.lookAt(0, -1, 0); cam.updateMatrixWorld(); };
  setCam(yaw0 + spin * span / 2);
  const fit = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.9, YB]) fit.push(new THREE.Vector3(sx * size / 2, y, sz * size / 2));
  fitOrtho(cam, fit, W, H, [W * 0.03, H * 0.1, W * 0.97, H * 0.95]);
  return { n, st: { noCenter: true, r, scene, cam, geo, lgeo, sgeo, rgeo, gl, ring, RN, V, cLo, cHi, lLo, lHi, masses, mmax, balls, glow, setCam, yaw0, spin } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, geo, lgeo, sgeo, rgeo, gl, ring, RN, V, cLo, cHi, lLo, lHi, masses, mmax, balls, glow, setCam, yaw0, spin } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 10));
  for (const m of masses) m.cur = m.m * ease((f - (m.f ?? e.f0 + 10)) / 18);
  const P = geo.attributes.position.array, C = geo.attributes.color.array, D = st.dep || (st.dep = new Float32Array(V));
  for (let i = 0; i < V; i++) {
    const y = wellH(P[i * 3], P[i * 3 + 2], masses), d = clamp(-y / 2.2), o = i * 3; P[o + 1] = y; D[i] = d;
    C[o] = cLo[o] + (cHi[o] - cLo[o]) * d; C[o + 1] = cLo[o + 1] + (cHi[o + 1] - cLo[o + 1]) * d; C[o + 2] = cLo[o + 2] + (cHi[o + 2] - cLo[o + 2]) * d;
  }
  const LP = lgeo.attributes.position.array, LC = lgeo.attributes.color.array;
  for (let q = 0; q < gl.length; q++) { const k = gl[q], o = k * 3, p = q * 3, d = Math.pow(D[k], 0.7); LP[p] = P[o]; LP[p + 1] = P[o + 1] + 0.015; LP[p + 2] = P[o + 2]; LC[p] = lLo[o] + (lHi[o] - lLo[o]) * d; LC[p + 1] = lLo[o + 1] + (lHi[o + 1] - lLo[o + 1]) * d; LC[p + 2] = lLo[o + 2] + (lHi[o + 2] - lLo[o + 2]) * d; }
  const SP = sgeo.attributes.position.array, RP = rgeo.attributes.position.array;
  for (let q = 0; q <= RN; q++) { const k = ring[q % RN]; if (q < RN) SP[q * 6 + 1] = P[k * 3 + 1]; RP[q * 3] = P[k * 3]; RP[q * 3 + 1] = P[k * 3 + 1] + 0.01; RP[q * 3 + 2] = P[k * 3 + 2]; }
  for (const a of [geo.attributes.position, geo.attributes.color, lgeo.attributes.position, lgeo.attributes.color, sgeo.attributes.position, rgeo.attributes.position]) a.needsUpdate = true;
  for (const m of masses) {
    const rr = 0.45 + 0.75 * Math.sqrt(m.cur / mmax), s = rr * ease((f - (m.f ?? e.f0 + 10)) / 12); m.body.scale.setScalar(Math.max(1e-4, s)); m.body.position.set(m.x, wellH(m.x, m.z, masses) + rr * 0.85, m.z);
    if (m.hot) { glow.position.copy(m.body.position); glow.scale.setScalar(rr * 5); glow.material.opacity = 0.14 * ease((f - (m.f ?? e.f0 + 10)) / 18); }
  }
  for (const b of balls) {
    const t = clamp((f - b.f) / b.dur), tgt = masses[b.to];
    const rr = b.r0 * Math.pow(1 - ease(t), 0.8) + 0.05, th = b.th0 + b.w * t * 6 / (rr * 0.25 + 0.3);
    const x = tgt.x + rr * Math.cos(th), z = tgt.z + rr * Math.sin(th);
    b.mesh.position.set(x, wellH(x, z, masses) + 0.18, z); b.mesh.visible = f >= b.f && t < 0.97;
  }
  setCam(yaw0 + l * spin);
  r.render(scene, cam);
  for (const m of masses) if (m.c) {
    const t0 = (m.f ?? e.f0 + 10) + 14, s = toScreen(m.body.position.clone().add(new THREE.Vector3(0, m.body.scale.x, 0)), cam, W, H);
    const lx = s[0] + (m.dx ?? 120), ly = s[1] + (m.dy ?? -170), right = (m.dx ?? 120) >= 0, q = ease((f - t0 - 3) / 10);
    setTline(m.L, [[s[0], s[1]], [s[0], ly], [lx, ly]], (f - t0) / 8, m.hot ? 1 : 0);
    boxAt(m.c, { display: f >= t0 + 3 ? '' : 'none', left: right ? (lx + 14).toFixed(2) + 'px' : '', right: right ? '' : (W - lx + 14).toFixed(2) + 'px', top: ly.toFixed(2) + 'px',
      transform: `translate(${((right ? 1 : -1) * 14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: (clamp((f - t0 - 3) / 6) * (m.hot ? 1 : 0.62)).toFixed(4) });
  }
}
