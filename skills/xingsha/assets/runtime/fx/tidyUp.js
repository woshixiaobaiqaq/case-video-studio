// tidyUp：由乱到序（讲“手工重复的杂事堆成一团，接上 AI / 自动化以后井井有条”）。
// 动作参考 动效模板库「Custom Agents」（杂务堆积 → 代理接手后排成有间距的队列，motion-c74e1725）与
//   「Zapier Motion Library」（失控的桌面 → 一个总开关把噪声收成整齐流程，motion-e0faf135）的节奏和构图；代码、配色、文案全部自写。
// 画面：
//   0) 轨道在乱堆后方；镜头先俯视乱堆，整理时推平看轨道。
//   1) 第一帧起，一堆石墨实体卡片（每张是一件杂事：缩略内容 + 宋体中文名）乱糟糟地压在地上，颜色灰暗、互相歪斜叠压，
//      还有几张陆续掉进来，整堆轻微晃动；镜头俯视。
//   2) 整理（sortAt）：一道薄荷细光沿地上的石墨轨道从左扫到右，光头经过哪里，那里的卡就被拎起来、在空中转正，
//      沿弧线落到轨道上自己的位置，落定时轻弹一下；同时镜头从俯视放平。
//   3) 排好后：卡片等距站成一排，颜色按队列从雾蓝过渡到薄荷，轨道整条亮着；被讲的那张（focus）抬起前移最亮、背后一层柔光，
//      其余暗一档，一根细线引出一行中文（note）。
// 逐帧状态只由帧号决定（不累加、不读时钟），种子随机，可正反 seek。
// 参数：x,y,w,h；items（每张卡上的杂事名，2–5 个字，6–12 张最好）；
//   可选：note（被讲那张引出的一行中文，写字幕里没有的新信息，如数量）、focus（被讲的是 items 里第几个，默认正中那张）、
//         sortAt（整理开始的整片帧号，默认 f0+66）、copies（每件事几张，默认 2，代表重复劳动；排好后前后叠在同一格）、seed（乱堆的随机种子）、yaw（排好后镜头偏角，默认 -0.12）。
// 搭素材：垫底（素材压暗虚化，元素居中）为主；也可整屏单独出现讲抽象概念。
import { THREE, RoundedBoxGeometry, clamp, ease, back, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

const CW = 1.3, CH = 1.72, CT = 0.07, GAP = 1.46;            // 卡宽、高、厚、队列间距（场景单位）
const RAIL_Y = 0.14, RZ = -3.0;                                 // 轨道顶面高度、轨道在乱堆后方的距离
const VFOV = 28;
const KINDS = ['rows', 'bars', 'grid', 'mail', 'img', 'check'];

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const RAMP = [0x96b5d8, 0xa9cdef, 0xa9d8de, 0xb7e1d1, 0xd4ead0].map(c => new THREE.Color(c));
const ramp = t => { t = clamp(t, 0, 0.999) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const MID = [0x7fa8dc, 0x93c4ee, 0x7fbcc4, 0x86c2b4, 0xc4e8bc].map(c => new THREE.Color(c));
const midRamp = t => { t = clamp(t, 0, 0.999) * 4; const i = Math.floor(t); return MID[i].clone().lerp(MID[i + 1], t - i); };
const DEEP0 = new THREE.Color(0x1c3a5c), DEEP1 = new THREE.Color(0x1b4a44);
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };

function canvasTex(w, hh, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; draw(cv.getContext('2d'), w, hh);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const glowTex = () => canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(190,232,226,.75)'); g.addColorStop(0.35, 'rgba(160,214,214,.26)'); g.addColorStop(1, 'rgba(150,181,216,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });

// 卡面贴图：透明底；一圈有明暗变化的细亮边（左上亮、右下几乎消失）；上半部是有含义的缩略内容，下半部一行宋体渐变中文
function faceTex(text, kind, seed) {
  const W = 390, H = Math.round(W * CH / CW), R = rng(seed);
  return canvasTex(W, H, (g) => {
    const rr = (x, y, w, hh, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + hh, rad); g.arcTo(x + w, y + hh, x, y + hh, rad); g.arcTo(x, y + hh, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    // 面上磨砂亮面：上亮下暗
    const sh = g.createLinearGradient(0, 0, 0, H); sh.addColorStop(0, 'rgba(190,220,240,.16)'); sh.addColorStop(0.45, 'rgba(180,220,215,.05)'); sh.addColorStop(1, 'rgba(180,220,215,0)');
    rr(3, 3, W - 6, H - 6, 30); g.fillStyle = sh; g.fill();
    // 亮边：沿对角线渐隐
    const eg = g.createLinearGradient(0, 0, W, H); eg.addColorStop(0, 'rgba(242,251,247,.95)'); eg.addColorStop(0.35, 'rgba(212,234,208,.42)'); eg.addColorStop(0.7, 'rgba(169,205,239,.10)'); eg.addColorStop(1, 'rgba(169,205,239,.02)');
    g.lineWidth = 3.5; g.strokeStyle = eg; rr(3, 3, W - 6, H - 6, 30); g.stroke();
    // 缩略内容区（一块下凹的暗窗）
    const bx = 34, by = 34, bw = W - 68, bh = H * 0.5;
    const wg = g.createLinearGradient(0, by, 0, by + bh); wg.addColorStop(0, 'rgba(6,14,22,.78)'); wg.addColorStop(1, 'rgba(6,16,18,.6)');
    rr(bx, by, bw, bh, 18); g.fillStyle = wg; g.fill();
    const wl = g.createLinearGradient(bx, by, bx + bw, by + bh); wl.addColorStop(0, 'rgba(169,205,239,.35)'); wl.addColorStop(1, 'rgba(183,225,209,.05)');
    g.lineWidth = 1.5; g.strokeStyle = wl; rr(bx, by, bw, bh, 18); g.stroke();
    const ink = (a) => { const lg = g.createLinearGradient(bx, 0, bx + bw, 0); lg.addColorStop(0, `rgba(169,205,239,${a})`); lg.addColorStop(1, `rgba(183,225,209,${a})`); return lg; };
    const px = bx + 26, py = by + 26, pw = bw - 52, ph = bh - 52;
    g.lineCap = 'round';
    if (kind === 'rows') {            // 对话：头像 + 三行字
      g.fillStyle = ink(0.75); g.beginPath(); g.arc(px + 22, py + 24, 20, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 4; i++) { const ww = (i === 0 ? 0.55 : 0.5 + R() * 0.45) * (pw - (i === 0 ? 62 : 0)); g.fillStyle = ink(i === 0 ? 0.8 : 0.42); rr(px + (i === 0 ? 62 : 0), py + (i === 0 ? 14 : 30 + i * 38), ww, 16, 8); g.fill(); }
    } else if (kind === 'bars') {     // 小柱状图
      const n = 5; for (let i = 0; i < n; i++) { const hh = ph * (0.25 + 0.7 * (i === n - 1 ? 1 : R() * 0.8)); g.fillStyle = ink(i === n - 1 ? 0.9 : 0.45); rr(px + i * pw / n + 6, py + ph - hh, pw / n - 14, hh, 6); g.fill(); }
      g.strokeStyle = ink(0.4); g.lineWidth = 2; g.beginPath(); g.moveTo(px, py + ph + 2); g.lineTo(px + pw, py + ph + 2); g.stroke();
    } else if (kind === 'grid') {     // 表格
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { g.fillStyle = ink(r === 0 ? 0.7 : 0.22 + 0.25 * R()); rr(px + c * pw / 3 + 3, py + r * ph / 4 + 4, pw / 3 - 8, ph / 4 - 10, 4); g.fill(); }
    } else if (kind === 'mail') {     // 信封
      const ex = px + pw * 0.12, ew = pw * 0.76, ey = py + ph * 0.12, eh = ph * 0.76;
      g.strokeStyle = ink(0.8); g.lineWidth = 4; rr(ex, ey, ew, eh, 10); g.stroke();
      g.beginPath(); g.moveTo(ex + 6, ey + 8); g.lineTo(ex + ew / 2, ey + eh * 0.55); g.lineTo(ex + ew - 6, ey + 8); g.stroke();
    } else if (kind === 'img') {      // 图片缩略：远山 + 圆点
      g.fillStyle = ink(0.75); g.beginPath(); g.arc(px + pw * 0.72, py + ph * 0.28, 18, 0, Math.PI * 2); g.fill();
      g.fillStyle = ink(0.5); g.beginPath(); g.moveTo(px, py + ph); g.lineTo(px + pw * 0.32, py + ph * 0.42); g.lineTo(px + pw * 0.55, py + ph * 0.72); g.lineTo(px + pw * 0.72, py + ph * 0.55); g.lineTo(px + pw, py + ph); g.closePath(); g.fill();
    } else {                          // 待办勾选
      for (let i = 0; i < 3; i++) { const yy = py + 12 + i * ph / 3; g.strokeStyle = ink(0.75); g.lineWidth = 3; rr(px, yy, 30, 30, 6); g.stroke();
        if (i < 2) { g.beginPath(); g.moveTo(px + 7, yy + 15); g.lineTo(px + 13, yy + 22); g.lineTo(px + 24, yy + 8); g.stroke(); }
        g.fillStyle = ink(i < 2 ? 0.3 : 0.6); rr(px + 48, yy + 8, (pw - 60) * (0.5 + 0.45 * R()), 14, 7); g.fill(); }
    }
    // 名称：宋体渐变，一行，宽度不超过卡面 82%
    let fs = 92; g.font = `400 ${fs}px ${TEXT.serif}`; let tw = g.measureText(text).width;
    if (tw > W * 0.82) { fs = fs * W * 0.82 / tw; g.font = `400 ${fs}px ${TEXT.serif}`; tw = g.measureText(text).width; }
    const ty = by + bh + (H - by - bh) * 0.52, tx = (W - tw) / 2;
    const tg = g.createLinearGradient(tx, 0, tx + tw, 0); tg.addColorStop(0, TEXT.grad[0]); tg.addColorStop(0.55, TEXT.grad[1]); tg.addColorStop(1, TEXT.grad[2]);
    g.fillStyle = tg; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    g.fillText(text, tx, ty);
  });
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 46% 44% at 50% 56%, rgba(150,200,215,.10), rgba(134,194,180,.035) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene, svg } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const items = (Array.isArray(e.items) && e.items.length ? e.items : ['回邮件', '对账', '改价格', '发货单', '退款', '客服回复', '上架商品', '催付款', '写周报', '开发票']).map(String).slice(0, 14);
  const N = items.length, R = rng(e.seed ?? 11), CP = Math.round(clamp(e.copies ?? 2, 1, 3)), M = N * CP;
  const focus = Math.round(clamp(e.focus ?? Math.floor((N - 1) / 2), 0, N - 1));

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.2); key.position.set(-6, 13, 9); key.castShadow = true;
  const sb = Math.max(9, N * GAP * 0.62); key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 1, far: 60 }); key.shadow.radius = 8; key.shadow.bias = -0.0008; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.6); rim.position.set(8, 4, -7); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.7); rim2.position.set(-8, 2, -4); scene.add(rim2);

  // ---------- 地面：投影 + 一片很淡的同色光池 ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.55 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.renderOrder = -3; scene.add(ground);
  const poolT = canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(120,170,205,.22)'); g.addColorStop(0.55, 'rgba(110,180,180,.07)'); g.addColorStop(1, 'rgba(110,180,180,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic({ map: poolT, opacity: 1 }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.003; pool.renderOrder = -4; scene.add(pool);

  // ---------- 轨道：石墨长条 + 顶面一条会被点亮的细光槽 ----------
  const railLen = (N - 1) * GAP + CW + 1.3;
  const railM = new THREE.MeshPhysicalMaterial({ color: 0x15222e, roughness: 0.4, metalness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.3, envMapIntensity: 0.55, transparent: true });
  const rail = new THREE.Mesh(new RoundedBoxGeometry(railLen, RAIL_Y, 0.9, 3, 0.05), railM); rail.position.set(0, RAIL_Y / 2, RZ); rail.castShadow = true; rail.receiveShadow = true; scene.add(rail);
  const lineG = new THREE.PlaneGeometry(1, 0.06, 32, 1); { const P = lineG.attributes.position, C = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const c = ramp(P.getX(i) + 0.5); C.set([c.r, c.g, c.b], i * 3); } lineG.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  const line = new THREE.Mesh(lineG, basic({ vertexColors: true, opacity: 0 })); line.rotation.x = -Math.PI / 2; line.position.set(0, RAIL_Y + 0.003, RZ + 0.3); scene.add(line);
  const spillT = canvasTex(256, 64, (c) => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(169,216,222,0)'); g.addColorStop(0.5, 'rgba(169,216,222,.5)'); g.addColorStop(1, 'rgba(169,216,222,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 64); });
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.6), basic({ map: spillT, opacity: 0, blending: THREE.AdditiveBlending })); spill.rotation.x = -Math.PI / 2; spill.position.set(0, 0.006, RZ + 0.55); scene.add(spill);
  const gT = glowTex();
  const head = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), basic({ map: gT, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false })); head.renderOrder = 20; scene.add(head);

  // ---------- 卡片 ----------
  // 乱堆：围绕中心的一团，越靠中心叠得越高；大多趴着但歪斜，几张斜靠竖起
  // 同一件杂事有 copies 张（重复劳动），乱堆里散在各处
  const raw = [];
  for (let k = 0; k < M; k++) {
    const i = k % N, cp = Math.floor(k / N);
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()), x = Math.cos(a) * rr * 3.9, z = Math.sin(a) * rr * 2.0 + 0.3;
    const lean = R() < 0.22;
    raw.push({ t: items[i], i, cp, x, z, lean, rx: -Math.PI / 2 + (lean ? 0.45 + R() * 0.35 : (R() - 0.5) * 0.55), ry: R() * Math.PI * 2, rz: (R() - 0.5) * 0.6, h0: (1 - rr) * 0.8, drop: 0 });
  }
  // 叠放高度：按顺序一张压一张
  raw.forEach((c, k) => { c.y = 0.05 + c.h0 + k * 0.045 + (c.lean ? CH * 0.24 : 0); });
  // 最后 4 张在开场陆续掉进来
  raw.slice(-4).forEach((c, k) => { c.drop = 2 + k * 8; });
  // 队列位置：按每件事第一张在乱堆里的 x 从左到右分配（飞行路径少交叉），被讲的那件换到正中
  const order = items.map((t, i) => i).sort((a, b) => raw[a].x - raw[b].x);
  const mid = Math.floor((N - 1) / 2), fpos = order.indexOf(focus); [order[fpos], order[mid]] = [order[mid], order[fpos]];
  const slotOf = new Array(N); order.forEach((ci, s) => { slotOf[ci] = s; });

  const bodyG = new RoundedBoxGeometry(CW, CH, CT, 4, 0.09), faceG = new THREE.PlaneGeometry(CW, CH);
  const texs = items.map((t, i) => faceTex(t, KINDS[i % KINDS.length], (e.seed ?? 11) * 31 + i));
  const cards = raw.map((c) => {
    const i = c.i, s = slotOf[i], g = new THREE.Group(); scene.add(g);
    const tq = s / Math.max(1, N - 1), isF = i === focus && c.cp === 0;
    const bodyM = new THREE.MeshPhysicalMaterial({ color: 0x1a2733, roughness: 0.56, metalness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.55, envMapIntensity: 0.22, emissive: 0x000000, transparent: true });
    const body = new THREE.Mesh(bodyG, bodyM); body.castShadow = true; body.receiveShadow = true; g.add(body);
    const faceM = basic({ map: texs[i], opacity: 0 });
    const face = new THREE.Mesh(faceG, faceM); face.position.z = CT / 2 + 0.004; g.add(face);
    let glow = null;
    if (isF) { glow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 3.2, CH * 2.6), basic({ map: gT, opacity: 0, blending: THREE.AdditiveBlending })); glow.position.z = -0.25; glow.renderOrder = -1; g.add(glow); }
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(c.rx, c.ry, c.rz, 'YXZ'));
    const p1 = new THREE.Vector3((s - (N - 1) / 2) * GAP, RAIL_Y + CH / 2 + 0.01 + c.cp * 0.09, RZ - c.cp * 0.22);
    return { g, bodyM, faceM, glow, isF, s, cp: c.cp, q0, p0: new THREE.Vector3(c.x, c.y, c.z), p1, drop: c.drop, ph: R() * 6.28, base: DEEP0.clone().lerp(DEEP1, tq), lit: midRamp(tq), tint: ramp(tq) };
  });

  // ---------- 标注：一根细线 + 一行中文 ----------
  const note = e.note ? String(e.note) : '';
  const lab = h('div', 'tx-name'); Object.assign(lab.style, { position: 'absolute', left: '0', top: '0', fontSize: '46px', opacity: '0', whiteSpace: 'nowrap' }); lab.textContent = note;
  if (note) n.append(lab);
  const pl = svgEl('polyline', { fill: 'none', stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const dot = svgEl('circle', { r: 4.5, fill: '#eafff6' }); svg.append(pl, dot);

  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 300);
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, cards, rail, railM, line, spill, head, pool, lab, pl, dot, note, N, railLen, focus: cards.findIndex(C => C.isF),
    q: new THREE.Quaternion(), v: new THREE.Vector3(), up: new THREE.Quaternion() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, cards, railM, line, spill, head, pool, lab, pl, dot, note, N, railLen, q, v } = st;
  const W = e.w, H = e.h, f0 = e.f0 ?? 0;
  const S = (e.sortAt ?? f0 + 66) - f0;            // 整理开始（相对帧）
  const STG = 2.6, FLY = 22, CPD = 5;                       // 相邻两张起飞间隔、单张飞行帧数
  const sweepEnd = S + 8 + (N - 1) * STG + 6;      // 光头扫完
  const allIn = S + 8 + (N - 1) * STG + FLY + (Math.max(...cards.map(C => C.cp))) * CPD;       // 全部落定
  const F0 = allIn + 6;                            // 被讲的那张开始抬起
  r.domElement.style.opacity = String(ease(l / 6));

  // ---------- 镜头：俯视乱堆 → 放平看队列 ----------
  const cm = smooth((l - S + 2) / 52);
  const tn = Math.tan(VFOV / 2 * Math.PI / 180), asp = W / H;
  const rowW = (N - 1) * GAP + CW;
  const D0 = 9.6 / (2 * tn * asp * 0.95) + 1.0, D1 = Math.max(railLen / (2 * tn * asp * 0.86), 5.2 / (2 * tn));
  const el = 0.8 + (0.27 - 0.8) * cm, yaw = (e.yaw ?? -0.12) * cm + 0.1 * (1 - cm) + 0.03 * (l / 210);
  const D = (D0 + (D1 - D0) * cm) * (1 - 0.035 * l / 210);
  const tx = 0, ty = 0.7 + (0.9 - 0.7) * cm, tz = 0.1 * (1 - cm) + (RZ - 0.2) * cm;
  cam.position.set(tx + Math.sin(yaw) * Math.cos(el) * D, ty + Math.sin(el) * D, tz + Math.cos(yaw) * Math.cos(el) * D);
  cam.lookAt(tx, ty, tz); cam.updateMatrixWorld();

  // ---------- 轨道 + 光头扫过 ----------
  const rA = ease((l - S + 2) / 12);
  railM.opacity = rA; st.rail.visible = rA > 0.001;
  const sw = clamp((l - S) / (sweepEnd - S)), x0 = -railLen / 2 + 0.1, hx = x0 + (railLen - 0.2) * sw;
  line.visible = sw > 0; line.scale.x = Math.max(0.001, hx - x0); line.position.x = (x0 + hx) / 2; line.material.opacity = 0.95;
  spill.visible = sw > 0; spill.scale.x = Math.max(0.001, hx - x0); spill.position.x = (x0 + hx) / 2; spill.material.opacity = 0.35 + 0.12 * Math.exp(-Math.pow((l - allIn) / 10, 2));
  const hOn = sw > 0 && sw < 1 ? 1 : clamp(1 - (l - sweepEnd) / 8);
  head.visible = sw > 0 && hOn > 0; head.position.set(hx, RAIL_Y + 0.06, RZ + 0.2); head.quaternion.copy(cam.quaternion); head.material.opacity = hOn * 0.95; head.scale.setScalar(1 + 0.2 * Math.sin(l / 3));
  pool.scale.set(8 + (railLen + 2 - 8) * cm, 1, 5.4 - 1.4 * cm); pool.position.z = 0.4 * (1 - cm) + (RZ + 0.6) * cm;

  // ---------- 卡片 ----------
  const fq = ease((l - F0) / 18), dimO = 1 - 0.38 * fq;
  const qUp = st.up.identity();
  cards.forEach((C, i) => {
    const t0 = S + 8 + C.s * STG + C.cp * CPD, p = clamp((l - t0) / FLY);
    // 乱堆阶段：开场陆续掉进来 + 轻微晃动（越接近整理晃得越明显）
    const dA = clamp((l - C.drop) / 10), dq = 1 - Math.pow(1 - dA, 2);
    const dropY = C.drop ? (1 - dq) * 2.2 : 0;
    const bounce = C.drop ? 0.12 * Math.exp(-7 * Math.max(0, (l - C.drop - 10) / 30)) * Math.abs(Math.sin(Math.max(0, l - C.drop - 10) / 3)) * (dA >= 1 ? 1 : 0) : 0;
    const jit = (0.012 + 0.02 * clamp((l - S + 30) / 30)) * (1 - p);
    C.g.visible = !C.drop || l >= C.drop;
    if (p <= 0) {
      C.g.position.set(C.p0.x, C.p0.y + dropY + bounce, C.p0.z);
      q.setFromAxisAngle(v.set(0.3, 1, 0.2).normalize(), jit * Math.sin(l / 4 + C.ph)); C.g.quaternion.copy(C.q0).multiply(q);
      C.g.scale.setScalar(1);
    } else {
      // 飞行：二次贝塞尔（中间点抬高），转正；落定后轻弹一下
      const u = smooth(p), a = 1 - u;
      const mx = (C.p0.x + C.p1.x) / 2, my = Math.max(C.p0.y, C.p1.y) + 2.0, mz = (C.p0.z + C.p1.z) / 2 + 1.0;
      let x = a * a * C.p0.x + 2 * a * u * mx + u * u * C.p1.x, y = a * a * C.p0.y + 2 * a * u * my + u * u * C.p1.y, z = a * a * C.p0.z + 2 * a * u * mz + u * u * C.p1.z;
      const ld = (l - t0 - FLY) / 30;
      if (ld > 0) y += 0.09 * Math.exp(-6 * ld) * Math.sin(ld * 22);
      C.g.position.set(x, y, z);
      C.g.quaternion.copy(C.q0).slerp(qUp, ease(p * 1.15));
      C.g.scale.setScalar(1 + 0.06 * Math.sin(Math.PI * p));
    }
    // 被讲的那张：抬起前移、放大
    if (C.isF && fq > 0) { C.g.position.y += 0.62 * fq; C.g.position.z += 0.9 * fq; C.g.scale.setScalar(1 + 0.22 * fq); }
    // 颜色：乱堆灰暗 → 排好后按队列取色；被讲的最亮，其余暗一档
    const lit = ease((l - t0 - FLY * 0.5) / 14);
    const k = (C.isF ? 1 : dimO) * (C.cp ? 0.62 : 1);
    C.bodyM.color.copy(new THREE.Color(0x161f29)).lerp(C.base.clone().lerp(C.lit, 0.1 + 0.42 * (C.isF ? fq : 0)), lit).multiplyScalar(0.75 + 0.25 * k);
    C.bodyM.emissive.copy(C.lit).multiplyScalar((0.02 * lit + (C.isF ? 0.14 * fq : 0)));
    const fb = (0.4 + 0.42 * lit) * (C.isF ? 1 + 0.25 * fq : k);
    C.faceM.color.setRGB(1, 1, 1).lerp(C.tint, 0.45 * lit).multiplyScalar(Math.min(1.08, fb));
    C.faceM.opacity = C.drop ? clamp((l - C.drop) / 4) : clamp(l / 5);
    C.bodyM.opacity = Math.max(C.faceM.opacity, 0);
    if (C.glow) C.glow.material.opacity = 0.75 * fq;
  });

  // ---------- 标注 ----------
  const F = cards[st.focus];
  if (note && fq > 0) {
    F.g.updateMatrixWorld(true);
    v.set(CW / 2 - 0.08, CH / 2 - 0.12, CT / 2).applyMatrix4(F.g.matrixWorld);
    const [ax, ay] = toScreen(v, cam, W, H);
    const bx = ax + 70, by = ay - 70, cx = bx + 70;
    const dr = clamp((l - F0 - 10) / 14), seg1 = Math.hypot(bx - ax, by - ay), seg2 = cx - bx, L = seg1 + seg2, d = dr * L;
    const pts = [[ax, ay]]; if (d <= seg1) pts.push([ax + (bx - ax) * d / seg1, ay + (by - ay) * d / seg1]); else pts.push([bx, by], [bx + (d - seg1), by]);
    pl.setAttribute('points', pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')); pl.setAttribute('opacity', String(dr > 0 ? 0.9 : 0));
    dot.setAttribute('cx', ax.toFixed(1)); dot.setAttribute('cy', ay.toFixed(1)); dot.setAttribute('opacity', String(dr > 0 ? 1 : 0));
    const ta = ease((l - F0 - 18) / 12);
    lab.style.opacity = String(ta); lab.style.transform = `translate(${(cx + 14 + 10 * (1 - ta)).toFixed(1)}px, ${(by - 30).toFixed(1)}px)`;
  } else { pl.setAttribute('opacity', '0'); dot.setAttribute('opacity', '0'); lab.style.opacity = '0'; }

  r.render(scene, cam);
}
