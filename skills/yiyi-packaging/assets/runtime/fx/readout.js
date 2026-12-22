// readout：叠在真实素材上的读数。没有底板、没有框——一个大数字 + 一行单位或名称，可选一根细线指到画面里的东西。
// 2026-11-22 审片反馈：“这个叠加不要底板，不好看”。素材清晰是主角时，用这个放数字或名称。
// 2026-12-21（2.2.0）：升级 PR 阻尼平滑上升 + 30 帧平滑数字滚动（支持 0→目标 与 a→b 区间过渡）+ 打字机闪烁光标 + 非数字短语逐字错峰显影 + 可选细线横杠 rule。
// 参数：x,y,w,h（文字所在的区域）；value（大数字如 "25"、区间如 "6.99→3.99" 或中文短词）；unit（数字后面或下面的一行中文，如 "个预装软件"）；
//       title（可选，数字上方的小字）；align（left|right|center，默认 left）；layout（row：单位跟在数字右边；stack：单位在数字下面，默认 stack）；
//       anchor [x,y]（可选，整片画布坐标，细线指向的点）；at（开始出现的整片帧号，默认 f0+4）；size（数字字号，默认按 h 取）；
//       dark（true 时用深色渐变字，给很亮的素材用）；shade（文字背后的柔和压暗 0–1，默认 0.5；没有硬边，不是底板）；
//       caret（默认数字滚动期自动出现并落定后隐去，传 false 关闭）；rule（true 时在读数下方补 2px 渐进细线）。
import { clamp, ease, esc, h, svgEl } from '../three3d.js';

const D = document;
const prEase = p => { p = clamp(p); return 1 - Math.pow(1 - p, 3.2); };
if (!D.getElementById('fx-readout-css')) D.head.append(Object.assign(h('style', '', `
.ro{z-index:21;overflow:visible}
.ro .sh{position:absolute;pointer-events:none}
.ro .bx{position:absolute;display:flex;flex-direction:column;white-space:nowrap}
.ro .rw{display:flex;align-items:baseline}
.ro .v{display:inline-flex;align-items:baseline;font-variant-numeric:tabular-nums}
.ro .ro-ch{display:inline-block;will-change:transform,opacity}
.ro .ro-caret{display:inline-block;width:3px;height:.78em;margin-left:6px;background:currentColor;vertical-align:-.06em;border-radius:1px}
.ro .ro-rule{height:2px;margin-top:8px;border-radius:1px;background:linear-gradient(90deg,#d4ead0,rgba(212,234,208,0));transform-origin:left center}
.ro.dk .ro-rule{background:linear-gradient(90deg,#2a705c,rgba(42,112,92,0))}
/* 字体、颜色、渐变全部来自 three3d.js 的公共文字规范：数字 .tx-num、单位 .tx-unit、小字 .tx-note；这里只留深色变体（给很亮的素材用） */
.ro.dk .tx-num{background-image:linear-gradient(103deg,#2d5688 2%,#2a705c 98%);filter:none}
.ro.dk .tx-unit,.ro.dk .tx-note{color:#27506d;text-shadow:none}
.ro svg{position:absolute;left:0;top:0;overflow:visible}
`), { id: 'fx-readout-css' }));

function fmtNum(val, digits, hasComma) {
  let s = Number(val).toFixed(digits);
  if (hasComma) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return s;
}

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
  const raw = String(e.value ?? '');
  const rangeM = /^(\D*?)(\d[\d,]*(?:\.\d+)?)\s*(?:→|->)\s*(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(raw);
  const singleM = rangeM ? null : /^(\D*?)(\d[\d,]*)(\.\d+)?(.*)$/.exec(raw);
  const valHtml = (!rangeM && !singleM)
    ? [...raw].map(ch => `<span class="ro-ch">${esc(ch)}</span>`).join('')
    : `<span class="ro-num">${esc(raw)}</span>${e.caret !== false ? '<span class="ro-caret" style="display:none"></span>' : ''}`;
  bx.innerHTML = `${e.title ? `<div class="t tx-note" style="font-size:${ts}px;margin-bottom:${Math.round(size * 0.04)}px">${esc(e.title)}</div>` : ''}`
    + `<div class="rw"><div class="v tx-num" style="font-size:${size}px">${valHtml}</div>${row && e.unit ? `<div class="u tx-unit" style="font-size:${us}px;margin-left:${Math.round(size * 0.1)}px">${esc(e.unit)}</div>` : ''}</div>`
    + `${e.rule ? `<div class="ro-rule" style="width:${Math.round(Math.min(e.w, size * 3.2))}px;transform:scaleX(0)"></div>` : ''}`
    + `${!row && e.unit ? `<div class="u tx-unit" style="font-size:${us}px;margin-top:${Math.round(size * 0.06)}px">${esc(e.unit)}</div>` : ''}`;
  n.append(sh, svg, bx);
  return {
    n,
    st: {
      noCenter: true, sh, ln, dot, bx,
      v: bx.querySelector('.v'),
      numEl: bx.querySelector('.ro-num'),
      caretEl: bx.querySelector('.ro-caret'),
      ruleEl: bx.querySelector('.ro-rule'),
      chars: [...bx.querySelectorAll('.ro-ch')],
      u: bx.querySelector('.u'),
      t: bx.querySelector('.t'),
      rangeM, m: singleM, align, size,
    },
  };
}

