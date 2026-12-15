// ribbon3d：切片折线带（讲 30–120 个点的时间曲线：每天收入、每月粉丝）。
// 学自 threejs.cc「Spectrum Field」（dasprinzip.com/tinker/day37）：InstancedMesh 薄片 + 高度色带；改成解析式“升起波”，去掉音频和星芒后期。
// 2.1.0 外观按审美规范 r5，和 bars3d 是一套：石墨底座（前沿每片一格刻度）+ 渐变玻璃背板 + 一片片立着的薄片，颜色沿左→右走雾蓝→薄荷、越高越亮；
//       峰值片最亮（自发光 + 细亮边 + 同色柔光），顶沿一条细线连成曲线；大数无底板落在背板上，一根细线连到峰值片顶；主光出柔和落地阴影。
// 参数：values、labels { 序号: 文字 }、title（数字上方小字）、valueText、peak（序号或 'max'）、height、grow、stagger、gd、ramp（可选覆盖色阶）。
//       新外观下 spacing / depth / fov 不再使用（宽度自动占满元素框）；en 不显示。
// appearance: "pastel-overlay" 走下面原样保留的旧实现（buildLegacy / updateLegacy）。
import { THREE, RoundedBoxGeometry, clamp, back, ease, esc, h, svgEl, stage, toScreen, YELLOW, PASTEL_TRAY, isPastelOverlay } from '../three3d.js';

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

// ───────────── 旧实现：只给 appearance: "pastel-overlay" 用，原样不动 ─────────────
const RAMP = ['#2a2e35', '#7fbcc4', '#86c2b4', '#93c4ee', '#d4ead0'];
const PASTEL_RAMP = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
function ramp(stops, t, out) {
  const n = stops.length - 1, x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x));
  return out.copy(stops[i]).lerp(stops[i + 1], x - i);
}

function buildLegacy(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const vals = e.values, N = vals.length, SP = e.spacing || 0.3, L = (N - 1) * SP, Hmax = e.height || 4.2;
  const vmax = Math.max(...vals), vmin = Math.min(0, ...vals);
  const peak = e.peak === undefined || e.peak === 'max' ? vals.indexOf(vmax) : e.peak;
  const pastel = isPastelOverlay(e);
  const stops = (e.ramp || (pastel ? PASTEL_RAMP : RAMP)).map(c => new THREE.Color(c));
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2 });
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, N); inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(inst);
  const peakColor = pastel ? e.peakColor || '#cce7c7' : YELLOW;
  const peakMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshPhysicalMaterial({
    color: peakColor, emissive: peakColor, emissiveIntensity: pastel ? 0.07 : 0.35, roughness: 0.3, clearcoat: 1
  }));
  scene.add(peakMesh);
  const trayMaterial = pastel ? PASTEL_TRAY : { color: 0x15171b, roughness: 0.35, metalness: 0.4, clearcoat: 1 };
  const base = new THREE.Mesh(new RoundedBoxGeometry(L + 1.2, 0.16, (e.depth || 2.4) + 0.8, 3, 0.06), new THREE.MeshPhysicalMaterial(trayMaterial));
  base.position.set(L / 2, -0.08, 0); scene.add(base);
  const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: pastel ? 0x59777b : 0xffffff, transparent: true, opacity: 0.75 })); scene.add(line);
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-6, 10, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(8, 4, -6); scene.add(rim);
  const labels = Object.entries(e.labels || {}).map(([i, t]) => { const d = h('div', 'x3lab', esc(t)); n.append(d); return { i: +i, d }; });
  const val = h('div', 'x3val', `${e.title ? `<div class="t">${esc(e.title)}</div>` : ''}${e.en ? `<div class="en">${esc(e.en)}</div>` : ''}<div class="panel" style="background:linear-gradient(180deg,#93c4ee,#3a2a0e);border:2px solid ${YELLOW}"><div class="v">${esc(e.valueText ?? vmax)}</div></div>`);
  n.append(val);
  const cam = new THREE.PerspectiveCamera(e.fov || 30, e.w / e.h, 0.1, 200);
  const H = vals.map(v => Math.max(0.04, (v - vmin) / (vmax - vmin || 1) * Hmax));
  return { n, st: { noCenter: true, r, scene, cam, inst, peakMesh, line, lineGeo, labels, val, N, SP, L, H, Hmax, peak, stops, pastel, dummy: new THREE.Object3D(), col: new THREE.Color() } };
}

