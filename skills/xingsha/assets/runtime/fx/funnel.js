// funnel：转化漏斗（讲曝光 → 点击 → 注册 → 付费的转化、推荐分佣、每一层掉多少人）。
// 动作参考 动效模板库 模板 motion-56a6a8d9（Partner Referrals 招募漏斗：阶段依次填色、流带逐段变窄）；代码自写。
// 画面：透明底。3–5 层实体漏斗竖着叠放（每层 = 一圈磨砂玻璃壁 + 浅色上沿 + 石墨下沿，壁上菲涅尔亮边、中间通透），越往下越窄；
//   颗粒（= 人）从上方落进漏斗、边旋边往下流，每层下沿的缝里有一部分被甩出去、变暗散落（= 流失的人），
//   走到底的颗粒落进底部石墨托盘里的一汪亮光（= 最后付费的人）。
//   颗粒流的前沿每到一层，这层亮起，右侧拉出细线 + 一行中文（阶段名 + 人数，人数滚动）；颗粒走到底后，被讲的那层（focus）最亮、其余退一档。
// 参数：x, y, w, h；layers [{ label, value, text? }]（从上到下 3–5 层；value 是人数，只用来定宽度和流失比例；
//       text 是显示的人数，如 "120万"，不写就按 value 加千分位；数字部分会滚动）；unit（人数后的单位，默认 "人"，写 "" 不显示）；
//       focus（被讲的层号，默认最后一层）；at（颗粒开始落的相对帧，默认 10）；speed（颗粒下落速度，默认 1）；seed（默认 11）。
// 帧号：全部相对 f0。建议元素时长 150–240 帧。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const D = document;
if (!D.getElementById('fx-funnel-css')) D.head.append(Object.assign(h('style', '', `
.fn .halo{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 34% 48% at 30% 48%,rgba(150,200,215,.11),transparent 72%)}
.fn .row{position:absolute;display:flex;align-items:baseline;white-space:nowrap;line-height:1}
.fn .row .tx-name{line-height:1.1}
.fn .row .tx-num{font-variant-numeric:tabular-nums;line-height:1;margin-left:.42em}
.fn .row .tx-unit{margin-left:.18em}
`), { id: 'fx-funnel-css' }));

