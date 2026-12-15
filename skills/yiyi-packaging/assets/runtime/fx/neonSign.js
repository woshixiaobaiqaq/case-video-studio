// neonSign：点亮一个关键词（讲流量 / 爆了 / 上线 / 开张这类“一下子亮起来”的词；不是章节标题）。
// 参考 threejs.cc「Neon Signal」「Afterlight — District 09」「Cyber City Orion」的画面（打包站点，灯牌源码未查清）。
// 做法：Canvas2D + 预烘焙光晕，不走 three，也不开 bloom。build 时每个字烘几张小画布，update 只按亮度 drawImage 合成。
// 2.1.0（2026-11-22 审美规范 r5 重做）：黄色霓虹管、描边发光字、深灰底板 + 螺丝、英文副行全部作废，换成
//   · 字：宋体实心字，整行一条“白 → 浅雾蓝 → 薄荷”的渐变（和 .tx-name 同一套，取自 TEXT 常量）；没点亮时是同色系的深色暗字
//   · 光：每个字三层由近到远的同色柔光（按字在行里的位置取雾蓝到薄荷），不做描边、不做霓虹大光
//   · 落地：字脚下一道很淡的倒影，往下渐隐
// 闪烁逻辑不变：亮度只取决于帧号和种子，通电时闪 2–3 下再常亮，“坏管”一直轻微闪。
// 参数：lines [{text, size, gap?, color?}]（color 是可选覆盖，不给就用规范渐变；不含中文的副行当英文处理，不显示）、
//       on（第一个字通电帧）、stagger（逐字间隔帧）、flicks、broken [字序号…]（全局序号，按行连续计）、seed、
//       glow [近,中,远]（模糊半径）、reflect（倒影）、signH（文字区高度，默认元素高的 0.8）。
//       不再使用：plate（不放底板）、lines[].font / italic / tube（字体统一宋体，不斜、不描边）。
import { clamp, ease, h, TEXT } from '../three3d.js';

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'neonSign') await document.fonts.load(`160px ${TEXT.serif}`, (e.lines || []).map(L => L.text).join('')).catch(() => {});
}

const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function neonLevel(f, on, seed, flicks = 3, broken = false) {   // 0–1 亮度，只取决于帧号
  if (f < on) return 0;
  const k = f - on;
  if (k < flicks * 4) return hash(Math.floor(k / 2) + seed) > 0.45 ? 1 : 0.12;      // 通电时闪几下
  if (broken) return hash(Math.floor(f / 3) + seed * 7) > 0.18 ? 1 : 0.6;            // 坏管
  return 1 - 0.04 * hash(f + seed * 13);                                              // 常亮微抖
}
const RAMP = [[150, 181, 216], [169, 205, 239], [169, 216, 222], [183, 225, 209], [212, 234, 208]];   // #96b5d8 → #d4ead0
const rampAt = t => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)), k = t - i; return RAMP[i].map((v, c) => Math.round(v + (RAMP[i + 1][c] - v) * k)); };
const hasCJK = s => /[㐀-鿿]/.test(s);

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; Object.assign(cv.style, { width: W + 'px', height: H + 'px', position: 'absolute', left: 0, top: 0 });
  n.append(cv);
  const ctx = cv.getContext('2d');
  const [g1, g2, g3] = e.glow || [5, 16, 42], pad = g3 * 2 + 20;
  const src = e.lines || [{ text: '点亮', size: 200 }];
  const lines = src.filter((L, i) => i === 0 || hasCJK(L.text));   // 英文副行不显示
  const signH = e.signH ?? H * 0.8, gapY = 22;
  const heights = lines.map(L => (L.size || 180) * 1.12), total = heights.reduce((a, b) => a + b, 0) + gapY * (lines.length - 1);
  let y = (signH - total) / 2, foot = 0;
  const glyphs = [];
  const meas = document.createElement('canvas').getContext('2d');
  lines.forEach((L, li) => {
    const size = L.size || 180, font = `${size}px ${TEXT.serif}`, gap = L.gap ?? size * 0.04;
    meas.font = font;
    const chars = [...L.text], ws = chars.map(c => meas.measureText(c).width), lw = ws.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
    const x0 = (W - lw) / 2; let x = x0; const cy = y + heights[li] / 2;
    chars.forEach((ch, ci) => {
      const cw = ws[ci], bw = Math.ceil(cw + pad * 2), bh = Math.ceil(size * 1.3 + pad * 2), gx = x + cw / 2 - bw / 2;
      const tc = L.color ? null : rampAt(lw > 0 ? (x + cw / 2 - x0) / lw : 0.5);
      const hc = L.color || `rgb(${tc.join(',')})`;
      const layer = (blur, fill, alpha = 1) => {
        const c = document.createElement('canvas'); c.width = bw; c.height = bh; const g = c.getContext('2d');
        Object.assign(g, { font, textAlign: 'center', textBaseline: 'middle' });
        if (blur) g.filter = `blur(${blur}px)`;
        g.globalAlpha = alpha; g.fillStyle = fill(g); g.fillText(ch, bw / 2, bh / 2); return c;
      };
      // 整行一条渐变：每个字的小画布里把渐变的起止点换算回行坐标，字与字之间颜色连续
      const lineGrad = (stops) => g => { const lg = g.createLinearGradient(x0 - gx, 0, x0 - gx + lw, lw * 0.18); stops.forEach((c, i) => lg.addColorStop(i / (stops.length - 1), c)); return lg; };
      const onFill = L.color ? lineGrad(['#ffffff', L.color]) : g => { const lg = g.createLinearGradient(x0 - gx, 0, x0 - gx + lw, lw * 0.18); lg.addColorStop(0, TEXT.grad[0]); lg.addColorStop(0.55, TEXT.grad[1]); lg.addColorStop(1, TEXT.grad[2]); return lg; };
      glyphs.push({
        x: gx, y: cy - bh / 2, bw, bh,
        off: layer(0, lineGrad(['#1c3a5c', '#1b4a44']), 0.62), on: layer(0, onFill),
        halos: [layer(g1, () => hc), layer(g2, () => hc), layer(g3, () => hc)],
      });
      x += cw + gap;
    });
    foot = cy + size * 0.5;
    y += heights[li] + gapY;
  });
  return { n, st: { noCenter: true, ctx, glyphs, foot } };
}

