// gears3d：齿轮传动 / 飞轮（讲飞轮效应、环环相扣、一个动作带动整个系统）。
// 学自 threejs.cc 机械类案例的画面（Anax Mechanica、Wind-Up Parade；sael.net 系列作者禁止复用，未参考其代码）。全部自写：
// 齿形 = 极坐标梯形齿 Shape + 轮辐间减重窗，ExtrudeGeometry 挤出；啮合相位由公式直接求出，不靠手调；
// 主动轮角度 θ(t) = ωmax·(t − τ(1 − e^(−t/τ)))（指数加速的积分，解析式），从动轮逐级按齿数比换算，不累加。
// 2.1.0 外观（2026-11-22 审美样张 批次1 / gears3d）：齿轮平放在机架上，正交相机俯视 52°；哑光浅色材质，
// 颜色沿画面左→右在“雾蓝→薄荷”色阶上连续过渡（片元里按世界 x 取色，齿轮转动时渐变方向不跟着转）；
// 被讲的那只最亮、带亮边和柔光，其余暗一档；暖白主光 + 柔和落地阴影；标注 = 一根细线 + 一行中文。
// 参数：gears [{ z, label, color?, dy? }]、layout（zigzag / chain）、angles?、module、depth、spin、wmax、tau、
//       focus?（被讲的齿轮：序号，或 [[帧, 序号]…]，-1 = 都不强调；默认 0 = 主动轮）、elev?（俯角，度）、yaw?、zoom?。
//       旧的 pitch / fov / colL / colR 不再使用（保留不报错）；en 不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, svgEl, stage, toScreen } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name / .tx-name dim（字号内联；暗一档的透明度由外层统一控制，所以这里内联 opacity:1）
const nameTag = (text, size) => { const c = h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px;opacity:1">${esc(text)}</div>`); c.style.padding = '0'; return c; };


const MOD = 0.11;   // 内部固定用样张的模数建模；e.module 只影响 depth 的相对厚度，画面大小由相机取景决定
const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c)), D0 = new THREE.Color(0x1c3a5c), D1 = new THREE.Color(0x1b4a44);
const ramp = (t, k, out) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); const L = STOPS[i].clone().lerp(STOPS[i + 1], t - i); return out.copy(D0).lerp(D1, t / 4).lerp(L, k); };
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.55, transparent: true, ...o });   // transparent 只为让垫底柔光按 renderOrder 先画
const GLASS = { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 };
const mix = (a, b, t) => a + (b - a) * t;