const WH = new THREE.Color(0xeafff6);
const RAMP = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const rampCol = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const back = p => { p = clamp(p); const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
// 整数哈希 → [0,1)：颗粒每一轮的命运只由 (颗粒号, 轮次, 层号) 决定，可正反 seek
const hash = (a, b, c) => { let s = (Math.imul(a, 2654435761) ^ Math.imul(b + 1, 40503) ^ Math.imul(c + 7, 2246822519)) | 0;
  s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function glowTex() {
  const cv = D.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(226,250,240,1)'); gr.addColorStop(0.25, 'rgba(160,220,214,.45)'); gr.addColorStop(1, 'rgba(150,214,220,0)'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
// 菲涅尔亮边：只在轮廓处亮、往中间渐隐，上浓下淡（正交相机，视线恒为 +z）
function fresnelMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(col) }, uI: { value: 0.6 }, uY0: { value: 0 }, uY1: { value: 1 } },
    vertexShader: `varying vec3 vN; varying float vY; void main(){ vN = normalize(normalMatrix * normal); vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uCol; uniform float uI, uY0, uY1; varying vec3 vN; varying float vY;
      void main(){ float f = pow(1.0 - abs(vN.z), 2.6); float k = 0.45 + 0.55 * clamp((vY - uY0) / (uY1 - uY0), 0.0, 1.0); gl_FragColor = vec4(uCol * f * k * uI, 1.0); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
}
// 细线：被讲的 = 亮薄荷实线；其余灰蓝半透明
function tline(svg) { const pl = svgEl('polyline', { fill: 'none', 'stroke-linecap': 'round' }); const dot = svgEl('circle', {}); svg.append(pl, dot); return { pl, dot }; }
function setTline(L, a, b, draw, on, op) {
  draw = clamp(draw); const e = [a[0] + (b[0] - a[0]) * draw, a[1] + (b[1] - a[1]) * draw];
  const mix = (u, v) => u.map((x, i) => Math.round(x + (v[i] - x) * on)), col = `rgb(${mix([150, 181, 216], [212, 234, 208]).join(',')})`, al = (0.42 + 0.58 * on) * op * (draw > 0 ? 1 : 0);
  const A = (el, o) => { for (const k in o) el.setAttribute(k, String(o[k])); };
  A(L.pl, { points: `${a[0].toFixed(2)},${a[1].toFixed(2)} ${e[0].toFixed(2)},${e[1].toFixed(2)}`, stroke: col, 'stroke-width': TEXT.lineW, opacity: al.toFixed(4) });
  A(L.dot, { cx: a[0].toFixed(2), cy: a[1].toFixed(2), r: (2.5 + 1.5 * on).toFixed(2), fill: col, opacity: al.toFixed(4) });
}
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const gradAt = on => { const [a, m, b] = TXG.map(g => mixc(TXD, g, on).join(',')); return `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`; };
function fmtNum(v, digits) { const s = v.toFixed(digits), [i, d] = s.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); }

export function build(e) {
  const n = h('div', 'el x3 fn'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.domElement.style.filter = 'drop-shadow(0 0 24px rgba(169,216,222,.22))';
  const W = e.w, H = e.h, L = (e.layers || []).slice(0, 6), N = Math.max(1, L.length);
  // ── 几何：层高 LH、层缝 G；宽度按人数取对数，保证逐层变窄
  const LH = 0.78, G = 0.3, Y0 = (N * LH + (N - 1) * G) / 2, R0 = 2.15;
  const vals = L.map(o => Math.max(1, Number(o.value) || 1)), lmax = Math.log(Math.max(...vals)), lmin = Math.log(Math.min(...vals));
  const rT = []; L.forEach((o, k) => { const w = lmax > lmin ? (Math.log(vals[k]) - lmin) / (lmax - lmin) : 1 - k / N; let rr = R0 * (0.34 + 0.66 * w); if (k) rr = Math.min(rr, rT[k - 1] * 0.86); rT.push(Math.max(rr, 0.42)); });
  const rB = rT.map((t, k) => k < N - 1 ? rT[k + 1] + 0.42 * (t - rT[k + 1]) : t * 0.72);
  const yT = rT.map((_, k) => Y0 - k * (LH + G)), yB = yT.map(y => y - LH);
  const yEnter = Y0 + 0.95, yPool = yB[N - 1] - 0.95;
  const g = new THREE.Group(); scene.add(g);
  // ── 每层：前后两半玻璃壁（中间画颗粒，才有“颗粒在玻璃里”的层次）+ 菲涅尔亮边 + 浅色上沿 + 石墨下沿
  const SEG = 96, PH = Math.PI;
  const layers = L.map((o, k) => {
    const col = rampCol(N > 1 ? k / (N - 1) : 0.5);
    const prof = [new THREE.Vector2(rB[k], yB[k]), new THREE.Vector2(rT[k], yT[k])];
    const glass = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.25, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.06 });
    const fr = fresnelMat(col.clone().lerp(new THREE.Color(0xeafff6), 0.45)); fr.uniforms.uY0.value = yB[k]; fr.uniforms.uY1.value = yT[k];
    const halves = [];
    for (const [ps, ro] of [[PH / 2, 1], [-PH / 2, 4]]) {      // 后半（renderOrder 1）、前半（renderOrder 4）
      const geo = new THREE.LatheGeometry(prof, SEG / 2, ps, PH);
      const m = new THREE.Mesh(geo, glass); m.renderOrder = ro; g.add(m);
      const f = new THREE.Mesh(geo, fr); f.renderOrder = ro + 0.5; g.add(f); halves.push(m, f);
    }
    const lipMat = new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color(0xdff3ee), 0.35), roughness: 0.3, metalness: 0.1, clearcoat: 1, emissive: col, emissiveIntensity: 0.05 });
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rT[k], 0.024, 12, 160), lipMat); lip.rotation.x = Math.PI / 2; lip.position.y = yT[k]; g.add(lip);
    const baseMat = new THREE.MeshPhysicalMaterial({ color: 0x34485c, roughness: 0.3, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.2, side: THREE.DoubleSide, emissive: 0x1c3a5c, emissiveIntensity: 0.0 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(rB[k] + 0.022, rB[k] + 0.022, 0.07, 128, 1, true), baseMat); base.position.y = yB[k] + 0.02; g.add(base);
    const parts = [...halves, lip, base];
    const row = h('div', 'row');
    const txt = String(o.text ?? fmtNum(vals[k], 0)), mm = txt.match(/^([\d.,]+)(.*)$/);
    const num = mm ? parseFloat(mm[1].replace(/,/g, '')) : null, dig = mm && mm[1].includes('.') ? mm[1].split('.')[1].length : 0, tail = mm ? mm[2] : '';
    row.innerHTML = `<span class="tx-name">${esc(o.label ?? '')}</span><span class="tx-num">${esc(txt)}</span>${(e.unit ?? '人') ? `<span class="tx-unit">${esc(e.unit ?? '人')}</span>` : ''}`;
    n.append(row);
    return { k, col, glass, fr, lipMat, baseMat, lip, base, parts, row, nameEl: row.children[0], numEl: row.children[1], unitEl: row.children[2], txt, num, dig, tail, Ln: tline(svg) };
  });
  // ── 底部：石墨托盘 + 一汪亮光（走到底的人）
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.86, 0.16, 96), new THREE.MeshPhysicalMaterial({ color: 0x1a2632, roughness: 0.36, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.2 }));
  tray.position.y = yPool - 0.1; g.add(tray);
  const trayLip = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.03, 12, 128), new THREE.MeshPhysicalMaterial({ color: 0x9fc4dc, roughness: 0.3, metalness: 0.2, clearcoat: 1 })); trayLip.rotation.x = Math.PI / 2; trayLip.position.y = yPool - 0.02; g.add(trayLip);
  const poolMat = new THREE.MeshPhysicalMaterial({ color: 0x14302c, roughness: 0.2, emissive: 0xb7e1d1, emissiveIntensity: 0.0, transparent: true, opacity: 0.95 });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.62, 96), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.y = yPool - 0.015; g.add(pool);
  const gt = glowTex();
  const poolGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); poolGlow.position.y = yPool + 0.1; poolGlow.renderOrder = 6; g.add(poolGlow);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.3 })); ground.rotation.x = -Math.PI / 2; ground.position.y = yPool - 0.19; ground.receiveShadow = true; g.add(ground);
  tray.castShadow = true;
  // ── 颗粒：一个周期 P 帧内均匀出生；每一轮的命运（走到第几层被甩出 / 走到底）由哈希决定
  const NP = clamp(Math.round(e.particles ?? 2200), 300, 4000), P = 120;
  const pass = vals.map((v, k) => k < N - 1 ? clamp(Math.pow(vals[k + 1] / v, 0.3), 0.4, 0.86) : 1);
  const pos = new Float32Array(NP * 3), cols = new Float32Array(NP * 3), alp = new Float32Array(NP), siz = new Float32Array(NP);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aCol', new THREE.BufferAttribute(cols, 3)); pg.setAttribute('aA', new THREE.BufferAttribute(alp, 1)); pg.setAttribute('aS', new THREE.BufferAttribute(siz, 1));
  const pmat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: (window.devicePixelRatio || 1) } },
    vertexShader: `attribute vec3 aCol; attribute float aA, aS; uniform float uPx; varying vec3 vC; varying float vA;
      void main(){ vC = aCol; vA = aA; gl_PointSize = aS * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0; if (d > 1.0) discard;
      float a = 0.55 * pow(1.0 - d, 2.2) + smoothstep(0.34, 0.12, d); gl_FragColor = vec4(vC, clamp(a * vA, 0.0, 1.0)); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  });
  const pts = new THREE.Points(pg, pmat); pts.renderOrder = 2; pts.frustumCulled = false; g.add(pts);
  const seed = e.seed ?? 11, pr = [];
  for (let i = 0; i < NP; i++) pr.push({ b: hash(i, seed, 1) * P, th: hash(i, seed, 2) * Math.PI * 2, rho: 0.12 + 0.78 * Math.sqrt(hash(i, seed, 3)), sz: 10 + 9 * Math.pow(hash(i, seed, 4), 2), om: (0.012 + 0.02 * hash(i, seed, 5)) * (hash(i, seed, 6) < 0.5 ? 1 : 1) });
  // ── 光
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.5); key.position.set(-4, 10, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 }); key.shadow.radius = 8; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.4); rim.position.set(6, 3, -6); scene.add(rim);
  // ── 相机：正交、略俯视，漏斗放画面左侧，右侧留给标注
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const el = 0.32; cam.position.set(0, Math.sin(el) * 14, Math.cos(el) * 14); cam.lookAt(0, 0, 0);
  const fit = []; for (const s of [-1, 1]) for (const z of [-1, 1]) { fit.push(new THREE.Vector3(s * R0, yEnter, z * R0 * 0.4), new THREE.Vector3(s * R0, yT[0], z * R0)); fit.push(new THREE.Vector3(s * 0.86, yPool - 0.2, z * 0.86)); }
  cam.updateMatrixWorld();
  const Rv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), Uv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of fit) { const q = p.clone().sub(cam.position), a = q.dot(Rv), b = q.dot(Uv); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const rect = [W * 0.09, H * 0.02, W * 0.54, H * 0.98], sc = Math.max((a1 - a0) / (rect[2] - rect[0]), (b1 - b0) / (rect[3] - rect[1]));
  const cx = (a0 + a1) / 2, cy = (b0 + b1) / 2, px = (rect[0] + rect[2]) / 2, py = (rect[1] + rect[3]) / 2;
  cam.left = cx - px * sc; cam.right = cx + (W - px) * sc; cam.top = cy + py * sc; cam.bottom = cy - (H - py) * sc; cam.updateProjectionMatrix();
  const lx = px + R0 / sc + W * 0.06;   // 标注列左沿
  const fs = clamp(H / 900, 0.6, 1.3);
  return { n, st: { noCenter: true, r, scene, cam, g, layers, N, LH, G, yT, yB, rT, rB, yEnter, yPool, pool, poolMat, poolGlow, pts, pg, pos, cols, alp, siz, pr, NP, P, pass, seed, lx, fs, V: new THREE.Vector3(), C: new THREE.Color() } };
}

