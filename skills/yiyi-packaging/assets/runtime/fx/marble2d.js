// marble2d：墨流环纹（讲“新玩家进场挤压老玩家”“市场被一层层改写”“影响一圈圈外扩”“时间层叠”）。
// 视觉参考 threejs.cc「Suminagashi」（墨流し的留白）；算法自写，来自 Aubrey Jaffer《Mathematical Marbling》的公开数学：
// 新墨滴（圆心 c、半径 r）落下时，已有边界上每个点 p → c + (p - c)·sqrt(1 + r²/|p - c|²)（保面积、不交叉），老墨被推成同心环。
// 纯函数：每帧只由帧号和墨滴表决定，Canvas2D 绘制，不用 WebGL。本版只做墨滴，不做梳纹。
// 2.1.0（2026-11-22 按审美规范 r5 重做）：旧的“正俯视的平面黑盘 + 黄 / 红 / 绿彩色环”作废，换成
//   · 盘：斜着看的一只浅盘（椭圆），有厚度的盘壁、落地柔和阴影、上沿一圈细亮边、淡淡的同色光晕
//   · 墨：全部收在雾蓝 → 薄荷这一组里，颜色在盘面上从左到右连续过渡；相邻几圈只差明暗一档；清水 = 同色系深色（细暗缝）；每圈一条很细的亮边
//   · 被讲的那一滴（finale 或带 text 的墨滴）最亮，接近白；名称放在盘的右侧（细线 + 一行中文），竖版或窄画面放在盘上方
// 参数兼容旧 input：seed、n、dur、from、to、spin、radius、cy、verts、drops[{f,x,y,r,color,text,dx}]、finale{f,r,x,y,text,color}。
//   colors / dish / drops[].color / finale.color 只作可选覆盖（给了就按纯色画）；paper:true 仍是浅纸底深墨。en 不显示。
//   新增可选：squash（盘面压扁比例，默认 0.62；1 = 正俯视）、thick（盘壁厚度像素，默认 26）、cx、labelSide（'right' | 'top'）。
import { TEXT, clamp, ease, h, chip, leader, setLeader, svgEl } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const RAMP = [[143, 178, 220], [169, 205, 239], [169, 216, 222], [183, 225, 209], [212, 234, 208]];   // 雾蓝 → 薄荷
const DEEP = [[28, 58, 92], [27, 74, 68]];
const PAPER = { dish: '#efeae0', inks: ['#1a1a1f', '#c4e8bc', '#7fa8dc', '#7fbcc4'] };
const TIERS = [0.92, 0.6, 0.78, 0.46, 0.86, 0.54];            // 相邻几圈的明暗档（1 = 规范浅色，越小越靠同色系深色）
const mix3 = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// 一条从左到右的渐变：色阶按 tier 压到同色系深色；tier > 1 往近白提
function rampGrad(ctx, x0, x1, tier) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  RAMP.forEach((c, i) => { const t = i / (RAMP.length - 1), deep = mix3(DEEP[0], DEEP[1], t);
    const col = tier > 1 ? mix3(c, [242, 251, 247], Math.min(1, tier - 1)) : mix3(deep, c, tier); g.addColorStop(t, `rgb(${col.join(',')})`); });
  return g;
}
document.head.append(h('style', '', `.x3 canvas.mb2d{filter:drop-shadow(0 0 26px rgba(169,216,222,.20))}`));

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const cv = document.createElement('canvas'); cv.width = e.w; cv.height = e.h; cv.className = 'mb2d'; Object.assign(cv.style, { width: e.w + 'px', height: e.h + 'px' });
  n.append(cv);
  const ctx = cv.getContext('2d');
  const svg = svgEl('svg', { class: 'ln', width: e.w, height: e.h }); n.append(svg);
  const ky = clamp(e.squash ?? 0.62, 0.3, 1), T = ky >= 0.999 ? 0 : (e.thick ?? 26);
  const hasText = !!(e.finale && e.finale.text) || (Array.isArray(e.drops) && e.drops.some(d => d.text));
  const side = e.labelSide || (e.w >= e.h * 1.3 ? 'right' : 'top');
  const D = e.radius ?? Math.min(e.w * 0.36, (e.h / 2 - 44) / ky * 0.94), cx = e.cx ?? (hasText && side === 'right' ? e.w * 0.44 : e.w / 2), cy = e.cy ?? e.h / 2 - T / 2;
  const solid = !!(e.paper || e.colors);                         // 旧配色覆盖：按纯色画
  const inksSolid = e.colors || PAPER.inks, dishSolid = e.dish || (e.paper ? PAPER.dish : null);
  const gx0 = cx - D, gx1 = cx + D;
  const water = dishSolid || rampGrad(ctx, gx0, gx1, 0.1), tiers = TIERS.map(t => rampGrad(ctx, gx0, gx1, t)), hot = rampGrad(ctx, gx0, gx1, 1.75);
  const R = rng(e.seed ?? 9);
  let drops;
  if (Array.isArray(e.drops)) { let k = 0; drops = e.drops.map(d => ({ f: d.f, x: cx + (d.x ?? 0) * D, y: cy + (d.y ?? 0) * D, r: (d.r ?? 0.15) * D, fill: d.color || (solid ? inksSolid[0] : d.text ? hot : tiers[k++ % tiers.length]), text: d.text, dx: d.dx })); }
  else {
    // 自动墨滴：墨与清水交替（清水 = 同色系深色，挤出细暗缝），多数落在中心附近，每隔几滴偏一点
    const cnt = e.n ?? 20, a = e.from ?? e.f0 + 6, b = e.to ?? e.f1 - 40; drops = [];
    for (let i = 0; i < cnt; i++) {
      const wat = i % 2 === 1, far = i % 5 === 4, sp = far ? 0.22 : 0.06, ang = R() * Math.PI * 2, rad = sp * D * Math.sqrt(R()), j = i / 2 | 0;
      drops.push({ f: Math.round(a + (b - a) * i / Math.max(1, cnt - 1)), x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad,
        r: D * (wat ? 0.09 + 0.03 * R() : 0.17 + 0.07 * R()), water: wat, fill: wat ? water : solid ? inksSolid[j % inksSolid.length] : tiers[j % tiers.length] });
    }
    if (e.finale) { const F = e.finale; drops.push({ f: F.f ?? e.f1 - 34, x: cx + (F.x ?? 0) * D, y: cy + (F.y ?? 0) * D, r: (F.r ?? 0.3) * D, fill: F.color || hot, text: F.text, dx: F.dx }); }
  }
  drops.sort((p, q) => p.f - q.f);
  const VN = e.verts || 360, ang = Float32Array.from({ length: VN }, (_, i) => i / VN * Math.PI * 2);
  // 细颗粒：种子噪声小图，平铺叠在墨上，给一点磨砂质感
  const nz = document.createElement('canvas'); nz.width = nz.height = 192; { const x = nz.getContext('2d'), im = x.createImageData(192, 192); const RR = rng(77);
    for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (RR() - 0.5) * 90; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 16; } x.putImageData(im, 0, 0); }
  // 静态层预先画好，每帧只 drawImage（避免逐帧做大半径模糊）。两层都是“正圆”，画的时候再按 ky 压扁。
  const pad = 90, sz = Math.ceil(D * 2 + pad * 2), hc = sz / 2;
  // under：落地阴影（往右下偏）
  const under = document.createElement('canvas'); under.width = under.height = sz; { const x = under.getContext('2d'); x.beginPath(); x.arc(hc, hc, D * 0.97, 0, Math.PI * 2); x.fillStyle = '#000'; x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 54; x.fill(); }
  // over：颗粒 + 内缘压暗 + 左上暖白 / 右下冷色的一层很淡的光
  const over = document.createElement('canvas'); over.width = over.height = sz; { const x = over.getContext('2d'); x.beginPath(); x.arc(hc, hc, D, 0, Math.PI * 2); x.clip();
    x.fillStyle = x.createPattern(nz, 'repeat'); x.fillRect(0, 0, sz, sz);
    const sh = x.createLinearGradient(hc - D, hc - D, hc + D, hc + D); sh.addColorStop(0, 'rgba(255,246,228,.16)'); sh.addColorStop(0.42, 'rgba(255,246,228,0)'); sh.addColorStop(0.7, 'rgba(10,20,34,0)'); sh.addColorStop(1, 'rgba(10,20,34,.30)'); x.fillStyle = sh; x.fillRect(0, 0, sz, sz);
    const vg = x.createRadialGradient(hc, hc, D * 0.8, hc, hc, D); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,12,20,.42)'); x.fillStyle = vg; x.fillRect(0, 0, sz, sz); }
  const wall = dishSolid ? null : (() => { const g = ctx.createLinearGradient(gx0, 0, gx1, 0); g.addColorStop(0, '#1d3c5e'); g.addColorStop(0.5, '#28566a'); g.addColorStop(1, '#1c4a45'); return g; })();
  const edge = ctx.createLinearGradient(gx0, 0, gx1, 0); edge.addColorStop(0, 'rgba(169,205,239,.75)'); edge.addColorStop(0.5, 'rgba(242,251,247,.9)'); edge.addColorStop(1, 'rgba(212,234,208,.75)');
  const labels = drops.filter(d => d.text).map(d => { const c = chip(d.text, null, TEXT.line); n.append(c); return { d, c, L: leader(svg) }; });
  return { n, st: { noCenter: true, cv, ctx, drops, D, cx, cy, ky, T, side, solid, dishSolid, water, wall, edge, VN, ang, under, over, pad, labels, xs: new Float32Array(VN), ys: new Float32Array(VN) } };
}