export function update(e, st, f, l) {
  const { ctx, glyphs, foot } = st, W = e.w, H = e.h;
  const on0 = e.on ?? e.f0 + 6, stg = e.stagger ?? 4, flk = e.flicks ?? 3, seed = e.seed ?? 7, broken = e.broken || [];
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.clearRect(0, 0, W, H);
  const intro = ease(l / 8);
  const lv = glyphs.map((G, i) => neonLevel(f, on0 + i * stg, seed + i * 3.7, flk, broken.includes(i)));
  // 1) 没点亮的暗字
  glyphs.forEach((G, i) => { ctx.globalAlpha = intro * (1 - 0.85 * lv[i]); ctx.drawImage(G.off, G.x, G.y); });
  // 2) 三层同色柔光（由远到近），再画实心渐变字
  ctx.globalCompositeOperation = 'lighter';
  glyphs.forEach((G, i) => {
    const a = lv[i]; if (a <= 0) return;
    ctx.globalAlpha = 0.32 * a; ctx.drawImage(G.halos[2], G.x - G.bw * 0.2, G.y - G.bh * 0.2, G.bw * 1.4, G.bh * 1.4);
    ctx.globalAlpha = 0.38 * a; ctx.drawImage(G.halos[1], G.x, G.y);
    ctx.globalAlpha = 0.46 * a; ctx.drawImage(G.halos[0], G.x, G.y);
  });
  ctx.globalCompositeOperation = 'source-over';
  glyphs.forEach((G, i) => { const a = lv[i]; if (a <= 0) return; ctx.globalAlpha = a; ctx.drawImage(G.on, G.x, G.y); });
  // 3) 字脚下的倒影：实心字 + 远光晕倒置压扁，越往下越淡
  if (e.reflect !== false) {
    const fy = foot + 14;
    ctx.save(); ctx.beginPath(); ctx.rect(0, fy, W, H - fy); ctx.clip();
    glyphs.forEach((G, i) => {
      const a = lv[i]; if (a <= 0) return;
      const cy = G.y + G.bh / 2, ry = fy + (fy - cy) * 0.42;
      ctx.save(); ctx.translate(0, ry); ctx.scale(1, -0.42); ctx.translate(0, -cy);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.20 * a; ctx.drawImage(G.on, G.x, G.y);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.16 * a; ctx.drawImage(G.halos[2], G.x, G.y);
      ctx.restore();
    });
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createLinearGradient(0, fy, 0, Math.min(H, fy + 150)); g.addColorStop(0, 'rgba(0,0,0,0.1)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, fy, W, H - fy);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
