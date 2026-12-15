// pulsewave3d：声波薄板（上百片薄板穿在一根中轴上，跟着“声音”上下起伏成波，脉冲沿队列传出去）。
// 学自 threejs.cc「Spectrum Field」（dasprinzip.com/tinker/day37）：InstancedMesh 薄板 + 高度色带 + 脉冲环（|x-px|-t·v 处的高斯，乘 e^{-1.45t}）。
// 改成视频版：删掉依赖上一帧的指数平滑，高度 = 纯函数(帧号)；“音频”用元素里的确定性包络数组 levels 驱动（以后可由 ffmpeg 抽旁白 RMS 填）。
// 2.1.0 外观按审美规范 r5：石墨底座（前沿每片一格刻度）+ 两端立柱架起一根中轴，哑光实体薄板穿在轴上；颜色沿队列从雾蓝过渡到薄荷，
//       越高的板越亮，上下沿一道细亮边；暖白主光把整排板的影子投在底座上。标注 = 一根细线 + 一行中文。
// 参数：count、height、depth、tilt（相机方位角，度）、levels、levelsEvery、envGain、delay、idle、growStagger、pulses [{ f, x, speed?, amp? }]、
//       label（可选，一行中文）、ramp（可选覆盖色阶）。停用：opacity、fov、labelColor、en。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, svgEl, stage, toScreen, rad } from '../three3d.js';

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

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, N = Math.min(e.count || 96, 200), SP = 0.12, L = (N - 1) * SP, Hmax = e.height || 6, T = 0.062, Dp = e.depth || 1.5;
  const rc = e.ramp ? mkRamp(e.ramp.map(c => new THREE.Color(c))) : rampCol;
  const AX = Hmax / 2 + 0.3, PW = L + 1.5, PD = Dp + 0.9;   // 中轴高度、底座尺寸
  const g = new THREE.Group(); scene.add(g);
  const base = new THREE.Mesh(rbox(PW, 0.2, PD, 0.06, 2), matte(0x0e1216)); base.position.y = -0.1; base.castShadow = base.receiveShadow = true; g.add(base);
  const be = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(PW + 0.01, 0.205, PD + 0.01)), new THREE.LineBasicMaterial({ color: 0xeef0ea, transparent: true, opacity: 0.28 })); be.position.y = -0.1; g.add(be);
  // 前沿刻度（每片一格，逢八长一格）+ 两端立柱 + 中轴
  const deco = [], C1 = new THREE.Color(0xdfeee9), C2 = new THREE.Color(0x4a7f92), CP = new THREE.Color(0x2a3d4c);
  for (let k = 0; k < N; k++) { const major = k % 8 === 0; deco.push({ g: rbox(0.014, 0.024, major ? 0.16 : 0.07, 0.003), x: k * SP - L / 2, y: 0.008, z: PD / 2 - 0.12 - (major ? 0.045 : 0), c: major ? C1 : C2 }); }
  for (const sx of [-1, 1]) { deco.push({ g: rbox(0.16, AX + 0.14, 0.34, 0.04, 2), x: sx * (L / 2 + 0.38), y: (AX + 0.14) / 2, z: 0, c: CP }); deco.push({ g: rbox(0.5, 0.06, 0.7, 0.02), x: sx * (L / 2 + 0.38), y: 0.03, z: 0, c: CP }); }
  deco.push({ g: rbox(L + 0.9, 0.05, 0.05, 0.02), x: 0, y: AX, z: 0, c: new THREE.Color(0x9fc3cf) });
  const dm = new THREE.Mesh(mergeBoxes(deco), matte(0xffffff, { vertexColors: true, roughness: 0.5 })); dm.castShadow = dm.receiveShadow = true; g.add(dm);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const plates = new THREE.InstancedMesh(unit, matte(0xffffff, { roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 }), N);
  plates.instanceMatrix.setUsage(THREE.DynamicDrawUsage); plates.castShadow = plates.receiveShadow = true; plates.frustumCulled = false; g.add(plates);
  const caps = new THREE.InstancedMesh(unit, new THREE.MeshBasicMaterial({ toneMapped: false }), N * 2);
  caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage); caps.frustumCulled = false; g.add(caps);
  const glow = new THREE.Sprite(glowMat()); glow.position.set(0, AX, 0); scene.add(glow);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.205; ground.receiveShadow = true; scene.add(ground);
  const yaw = rad(e.tilt ?? 30);
  softLights(scene, r, L / 2 + 3.5, yaw, 3.0, 1.1, 50);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200); cam.position.set(Math.sin(yaw) * 22, 9, Math.cos(yaw) * 22); cam.lookAt(0, AX * 0.8, 0);
  const fit = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { fit.push(new THREE.Vector3(sx * PW / 2, -0.2, sz * PD / 2)); fit.push(new THREE.Vector3(sx * L / 2, AX + Hmax / 2, sz * Dp / 2)); }
  fitOrtho(cam, fit, W, H, [W * 0.035, H * (e.label ? 0.17 : 0.05), W * 0.965, H * 0.9]);
  let lab = null; if (e.label) { lab = h('div', 'tx-name', esc(e.label)); Object.assign(lab.style, { position: 'absolute', fontSize: clamp(H * 0.058, 34, 56) + 'px' }); n.append(lab); }
  return { n, st: { noCenter: true, r, scene, cam, plates, caps, glow, N, SP, L, Hmax, T, Dp, AX, rc, lab, Ln: lab ? tline(svg) : null, M: new THREE.Matrix4(), V: new THREE.Vector3(), S: new THREE.Vector3(), Q: new THREE.Quaternion(), col: new THREE.Color() } };
}