export function update(e, st, f) {
  const t0 = e.at ?? e.f0 + 4;
  const lf = f - t0;
  const q = prEase(lf / 22);
  const rollDur = e.rollFrames || 30;
  const cq = prEase(lf / rollDur);
  st.sh.style.opacity = String(q);
  st.v.style.opacity = String(clamp(lf / 6));
  st.v.style.transform = `translateY(${(st.size * 0.14 * (1 - q)).toFixed(2)}px)`;
  if (st.rangeM && st.numEl) {
    const [, preA, numA, preB, numB, post] = st.rangeM;
    const a = parseFloat(numA.replace(/,/g, '')), b = parseFloat(numB.replace(/,/g, ''));
    const decA = (numA.split('.')[1] || '').length, decB = (numB.split('.')[1] || '').length;
    const digits = Math.max(decA, decB), hasComma = numA.includes(',') || numB.includes(',');
    const cur = a + (b - a) * cq;
    st.numEl.textContent = (preB || preA) + fmtNum(cur, digits, hasComma) + post;
  } else if (st.m && st.numEl) {
    const [, pre, int, dec, post] = st.m, target = parseFloat(int.replace(/,/g, '') + (dec || '')), digits = dec ? dec.length - 1 : 0;
    st.numEl.textContent = pre + fmtNum(target * cq, digits, int.includes(',')) + post;
  } else if (st.chars.length) {
    st.chars.forEach((ch, idx) => {
      const cp = prEase((lf - idx * 2) / 14);
      ch.style.opacity = String(clamp((lf - idx * 2) / 5));
      ch.style.transform = `translateY(${(st.size * 0.16 * (1 - cp)).toFixed(2)}px)`;
    });
  }
  if (st.caretEl) {
    if (lf >= 0 && lf < rollDur + 14) {
      const blink = lf < rollDur ? 0.92 : (Math.floor((lf - rollDur) / 4) % 2 === 0 ? 0.85 : 0.12) * clamp(1 - (lf - rollDur - 8) / 6);
      st.caretEl.style.display = 'inline-block';
      st.caretEl.style.opacity = blink.toFixed(3);
    } else {
      st.caretEl.style.display = 'none';
    }
  }
  if (st.ruleEl) {
    const rq = prEase((lf - 4) / 18);
    st.ruleEl.style.transform = `scaleX(${rq.toFixed(4)})`;
    st.ruleEl.style.opacity = String(clamp((lf - 4) / 6));
  }
  for (const el of [st.u, st.t]) if (el) { const uq = prEase((lf - 8) / 14); el.style.opacity = String(uq); }
  if (e.anchor) {
    const [ax, ay] = e.anchor, lq = ease((lf - 4) / 12);
    const ex = st.align === 'right' ? e.x + e.w + 18 : e.x - 18, ey = e.y + e.h * 0.5;       // 线从文字区域靠锚点的一侧出发
    const inX = ax >= e.x && ax <= e.x + e.w;                                               // 锚点在文字正上方或正下方：线竖直走
    const sx = inX ? ax : ax < e.x ? e.x - 18 : e.x + e.w + 18, sy = inX ? (ay > e.y + e.h ? e.y + e.h + 14 : e.y - 14) : ey;
    const px = ax + (sx - ax) * lq, py = ay + (sy - ay) * lq;
    st.ln.setAttribute('points', `${ax},${ay} ${px},${py}`); st.ln.setAttribute('opacity', String(clamp((lf - 4) / 4)));
    st.dot.setAttribute('cx', ax); st.dot.setAttribute('cy', ay); st.dot.setAttribute('opacity', String(clamp((lf - 2) / 4)));
  } else { st.ln.setAttribute('opacity', '0'); st.dot.setAttribute('opacity', '0'); }
}
