// dataPoster：多项成绩拼版（讲季度成绩单、几项核心数据一起汇总）。
// 动作参考 动效模板库 模板 motion-f4b325fd（季度业绩数据海报：巨字 + 色块拼版，逐项给数）；代码、配色、文案全部自写。
// 和库里已有效果的区别：bars3d / treemap3d 比大小、讲份额，drop3d 是清单卡片叠成一摞，readout 是单个读数；
//   这里是 3–5 块实体板像海报一样拼成一版，每块只有“巨字数字 + 一行中文”，重点是“几项成绩一起看”。
// 画面：一版拼好的实体板斜浮在空中，身后一层看不见的墙只接柔和落影。
//   板 = 石墨实体（圆角、有厚度、清漆反光），正面一层磨砂面：左上受光、亮边从左上亮到右下渐隐（不是一圈匀色白框）；
//   主角板（focus）最大、在左侧整列，面是雾蓝→薄荷的磨砂玻璃色、背后一团同色柔光，数字最亮；其余板石墨暗一档、字退到灰蓝。
//   1) 主角板先从镜头前方落到位（第 0 帧起就在画面里），数字从 0 滚到最终值，可选的小走势线同步画出；
//   2) 其余板按顺序一块块落位（从外侧斜飞入、略过冲再回位），落位时一道扫光，数字快速滚到位；
//   3) 全部到位后整版缓慢转一点、推近一点；结尾主角板再走一道扫光，柔光轻轻亮一下。
// 参数：x, y, w, h；items [{ label, value, unit?, prefix?, trend?: [数…], img? }]（3–5 项；value 写成字符串可保留小数位，
//       ≥1000 的整数自动加千分位；trend 只在主角板上画；img 为 images 键，铺在该板底下压暗当底图）；
//       focus（主角是第几项，默认 0）；可选 at（其余板开始落位的相对帧，默认 26）、step（相邻两块间隔，默认 12）、yaw（整版朝向，默认 -0.2）。
// 帧号：全部相对 f0。建议元素时长 180–240 帧。
// 搭素材：垫底（素材压暗虚化，元素居中）为主；元素框收在一半时可分屏。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, stage, TEXT } from '../three3d.js';

const D = document, VFOV = 26, DEPTH = 0.3, RAD = 0.16, GAP = 0.2, PW = 12;
const IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'dataPoster') for (const it of (e.items || [])) if (it.img && !IMG[it.img]) IMG[it.img] = (await L.loadAsync('assets/' + it.img + '.jpg')).image;
}

const backE = p => { p = clamp(p); const c = 1.25; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (c, a) => `rgba(${c.join(',')},${a.toFixed(3)})`;
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
function fmt(v, digits, sep) { let s = v.toFixed(digits); if (sep) { const [i, d] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); } return s; }
function rr(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = D.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.55)'); g.addColorStop(0.4, 'rgba(150,181,216,.2)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};

// 拼版：主角占左侧整列，其余按 1 / 1+1 / 1+2 / 2+2 排在右侧
function layout(n, PH) {
  const k = n - 1, cells = [];
  if (k <= 0) return [{ x: 0, y: 0, w: PW, h: PH }];
  const fw = PW * (k >= 3 ? 0.5 : 0.54), rw = PW - fw - GAP, x0 = -PW / 2;
  cells.push({ x: x0 + fw / 2, y: 0, w: fw, h: PH });
  const rows = k === 1 ? [1] : k === 2 ? [1, 1] : k === 3 ? [1, 2] : [2, 2];
  const rh = (PH - GAP * (rows.length - 1)) / rows.length;
  rows.forEach((m, ri) => { const cw = (rw - GAP * (m - 1)) / m; for (let j = 0; j < m; j++) cells.push({ x: x0 + fw + GAP + cw * (j + 0.5) + GAP * j, y: PH / 2 - rh * (ri + 0.5) - GAP * ri, w: cw, h: rh }); });
  return cells;
}

