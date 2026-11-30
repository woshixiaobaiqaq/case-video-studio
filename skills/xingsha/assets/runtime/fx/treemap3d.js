// treemap3d：递归切分方块场（讲份额 / 构成：一块蛋糕怎么分；可选第二指标决定高度）。
// 学自 threejs.cc「Under Cover」（dasprinzip.com/tinker/day45）的二叉递归切分 subdivide/layout：长边优先切。
// 改动：切分比例 = 子树数值和 / 父节点数值和（数据驱动），去掉 noise 呼吸；裂开、升高、份额变形都只由帧号决定。
// 2.1.0 外观按审美规范 r5，和 bars3d 是一套：石墨底座上一格一格叠起来的刻层块，颜色沿左→右走雾蓝→薄荷；
//       被讲的那块最亮（提亮 + 细亮边 + 同色柔光），其余暗一档；顶面直接写名称和占比（宋体渐变，无底板）；太小的块写不下，名称改到一侧，用一根细线连过去。
// 参数：items [{ label, v, h?, color? }]（color 可选，只把该块往它偏一些；en 不显示）、size、depth（进深，默认横版取 size 的 0.62）、
//       height、gap、split、rise、hot（被讲的块，默认最大）、hotTo（变形后被讲的块，可选）、morphTo、fMorph、chips（挂名称的块数，默认全部、最多 6）、
//       yaw、side（名称列在 'right' | 'left'）。停用：zoom、fov、chipLift。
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

// 按值降序的 items 二分成两组（尽量各占一半），长边方向切；返回带 k（分界下标）的树
function makeTree(ids, vals, w, d, depth = 0) {
  if (ids.length === 1) return { leaf: ids[0], depth };
  const tot = ids.reduce((s, i) => s + vals[i], 0); let acc = 0, k = 0;
  while (k < ids.length - 1 && acc + vals[ids[k]] <= tot / 2) acc += vals[ids[k++]];
  k = Math.max(1, k);
  const r = ids.slice(0, k).reduce((s, i) => s + vals[i], 0) / tot, dir = w >= d ? 0 : 1;
  return { dir, k, depth, a: makeTree(ids.slice(0, k), vals, dir ? w : w * r, dir ? d * r : d, depth + 1), b: makeTree(ids.slice(k), vals, dir ? w : w * (1 - r), dir ? d * (1 - r) : d, depth + 1) };
}
const sum = (T, vals) => T.leaf !== undefined ? vals[T.leaf] : sum(T.a, vals) + sum(T.b, vals);
// 自顶向下布局；vals 可以是插值后的值（树结构不变，只改比例）
function layout(T, vals, x, z, w, d, out) {
  if (T.leaf !== undefined) { out[T.leaf] = { x, z, w, d, depth: T.depth }; return; }
  const sa = sum(T.a, vals), r = sa / (sa + sum(T.b, vals));
  if (T.dir === 0) { const dw = w * r; layout(T.a, vals, x, z, dw, d, out); layout(T.b, vals, x + dw, z, w - dw, d, out); }
  else { const dd = d * r; layout(T.a, vals, x, z, w, dd, out); layout(T.b, vals, x, z + dd, w, d - dd, out); }
}
function maxDepth(T) { return T.leaf !== undefined ? T.depth : Math.max(maxDepth(T.a), maxDepth(T.b)); }