function updateLegacy(e, st, f, l) {
  const { r, scene, cam, inst, peakMesh, lineGeo, labels, val, N, SP, L, H, Hmax, peak, stops, pastel, dummy, col } = st;
  r.domElement.style.opacity = String(ease(l / 8));
  const g0 = e.f0 + (e.grow ?? 8), stg = e.stagger ?? Math.max(0.4, 60 / N), gd = e.gd ?? 14, T = 0.17, Dp = e.depth || 2.4;
  const P = lineGeo.attributes.position;
  const cur = H.map((hh, i) => { const q = (f - (g0 + i * stg)) / gd; return q <= 0 ? 0.02 : hh * back(q); });
  for (let i = 0; i < N; i++) {
    const hh = cur[i], x = i * SP;
    dummy.position.set(x, hh / 2, 0); dummy.scale.set(T, hh, Dp); dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix); inst.setColorAt(i, ramp(stops, hh / Hmax, col));
    P.setXYZ(i, x, hh + 0.02, Dp / 2);
  }
  inst.instanceMatrix.needsUpdate = true; inst.instanceColor.needsUpdate = true;
  const pk = cur[peak]; peakMesh.position.set(peak * SP, pk / 2, 0); peakMesh.scale.set(T * 1.6, pk, Dp * 1.04);
  P.needsUpdate = true; lineGeo.setDrawRange(0, N);
  const S = Math.max(L, Hmax * 2.4), k = 1 - 0.08 * ease(l / 150);
  cam.position.set(L * 0.5 - S * 0.85 * k, (Hmax * 1.0 + 4.0) * k, S * 2.0 * k); cam.lookAt(L * 0.57, Hmax * 0.45, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  for (const Lb of labels) { const s = toScreen(new THREE.Vector3(Lb.i * SP, -0.2, Dp / 2 + 0.6), cam, e.w, e.h); Object.assign(Lb.d.style, { left: (s[0] - (pastel ? e.w * .125 : 0)) + 'px', top: (s[1] + 6) + 'px', opacity: String(clamp((cur[Lb.i] / (H[Lb.i] || 1)) * 3)) }); }
  const tv = g0 + peak * stg + gd, s = toScreen(new THREE.Vector3(peak * SP, pk + 0.2, 0), cam, e.w, e.h);
  val.style.display = f >= tv ? '' : 'none';
  Object.assign(val.style, { left: s[0] + 'px', top: s[1] + 'px', transform: `translate(-50%,-100%) translateY(-16px) scale(${0.35 + 0.65 * back(clamp((f - tv) / 9))})`, opacity: String(clamp((f - tv) / 4)) });
}