// 漏斗内壁半径（颗粒用）：层内线性 rT→rB，层缝里 rB→下一层 rT
function innerR(st, y) {
  const { N, yT, yB, rT, rB } = st;
  if (y >= yT[0]) return rT[0];
  for (let k = 0; k < N; k++) {
    if (y >= yB[k]) return rB[k] + (rT[k] - rB[k]) * (y - yB[k]) / (yT[k] - yB[k]);
    if (k < N - 1 && y >= yT[k + 1]) return rT[k + 1] + (rB[k] - rT[k + 1]) * (y - yT[k + 1]) / (yB[k] - yT[k + 1]);
  }
  return rB[N - 1];
}

export function update(e, st, f, l) {
  const { r, scene, cam, layers, N, yT, yB, rT, rB, yEnter, yPool, pool, poolMat, poolGlow, pg, pos, cols, alp, siz, pr, NP, P, pass, seed, lx, fs, V, C } = st, W = e.w, H = e.h;
  const at = e.at ?? 10, sp = 0.076 * (e.speed ?? 1);   // 每帧下落的世界单位
  const focus = clamp(Math.round(e.focus ?? N - 1), 0, N - 1);
  // 颗粒前沿到达各层中部 / 走到底的相对帧
  const tMid = layers.map((_, k) => at + (yEnter - (yT[k] + yB[k]) / 2) / sp), tPool = at + (yEnter - yPool) / sp;
  const fAt = tPool + 6, fq = ease((l - fAt) / 14);
  // ── 层：自上而下依次落位（第一帧就有主体）
  let cur = -1; tMid.forEach((t, k) => { if (l >= t - 6) cur = k; });
  const hots = layers.map((Y, k) => { const reached = l >= tMid[k] - 6; const front = reached && k === cur ? 1 : 0; return clamp(front * (1 - fq) + (k === focus ? fq : 0)) * (reached || k === focus && fq > 0 ? 1 : 0); });
  layers.forEach((Y, k) => {
    const q = ease((l - k * 4) / 16), hot = hots[k], dim = fq * (k === focus ? 0 : 1);
    const dy = 0.6 * (1 - back((l - k * 4) / 18));
    for (const m of Y.parts) { m.position.y = (m === Y.lip ? yT[k] : m === Y.base ? yB[k] + 0.02 : 0) + dy; m.visible = q > 0.001; }
    Y.glass.opacity = (0.18 + 0.22 * hot - 0.06 * dim) * q;
    Y.glass.emissiveIntensity = 0.04 + 0.32 * hot;
    Y.fr.uniforms.uI.value = (0.42 + 0.95 * hot - 0.18 * dim) * q;
    Y.lipMat.emissiveIntensity = 0.03 + 0.5 * hot; Y.lipMat.color.copy(Y.col).lerp(C.setHex(0xe8f8f2), 0.45 * hot).multiplyScalar(0.8 - 0.35 * dim + 0.2 * hot); Y.lipMat.envMapIntensity = 1 - 0.6 * dim;
    Y.baseMat.emissiveIntensity = 0.25 * hot;
  });
  // ── 颗粒
  const rot = l * 0.004;
  for (let i = 0; i < NP; i++) {
    const p = pr[i], age0 = l - at - p.b;
    let vis = 0, x = 0, y = 0, z = 0, a = 0, cr = 0, cg = 0, cb = 0, s = p.sz;
    if (age0 >= 0) {
      const cyc = Math.floor(age0 / P), age = age0 - cyc * P;
      // 本轮命运：在第 m 层下沿被甩出（m < N-1），或走到底（m = N-1）
      let m = 0; while (m < N - 1 && hash(i * 7 + m, cyc, seed) < pass[m]) m++;
      const yEj = m < N - 1 ? (yB[m] + yT[m + 1]) / 2 : -1e9;
      let yy = yEnter - age * sp, th = p.th + p.om * age + rot;
      if (yy > yEj) {                 // 还在漏斗里往下流
        const ri = yy > yT[0] ? rT[0] * (0.55 + 0.37 * clamp((yEnter - yy) / (yEnter - yT[0]))) : innerR(st, yy) - 0.1;
        const rr = Math.max(0.04, ri * p.rho * (yy < yB[N - 1] ? clamp((yy - yPool) / (yB[N - 1] - yPool), 0.2, 1) : 1));
        x = Math.sin(th) * rr; z = Math.cos(th) * rr; y = yy;
        a = clamp((yEnter - yy) / 0.7) * 0.9;
        if (yy < yPool + 0.05) a *= clamp(1 - (yPool + 0.05 - yy) / 0.15);
        // 颜色：所在层的色阶；当前被讲的层里的颗粒更亮
        let k = 0; while (k < N - 1 && yy < yT[k + 1] + 0.1) k++;
        const hc = yy <= yT[0] + 0.05 ? hots[k] : 0;
        C.copy(layers[k].col).lerp(WH, 0.55 + 0.35 * hc);
        a *= 0.75 + 0.25 * hc; s *= 0.95 + 0.2 * hc;
        vis = yy > yPool - 0.2 ? 1 : 0;
      } else {                        // 从层缝里甩出去：沿径向往外、受重力往下、变暗消失
        const tE = (yEnter - yEj) / sp, dt = age - tE, ri = innerR(st, yEj) * p.rho, th2 = p.th + p.om * tE + rot;
        const out = ri + 0.065 * dt * (0.6 + 0.9 * hash(i, cyc, 91));
        x = Math.sin(th2) * out; z = Math.cos(th2) * out; y = yEj - 0.0016 * dt * dt - 0.01 * dt;
        a = 0.75 * clamp(1 - dt / 42); C.setHex(0x7896b8);
        s *= 0.85; vis = a > 0.01 ? 1 : 0;
      }
      C.convertLinearToSRGB(); cr = C.r; cg = C.g; cb = C.b;   // ShaderMaterial 不做输出色彩转换，直接写 sRGB
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    cols[i * 3] = cr; cols[i * 3 + 1] = cg; cols[i * 3 + 2] = cb; alp[i] = vis ? a : 0; siz[i] = s * fs;
  }
  for (const k of ['position', 'aCol', 'aA', 'aS']) pg.attributes[k].needsUpdate = true;
  // ── 底部一汪光：第一批颗粒落到底后亮起，被讲的是最后一层时更亮
  const pq = ease((l - tPool + 4) / 16), pf = focus === N - 1 ? 0.5 + 0.5 * fq : 0.55;
  poolMat.color.setHex(0x14302c).lerp(C.setHex(0xa9d8de), pq * (0.5 + 0.5 * pf)); poolMat.emissiveIntensity = 0.32 * pq * pf; poolGlow.material.opacity = 0.45 * pq * pf; poolGlow.scale.setScalar(1.3 + 0.4 * pq);
  cam.zoom = 1 + 0.03 * ease(l / 220); cam.updateProjectionMatrix();
  r.render(scene, cam);
  // ── 标注：右侧一列，每行对齐所在层的中部；前沿到这层时细线拉出、文字滑入、人数滚动
  const rowsY = layers.map((_, k) => toScreen(V.set(0, (yT[k] + yB[k]) / 2, 0), cam, W, H)[1]);
  layers.forEach((Y, k) => {
    const t0 = tMid[k] - 4, hot = hots[k], s0 = toScreen(V.set((rT[k] + rB[k]) / 2 + 0.12, (yT[k] + yB[k]) / 2, 0), cam, W, H), y = rowsY[k];
    setTline(Y.Ln, [s0[0], s0[1]], [lx - 22 * fs, y], (l - t0) / 9, hot, 1);
    const on = 0.15 + 0.85 * hot, fN = (40 + 16 * on) * fs, fV = (54 + 34 * on) * fs;
    Y.nameEl.style.fontSize = fN.toFixed(2) + 'px'; Y.nameEl.style.backgroundImage = gradAt(on);
    Y.numEl.style.fontSize = fV.toFixed(2) + 'px'; Y.numEl.style.backgroundImage = gradAt(on);
    if (Y.unitEl) { Y.unitEl.style.fontSize = (26 + 6 * on) * fs + 'px'; Y.unitEl.style.opacity = (0.6 + 0.4 * on).toFixed(3); }
    Y.nameEl.style.filter = `drop-shadow(0 3px 10px rgba(0,0,0,.6))` + (hot > 0.05 ? ` drop-shadow(0 0 20px rgba(169,216,222,${(0.4 * hot).toFixed(3)}))` : '');
    Y.numEl.style.filter = Y.nameEl.style.filter;
    const cq = clamp((l - t0 - 4) / 18), cv = 1 - Math.pow(1 - cq, 3);
    Y.numEl.textContent = Y.num == null || cq >= 1 ? Y.txt : fmtNum(Y.num * cv, Y.dig) + Y.tail;
    const tq = ease((l - t0 - 3) / 10);
    Object.assign(Y.row.style, { display: l >= t0 + 3 ? '' : 'none', left: lx.toFixed(2) + 'px', top: y.toFixed(2) + 'px',
      transform: `translate(${(-14 * (1 - tq)).toFixed(3)}px,-50%)`, opacity: (clamp((l - t0 - 3) / 7) * (0.62 + 0.38 * on)).toFixed(4) });
  });
}
