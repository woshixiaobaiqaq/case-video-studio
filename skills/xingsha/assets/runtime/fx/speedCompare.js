// speedCompare：新旧速度对比（讲“用了 AI 之后快了几倍”、旧流程和新流程耗时对比）。
// 动作参考 动效模板库 motion-89e97c54（Cloud agents start 3x faster：同一起点同时开跑，新流程先完成、旧流程仍可见），代码自写。
// 画面：两条石墨实体轨道前后平放（屏幕上一上一下），同一起点、同样长度（= 同一份工作量），终点一侧离镜头更近。
//   轨道 = 石墨底座 + 两条带细亮边（沿长度明暗渐变）的护沿 + 黑玻璃槽底；槽里是一根实体玻璃填充条，头上一颗发光滑块。
//   第 at 帧两条同时出发：旧方式慢慢爬（暗一档的雾蓝），新方式加速冲满（亮色阶 + 彗尾），撞上终点门时终点亮一下；
//   随后倍数大字从终点门飞出、从 1 滚到 ratio，成为画面主角（最亮），两条轨道整体压暗一档；旧方式还在继续爬。
// 文字：每条轨道左端上方一行名称（.tx-name，旧方式 dim）；右端上方一行耗时（旧方式开场就在、暗；新方式冲满时出现、亮）；
//   倍数 = 前缀（默认“快”）+ .tx-num 大数 + 单位（默认“倍”）。
// 参数：x, y, w, h；old { label, time }（旧方式名称、耗时）；new { label, time }（新方式名称、耗时）；ratio（倍数，结尾帧精确等于它）；
//       可选 prefix（默认 "快"，写 "" 不要）、unit（默认 "倍"）、at（出发的相对帧，默认 14）、sprint（新方式冲满要的帧数，默认 24）。
// 帧号：全部相对 f0。冲满约在 at+sprint，倍数在之后 30 帧内落定；元素时长建议 150–240 帧。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, stage, toScreen, TEXT } from '../three3d.js';

const D = document;
if (!D.getElementById('fx-speedCompare-css')) D.head.append(Object.assign(h('style', '', `
.spc .lab{position:absolute;line-height:1.1}
.spc .num{position:absolute;display:flex;align-items:baseline;white-space:nowrap;transform-origin:0 60%}
.spc .num .tx-num{font-variant-numeric:tabular-nums;line-height:1}
.spc .halo{position:absolute;pointer-events:none;border-radius:50%;background:radial-gradient(closest-side,rgba(169,216,222,.16),rgba(150,181,216,.06) 55%,transparent)}
`), { id: 'fx-speedCompare-css' }));

const RAMP = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));   // 规范色阶中等明度版（防 ACES 冲白）
const rampCol = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const DEEP = new THREE.Color(0x1c3a5c);
const backE = p => { p = clamp(p); const c = 1.7; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
function glowTex() {
  const cv = D.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(226,250,242,1)'); gr.addColorStop(0.25, 'rgba(160,218,222,.45)'); gr.addColorStop(1, 'rgba(150,214,220,0)'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
// 横向渐变贴图：stops = [[位置, 透明度], …]，用来做亮边（沿长度明暗变化）和彗尾
function lineTex(stops) {
  const cv = D.createElement('canvas'); cv.width = 256; cv.height = 8; const c = cv.getContext('2d'), gr = c.createLinearGradient(0, 0, 256, 0);
  for (const [p, a] of stops) gr.addColorStop(p, `rgba(255,255,255,${a})`); c.fillStyle = gr; c.fillRect(0, 0, 256, 8);
  return new THREE.CanvasTexture(cv);
}
const spr = (tex, op = 0) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, depthTest: false })); s.renderOrder = 6; return s; };
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function setTag(c, on, fsOff, fsOn) {   // on=1：.tx-name 渐变；on=0：连续退到 .tx-name.dim 的暗字
  const [a, m, b] = TXG.map(g => mixc(TXD, g, on).join(','));
  c.style.fontSize = (fsOff + (fsOn - fsOff) * on).toFixed(2) + 'px';
  c.style.backgroundImage = `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`;
  return 0.62 + 0.38 * on;
}
function fmt(v, digits) { return v.toFixed(digits); }