export function update(e, st, f, l) {
  const { cv, ctx, drops, D, cx, cy, ky, T, side, solid, dishSolid, water, wall, edge, VN, ang, under, over, pad, labels, xs, ys } = st, dur = e.dur ?? 14;
  cv.style.opacity = String(ease(l / 8));
  const W = e.w, H = e.h, open = ease(l / 12), TAU = Math.PI * 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  const ds = 0.92 + 0.08 * open, half = (D + pad) * ds, Dx = D * ds, Dy = D * ds * ky;
  // 1) 落地阴影
  ctx.globalAlpha = 0.9; ctx.drawImage(under, cx - half + 22, cy + T + 30 - half * ky, half * 2, half * 2 * ky); ctx.globalAlpha = 1;
  // 2) 盘壁（厚度）
  if (T > 0) {
    ctx.beginPath(); ctx.ellipse(cx, cy + T, Dx, Dy, 0, 0, Math.PI); ctx.lineTo(cx - Dx, cy); ctx.lineTo(cx + Dx, cy); ctx.closePath();
    ctx.fillStyle = wall || dishSolid; ctx.fill();
    const sg = ctx.createLinearGradient(0, cy, 0, cy + Dy + T); sg.addColorStop(0, 'rgba(0,0,0,.05)'); sg.addColorStop(1, 'rgba(0,0,0,.5)'); ctx.fillStyle = sg; ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy + T, Dx, Dy, 0, 0.12 * Math.PI, 0.88 * Math.PI); ctx.strokeStyle = 'rgba(158,201,255,.28)'; ctx.lineWidth = 1.2; ctx.stroke();   // 下沿一条冷色细边
  }
  // 3) 盘面：清水底 + 墨
  ctx.save();
  ctx.beginPath(); ctx.ellipse(cx, cy, Dx, Dy, 0, 0, TAU); ctx.clip();
  ctx.fillStyle = water; ctx.fillRect(cx - Dx, cy - Dy, Dx * 2, Dy * 2);
  const rot = l * (e.spin ?? 0.0012);   // 整盘极慢转动，画面不死
  const rr = drops.map(d => d.r * ease((f - d.f) / dur));
  for (let i = 0; i < drops.length; i++) {
    if (rr[i] <= 0) continue;
    const d = drops[i];
    for (let k = 0; k < VN; k++) { xs[k] = d.x + Math.cos(ang[k]) * rr[i]; ys[k] = d.y + Math.sin(ang[k]) * rr[i]; }
    for (let j = i + 1; j < drops.length; j++) {          // 只被更晚落下的墨滴推开
      const r2 = rr[j] * rr[j]; if (r2 <= 0) continue; const c = drops[j];
      for (let k = 0; k < VN; k++) { const dx = xs[k] - c.x, dy = ys[k] - c.y, d2 = dx * dx + dy * dy || 1e-6, s = Math.sqrt(1 + r2 / d2); xs[k] = c.x + dx * s; ys[k] = c.y + dy * s; }
    }
    // 路径在“盘面坐标”里建（压扁 + 转动 + 开场缩放），填色回到屏幕坐标，这样渐变始终是屏幕上的从左到右
    ctx.translate(cx, cy); ctx.scale(ds, ds * ky); ctx.rotate(rot); ctx.translate(-cx, -cy);
    ctx.beginPath(); ctx.moveTo(xs[0], ys[0]); for (let k = 1; k < VN; k++) ctx.lineTo(xs[k], ys[k]); ctx.closePath();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = d.fill; ctx.fill();
    if (!d.water && !solid) { ctx.strokeStyle = 'rgba(242,251,247,.30)'; ctx.lineWidth = 1; ctx.stroke(); }   // 每圈一条细亮边
  }
  ctx.drawImage(over, cx - half, cy - half * ky, half * 2, half * 2 * ky);   // 颗粒 + 内缘压暗 + 淡光
  ctx.restore();
  // 4) 上沿细亮边
  ctx.beginPath(); ctx.ellipse(cx, cy, Dx, Dy, 0, 0, TAU); ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
  for (const { d, c, L } of labels) {
    const t0 = d.f + dur * 0.6, cs = Math.cos(rot), sn = Math.sin(rot), ux = (d.x - cx) * cs - (d.y - cy) * sn, uy = (d.x - cx) * sn + (d.y - cy) * cs, px = cx + ux * ds, py = cy + uy * ds * ky;
    const p = ease((f - t0 - 4) / 10);
    c.style.display = f >= t0 + 4 ? '' : 'none';
    if (side === 'right') {
      const lx = cx + Dx + (d.dx ?? 46);
      setLeader(L, [[px, py], [lx, py]], TEXT.line, clamp((f - t0) / 8), 0.95);
      Object.assign(c.style, { left: (lx + 8) + 'px', top: py + 'px', transform: `translateY(-50%) translateX(${((1 - p) * -10).toFixed(2)}px)`, opacity: p.toFixed(4) });
    } else {
      const ly = Math.max(60, cy - Dy - 24), lx = px + (d.dx ?? 160);
      setLeader(L, [[px, py], [px, ly], [lx, ly]], TEXT.line, clamp((f - t0) / 8), 0.95);
      Object.assign(c.style, { left: (lx + 4) + 'px', top: ly + 'px', transform: `translateY(-50%) translateX(${((1 - p) * -10).toFixed(2)}px)`, opacity: p.toFixed(4) });
    }
  }
}
