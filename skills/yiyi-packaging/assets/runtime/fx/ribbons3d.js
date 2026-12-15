// ribbons3d：流线丝带（讲“很多条线索 / 很多用户行为汇成一股”、混沌 → 有序；converge 让所有丝带卷进一个点）。
// 学自 threejs.cc「GPU CurlNoise Ribbons」「Three Particles」：每条丝带存一段历史点，头部沿无散度流场前进，尾部渐细渐隐。
// 原作是 GPU compute + 4D simplex curl；这里换成解析的 ABC 流（天然无散度、混沌），在 build 里用 CPU 把全部帧的轨迹预计算好，
// update 只按帧号截取 [l, l + trail] 这一段拼成朝向镜头的条带，正反 seek 一致。
// 2.1.0 外观按审美规范 r5：丝带颜色按起点的左右位置落在雾蓝→薄荷色阶上（整团从左到右连续过渡），每条带一侧亮一侧暗（像有厚度的带子），
//       少数几条是最亮的近白薄荷；收束点长出一颗哑光实体核（自下而上渐变 + 同色柔光）；横版把整团沿画面横向拉宽。
//       标注 = 一根细线 + 一行宋体渐变中文。
// 参数：count、seg、trail、seed、scale、speed、radius、width、converge { f, to, k, text, labelAfter, dy }、yaw、orbit、dist、camY、fov、
//       bright（最亮丝带的占比，默认 0.22；旧名 yellow 仍可用）、palette（可选覆盖色阶）、stretch（横向拉宽倍数，横版默认 1.55）、core（收束核半径，默认 0.42，0 = 不要）。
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