// ── 尺寸（世界单位）
const L = 8.4, TW = 1.6, BH = 0.26, LIP = 0.18, LIPH = 0.13, GW = TW - LIP * 2 - 0.04, FH = 0.15, FW = GW - 0.16, ZO = -1.4, ZN = 1.4;

function makeTrack(scene, z, bright, gTex, edgeTex) {
  const g = new THREE.Group(); g.position.z = z; scene.add(g);
  const graphite = new THREE.MeshPhysicalMaterial({ color: 0x121a22, roughness: 0.42, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.35 });
  const lipM = new THREE.MeshPhysicalMaterial({ color: 0x1a2631, roughness: 0.3, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.2 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(L + 0.7, BH, TW, 3, 0.07), graphite); base.position.set(0.05, BH / 2, 0); base.castShadow = base.receiveShadow = true; g.add(base);
  for (const s of [-1, 1]) { const lp = new THREE.Mesh(new RoundedBoxGeometry(L + 0.6, LIPH, LIP, 3, 0.035), lipM); lp.position.set(0.05, BH + LIPH / 2 - 0.01, s * (TW / 2 - LIP / 2 - 0.02)); lp.castShadow = true; lp.receiveShadow = true; g.add(lp); }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.5, GW), new THREE.MeshPhysicalMaterial({ color: 0x0b131b, roughness: 0.3, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0.05, BH + 0.002, 0); floor.receiveShadow = true; g.add(floor);
  // 护沿上沿的细亮边：一条很窄的加色带，沿长度从左端暗到右端亮、两端渐隐（不是匀色白框）
  const edges = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.5, 0.022), new THREE.MeshBasicMaterial({ map: edgeTex, color: 0xd4ead0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(0.05, BH + LIPH - 0.005, s * (TW / 2 - 0.035)); g.add(m); return m; });
  // 起点线（很暗）和终点门（石墨立板 + 内侧一条冲满时点亮的光条）
  const startLn = new THREE.Mesh(new THREE.PlaneGeometry(0.03, GW), new THREE.MeshBasicMaterial({ color: 0x96b5d8, transparent: true, opacity: 0.35, depthWrite: false }));
  startLn.rotation.x = -Math.PI / 2; startLn.position.set(-L / 2, BH + 0.004, 0); g.add(startLn);
  const gate = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.46, TW - 0.02, 3, 0.04), lipM); gate.position.set(L / 2 + 0.16, BH + 0.21, 0); gate.castShadow = true; g.add(gate);
  const gateLM = new THREE.MeshBasicMaterial({ color: 0xd4ead0, transparent: true, opacity: 0.15, toneMapped: false });
  const gateL = new THREE.Mesh(new THREE.PlaneGeometry(GW, 0.3), gateLM); gateL.rotation.y = -Math.PI / 2; gateL.position.set(L / 2 + 0.085, BH + 0.2, 0); g.add(gateL);
  // 填充条：实体玻璃条，颜色沿全长在色阶上走；按长度缓存几何
  const fillM = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.25, emissive: bright ? 0x3f8a96 : 0x1c3a5c, emissiveIntensity: bright ? 0.1 : 0.06 });
  const cache = new Map();
  const geoFor = len => { const k = Math.max(0.02, Math.round(len * 100) / 100); if (!cache.has(k)) {
    const geo = new RoundedBoxGeometry(k, FH, FW, 2, Math.min(0.05, k / 2.2)); geo.translate(k / 2, 0, 0);
    const P = geo.attributes.position, C = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const t = (P.getX(i)) / L, top = (P.getY(i) + FH / 2) / FH; let c = rampCol(t); if (!bright) c = DEEP.clone().lerp(c, 0.26); c.multiplyScalar((bright ? 0.5 : 0.72) * (0.7 + 0.3 * top)); C.set([c.r, c.g, c.b], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); cache.set(k, geo); } return cache.get(k); };
  // 填充条里的一条光芯：沿长度左暗右亮，跟着填充长度伸缩（新方式亮、旧方式很淡）
  const core = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.07), new THREE.MeshBasicMaterial({ map: lineTex([[0, 0], [0.5, 0.35], [0.9, 0.9], [1, 1]]), color: bright ? 0xdff6ee : 0x96b5d8, transparent: true, opacity: bright ? 0.75 : 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.rotation.x = -Math.PI / 2; core.position.y = BH + FH + 0.012; core.renderOrder = 4; g.add(core);
  const fill = new THREE.Mesh(geoFor(0.02), fillM); fill.position.set(-L / 2, BH + FH / 2 + 0.01, 0); fill.castShadow = true; g.add(fill);
  // 滑块：圆角实体块，自发光
  const headM = new THREE.MeshPhysicalMaterial({ color: bright ? 0xe6f7f1 : 0x8fb0cf, roughness: 0.22, clearcoat: 1, emissive: bright ? 0xb7e1d1 : 0x5f86b0, emissiveIntensity: bright ? 0.7 : 0.35 });
  const head = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.2, FW + 0.06, 3, 0.08), headM); head.position.y = BH + 0.11; head.castShadow = true; g.add(head);
  const headGlow = spr(gTex); g.add(headGlow);
  const gateGlow = spr(gTex); gateGlow.position.set(L / 2 + 0.05, BH + 0.25, 0); g.add(gateGlow);
  return { g, fill, fillM, geoFor, core, head, headM, headGlow, gateGlow, gateLM, edges };
}