// 齿轮本体材质：颜色在片元里按世界 x 取色阶（uK：色阶亮度档，uWh：往白提亮）
function bodyMat(X0, XW, override) {
  const stops = override ? STOPS.map(() => new THREE.Color(override)) : STOPS;
  const d0 = override ? new THREE.Color(override).multiplyScalar(0.22) : D0, d1 = override ? d0 : D1;
  const U = { uK: { value: 1 }, uWh: { value: 0 }, uX0: { value: X0 }, uXW: { value: XW }, uS: { value: stops }, uD0: { value: d0 }, uD1: { value: d1 } };
  const m = M(0xffffff, { roughness: 0.34, clearcoat: 0.65, clearcoatRoughness: 0.28, emissive: 0x86c2b4, emissiveIntensity: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying float vRx;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vRx = (modelMatrix * vec4(transformed, 1.)).x;');
    s.fragmentShader = 'uniform float uK, uWh, uX0, uXW; uniform vec3 uS[5]; uniform vec3 uD0, uD1; varying float vRx;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float rt = clamp((vRx - uX0) / uXW, 0., 1.) * 4.; int ri = int(min(3., floor(rt)));
      vec3 rc = mix(mix(uD0, uD1, rt / 4.), mix(uS[ri], uS[ri + 1], rt - float(ri)), uK);
      diffuseColor.rgb = mix(rc, vec3(1.), uWh);`);
  };
  m.userData.U = U; return m;
}
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(120,214,214,1)'); g.addColorStop(0.35, 'rgba(96,190,214,.4)'); g.addColorStop(1, 'rgba(96,190,214,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  return (GLOW = new THREE.CanvasTexture(cv));
}

// 齿轮轮廓：z 个梯形齿（节圆半径 R = m·z/2，齿顶 R+m、齿根 R−1.25m），第 k 个齿的中心在 k·2π/z；轮辐之间开减重窗
function gearShape(z, spokes) {
  const R = MOD * z / 2, rr = R - 1.25 * MOD, rt = R + MOD, st = Math.PI * 2 / z, s = new THREE.Shape();
  for (let k = 0; k < z; k++) {
    const c = k * st, pts = [[c - 0.31 * st, rr], [c - 0.25 * st, R - 0.5 * MOD], [c - 0.13 * st, rt - 0.12 * MOD], [c - 0.1 * st, rt], [c + 0.1 * st, rt], [c + 0.13 * st, rt - 0.12 * MOD], [c + 0.25 * st, R - 0.5 * MOD], [c + 0.31 * st, rr]];
    pts.forEach(([a, q], i) => { const x = Math.cos(a) * q, y = Math.sin(a) * q; (k || i) ? s.lineTo(x, y) : s.moveTo(x, y); });
    s.absarc(0, 0, rr, c + 0.31 * st, c + 0.69 * st, false);
  }
  let ro = rr - 0.17, ri = Math.max(R * 0.36, 0.2); const sw = 0.07 + R * 0.05, open = ro - ri > 0.1;
  if (open) for (let k = 0; k < spokes; k++) {
    const a0 = k / spokes * Math.PI * 2, a1 = (k + 1) / spokes * Math.PI * 2, p = new THREE.Path();
    p.absarc(0, 0, ro, a0 + sw / ro, a1 - sw / ro, false); p.absarc(0, 0, ri, a1 - sw / ri, a0 + sw / ri, true); p.closePath(); s.holes.push(p);
  } else { ri = Math.min(ri, rr * 0.5); ro = rr - 0.05; }
  return { s, R, rr, rt, ri, ro, open };
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const T = clamp((e.depth || 0.42) / (e.module || 0.2) * MOD, 0.12, 0.5), top = T / 2, land = e.w >= e.h;
  // 布局（轮廓平面，y 朝画面远处）：逐个相切。横版 zigzag = 向右一上一下；竖版 zigzag = 向上 S 形；chain = 一直向右上
  const angs = e.angles || e.gears.map((g, i) => e.layout === 'chain' ? 0.5 : land ? (i % 2 ? -0.9 : 0.75) : (i % 2 ? 2.2 : 0.95));
  const G = [];
  e.gears.forEach((g, i) => {
    const R = MOD * g.z / 2; let x = 0, y = 0, phi = 0;
    if (i) { const P = G[i - 1]; phi = angs[i - 1]; x = P.x + Math.cos(phi) * (P.R + R); y = P.y + Math.sin(phi) * (P.R + R); }
    G.push({ g, R, x, y, phi, st: Math.PI * 2 / g.z });
  });
  const xs = G.flatMap(q => [q.x - q.R - MOD, q.x + q.R + MOD]), ys = G.flatMap(q => [q.y - q.R - MOD, q.y + q.R + MOD]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, spanX = maxX - minX, spanY = maxY - minY;
  for (const q of G) { q.x -= cx; q.y -= cy; }
  const wp = (x, y, hh = 0) => new THREE.Vector3(x, hh, -y);   // 轮廓平面 → 世界（平放）
  const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };
  const cyl = (g, mat, rt, rb, hh, x, y, z, seg = 40) => { const m = sh(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, hh, seg), mat)); m.position.set(x, y, z); g.add(m); return m; };
  const box = (g, mat, w, hh, d, x, y, z, rad = 0.02) => { const m = sh(new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 2, Math.min(rad, hh / 2.2, w / 2.2, d / 2.2)), mat)); m.position.set(x, y, z); g.add(m); return m; };
  const tmp = new THREE.Color();
  const base = M(0x0e1318), baseHi = M(0x1c3a5c, { roughness: 0.4, clearcoat: 0.6 }), bolt = M(ramp(0.5, 0.3, tmp).getHex());
  const root = new THREE.Group(); scene.add(root);
  // 机架：轴座 + 轴与轴之间的连板，把齿轮连成一条传动链
  const FY = -0.2;
  G.forEach((q, i) => {
    const c = wp(q.x, q.y, FY);
    cyl(root, base, q.R * 0.42 + 0.1, q.R * 0.42 + 0.14, 0.14, c.x, FY, c.z, 56);
    cyl(root, baseHi, q.R * 0.3 + 0.05, q.R * 0.3 + 0.05, 0.1, c.x, FY + 0.1, c.z, 48);
    if (i) {
      const p = G[i - 1], a = wp(p.x, p.y, FY), len = a.distanceTo(c), b = box(root, base, len, 0.1, 0.42, (a.x + c.x) / 2, FY - 0.02, (a.z + c.z) / 2, 0.04); b.rotation.y = -Math.atan2(c.z - a.z, c.x - a.x);
      const b2 = box(root, baseHi, Math.max(0.2, len - 0.5), 0.03, 0.2, (a.x + c.x) / 2, FY + 0.04, (a.z + c.z) / 2, 0.012); b2.rotation.y = b.rotation.y;
      for (const t of [0.3, 0.5, 0.7]) cyl(root, bolt, 0.035, 0.035, 0.03, a.x + (c.x - a.x) * t, FY + 0.065, a.z + (c.z - a.z) * t, 12);
    }
  });
  G.forEach((q, i) => {
    const g = q.g, spokes = g.spokes || (g.z >= 28 ? 6 : g.z >= 16 ? 5 : 4), S = gearShape(g.z, spokes);
    q.S = S; q.tx = (q.x - minX + cx) / spanX;
    q.body = bodyMat(-spanX / 2, spanX, g.color); q.hubM = M(0xffffff, GLASS); q.dk = M(0xffffff);
    q.pinM = M(0xffffff, { roughness: 0.32, clearcoat: 0.7, emissive: 0x86c2b4, emissiveIntensity: 0 });
    q.ovr = g.color ? new THREE.Color(g.color) : null;
    const grp = q.grp = new THREE.Group(); grp.position.copy(wp(q.x, q.y, 0)); root.add(grp);
    const geo = new THREE.ExtrudeGeometry(S.s, { depth: T - 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 14 });
    geo.rotateX(-Math.PI / 2); geo.translate(0, -T / 2 + 0.015, 0);
    const gear = sh(new THREE.Mesh(geo, q.body)); grp.add(gear);
    q.edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0 })); gear.add(q.edge);
    // 轮缘凸环、轮毂、轴、螺栓、轮辐上的加强筋、键槽
    if (S.open) {
      const sp = new THREE.Shape(); sp.absarc(0, 0, S.rr - 0.035, 0, Math.PI * 2, false); const hp = new THREE.Path(); hp.absarc(0, 0, S.ro + 0.035, 0, Math.PI * 2, true); sp.holes.push(hp);
      const rg = new THREE.ExtrudeGeometry(sp, { depth: 0.028, bevelEnabled: false, curveSegments: 48 }); rg.rotateX(-Math.PI / 2);
      const rm = sh(new THREE.Mesh(rg, q.hubM)); rm.position.y = top; grp.add(rm);
    }
    cyl(grp, q.hubM, S.ri * 0.94, S.ri * 0.98, T + 0.09, 0, 0, 0, 56);
    cyl(grp, q.dk, S.ri * 0.6, S.ri * 0.6, T + 0.16, 0, 0, 0, 48);
    cyl(grp, q.pinM, 0.085, 0.085, T + 0.34, 0, 0.04, 0, 24);
    const nb = spokes * 2; for (let k = 0; k < nb; k++) { const a = k / nb * Math.PI * 2; cyl(grp, q.dk, 0.026, 0.026, 0.03, Math.cos(a) * S.ri * 0.78, top + 0.05, Math.sin(a) * S.ri * 0.78, 6); }
    if (S.open) for (let k = 0; k < spokes; k++) { const a = k / spokes * Math.PI * 2, len = S.ro - S.ri + 0.04, rib = box(grp, q.hubM, len, 0.03, 0.03, Math.cos(a) * (S.ri + S.ro) / 2, top + 0.012, -Math.sin(a) * (S.ri + S.ro) / 2, 0.006); rib.rotation.y = a; }
    box(grp, q.pinM, 0.045, 0.03, 0.13, 0, top + 0.085, -0.1, 0.006);
    // 被讲时垫在下面的一团柔光
    q.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    q.glow.position.set(q.x, 0.1, -q.y); q.glow.scale.set(S.rt * 2.9, S.rt * 2.9, 1); q.glow.renderOrder = -1; scene.add(q.glow);
    // 标注：一根细线 + 一行中文。夹在两只更“远”的齿轮之间的放下方，其余放上方
    const nb2 = [G[i - 1], G[i + 1]].filter(Boolean), my = nb2.length ? nb2.reduce((s, p) => s + p.y, 0) / nb2.length : -1e9;
    q.up = q.y >= my; q.side = land ? 0 : (q.x >= 0 ? 1 : -1);   // 竖版一串向上：名称改放左右两侧
    q.aTop = wp(q.x, q.y, top + 0.22);
    q.aRim = wp(q.x + Math.cos(-1.15) * (S.rr - 0.06), q.y + Math.sin(-1.15) * (S.rr - 0.06), top + 0.03);
    q.line = svgEl('line', { 'stroke-linecap': 'round' }); q.dot = svgEl('circle', {}); svg.append(q.line, q.dot);
    q.c = nameTag(g.label, 50); q.zh = q.c.firstChild; n.append(q.c);
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.42 })); ground.rotation.x = -Math.PI / 2; ground.position.y = FY - 0.09; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = Math.max(spanX, spanY) / 2 + 1.2, ls = ext / 6;
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-5 * ls, 9 * ls, 4.5 * ls); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 30 * ls }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  const asp = e.w / e.h, EL = (e.elev ?? 52) * Math.PI / 180;
  const fr = Math.max(spanX / (2 * asp * 0.76), (spanY * Math.sin(EL) + 0.5) / (2 * 0.62)) * (e.zoom ? e.zoom / 1.32 : 1);
  const cam = new THREE.OrthographicCamera(-fr * asp, fr * asp, fr, -fr, 0.1, 200);
  return { n, st: { noCenter: true, r, scene, cam, G, fr, asp, EL, tmp, part: new THREE.Color(0xe6f7f1) } };
}

// 啮合：主动轮 i 转 θi，从动轮 j 在连线方向 φ 上；齿 i 的齿心对上齿 j 的齿槽：
// (φ−θi)/sti + (φ+π−θj)/stj ≡ 0.5 (mod 1) → θj = φ + π − stj·(0.5 − (φ−θi)/sti)
function chainAngles(G, th) {
  const out = [th];
  for (let j = 1; j < G.length; j++) { const i = j - 1, phi = G[j].phi; out.push(phi + Math.PI - G[j].st * (0.5 - (phi - out[i]) / G[i].st)); }
  return out;
}
// 被讲的是谁：返回 { cur, prev, k }；k 为从 prev 过渡到 cur 的进度
function focusAt(spec, f) {
  if (typeof spec === 'number') return { cur: spec, prev: spec, k: 1 };
  if (!Array.isArray(spec)) return { cur: 0, prev: 0, k: 1 };
  let cur = -1, at = -1e9, prev = -1; for (const [sf, v] of spec) if (f >= sf) { prev = cur; cur = v; at = sf; }
  return { cur, prev, k: clamp((f - at) / 8) };
}

export function update(e, st, f, l) {
  const { r, scene, cam, G, fr, asp, EL, tmp, part } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const t = Math.max(0, f - (e.spin ?? e.f0 + 24)) / 30, wmax = e.wmax ?? 1.4, tau = e.tau ?? 1.2;
  const th = -(wmax * (t - tau * (1 - Math.exp(-t / tau))));
  const A = chainAngles(G, th);
  const F = focusAt(e.focus, f), dimK = F.cur >= 0 ? (F.prev >= 0 ? 1 : F.k) : (F.prev >= 0 ? 1 - F.k : 0);
  G.forEach((q, i) => {
    const p = clamp((l - 2 - i * 5) / 14), em = F.cur === F.prev ? (i === F.cur ? 1 : 0) : (i === F.cur ? F.k : i === F.prev ? 1 - F.k : 0);
    q.em = em; q.t0 = e.f0 + 2 + i * 5;
    q.grp.rotation.y = A[i];
    q.grp.scale.setScalar(Math.max(0.001, back(p)));
    q.grp.position.y = 0.9 * (1 - ease(p));
    q.grp.visible = p > 0;
    // 主次：被讲的 = 色阶最亮档 + 往白提一点 + 亮边 + 柔光；其余暗一档
    const U = q.body.userData.U;
    U.uK.value = mix(mix(0.62, 0.27, dimK), 1, em); U.uWh.value = 0.18 * em; q.body.emissiveIntensity = 0.24 * em;
    if (q.ovr) { q.hubM.color.copy(q.ovr).multiplyScalar(mix(mix(0.7, 0.45, dimK), 1, em)); q.dk.color.copy(q.ovr).multiplyScalar(mix(mix(0.3, 0.14, dimK), 0.5, em)); }
    else { ramp(q.tx, mix(mix(0.7, 0.45, dimK), 1, em), q.hubM.color); ramp(q.tx, mix(mix(0.3, 0.12, dimK), 0.5, em), q.dk.color); }
    q.pinM.color.copy(q.dk.color).lerp(part, em); q.pinM.emissiveIntensity = 0.2 * em;
    q.edge.material.opacity = 0.5 * em; q.edge.visible = em > 0.01;
    q.glow.material.opacity = 0.6 * em * clamp(p * 2); q.glow.visible = em > 0.01 && p > 0;
  });
  const yaw = (e.yaw ?? 0.09) + 0.05 * Math.sin(l / 70), k = 1 - 0.05 * ease(l / 150);
  cam.left = -fr * asp * k; cam.right = fr * asp * k; cam.top = fr * k; cam.bottom = -fr * k; cam.updateProjectionMatrix();
  cam.position.set(Math.sin(yaw) * Math.cos(EL) * 40, Math.sin(EL) * 40, Math.cos(yaw) * Math.cos(EL) * 40);
  cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  // 标注：上方的从轴心引到齿轮上沿之外，文字居中压在线头上；下方的从轮缘引向右下，文字在线头右侧
  const ppu = H / (2 * fr * k);
  G.forEach((q, i) => {
    const em = q.em, t0 = q.t0 + 12, draw = clamp((f - t0) / 7), cq = clamp((f - t0 - 3) / 9);
    const c = toScreen(new THREE.Vector3(q.x, 0, -q.y), cam, W, H), ry = q.S.rt * ppu * Math.sin(EL);
    const a = toScreen(q.side || q.up ? q.aTop : q.aRim, cam, W, H);
    const rx = q.S.rt * ppu, ex = q.side ? c[0] + q.side * (rx + 44) : q.up ? a[0] + 6 : a[0] + 70, ey = (q.side ? c[1] - 8 : q.up ? c[1] - ry - 44 : c[1] + ry + 52) + (q.g.dy ?? 0);
    const col = em > 0.5 ? '#d4ead0' : 'rgba(238,240,234,.42)';
    for (const [kk, v] of Object.entries({ x1: a[0], y1: a[1], x2: a[0] + (ex - a[0]) * draw, y2: a[1] + (ey - a[1]) * draw, stroke: col, 'stroke-width': em > 0.5 ? 1.5 : 1, 'stroke-dasharray': em > 0.5 ? 'none' : '3 5', opacity: draw > 0 ? 1 : 0 })) q.line.setAttribute(kk, String(v));
    for (const [kk, v] of Object.entries({ cx: a[0], cy: a[1], r: em > 0.5 ? 5 : 3, fill: em > 0.5 ? '#d4ead0' : 'none', stroke: col, 'stroke-width': 1, opacity: draw > 0 ? 1 : 0 })) q.dot.setAttribute(kk, String(v));
    q.c.style.display = cq > 0 ? '' : 'none';
    q.zh.style.fontSize = (50 + 14 * em) + 'px'; q.zh.className = em > 0.5 ? 'tx-name' : 'tx-name dim';
    const mode = q.side < 0 ? 'l' : q.side > 0 || !q.up ? 'r' : 't';
    Object.assign(q.c.style, { left: mode === 'l' ? '' : (mode === 't' ? ex : ex + 8) + 'px', right: mode === 'l' ? (W - ex + 8) + 'px' : '', top: (mode === 't' ? ey - 4 : ey) + 'px', padding: '0', transformOrigin: mode === 't' ? 'center bottom' : mode === 'l' ? 'right center' : 'left center',
      transform: `${mode === 't' ? 'translate(-50%,-100%)' : 'translateY(-50%)'} scale(${0.6 + 0.4 * back(cq)})`, opacity: String(clamp(cq * 2.2) * mix(0.62, 1, em)) });
  });
}
