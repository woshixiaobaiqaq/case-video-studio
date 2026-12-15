// scale3d：尺度跨越对比（讲规模、量级：1 个人 → 一家公司 → 一个行业）。
// 参考 threejs.cc「The Scale of Everything / Scale of Stars」的画面（源站代码混淆且声明版权，未读未抄）；做法为自行设计：
// 镜头固定，按当前尺度 S 缩放整个世界；S 在 stops 之间做对数插值，物体一个挨一个、越来越大。
// 2.1.0 外观按审美规范 r5：哑光实体球，颜色自下而上渐变，几颗球依次落在雾蓝→薄荷色阶上；当前这一颗最亮并带同色柔光，其余暗一档；
//       暖白主光把影子投在地面上。名称 = 一根细线 + 一行宋体渐变中文；底部倍数 = 一根细线 + 无底板大数（.tx-num）。
// 参数：items [{ text, v, color? }]（v = 相对大小，color 可选，只把该球往它偏一些；en 不显示）、stops [[帧, 序号]…]、gap、
//       rulerLabel（默认“放大倍数”）、rulerY、fov。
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

function fmtRatio(x) {
  if (x < 1.5) return ['1', ''];
  if (x < 1e4) return [Math.round(x).toLocaleString('en-US'), ''];
  if (x < 1e8) return [(x / 1e4).toFixed(x < 1e5 ? 1 : 0), '万'];
  return [(x / 1e8).toFixed(x < 1e9 ? 1 : 0), '亿'];
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  // 过渡时下一颗大球会伸出画布：四周做一圈渐隐，不留硬切边
  { const mk = 'linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent),linear-gradient(180deg,transparent,#000 12%,#000 100%)'; Object.assign(r.domElement.style, { webkitMaskImage: mk, maskImage: mk, webkitMaskComposite: 'source-in', maskComposite: 'intersect' }); }
  const gap = e.gap ?? 0.18, NI = e.items.length, sc = clamp(Math.min(e.w / 1400, e.h / 900), 0.55, 1.4);
  let x = 0;
  const items = e.items.map((it, i) => {
    if (i > 0) x += e.items[i - 1].v * (1 + gap) + it.v;   // 球半径 = v，一个挨一个
    const t = NI > 1 ? i / (NI - 1) : 0.5, tint = it.color ? new THREE.Color(it.color) : null;
    const geo = new THREE.SphereGeometry(1, 64, 48), p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) * 0.5 + 0.5, q = rampCol(t * 0.75 + 0.25 * u, 0.3 + 0.55 * u); if (tint) q.lerp(tint, 0.3); c[k * 3] = q.r; c[k * 3 + 1] = q.g; c[k * 3 + 2] = q.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const mesh = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.35, emissive: rampCol(t), emissiveIntensity: 0.05, transparent: true }));
    mesh.castShadow = true; scene.add(mesh);
    const c2 = h('div', 'tx-name', esc(it.text)); Object.assign(c2.style, { position: 'absolute' }); n.append(c2);
    return { ...it, x, mesh, c: c2, L: tline(svg) };
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // 地面一圈很淡的同色光池，托住球
  const pc = document.createElement('canvas'); pc.width = pc.height = 256; { const g2 = pc.getContext('2d'), rg = g2.createRadialGradient(128, 128, 0, 128, 128, 128); rg.addColorStop(0, 'rgba(110,160,200,.16)'); rg.addColorStop(0.5, 'rgba(110,180,180,.05)'); rg.addColorStop(1, 'rgba(110,180,180,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 256, 256); }
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, depthWrite: false, toneMapped: false })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.002; pool.renderOrder = -2; scene.add(pool);
  softLights(scene, r, 7, 0, 3.0, 1.3);
  const cam = new THREE.PerspectiveCamera(e.fov || 34, e.w / e.h, 0.05, 400);
  const ruler = h('div', '', '<div class="tx-note"></div><div class="ln" style="flex:1;height:1.5px;background:linear-gradient(90deg,rgba(212,234,208,.12),rgba(212,234,208,.9))"></div><div style="display:flex;align-items:baseline"><span class="tx-unit">×</span><span class="tx-num"></span><span class="tx-unit"></span></div>');
  Object.assign(ruler.style, { position: 'absolute', left: Math.round(e.w * 0.06) + 'px', right: Math.round(e.w * 0.06) + 'px', display: 'flex', alignItems: 'center', gap: Math.round(22 * sc) + 'px' }); n.append(ruler);
  const [rk, , rvw] = ruler.children, [rx, rv, ru] = rvw.children;
  rk.style.fontSize = Math.round(26 * sc) + 'px'; rv.style.fontSize = Math.round(104 * sc) + 'px'; rx.style.fontSize = ru.style.fontSize = Math.round(40 * sc) + 'px'; rx.style.marginRight = '.1em'; ru.style.marginLeft = '.12em';
  return { n, st: { noCenter: true, r, scene, cam, items, ruler, rk, rv, ru, sc } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, items, ruler, rk, rv, ru, sc } = st, W = e.w, H = e.h;
  const stops = e.stops || items.map((_, i) => [e.f0 + 20 + i * 60, i]);
  r.domElement.style.opacity = String(ease(l / 10));
  let a = stops[0], b = stops[0];
  for (let i = 0; i < stops.length; i++) if (f >= stops[i][0]) { a = stops[i]; b = stops[i + 1] || stops[i]; }
  const p = b === a ? 0 : ease((f - a[0]) / Math.max(1, b[0] - a[0]));
  const A = items[a[1]], B = items[b[1]];
  const S = Math.exp(Math.log(A.v) + (Math.log(B.v) - Math.log(A.v)) * p);
  const w = B.v === A.v ? 0 : clamp((S - A.v) / (B.v - A.v)), xf = A.x + (B.x - A.x) * w;   // 焦点随尺度线性移动：前一个不会被甩出画面
  const fw = b === a ? 1 : clamp((p - 0.35) / 0.3);   // 被讲的对象从 A 交接到 B
  cam.position.set(0, 1.12, 5.15); cam.lookAt(0, 0.98, 0); cam.updateMatrixWorld();
  items.forEach((I, i) => {
    const k = I.v / S, vis = k > 0.006 && k < 9, on = clamp((I === B ? fw : 0) + (I === A ? 1 - fw : 0)), m = I.mesh.material;
    I.mesh.visible = vis; m.opacity = clamp((9 - k) / 5); m.depthWrite = k <= 4;   // transparent 在 build 里固定为 true，避免按帧切换着色器状态
    I.mesh.scale.setScalar(k); I.mesh.position.set((I.x - xf) / S, k, 0);
    m.emissiveIntensity = 0.03 + 0.09 * on; m.color.setScalar(0.5 + 0.5 * on); I.mesh.castShadow = k <= 3;
    const show = vis && k > 0.08 && k < 2.2;
    I.c.style.display = show ? '' : 'none';
    if (show) {
      const s = toScreen(new THREE.Vector3((I.x - xf) / S, 2 * k, 0), cam, W, H), op = clamp((k - 0.08) * 10) * clamp((2.2 - k) * 4), fs = clamp(0.5 + k * 0.5, 0.5, 1) * 60 * sc, ty = Math.max(fs * 0.7, s[1] - 34 * sc - fs * 0.6);
      setTline(I.L, [[s[0], s[1] - 4], [s[0], ty + fs * 0.62]], 1, on, op);
      I.c.className = on > 0.5 ? 'tx-name' : 'tx-name dim';
      boxAt(I.c, { left: s[0].toFixed(2) + 'px', top: ty.toFixed(2) + 'px', fontSize: fs.toFixed(2) + 'px', transform: 'translate(-50%,-50%)', opacity: (op * (on > 0.5 ? 1 : 0.62)).toFixed(4) });
    } else setTline(I.L, [[0, 0], [0, 0]], 0, 0, 0);
  });
  r.render(scene, cam);
  const [num, unit] = fmtRatio(S / items[0].v);
  rk.textContent = e.rulerLabel || '放大倍数'; rv.textContent = num; ru.textContent = unit;
  ruler.style.top = (e.rulerY ?? H - Math.round(132 * sc)) + 'px';
}