export function build(e) {
  const n = h('div', 'el x3 spc'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const W = e.w, H = e.h;
  const halo = h('div', 'halo'); n.append(halo);
  const { r, scene } = stage(n, W, H);
  r.domElement.style.filter = 'drop-shadow(0 0 24px rgba(169,216,222,.22))';
  const gTex = glowTex(), edgeTex = lineTex([[0, 0], [0.12, 0.18], [0.6, 0.45], [0.93, 1], [1, 0]]);
  const tO = makeTrack(scene, ZO, false, gTex, edgeTex), tN = makeTrack(scene, ZN, true, gTex, edgeTex);
  // 彗尾：新方式冲刺时，滑块后面一条加色光带 + 几颗渐弱的光点
  const trailTex = lineTex([[0, 0], [0.55, 0.25], [0.9, 0.85], [1, 1]]);
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, FW * 0.9), new THREE.MeshBasicMaterial({ map: trailTex, color: 0xe2faf2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  streak.rotation.x = -Math.PI / 2; streak.renderOrder = 5; tN.g.add(streak);
  const dots = []; for (let k = 0; k < 7; k++) { const s = spr(gTex); tN.g.add(s); dots.push(s); }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.3 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // 光：暖白主光（柔和落地阴影）+ 冷轮廓光 + 弱环境光 + 新方式滑块上的薄荷点光（照亮护沿）
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.28));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.4); key.position.set(-4, 11, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); key.shadow.radius = 8; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.3); rim.position.set(7, 3, -7); scene.add(rim);
  const pl = new THREE.PointLight(0xb7e1d1, 0, 3.2, 1.6); tN.g.add(pl);
  // 相机：透视，从右前上方看，终点一侧离镜头更近；用 view offset 把两条轨道放进左侧 rect
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 100); cam.position.set(3.6, 12.5, 9.6); cam.lookAt(0.4, 0, 0.2); cam.updateMatrixWorld();
  const fitPts = []; for (const z of [ZO - TW / 2, ZN + TW / 2]) for (const x of [-L / 2 - 0.3, L / 2 + 0.3]) for (const y of [0, BH + 0.46]) fitPts.push(new THREE.Vector3(x, y, z));
  const rect = [W * 0.13, H * 0.08, W * 0.64, H * 0.94];
  { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of fitPts) { const q = p.clone().project(cam); a0 = Math.min(a0, q.x); a1 = Math.max(a1, q.x); b0 = Math.min(b0, q.y); b1 = Math.max(b1, q.y); }
    const bw = (a1 - a0) / 2 * W, bh = (b1 - b0) / 2 * H, s = Math.min((rect[2] - rect[0]) / bw, (rect[3] - rect[1]) / bh);
    const cx = ((a0 + a1) / 2 + 1) / 2 * W * s, cy = (1 - (b0 + b1) / 2) / 2 * H * s;
    cam.setViewOffset(W * s, H * s, cx - (rect[0] + rect[2]) / 2, cy - (rect[1] + rect[3]) / 2, W, H); cam.updateProjectionMatrix(); }
  // 文字
  const O = e.old || {}, Nw = e.new || {};
  const mk = t => { const c = h('div', 'lab tx-name', esc(t ?? '')); n.append(c); return c; };
  const labO = mk(O.label), labN = mk(Nw.label), timO = mk(O.time), timN = mk(Nw.time);
  const ratio = Number(e.ratio) || 0, rs = String(e.ratio), digits = rs.includes('.') ? rs.split('.')[1].length : 0, finalTxt = fmt(ratio, digits);
  const pre = e.prefix ?? '快', unit = e.unit ?? '倍';
  // 倍数大字：放在两扇终点门右侧，字号按剩余宽度收
  const V = new THREE.Vector3(), gO = toScreen(V.set(L / 2 + 0.16, BH + 0.46, ZO), cam, W, H), gN = toScreen(V.set(L / 2 + 0.16, BH + 0.46, ZN), cam, W, H);
  const nx = Math.max(gO[0], gN[0]) + W * 0.04, ny = (gO[1] + gN[1]) / 2 + H * 0.02, room = W * 0.97 - nx;
  let fs = Math.round(clamp(H * 0.46, 80, 400)); const us0 = 0.2;
  const em = f => [...finalTxt].reduce((s, ch) => s + (/\d/.test(ch) ? 0.56 : 0.28), 0) * f + [...pre + unit].length * 1.12 * f * us0 + 0.4 * f * us0;
  if (em(fs) > room) fs = Math.max(60, Math.floor(fs * room / em(fs)));
  const us = Math.round(fs * us0);
  const num = h('div', 'num', `${pre ? `<span class="tx-unit" style="font-size:${us}px;margin-right:${(-fs * 0.02).toFixed(1)}px">${esc(pre)}</span>` : ''}<span class="tx-num" style="font-size:${fs}px">${esc(finalTxt)}</span>${unit ? `<span class="tx-unit" style="font-size:${us}px;margin-left:${(-fs * 0.05).toFixed(1)}px">${esc(unit)}</span>` : ''}`);
  n.append(num);
  Object.assign(halo.style, { left: (nx - fs * 0.9) + 'px', top: (ny - fs * 1.2) + 'px', width: (fs * 2.6) + 'px', height: (fs * 2.4) + 'px' });
  return { n, st: { noCenter: true, r, scene, cam, tO, tN, streak, dots, pl, labO, labN, timO, timN, num, numV: num.querySelector('.tx-num'), halo, ratio, digits, finalTxt, fs, nx, ny, gN, V } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, tO, tN, streak, dots, pl, labO, labN, timO, timN, num, numV, halo, ratio, digits, finalTxt, fs, nx, ny, gN, V } = st, W = e.w, H = e.h;
  const a0 = e.at ?? 14, sd = e.sprint ?? 24, T = a0 + sd;
  r.domElement.style.opacity = String(ease(l / 8));
  // 进度：新方式先慢后猛冲到底（加速、硬停）；旧方式匀速爬，冲满那一刻正好在 1/ratio，之后继续慢爬
  const pN = q => { q = clamp(q); return 0.08 * q + 0.92 * q * q * q; };
  const qN = (l - a0) / sd, vN = pN(qN), spd = clamp((pN(qN) - pN(qN - 1 / sd)) * L);   // 每帧走多少世界单位
  const r0 = 1 / Math.max(1.2, ratio) / sd, vO = clamp(l < a0 ? 0 : l <= T ? r0 * (l - a0) : r0 * sd + r0 * 0.12 * (l - T), 0, 0.6);
  const hit = l >= T ? Math.exp(-(l - T) / 7) : 0;   // 撞上终点门的闪光
  const c0 = T + 3, mq = clamp((l - c0) / 14), dimK = ease((l - c0) / 14);   // 倍数出现、轨道退一档
  const setT = (t, v, k) => {
    const len = v * L; t.fill.geometry = t.geoFor(len); t.fill.visible = len > 0.03;
    const cl = Math.max(0.01, len - 0.2); t.core.scale.x = cl; t.core.position.x = -L / 2 + 0.06 + cl / 2; t.core.visible = len > 0.3;
    const hx = -L / 2 + Math.max(0.12, len); t.head.position.x = hx; t.headGlow.position.set(hx, BH + 0.16, 0);
    return hx;
  };
  setT(tO, vO);
  const hxN = setT(tN, vN);
  // 旧方式：滑块缓慢呼吸，始终暗一档
  tO.headM.emissiveIntensity = 0.3 + 0.08 * Math.sin(l * 0.18); tO.headGlow.material.opacity = 0.22 + 0.06 * Math.sin(l * 0.18); tO.headGlow.scale.setScalar(0.9);
  tO.fillM.emissiveIntensity = 0.1 - 0.04 * dimK;
  // 新方式：冲刺时彗尾 + 点光；撞门时滑块压扁一下、终点门光条亮起
  const sprint = l >= a0 && l < T;
  streak.visible = sprint && spd > 0.02; const sl = clamp(spd * 5, 0.2, 5.5);
  streak.scale.x = sl; streak.position.set(hxN - sl / 2 - 0.06, BH + FH + 0.03, 0); streak.material.opacity = clamp(spd * 2.2) * 0.9;
  dots.forEach((s, i) => { const x = hxN - (i + 0.5) * spd * 0.9; s.visible = sprint && spd > 0.05 && x > -L / 2; s.position.set(x, BH + 0.16, (i % 2 ? 1 : -1) * 0.12 * (i / 7)); s.scale.setScalar(0.9 * (1 - i / 8)); s.material.opacity = (1 - i / 7) * clamp(spd * 2); });
  tN.head.scale.set(1 - 0.35 * hit, 1 + 0.15 * hit, 1);
  tN.headM.emissiveIntensity = 0.6 + 1.0 * hit + 0.25 * clamp(spd * 2) - 0.25 * dimK;
  tN.headGlow.material.opacity = (l >= a0 ? 0.45 + 0.25 * clamp(spd * 2) + 0.4 * hit : 0.4) * (1 - 0.35 * dimK); tN.headGlow.scale.setScalar(1.1 + 1.6 * hit);
  tN.fillM.emissiveIntensity = 0.18 + 0.5 * hit + 0.12 * (l >= T ? 1 : 0) - 0.1 * dimK;
  pl.position.set(hxN, BH + 0.4, 0); pl.intensity = l >= a0 ? (1.2 + 1.8 * clamp(spd * 2) + 3 * hit) * (1 - 0.5 * dimK) : 0.6;
  tN.gateLM.opacity = 0.15 + (l >= T ? 0.55 : 0) + 0.3 * hit - 0.2 * dimK; tN.gateGlow.material.opacity = 1.1 * hit + (l >= T ? 0.25 * (1 - dimK) : 0); tN.gateGlow.scale.setScalar(1.5 + 3.5 * (1 - hit));
  tO.gateGlow.material.opacity = 0;
  tN.edges.forEach(m => { m.material.opacity = 0.45 + 0.5 * hit + 0.15 * (l >= T ? 1 : 0) - 0.15 * dimK; });
  tO.edges.forEach(m => { m.material.opacity = 0.3 - 0.08 * dimK; });
  // 镜头：极慢推近；撞门那一下轻推
  cam.zoom = 1 + 0.03 * ease(l / 220) + 0.012 * (1 - Math.exp(-Math.max(0, l - T) / 10)) * (l >= T ? 1 : 0); cam.updateProjectionMatrix();
  r.domElement.style.filter = `drop-shadow(0 0 24px rgba(169,216,222,.22)) brightness(${(1 - 0.3 * dimK).toFixed(4)})`;
  r.render(scene, cam);
  // 文字：名称在轨道左端上方；耗时在终点门上方
  const fsOn = clamp(H * 0.06, 30, 58), fsOff = fsOn * 0.82;
  const place = (c, p, on, op, dx = 0) => { const k = setTag(c, on, fsOff, fsOn); Object.assign(c.style, { left: (p[0] + dx).toFixed(2) + 'px', top: p[1].toFixed(2) + 'px', opacity: (op * k).toFixed(4) }); };
  const lp = z => toScreen(V.set(-L / 2 - 0.4, BH / 2, z), cam, W, H), tp = z => toScreen(V.set(L / 2 + 0.2, BH + 0.46, z - TW / 2), cam, W, H);
  const intro = clamp((l - 2) / 8), done = clamp((l - T) / 6);
  const onN = (0.55 + 0.45 * done) * (1 - 0.25 * dimK);
  const pLO = lp(ZO), pLN = lp(ZN), pTO = tp(ZO), pTN = tp(ZN);
  place(labO, pLO, 0, intro); labO.style.transform = 'translate(-100%,-50%) translateX(-18px)';
  place(labN, pLN, onN, intro); labN.style.transform = 'translate(-100%,-50%) translateX(-18px)';
  place(timO, pTO, 0, intro); timO.style.transform = 'translate(-100%,-118%)';
  place(timN, pTN, onN, done); timN.style.transform = `translate(-100%,-118%) translateY(${(10 * (1 - ease((l - T) / 8))).toFixed(3)}px)`;
  timN.style.display = l >= T ? '' : 'none';
  // 倍数大字：从新方式终点门飞出到右侧、放大落定，同时从 1 滚到 ratio
  const fq = backE(mq), cq = clamp((l - c0) / 20), cv = 1 + (ratio - 1) * (1 - Math.pow(1 - cq, 3));
  numV.textContent = cq >= 1 ? finalTxt : fmt(cv, digits);
  const sx = gN[0] - nx, sy = gN[1] - ny, sc = 0.25 + 0.75 * fq;
  const glow = 0.22 + 0.4 * Math.exp(-Math.max(0, l - c0 - 20) / 8) * (l >= c0 + 20 ? 1 : 0);
  Object.assign(num.style, { display: l >= c0 ? '' : 'none', left: nx.toFixed(2) + 'px', top: ny.toFixed(2) + 'px',
    transform: `translate(${(sx * (1 - ease(mq))).toFixed(3)}px,${(sy * (1 - ease(mq))).toFixed(3)}px) translateY(-60%) scale(${sc.toFixed(4)})`, opacity: clamp((l - c0) / 5).toFixed(4),
    filter: `drop-shadow(0 0 ${(20 + 26 * glow).toFixed(2)}px rgba(169,216,222,${glow.toFixed(3)}))` });
  halo.style.opacity = (ease((l - c0) / 16)).toFixed(4);
}