// ───────────── 2.1.0 新外观 ─────────────
export function build(e) {
  if (isPastelOverlay(e)) { const o = buildLegacy(e); o.st.legacy = true; return o; }
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, asp = W / H, vals = e.values, N = vals.length;
  const vmax = Math.max(...vals), vmin = Math.min(0, ...vals);
  const peak = e.peak === undefined || e.peak === 'max' ? vals.indexOf(vmax) : e.peak;
  const rc = e.ramp ? mkRamp(e.ramp.map(c => new THREE.Color(c))) : rampCol;   // 旧参数 ramp：可选覆盖
  const PWI = clamp(asp * 5.0, 6.1, 9.5) - 0.5, SP = PWI / N, T = SP * 0.62, Dp = 0.8, PW = PWI + 0.5, PD = 1.5, ZB = -0.62;
  const Hmax = 3.5 * (e.height || 4.2) / 4.2, BH = Hmax + 0.75, CAP = 0.035;
  const X = i => (i - (N - 1) / 2) * SP;
  const Hs = vals.map(v => Math.max(0.04, (v - vmin) / (vmax - vmin || 1) * Hmax));
  const g = new THREE.Group(); scene.add(g);
  // 石墨底座 + 细亮边
  const base = new THREE.Mesh(rbox(PW, 0.16, PD, 0.05, 2), matte(0x0e1216)); base.position.y = -0.08; base.castShadow = base.receiveShadow = true; g.add(base);
  const edges = (w, hh, d, x, y, z, col, op) => { const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, hh, d)), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op })); m.position.set(x, y, z); g.add(m); return m; };
  edges(PW + 0.01, 0.165, PD + 0.01, 0, -0.08, 0, 0xeef0ea, 0.28);
  // 前沿刻度：每片一格，逢五长一点、逢十最长（对应“第几天”）；背板左侧是读高度的刻线
  const deco = [], C1 = new THREE.Color(0xdfeee9), C2 = new THREE.Color(0x4a7f92);
  for (let i = 0; i < N; i++) { const n1 = i + 1, major = n1 % 10 === 0, mid = n1 % 5 === 0; deco.push({ g: rbox(0.012, 0.022, major ? 0.15 : mid ? 0.1 : 0.05, 0.003), x: X(i), y: 0.006, z: PD / 2 - 0.09 - (major ? 0.045 : mid ? 0.02 : 0), c: major ? C1 : C2 }); }
  for (let k = 1; k <= 22; k++) { const w = k % 10 === 0 ? 0.26 : k % 5 === 0 ? 0.14 : 0.07, y = k * Hmax / 20; if (y > BH - 0.3) break; deco.push({ g: rbox(w, k % 10 === 0 ? 0.012 : 0.008, 0.02, 0.003), x: -PW / 2 + 0.2 + w / 2, y, z: ZB - 0.058, c: C2 }); }
  deco.push({ g: rbox(PWI + 0.16, 0.02, Dp + 0.12, 0.008), x: 0, y: 0.006, z: 0, c: rampCol(0.4, 0.22) });   // 卡槽
  const dm = new THREE.Mesh(mergeBoxes(deco), matte(0xffffff, { vertexColors: true })); dm.receiveShadow = true; g.add(dm);
  // 渐变玻璃背板
  { const geo = new RoundedBoxGeometry(PW, BH, 0.07, 2, 0.03), p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const q = rampCol((p.getX(i) + PW / 2) / PW, 0.03 + 0.09 * (p.getY(i) + BH / 2) / BH); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const pm = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.25, transparent: true, opacity: 0.8 })); pm.position.set(0, BH / 2 - 0.16, ZB - 0.1); pm.castShadow = pm.receiveShadow = true; g.add(pm); }
  edges(PW + 0.01, BH, 0.075, 0, BH / 2 - 0.16, ZB - 0.1, 0xa9d8de, 0.5);
  // 薄片：颜色沿左→右走色阶，越高越亮；每片顶上一条浅色封边
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const mk = (mat, cnt) => { const m = new THREE.InstancedMesh(unit, mat, cnt); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
  const inst = mk(matte(0xffffff, { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 }), N), caps = mk(matte(0xffffff, { roughness: 0.35, clearcoat: 0.6 }), N);
  for (let i = 0; i < N; i++) { const t = N > 1 ? i / (N - 1) : 0.5; inst.setColorAt(i, rc(t * 0.85, 0.36 + 0.3 * Hs[i] / Hmax)); caps.setColorAt(i, rc(t * 0.85, 0.8)); }
  // 峰值片：最亮（自发光 + 细亮边 + 同色柔光）
  const tp = N > 1 ? peak / (N - 1) : 0.5;
  const pkMesh = new THREE.Mesh(unit, matte(rc(0.5 + 0.5 * tp), { roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: 0x86c2b4, emissiveIntensity: 0.24 })); pkMesh.castShadow = true; g.add(pkMesh);
  const pkCap = new THREE.Mesh(unit, matte(0xe6f7f1, { roughness: 0.3, emissive: 0xc8f5e2, emissiveIntensity: 0.35 })); g.add(pkCap);
  const fe = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.6 })); g.add(fe);
  const glow = new THREE.Sprite(glowMat()); glow.position.set(X(peak), 0, 0); scene.add(glow);
  // 顶沿连线：把每片的高度连成一条曲线
  const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.75 })); line.frustumCulled = false; g.add(line);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.165; ground.receiveShadow = true; scene.add(ground);
  softLights(scene, r, PW / 2 + 3.6);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100); cam.position.set(5.6, 4.6, 9.6); cam.lookAt(0.05, 1.62, 0);
  const fit = []; for (const sx of [-1, 1]) { for (const sz of [-1, 1]) fit.push(new THREE.Vector3(sx * PW / 2, -0.16, sz * PD / 2)); fit.push(new THREE.Vector3(sx * PW / 2, BH - 0.16, ZB - 0.1)); }
  fitOrtho(cam, fit, W, H, [W * 0.035, H * 0.04, W * 0.965, H * 0.87]);
  const labels = Object.entries(e.labels || {}).map(([i, t]) => { const d = h('div', 'tx-note', esc(t)); Object.assign(d.style, { position: 'absolute', transform: 'translateX(-50%)', fontSize: clamp(H * 0.03, 20, 28) + 'px' }); if (+i === peak) d.style.color = '#eef4f2'; n.append(d); return { i: +i, d }; });
  // 大数：落在背板上、峰值片的另一侧，一根细线连到峰值片顶
  const numLeft = peak >= (N - 1) / 2; cam.updateMatrixWorld();
  const pL = toScreen(new THREE.Vector3(-PW / 2, 0, ZB), cam, W, H)[0], pR = toScreen(new THREE.Vector3(PW / 2, 0, ZB), cam, W, H)[0], aX = toScreen(new THREE.Vector3(X(peak), 0, Dp / 2), cam, W, H)[0];
  const room = (numLeft ? aX - pL : pR - aX) - 70 - 130;
  let fs = Math.round(clamp(H * 0.2, 44, 200)), ro = readout(e.valueText ?? vmax, e.title, fs);
  if (ro.w > room) { fs = Math.max(44, Math.floor(fs * room / ro.w)); ro = readout(e.valueText ?? vmax, e.title, fs); }
  n.append(ro.d);
  return { n, st: { noCenter: true, r, scene, cam, inst, caps, pkMesh, pkCap, fe, glow, line, lineGeo, labels, val: ro.d, estW: ro.w, L: tline(svg), N, SP, T, Dp, PW, PD, ZB, Hs, Hmax, CAP, peak, X, numLeft, cur: new Float32Array(N), M: new THREE.Matrix4(), V: new THREE.Vector3(), S: new THREE.Vector3(), Q: new THREE.Quaternion() } };
}