// 包络：levels 均匀铺在元素时长上（或每 levelsEvery 帧一个值），线性插值；越界取端点
function env(e, lf) {
  const a = e.levels || [0.3], every = e.levelsEvery ?? (e.f1 - e.f0) / Math.max(1, a.length - 1);
  const x = clamp(lf / every, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(x));
  return a.length < 2 ? a[0] : a[i] + (a[i + 1] - a[i]) * (x - i);
}

export function update(e, st, f, l) {
  const { r, scene, cam, plates, caps, glow, N, SP, L, Hmax, T, Dp, AX, rc, lab, M, V, S, Q, col } = st, t = l / 30, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const gain = e.envGain ?? 1, delay = e.delay ?? 0.6, idle = e.idle !== false;
  let hi = 0, hx = 0;
  for (let k = 0; k < N; k++) {
    const u = k / (N - 1), x = k * SP - L / 2;
    const grow = ease((l - 2 - k * (e.growStagger ?? 0.22)) / 12);
    // 1) 包络从队首传到队尾  2) 每片的“频谱”抖动（确定性）  3) idle 双正弦  4) 脉冲环
    const lv = env(e, l - k * delay) * gain;
    const spec = 0.5 + 0.5 * Math.sin(k * 0.9 + t * 5.3) * Math.cos(k * 0.31 - t * 2.2);
    let lift = 0;
    for (const p of e.pulses || []) { const pt = (f - p.f) / 30; if (pt < 0 || pt > 3) continue; const d = Math.abs(u - p.x) - pt * (p.speed ?? 0.45); lift += Math.exp(-(d * d) / 0.0035) * Math.exp(-pt * 1.45) * (p.amp ?? 0.9); }
    const base = 0.06 + (idle ? 0.10 * (0.5 + 0.5 * Math.sin(x * 0.55 - t * 1.1)) + 0.06 * (0.5 + 0.5 * Math.sin(x * 1.7 + t * 0.7)) : 0);
    const taper = Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * u)), 0.35);
    const hn = clamp(Math.pow(clamp(base + lv * (0.45 + 0.55 * spec) * taper + Math.min(lift, 1.1)), 0.8), 0.03, 1);
    const hh = Math.max(0.02, hn * Hmax * grow), b = hn * grow;
    if (b > hi) { hi = b; hx = x; }
    M.compose(V.set(x, AX, 0), Q, S.set(T, hh, Dp)); plates.setMatrixAt(k, M);
    plates.setColorAt(k, rc(u, 0.3 + 0.7 * Math.pow(hn, 1.3)));
    const cc = rc(u, 0.55 + 0.45 * hn).lerp(WHITE, 0.55 * hn * hn).multiplyScalar(0.55 + 0.45 * hn);
    for (const sg of [1, -1]) { M.compose(V.set(x, AX + sg * hh / 2, 0), Q, S.set(T + 0.012, 0.035, Dp + 0.014)); const ci = k * 2 + (sg > 0 ? 0 : 1); caps.setMatrixAt(ci, M); caps.setColorAt(ci, cc); }
  }
  plates.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
  plates.instanceColor.needsUpdate = caps.instanceColor.needsUpdate = true;
  glow.position.x = hx; glow.scale.set(3.2, Hmax * 1.25 * Math.max(0.3, hi), 1); glow.material.opacity = 0.16 * hi * hi;   // 当前最高的那几片带一团同色柔光
  cam.zoom = 1 + 0.025 * ease(l / 160); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (lab) {
    const a = toScreen(V.set(-L / 2 - 0.38, AX + 0.14, 0), cam, W, H), q = ease((l - 13) / 10), ty = H * 0.075, tx = a[0] + 46;
    setTline(st.Ln, [[a[0], a[1]], [a[0], ty], [tx, ty]], (l - 10) / 8, 1);
    boxAt(lab, { display: l >= 13 ? '' : 'none', left: (tx + 14).toFixed(2) + 'px', top: ty.toFixed(2) + 'px', transform: `translate(${(14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: clamp((l - 13) / 6).toFixed(4) });
  }
}
