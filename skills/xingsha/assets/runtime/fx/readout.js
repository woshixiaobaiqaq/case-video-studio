// readout：叠在真实素材上的读数。没有底板、没有框——一个大数字 + 一行单位或名称，可选一根细线指到画面里的东西。
// 2026-11-22 审片反馈：“这个叠加不要底板，不好看”。素材清晰是主角时，用这个放数字或名称。
// 参数：x,y,w,h（文字所在的区域）；value（大数字，如 "25"；纯数字会从 0 数上来）；unit（数字后面或下面的一行中文，如 "个预装软件"）；
//       title（可选，数字上方的小字）；align（left|right|center，默认 left）；layout（row：单位跟在数字右边；stack：单位在数字下面，默认 stack）；
//       anchor [x,y]（可选，整片画布坐标，细线指向的点）；at（开始出现的整片帧号，默认 f0+4）；size（数字字号，默认按 h 取）；
//       dark（true 时用深色渐变字，给很亮的素材用）；shade（文字背后的柔和压暗 0–1，默认 0.5；没有硬边，不是底板）。
import { clamp, ease, esc, h, svgEl } from '../three3d.js';

const D = document;
if (!D.getElementById('fx-readout-css')) D.head.append(Object.assign(h('style', '', `
.ro{z-index:21;overflow:visible}
.ro .sh{position:absolute;pointer-events:none}
.ro .bx{position:absolute;display:flex;flex-direction:column;white-space:nowrap}
.ro .rw{display:flex;align-items:baseline}
/* 字体、颜色、渐变全部来自 three3d.js 的公共文字规范：数字 .tx-num、单位 .tx-unit、小字 .tx-note；这里只留深色变体（给很亮的素材用） */
.ro.dk .tx-num{background-image:linear-gradient(103deg,#2d5688 2%,#2a705c 98%);filter:none}
.ro.dk .tx-unit,.ro.dk .tx-note{color:#27506d;text-shadow:none}
.ro svg{position:absolute;left:0;top:0;overflow:visible}
`), { id: 'fx-readout-css' }));

export function build(e) {
  const n = h('div', 'el x3 ro' + (e.dark ? ' dk' : ''));
  Object.assign(n.style, { left: '0px', top: '0px', width: '0px', height: '0px' });     // 根在画布原点，内部用整片坐标
  const align = e.align || 'left', size = e.size || Math.round(Math.min(e.h * 0.62, e.w * 0.5));
  const shade = e.shade ?? (e.dark ? 0 : 0.5);
  const sh = h('div', 'sh'); const pad = size * 0.9;
  Object.assign(sh.style, { left: (e.x - pad) + 'px', top: (e.y - pad * 0.7) + 'px', width: (e.w + pad * 2) + 'px', height: (e.h + pad * 1.4) + 'px',
    background: `radial-gradient(closest-side, rgba(4,9,13,${shade}) 0%, rgba(4,9,13,${shade * 0.6}) 45%, rgba(4,9,13,0) 100%)` });
  const svg = svgEl('svg', { width: 1, height: 1 });
  const ln = svgEl('polyline', { fill: 'none', stroke: e.dark ? '#2a705c' : '#d4ead0', 'stroke-width': 1.5 }), dot = svgEl('circle', { r: 5, fill: e.dark ? '#2a705c' : '#f2fbf7' }); svg.append(ln, dot);
  const bx = h('div', 'bx'); Object.assign(bx.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', justifyContent: 'center',
    alignItems: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start' });
  const row = (e.layout || 'stack') === 'row';
  const us = Math.round(size * (row ? 0.3 : 0.24)), ts = Math.round(size * 0.18);
  bx.innerHTML = `${e.title ? `<div class="t tx-note" style="font-size:${ts}px;margin-bottom:${Math.round(size * 0.04)}px">${esc(e.title)}</div>` : ''}`
    + `<div class="rw"><div class="v tx-num" style="font-size:${size}px">${esc(e.value)}</div>${row && e.unit ? `<div class="u tx-unit" style="font-size:${us}px;margin-left:${Math.round(size * 0.1)}px">${esc(e.unit)}</div>` : ''}</div>`
    + `${!row && e.unit ? `<div class="u tx-unit" style="font-size:${us}px;margin-top:${Math.round(size * 0.06)}px">${esc(e.unit)}</div>` : ''}`;
  n.append(sh, svg, bx);
  const m = /^(\D*?)(\d[\d,]*)(\.\d+)?(.*)$/.exec(String(e.value));       // 纯数字部分从 0 数上来
  return { n, st: { noCenter: true, sh, ln, dot, bx, v: bx.querySelector('.v'), u: bx.querySelector('.u'), t: bx.querySelector('.t'), m, align, size } };
}

export function update(e, st, f) {
  const t0 = e.at ?? e.f0 + 4, q = ease((f - t0) / 12), cq = ease((f - t0) / 22);
  st.sh.style.opacity = String(q);
  st.v.style.opacity = String(clamp((f - t0) / 6)); st.v.style.transform = `translateY(${Math.round(st.size * 0.12 * (1 - q))}px)`;
  if (st.m) {
    const [, pre, int, dec, post] = st.m, target = parseFloat(int.replace(/,/g, '') + (dec || '')), digits = dec ? dec.length - 1 : 0;
    let s = (target * cq).toFixed(digits); if (int.includes(',')) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    st.v.textContent = pre + s + post;
  }
  for (const el of [st.u, st.t]) if (el) { const uq = ease((f - t0 - 8) / 10); el.style.opacity = String(uq); }
  if (e.anchor) {
    const [ax, ay] = e.anchor, lq = ease((f - t0 - 4) / 12);
    const ex = st.align === 'right' ? e.x + e.w + 18 : e.x - 18, ey = e.y + e.h * 0.5;       // 线从文字区域靠锚点的一侧出发
    const inX = ax >= e.x && ax <= e.x + e.w;                                               // 锚点在文字正上方或正下方：线竖直走
    const sx = inX ? ax : ax < e.x ? e.x - 18 : e.x + e.w + 18, sy = inX ? (ay > e.y + e.h ? e.y + e.h + 14 : e.y - 14) : ey;
    const px = ax + (sx - ax) * lq, py = ay + (sy - ay) * lq;
    st.ln.setAttribute('points', `${ax},${ay} ${px},${py}`); st.ln.setAttribute('opacity', String(clamp((f - t0 - 4) / 4)));
    st.dot.setAttribute('cx', ax); st.dot.setAttribute('cy', ay); st.dot.setAttribute('opacity', String(clamp((f - t0 - 2) / 4)));
  } else { st.ln.setAttribute('opacity', '0'); st.dot.setAttribute('opacity', '0'); }
}