export function update(e, st, f, l) {
  if (st.legacy) return updateLegacy(e, st, f, l);
  const { r, scene, cam, inst, caps, pkMesh, pkCap, fe, glow, lineGeo, labels, val, estW, N, T, Dp, PW, PD, ZB, Hs, Hmax, CAP, peak, X, numLeft, cur, M, V, S, Q } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const g0 = e.f0 + (e.grow ?? 8), stg = e.stagger ?? Math.max(0.4, 60 / N), gd = e.gd ?? 14, Y0 = 0.02;
  const P = lineGeo.attributes.position;
  for (let i = 0; i < N; i++) {
    const q = (f - (g0 + i * stg)) / gd, hh = Math.max(0.004, Hs[i] * (q <= 0 ? 0 : ease(q))), on = q > 0 ? 1 : 0; cur[i] = hh;
    M.compose(V.set(X(i), Y0 + hh / 2, 0), Q, S.set(i === peak ? 0 : T, hh, i === peak ? 0 : Dp)); inst.setMatrixAt(i, M);
    M.compose(V.set(X(i), Y0 + hh + CAP / 2, 0), Q, S.set(i === peak ? 0 : T + 0.006, CAP * on, i === peak ? 0 : Dp + 0.012)); caps.setMatrixAt(i, M);
    P.setXYZ(i, X(i), Y0 + hh + CAP * on + 0.004, Dp / 2 + 0.008);
  }
  inst.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = P.needsUpdate = true;
  const pk = cur[peak], gp = pk / Hs[peak], PT = T * 1.25;
  pkMesh.position.set(X(peak), Y0 + pk / 2, 0); pkMesh.scale.set(PT, pk, Dp * 1.04);
  pkCap.position.set(X(peak), Y0 + pk + CAP / 2, 0); pkCap.scale.set(PT + 0.006, CAP, Dp * 1.04 + 0.012); pkCap.visible = gp > 0.02;
  fe.position.copy(pkMesh.position); fe.scale.set(PT + 0.012, pk, Dp * 1.04 + 0.012); fe.visible = gp > 0.02;
  glow.position.y = pk / 2; glow.scale.set(2.0 + PT, Math.max(1, Hs[peak] * 1.5), 1); glow.material.opacity = 0.26 * gp;
  cam.zoom = 1 + 0.03 * ease(l / 150); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.render(scene, cam);
  const PS = (x, y, z) => toScreen(V.set(x, y, z), cam, W, H);
  for (const Lb of labels) { const s = PS(X(Lb.i), -0.16, PD / 2); boxAt(Lb.d, { left: s[0].toFixed(2) + 'px', top: (s[1] + 12).toFixed(2) + 'px', opacity: ease((l - 4) / 10).toFixed(4) }); }
  const tv = g0 + peak * stg + gd, dir = numLeft ? -1 : 1;
  const a = PS(X(peak) + dir * PT / 2, Y0 + Hs[peak] + CAP / 2, Dp / 2), edge = PS(dir * PW / 2, 0, ZB)[0];
  const ex = numLeft ? Math.min(a[0] - 90, edge + 60 + estW + 26) : Math.max(a[0] + 90, edge - 60 - estW - 26);
  const q = ease((f - tv - 3) / 10);
  setTline(st.L, [[a[0], a[1]], [ex, a[1]]], (f - tv) / 8, 1);
  boxAt(val, { display: f >= tv + 3 ? '' : 'none', left: numLeft ? '' : (ex + 26).toFixed(2) + 'px', right: numLeft ? (W - ex + 26).toFixed(2) + 'px' : '', top: a[1].toFixed(2) + 'px', transform: `translateY(-62%) translateY(${(18 * (1 - q)).toFixed(3)}px)`, opacity: clamp((f - tv - 3) / 7).toFixed(4) });
}