// 一块板正面的贴图：磨砂底 + 左上受光 + 渐隐亮边 + 一行中文 + 巨字数字（+ 主角板的小走势线）
function drawFace(S, hot, numStr, glint, trendP) {
  const c = S.ctx, Wc = S.cv.width, Hc = S.cv.height, R = S.rpx, k = S.k, p = S.pad;
  c.clearRect(0, 0, Wc, Hc);
  c.save(); rr(c, 0, 0, Wc, Hc, R); c.clip();
  const g = c.createLinearGradient(0, 0, Wc, Hc);
  g.addColorStop(0, rgba(mix([22, 30, 40], [46, 80, 104], hot), 0.94)); g.addColorStop(1, rgba(mix([16, 28, 32], [40, 90, 84], hot), 0.94));
  c.fillStyle = g; c.fillRect(0, 0, Wc, Hc);
  if (S.img) {   // 底图：等比铺满，压暗，下半再压一层让数字可读
    const im = S.img, s = Math.max(Wc / im.width, Hc / im.height), iw = im.width * s, ih = im.height * s;
    c.globalAlpha = 0.42 + 0.12 * hot; c.drawImage(im, (Wc - iw) / 2, (Hc - ih) / 2, iw, ih); c.globalAlpha = 1;
    const d = c.createLinearGradient(0, 0, 0, Hc); d.addColorStop(0, 'rgba(10,18,24,.35)'); d.addColorStop(0.55, 'rgba(10,18,24,.55)'); d.addColorStop(1, 'rgba(10,18,24,.85)');
    c.fillStyle = d; c.fillRect(0, 0, Wc, Hc);
  }
  const L = c.createRadialGradient(Wc * 0.1, -Hc * 0.15, 0, Wc * 0.1, -Hc * 0.15, Math.max(Wc, Hc) * 1.15);
  L.addColorStop(0, `rgba(222,242,246,${(0.1 + 0.1 * hot).toFixed(3)})`); L.addColorStop(0.55, 'rgba(169,205,239,.025)'); L.addColorStop(1, 'rgba(169,205,239,0)');
  c.fillStyle = L; c.fillRect(0, 0, Wc, Hc);
  if (glint > 0 && glint < 1) {   // 扫光：一条斜的亮带从左扫到右
    const cx = -Wc * 0.35 + glint * Wc * 1.7, bw = Wc * 0.22;
    c.save(); c.transform(1, 0, -0.45, 1, Hc * 0.225, 0);
    const b = c.createLinearGradient(cx - bw, 0, cx + bw, 0); b.addColorStop(0, 'rgba(240,255,250,0)'); b.addColorStop(0.5, `rgba(240,255,250,${(0.1 + 0.08 * hot).toFixed(3)})`); b.addColorStop(1, 'rgba(240,255,250,0)');
    c.fillStyle = b; c.fillRect(cx - bw, 0, bw * 2, Hc); c.restore();
  }
  c.restore();
  // 亮边：左上亮、往右下渐隐，右下角再回一点薄荷（菲涅尔感），不是匀色白框
  const lw = 2.2 * k, rg = c.createLinearGradient(0, 0, Wc, Hc);
  rg.addColorStop(0, `rgba(242,251,247,${(0.42 + 0.48 * hot).toFixed(3)})`); rg.addColorStop(0.3, `rgba(169,216,222,${(0.16 + 0.2 * hot).toFixed(3)})`);
  rg.addColorStop(0.62, 'rgba(150,181,216,.04)'); rg.addColorStop(1, `rgba(183,225,209,${(0.1 + 0.2 * hot).toFixed(3)})`);
  c.strokeStyle = rg; c.lineWidth = lw; rr(c, lw / 2, lw / 2, Wc - lw, Hc - lw, R - lw / 2); c.stroke();

  // 文字
  c.textBaseline = 'alphabetic';
  const gradAt = (x0, x1, t, a) => { const q = c.createLinearGradient(x0, 0, x1, 0); [0, 0.55, 1].forEach((s, i) => q.addColorStop(s, rgba(mix(TXD, TXG[i], t), a))); return q; };
  // 一行中文：主角是宋体渐变，其余退到灰蓝单色
  c.font = `400 ${S.lfs}px ${TEXT.serif}`; c.letterSpacing = `${(S.lfs * 0.04).toFixed(1)}px`;
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 10 * k; c.shadowOffsetY = 2 * k;
  const lw2 = c.measureText(S.label).width; c.fillStyle = gradAt(p, p + lw2, hot, 0.7 + 0.3 * hot); c.fillText(S.label, p, p + S.lfs * 0.95);
  // 巨字：前缀 + 数字 + 单位，左下对齐
  const base = Hc - p * 0.92, nfs = S.nfs, ufs = S.ufs;
  let x = p;
  if (S.prefix) { c.font = `400 ${Math.round(nfs * 0.46)}px ${TEXT.serif}`; c.letterSpacing = '0px'; c.fillStyle = gradAt(x, x + nfs * 0.3, hot * 0.85 + 0.15, 0.78 + 0.22 * hot); c.fillText(S.prefix, x, base - nfs * 0.04); x += c.measureText(S.prefix).width + nfs * 0.05; }
  c.font = `400 ${nfs}px ${TEXT.serif}`; c.letterSpacing = `${(-nfs * 0.035).toFixed(1)}px`;
  const nw = c.measureText(numStr).width;
  if (hot > 0.01) { c.shadowColor = `rgba(169,216,222,${(0.38 * hot).toFixed(3)})`; c.shadowBlur = 36 * k; c.shadowOffsetY = 0; }
  c.fillStyle = gradAt(x, x + Math.max(nw, S.nwMax), 0.35 + 0.65 * hot, 0.8 + 0.2 * hot); c.fillText(numStr, x, base);
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 10 * k; c.shadowOffsetY = 2 * k;
  if (S.unit) { c.font = `${TEXT.sansWeight} ${ufs}px ${TEXT.sans}`; c.letterSpacing = `${(ufs * 0.1).toFixed(1)}px`; c.fillStyle = rgba(mix([174, 188, 203], [238, 244, 242], hot), 0.75 + 0.25 * hot); c.fillText(S.unit, x + Math.max(nw, 0) + nfs * 0.08, base - nfs * 0.04); }
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0; c.letterSpacing = '0px';
  // 小走势线（只在主角板、给了 trend 时）：标签和数字之间，按 trendP 画出，末端一颗亮点
  if (S.trend && trendP > 0) {
    const t0 = p + S.lfs * 1.7, t1 = base - nfs * 0.92 - p * 0.35, x0 = p, x1 = Wc - p;
    if (t1 - t0 > 60 * k) {
      const v = S.trend, lo = Math.min(...v), hi = Math.max(...v), P = v.map((y, i) => [x0 + (x1 - x0) * i / (v.length - 1), t1 - (t1 - t0) * (hi > lo ? (y - lo) / (hi - lo) : 0.5)]);
      const path = () => { c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length - 1; i++) { const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2; c.quadraticCurveTo(P[i][0], P[i][1], mx, my); } c.lineTo(P[P.length - 1][0], P[P.length - 1][1]); };
      const xe = x0 + (x1 - x0) * clamp(trendP);
      c.save(); c.beginPath(); c.rect(0, 0, xe, Hc); c.clip();
      path(); c.lineTo(x1, t1 + p * 0.3); c.lineTo(x0, t1 + p * 0.3); c.closePath();
      const af = c.createLinearGradient(0, t0, 0, t1 + p * 0.3); af.addColorStop(0, `rgba(169,216,222,${(0.16 * hot + 0.04).toFixed(3)})`); af.addColorStop(1, 'rgba(169,216,222,0)'); c.fillStyle = af; c.fill();
      path(); const lg = c.createLinearGradient(x0, 0, x1, 0); lg.addColorStop(0, rgba([150, 181, 216], 0.55)); lg.addColorStop(1, rgba([212, 234, 208], 0.75 + 0.25 * hot));
      c.strokeStyle = lg; c.lineWidth = 3.2 * k; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); c.restore();
      // 末端亮点：在折线上插值出 xe 处的高度
      let ye = P[0][1]; for (let i = 1; i < P.length; i++) if (xe <= P[i][0] + 1e-6) { const q = (xe - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); ye = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * q; break; }
      const dg = c.createRadialGradient(xe, ye, 0, xe, ye, 22 * k); dg.addColorStop(0, 'rgba(230,250,242,.95)'); dg.addColorStop(0.25, 'rgba(212,234,208,.5)'); dg.addColorStop(1, 'rgba(169,216,222,0)');
      c.fillStyle = dg; c.fillRect(xe - 22 * k, ye - 22 * k, 44 * k, 44 * k);
      c.fillStyle = '#eafff6'; c.beginPath(); c.arc(xe, ye, 5 * k, 0, Math.PI * 2); c.fill();
    }
  }
  S.tex.needsUpdate = true;
}

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const { r, scene } = stage(n, W, H);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const items = (Array.isArray(e.items) && e.items.length ? e.items : [{ label: '季度收入', value: 380, unit: '万美元' }]).slice(0, 5);
  const fi = clamp(Math.round(e.focus ?? 0), 0, items.length - 1);
  // 取景：海报占元素框 90% × 84%，世界宽固定 PW
  const fillW = 0.9, fillH = 0.84, PH = PW * (H * fillH) / (W * fillW), tv = Math.tan(VFOV * Math.PI / 360);
  const dist = PH / 2 / tv / fillH * 1.04, pxu = H / (2 * dist * tv);
  // 顺序：主角先落，其余按原顺序
  const order = [fi, ...items.map((_, i) => i).filter(i => i !== fi)];
  const cells = layout(items.length, PH);
  const maxCell = Math.max(...cells.map(c => Math.max(c.w, c.h)));
  const TS = Math.min(pxu * 1.5, 2048 / maxCell), k = TS / pxu;   // 贴图像素 / 场景单位；k = 贴图像素 / 屏幕像素

  scene.add(new THREE.AmbientLight(0xffffff, 0.28));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-6, 8, 11); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -PW * 0.8, right: PW * 0.8, top: PW * 0.8, bottom: -PW * 0.8, near: 1, far: 50 }); key.shadow.radius = 10; key.shadow.bias = -0.0008; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.6); rim.position.set(8, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.8); rim2.position.set(-8, -4, 2); scene.add(rim2);

  const g = new THREE.Group(); scene.add(g);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(PW * 3, PH * 3), new THREE.ShadowMaterial({ opacity: 0.32 })); wall.position.z = -0.75; wall.receiveShadow = true; g.add(wall);
  const gt = glowTex();
  const slabs = order.map((ii, oi) => {
    const it = items[ii], cell = cells[oi], hero = ii === fi;
    const vs = String(it.value ?? ''), val = parseFloat(vs.replace(/,/g, '')), isNum = Number.isFinite(val);
    const digits = isNum && vs.includes('.') ? vs.split('.')[1].length : 0, sep = isNum && Math.abs(val) >= 1000;
    const finalTxt = isNum ? fmt(val, digits, sep) : vs;
    const cv = D.createElement('canvas'); cv.width = Math.round(cell.w * TS); cv.height = Math.round(cell.h * TS);
    const ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
    // 字号：按屏幕像素定下限（正文 ≥ 26px），巨字按板高和宽度收
    const sMin = Math.min(cv.width, cv.height), pad = Math.round(Math.max(sMin * 0.085, 30 * k));
    const lfs = Math.round(clamp(sMin * (hero ? 0.07 : 0.1), (hero ? 38 : 30) * k, (hero ? 64 : 48) * k));
    let nfs = Math.round(cv.height * (hero ? 0.36 : 0.46)); const ufs0 = r2 => Math.round(Math.max(26 * k, r2 * 0.2));
    ctx.font = `400 ${nfs}px ${TEXT.serif}`; ctx.letterSpacing = `${(-nfs * 0.035).toFixed(1)}px`;
    const measure = fs => { ctx.font = `400 ${fs}px ${TEXT.serif}`; ctx.letterSpacing = `${(-fs * 0.035).toFixed(1)}px`; let w = ctx.measureText(finalTxt).width;
      if (it.prefix) { ctx.font = `400 ${Math.round(fs * 0.46)}px ${TEXT.serif}`; ctx.letterSpacing = '0px'; w += ctx.measureText(it.prefix).width + fs * 0.05; }
      if (it.unit) { const u = ufs0(fs); ctx.font = `${TEXT.sansWeight} ${u}px ${TEXT.sans}`; ctx.letterSpacing = `${(u * 0.1).toFixed(1)}px`; w += fs * 0.08 + ctx.measureText(it.unit).width; }
      return w; };
    const room = cv.width - pad * 2; if (measure(nfs) > room) nfs = Math.floor(nfs * room / measure(nfs));
    ctx.font = `400 ${nfs}px ${TEXT.serif}`; ctx.letterSpacing = `${(-nfs * 0.035).toFixed(1)}px`; const nwMax = ctx.measureText(finalTxt).width; ctx.letterSpacing = '0px';
    const S = { cv, ctx, tex, k, pad, rpx: RAD * TS, lfs, nfs, ufs: ufs0(nfs), nwMax, label: String(it.label ?? ''), unit: it.unit ? String(it.unit) : '', prefix: it.prefix ? String(it.prefix) : '',
      trend: hero && Array.isArray(it.trend) && it.trend.length >= 2 ? it.trend.map(Number) : null, img: it.img ? IMG[it.img] : null };
    const grp = new THREE.Group(); grp.position.set(cell.x, cell.y, 0); g.add(grp);
    const bodyM = new THREE.MeshPhysicalMaterial({ color: hero ? 0x1e3a4a : 0x151f29, roughness: 0.36, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.25, envMapIntensity: 0.55, transparent: true, opacity: 0 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(cell.w, cell.h, DEPTH, 5, RAD), bodyM); body.castShadow = true; grp.add(body);
    const faceM = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, alphaTest: 0.01, opacity: 0 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(cell.w, cell.h), faceM); face.position.z = DEPTH / 2 + 0.004; grp.add(face);
    let halo = null;
    if (hero) { halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 })); halo.position.set(cell.x, cell.y, -0.45); halo.scale.set(cell.w * 1.45, cell.h * 1.3, 1); halo.renderOrder = -2; g.add(halo); }
    // 落位方向：从板中心指向外侧
    const dx = cell.x / (PW / 2), dy = cell.y / (PH / 2);
    return { S, grp, body, bodyM, face, faceM, halo, hero, cell, val, digits, sep, finalTxt, isNum, dx, dy, key: '' };
  });
  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200);
  return { n, st: { noCenter: true, r, scene, cam, g, slabs, dist } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, g, slabs, dist } = st;
  const a0 = e.at ?? 26, step = e.step ?? 12;
  // 整版：缓慢转一点、推近一点
  const drift = ease(l / 220);
  g.rotation.set(0.1 - 0.03 * drift, (e.yaw ?? -0.2) + 0.07 * drift, 0);
  cam.position.set(0.6, 0.35, dist * (1.04 - 0.05 * drift)); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  const end0 = 128, glintEnd = clamp((l - end0) / 30), pulse = Math.sin(Math.PI * clamp((l - end0) / 40));
  slabs.forEach((s, oi) => {
    const t0 = s.hero ? 0 : a0 + step * (oi - 1), dur = s.hero ? 24 : 18;
    const p = clamp((l - t0) / dur), e1 = ease(p), b1 = backE(p);
    // 位置：从镜头前方、外侧斜飞入，略过冲再回位
    const out = 1 - b1;
    s.grp.position.set(s.cell.x + out * (0.9 * s.dx + (s.hero ? -0.4 : 0)), s.cell.y + out * (0.5 * s.dy + 0.25), out * (s.hero ? 3.4 : 2.6));
    s.grp.rotation.set(-0.35 * (1 - e1) * (s.dy >= 0 ? 1 : -1), 0.5 * (1 - e1) * (s.dx >= 0 ? 1 : -1) * (s.hero ? -1 : 1), 0);
    const op = clamp((l - t0) / (dur * 0.35)); s.bodyM.opacity = op; s.faceM.opacity = op;
    s.grp.visible = l >= t0;
    // 亮度：主角恒亮；其余落位那一下亮一点，再退回暗一档
    const landQ = l - (t0 + dur * 0.7);
    const hot = s.hero ? ease((l - t0) / 14) : 0.32 * (landQ > 0 ? Math.exp(-landQ / 14) : clamp((l - t0) / (dur * 0.7)));
    // 计数
    const c0 = t0 + (s.hero ? 8 : 6), cd = s.hero ? 52 : 24, cq = clamp((l - c0) / cd), cv = 1 - Math.pow(1 - cq, 3);
    const numStr = !s.isNum ? s.finalTxt : cq >= 1 ? s.finalTxt : fmt(s.val * cv, s.digits, s.sep);
    // 扫光：落位时一道；主角结尾再一道
    let glint = clamp((l - (t0 + dur * 0.55)) / 22); if (glint >= 1) glint = 0;
    if (s.hero && glintEnd > 0 && glintEnd < 1) glint = glintEnd;
    const trendP = s.hero ? ease((l - t0 - 10) / 60) : 0;
    const hq = Math.round(hot * 50) / 50, key = `${numStr}|${hq}|${glint.toFixed(3)}|${trendP.toFixed(3)}`;
    if (s.grp.visible && key !== s.key) { drawFace(s.S, hq, numStr, glint, trendP); s.key = key; }
    if (s.halo) s.halo.material.opacity = (0.5 + 0.3 * pulse) * ease((l - 6) / 20);
  });
  r.render(scene, cam);
}