const SL = 0.094, SLH = 0.078;   // 一格的间距 / 厚度（同 bars3d）

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, asp = W / H, SX = e.size || 6, SZ = e.depth || (asp > 1.3 ? SX * 0.62 : SX), items = e.items, N = items.length, Hm = e.height || 1.5;
  const order = items.map((_, i) => i).sort((a, b) => items[b].v - items[a].v);
  const vals = items.map(it => it.v), tree = makeTree(order, vals, SX, SZ);
  const hv = items.map(it => it.h ?? it.v), hmax = Math.max(...hv);
  const g = new THREE.Group(); scene.add(g);
  const slab = new THREE.Mesh(rbox(SX + 0.36, 0.2, SZ + 0.36, 0.06, 2), matte(0x0e1216)); slab.position.y = -0.1; slab.castShadow = slab.receiveShadow = true; g.add(slab);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SX + 0.37, 0.205, SZ + 0.37)), new THREE.LineBasicMaterial({ color: 0xeef0ea, transparent: true, opacity: 0.28 })); edge.position.y = -0.1; g.add(edge);
  // 底座前沿刻度：把宽度分成 100 份（每格 = 1%），逢十长一格
  const deco = [], C1 = new THREE.Color(0xdfeee9), C2 = new THREE.Color(0x4a7f92);
  for (let k = 0; k <= 100; k += 2) { const major = k % 10 === 0; deco.push({ g: rbox(0.012, 0.02, major ? 0.1 : 0.05, 0.003), x: -SX / 2 + k * SX / 100, y: 0.004, z: SZ / 2 + 0.11 - (major ? 0.02 : 0), c: major ? C1 : C2 }); }
  const dm = new THREE.Mesh(mergeBoxes(deco), matte(0xffffff, { vertexColors: true })); dm.receiveShadow = true; g.add(dm);
  const NL = Math.ceil((0.12 + Hm) / SL) + 1, unit = new THREE.BoxGeometry(1, 1, 1);
  const inst = new THREE.InstancedMesh(unit, matte(0xffffff, { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 }), N * NL);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false; g.add(inst);
  const nChip = Math.min(N, e.chips ?? 6), hot = e.hot ?? order[0];
  const blocks = items.map((it, i) => {
    const rank = order.indexOf(i), tint = it.color ? new THREE.Color(it.color) : null;
    const pct = h('div', '', `<div class="tx-name">${esc(it.label)}</div><div style="display:flex;align-items:baseline"><span class="tx-num"></span><span class="tx-unit">%</span></div>`); Object.assign(pct.style, { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: 'translate(-50%,-50%)', whiteSpace: 'nowrap' }); n.append(pct);
    const fe = new THREE.LineSegments(new THREE.EdgesGeometry(unit), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0 })); g.add(fe);
    let c = null, L = null; if (rank < nChip) { c = h('div', 'tx-name', esc(it.label)); c.style.position = 'absolute'; n.append(c); L = tline(svg); }
    return { it, i, rank, tint, pct, nm: pct.firstChild, pn: pct.lastChild.firstChild, pu: pct.lastChild.lastChild, fe, c, L };
  });
  const glow = new THREE.Sprite(glowMat()); scene.add(glow);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.205; ground.receiveShadow = true; scene.add(ground);
  const yaw = e.yaw ?? (asp > 1.3 ? -0.5 : -0.62), side = e.side || 'right';
  softLights(scene, r, Math.hypot(SX, SZ) / 2 + 3, yaw);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.set(Math.sin(yaw) * 12, 9.2, Math.cos(yaw) * 12); cam.lookAt(0, 0, 0);
  const fit = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { fit.push(new THREE.Vector3(sx * (SX / 2 + 0.18), -0.2, sz * (SZ / 2 + 0.18))); fit.push(new THREE.Vector3(sx * SX / 2, 0.12 + Hm, sz * SZ / 2)); }
  const rect = side === 'right' ? [W * 0.03, H * 0.06, W * 0.84, H * 0.9] : [W * 0.16, H * 0.06, W * 0.97, H * 0.9];
  const box = fitOrtho(cam, fit, W, H, rect), sc = clamp(Math.min(W / 1400, H / 900), 0.55, 1.4);
  return { n, st: { noCenter: true, r, scene, cam, SX, SZ, Hm, NL, tree, blocks, inst, glow, vals, hv, hmax, md: maxDepth(tree), hot, side, sc, lx: side === 'right' ? box.r + 56 * sc : box.l - 56 * sc, lay: [], G0: new THREE.Color(0x1b2733), M: new THREE.Matrix4(), V: new THREE.Vector3(), S: new THREE.Vector3(), Q: new THREE.Quaternion() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, SX, SZ, Hm, NL, tree, blocks, inst, glow, vals, hv, hmax, md, hot, side, sc, lx, lay, G0, M, V, S, Q } = st, W = e.w, H = e.h, N = blocks.length;
  r.domElement.style.opacity = String(ease(l / 10));
  const split0 = e.split ?? e.f0 + 12, rise0 = e.rise ?? split0 + md * 6 + 12, G = e.gap ?? 0.09;
  // 份额变形：两组数据逐叶插值，树结构不变，重新布局
  const mq = e.morphTo && e.fMorph != null ? ease((f - e.fMorph) / 24) : 0;
  const cur = vals.map((v, i) => mq ? v + (e.morphTo[i].v - v) * mq : v), curH = hv.map((v, i) => mq && e.morphTo[i].h != null ? v + (e.morphTo[i].h - v) * mq : (mq ? cur[i] : v));
  const hm = mq ? Math.max(...curH) : hmax;
  layout(tree, cur, -SX / 2, -SZ / 2, SX, SZ, lay);
  const tot = cur.reduce((s, v) => s + v, 0), hq = e.hotTo != null && e.fMorph != null ? mq : 0;
  let gx = 0, gy = 0, gz = 0, gw = 0;
  for (const B of blocks) {
    const R = lay[B.i];
    // 裂开：越深的切线越晚裂（每层晚 6 帧），内缩量 = 间隙的一半
    const ins = (G / 2) * ease((f - (split0 + (R.depth - 1) * 6)) / 10);
    const gq = clamp((f - (rise0 + B.rank * 4)) / 14), hh = 0.12 + (curH[B.i] / hm) * Hm * ease(gq);
    const w = Math.max(0.02, R.w - ins * 2), d = Math.max(0.02, R.d - ins * 2), cx = R.x + R.w / 2, cz = R.z + R.d / 2;
    // 颜色：裂开后从石墨灰染成色阶上的颜色（按块中心的左右位置取色）；被讲的块提亮
    const cq = ease((f - (split0 + (R.depth - 1) * 6 + 4)) / 12), on = (B.i === hot ? 1 - hq : 0) + (e.hotTo === B.i ? hq : 0), t = cx / SX + 0.5;
    const nl = hh / SL;
    for (let k = 0; k < NL; k++) {
      const s = clamp(nl - k), top = k + 1 >= nl, big = k % 5 === 4 || top;
      M.compose(V.set(cx, k * SL + SLH / 2 * s, cz), Q, S.set(s > 0 ? w - (big ? 0 : 0.014) : 0, SLH * s, s > 0 ? d - (big ? 0 : 0.014) : 0)); inst.setMatrixAt(B.i * NL + k, M);
      const c = rampCol(t * 0.85 + 0.15 * k / NL, 0.24 + 0.4 * on + (big && !top ? 0.1 : 0));
      if (B.tint) c.lerp(B.tint, 0.2);
      inst.setColorAt(B.i * NL + k, G0.clone().lerp(c, cq));
    }
    B.fe.position.set(cx, hh / 2 - (SL - SLH) / 2, cz); B.fe.scale.set(w + 0.01, hh, d + 0.01); B.fe.material.opacity = 0.6 * on * cq;
    if (on > 0) { gx += cx * on; gy += hh / 2 * on; gz += cz * on; gw += Math.max(w, d) * on; }
    B.top = new THREE.Vector3(cx, hh - (SL - SLH), cz); B.side = new THREE.Vector3(cx + (side === 'right' ? 1 : -1) * w / 2, hh - (SL - SLH), cz); B.g = ease(gq); B.cq = cq; B.on = on; B.share = cur[B.i] / tot;
  }
  inst.instanceMatrix.needsUpdate = inst.instanceColor.needsUpdate = true;
  const riseHot = ease((f - rise0) / 20);
  glow.position.set(gx, gy, gz); glow.scale.set(gw * 1.7 + 1, gw * 1.2 + 1, 1); glow.material.opacity = 0.14 * riseHot;
  cam.zoom = 1 + 0.03 * ease(l / 160); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.render(scene, cam);
  // 顶面写占比
  for (const B of blocks) {
    const s = toScreen(B.top, cam, W, H), fs = (30 + 70 * Math.sqrt(clamp(B.share / 0.5))) * sc * (0.9 + 0.1 * B.on);
    B.face = clamp((B.share - 0.065) / 0.02);   // 块够大：名称和占比直接写在顶面；太小的块改到一侧用细线引出
    B.pn.textContent = String(Math.round(B.share * 100)); B.pn.style.fontSize = fs.toFixed(2) + 'px'; B.pu.style.fontSize = Math.max(16, fs * 0.3).toFixed(2) + 'px';
    B.nm.className = B.on > 0.5 ? 'tx-name' : 'tx-name dim'; B.nm.style.fontSize = (fs * 0.5).toFixed(2) + 'px'; B.nm.style.opacity = B.on > 0.5 ? '1' : '.85';
    boxAt(B.pct, { left: s[0].toFixed(2) + 'px', top: s[1].toFixed(2) + 'px', opacity: (B.face * clamp(B.g * 2) * (0.78 + 0.22 * B.on)).toFixed(4) });
  }
  // 名称列：按块的屏幕高度排，最小间距防重叠
  const right = side === 'right', fsOn = 56 * sc, fsOff = 42 * sc, lab = blocks.filter(B => B.c && B.face < 1);
  const anc = lab.map(B => toScreen(B.side, cam, W, H)), want = anc.map(a => a[1]), ord = want.map((_, i) => i).sort((a, b) => want[a] - want[b] || a - b), ly = [];
  let prev = -1e9, shift = 0; for (const i of ord) { const y = Math.max(want[i], prev + fsOn * 1.12); ly[i] = y; shift += y - want[i]; prev = y; }
  shift /= Math.max(1, lab.length);
  for (const B of blocks) if (B.c && B.face >= 1) { setTline(B.L, [[0, 0], [0, 0]], 0, 0, 0); B.c.style.display = 'none'; }
  lab.forEach((B, i) => {
    const t0 = rise0 + B.rank * 4 + 10, a = anc[i], y = clamp(ly[i] - shift, fsOn * 0.6, H - fsOn * 0.6), q = ease((f - t0 - 3) / 9), on = B.on;
    const so = 1 - B.face;
    setTline(B.L, [[a[0], a[1]], [right ? lx - 14 * sc : lx + 14 * sc, y]], (f - t0) / 7, on, so);
    B.c.className = on > 0.5 ? 'tx-name' : 'tx-name dim'; B.c.style.fontSize = (on > 0.5 ? fsOn : fsOff).toFixed(2) + 'px';
    boxAt(B.c, { display: f >= t0 + 3 ? '' : 'none', left: right ? lx.toFixed(2) + 'px' : '', right: right ? '' : (W - lx).toFixed(2) + 'px', top: y.toFixed(2) + 'px',
      transform: `translate(${((right ? 1 : -1) * 14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: (clamp((f - t0 - 3) / 6) * (on > 0.5 ? 1 : 0.62) * so).toFixed(4) });
  });
}