const LIGHT = ['#7fa8dc', '#93c4ee', '#8fd0d8', '#a2dcc4', '#c4e8bc'];   // 丝带不过色调映射，直接用规范色阶

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const N = Math.min(e.count || 340, 600), SEG = e.count > 450 ? 20 : (e.seg || 40), TR = e.trail || 64, R = mulb(e.seed ?? 5);
  const dur = e.f1 - e.f0, S = dur + TR + 2;
  // ABC 流参数（A=√3, B=√2, C=1 是经典混沌组合）
  const A = 1.732, B = 1.414, Cc = 1.0, sc = e.scale ?? 1.5, sp = (e.speed ?? 0.45) / 30, Rb = e.radius ?? 2.2;
  const cv = e.converge, cs = cv ? cv.f - e.f0 + TR : Infinity, to = cv ? new THREE.Vector3(...(cv.to || [0, 0, 0])) : null, kk = cv ? (cv.k ?? 0.85) : 0;
  const traj = new Float32Array(N * S * 3);
  const share = e.bright ?? e.yellow ?? 0.22, ramp = mkRamp((e.palette || LIGHT).map(c => new THREE.Color(c)));
  const cols = [], wid = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    // 起点：球内均匀分布
    let x, y, z; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const tx = x * 0.5 + 0.5;
    x *= Rb * 0.9; y *= Rb * 0.9; z *= Rb * 0.9;
    const ph = R() * 6.283;
    for (let s = 0; s < S; s++) {
      const o = (i * S + s) * 3; traj[o] = x; traj[o + 1] = y; traj[o + 2] = z;
      const X = x * sc, Y = y * sc, Z = z * sc, tt = s / 30 * 0.25 + ph * 0.05;
      let vx = A * Math.sin(Z + tt) + Cc * Math.cos(Y), vy = B * Math.sin(X) + A * Math.cos(Z + tt), vz = Cc * Math.sin(Y) + B * Math.cos(X);
      // 叠一层 2 倍频的弱场，让流线更有层次
      vx += 0.35 * Math.sin(2 * Y + tt); vy += 0.35 * Math.sin(2 * Z); vz += 0.35 * Math.sin(2 * X - tt);
      const d = Math.hypot(x, y, z);
      if (d > Rb) { const k = (d - Rb) * 3.0 / d; vx -= x * k; vy -= y * k; vz -= z * k; }   // 软边界：出界就往回拉
      if (s > cs) {
        const k = kk * ease((s - cs) / 40), dx = to.x - x, dy = to.y - y, dz = to.z - z, dl = Math.hypot(dx, dy, dz) + 1e-6, vl = Math.hypot(vx, vy, vz);
        const sw = 1.5 * Math.min(1, dl / 0.6);   // 越靠近目标越慢，卷在一起而不是穿过去
        vx += (dx / dl * vl * sw - vx) * k; vy += (dy / dl * vl * sw - vy) * k; vz += (dz / dl * vl * sw - vz) * k;
        // 加一点绕 y 轴的旋转，收束时像漩涡
        vx += -dz * k * 0.9; vz += dx * k * 0.9;
      }
      x += vx * sp; y += vy * sp; z += vz * sp;
    }
    const hot = R() < share, c = hot ? new THREE.Color('#dff3e8') : ramp(tx, 1).multiplyScalar(0.62 + 0.3 * R());
    cols.push(c); wid[i] = hot ? 1.5 : 0.8 + 0.5 * R();
  }
  const V = N * (SEG + 1) * 2, pos = new Float32Array(V * 3), col = new Float32Array(V * 4), idx = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < SEG; k++) { const a = (i * (SEG + 1) + k) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(g, mat); scene.add(mesh);
  // 收束核：哑光实体球
  let core = null, glow = null; const CR = e.core ?? 0.42;
  if (cv && CR > 0) {
    const geo = new THREE.SphereGeometry(1, 48, 32), p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) * 0.5 + 0.5, q = rampCol(0.3 + 0.7 * u, 0.6 + 0.4 * u); c[k * 3] = q.r; c[k * 3 + 1] = q.g; c[k * 3 + 2] = q.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    core = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, roughness: 0.45, clearcoat: 0.5, emissive: 0x86c2b4, emissiveIntensity: 0.16 })); scene.add(core);
    glow = new THREE.Sprite(glowMat()); scene.add(glow);
  }
  softLights(scene, r, 6, e.yaw ?? 0.3, 2.8, 1.2); r.shadowMap.enabled = false;
  const asp = e.w / e.h, cam = new THREE.PerspectiveCamera(e.fov || 34, asp, 0.1, 200);
  let c = null, L = null; if (cv && cv.text) { c = h('div', 'tx-name', esc(cv.text)); Object.assign(c.style, { position: 'absolute', fontSize: clamp(e.h * 0.066, 36, 64) + 'px' }); n.append(c); L = tline(svg); }
  return { n, st: { noCenter: true, r, scene, cam, g, traj, cols, wid, N, SEG, TR, S, to, core, glow, CR, c, L, xs: e.stretch ?? (asp > 1.3 ? 1.55 : 1), P: new THREE.Vector3(), Q: new THREE.Vector3(), T: new THREE.Vector3(), Sd: new THREE.Vector3(), Rv: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, g, traj, cols, wid, N, SEG, TR, S, to, core, glow, CR, c, xs, P, Q, T, Sd, Rv } = st;
  r.domElement.style.opacity = String(ease(l / 10));
  const yaw = (e.yaw ?? 0.3) + l * (e.orbit ?? 0.004), dist = (e.dist ?? 11) * (1 - 0.06 * ease(l / 200));
  cam.position.set(Math.sin(yaw) * dist, e.camY ?? 1.6, Math.cos(yaw) * dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  Rv.set(Math.cos(yaw), 0, -Math.sin(yaw));   // 画面横向：沿它把整团拉宽
  const pos = g.attributes.position.array, col = g.attributes.color.array, w0 = e.width ?? 0.02;
  const grow = ease(l / 24);   // 入场：丝带从细线变宽
  const s0 = Math.min(l, S - TR - 1);
  for (let i = 0; i < N; i++) {
    const cc = cols[i], base = i * S, wi = w0 * wid[i];
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG, s = s0 + u * TR, si = Math.min(S - 2, Math.floor(s)), fr = s - si;
      const o = (base + si) * 3;
      P.set(traj[o] + (traj[o + 3] - traj[o]) * fr, traj[o + 1] + (traj[o + 4] - traj[o + 1]) * fr, traj[o + 2] + (traj[o + 5] - traj[o + 2]) * fr);
      T.set(traj[o + 3] - traj[o], traj[o + 4] - traj[o + 1], traj[o + 5] - traj[o + 2]);
      P.addScaledVector(Rv, P.dot(Rv) * (xs - 1)); T.addScaledVector(Rv, T.dot(Rv) * (xs - 1));
      Q.copy(cam.position).sub(P); Sd.crossVectors(T, Q); const sl = Sd.length() || 1;
      const wd = wi * Math.pow(u, 0.7) * Math.min(1, (1 - u) * 6 + 0.3) * grow / sl;   // 尾细、头部收尖，最粗处在 80% 附近
      const a = (i * (SEG + 1) + k) * 2, p3 = a * 3, c4 = a * 4;
      pos[p3] = P.x + Sd.x * wd; pos[p3 + 1] = P.y + Sd.y * wd; pos[p3 + 2] = P.z + Sd.z * wd;
      pos[p3 + 3] = P.x - Sd.x * wd; pos[p3 + 4] = P.y - Sd.y * wd; pos[p3 + 5] = P.z - Sd.z * wd;
      const al = 0.9 * Math.pow(u, 1.1), br = 0.6 + 0.4 * u, b0 = br * 1.12, b1 = br * 0.5;   // 一侧亮一侧暗：像有厚度的带子
      col[c4] = cc.r * b0; col[c4 + 1] = cc.g * b0; col[c4 + 2] = cc.b * b0; col[c4 + 3] = al;
      col[c4 + 4] = cc.r * b1; col[c4 + 5] = cc.g * b1; col[c4 + 6] = cc.b * b1; col[c4 + 7] = al;
    }
  }
  g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  if (core) {
    const q = ease((f - e.converge.f - 12) / 36); P.copy(to).addScaledVector(Rv, to.dot(Rv) * (xs - 1));
    core.position.copy(P); core.scale.setScalar(Math.max(1e-4, CR * q)); core.visible = q > 0;
    glow.position.copy(P); glow.scale.setScalar(CR * 7 * (0.4 + 0.6 * q)); glow.material.opacity = 0.3 * q;
  }
  r.render(scene, cam);
  if (c) {
    const cvv = e.converge, t0 = cvv.f + (cvv.labelAfter ?? 30); P.copy(to).addScaledVector(Rv, to.dot(Rv) * (xs - 1));
    const sp = toScreen(P, cam, e.w, e.h), q = ease((f - t0 - 3) / 10), dy = Math.min(cvv.dy ?? 200, sp[1] - 60), a = [sp[0], sp[1] - CR * 60], tx = sp[0] + 60, ty = sp[1] - dy;
    setTline(st.L, [a, [sp[0], ty], [tx, ty]], (f - t0) / 9, 1);
    boxAt(c, { display: f >= t0 + 3 ? '' : 'none', left: (tx + 14).toFixed(2) + 'px', top: ty.toFixed(2) + 'px', transform: `translate(${(14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: clamp((f - t0 - 3) / 6).toFixed(4) });
  }
}
