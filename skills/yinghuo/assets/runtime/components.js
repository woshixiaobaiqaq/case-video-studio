'use strict';
// 萤火 yinghuo 0.1.0 组件库。
// 每个组件只用 M 的 Token 与轨道；会返回自己的强调物轨道，下一个组件可以接着用（接力）。
(() => {
  const { EASE, DUR, COLOR, clamp, lerp, track, h, css, text, box, custom } = M;
  const Y = COLOR.accent;
  const grow = (r, d) => [r[0] - d, r[1] - d, r[2] + 2 * d, r[3] + 2 * d];
  const SHADOW = '0 6px 40px rgba(0,0,0,.55)';
  // 口播切换比移动时长更密时：前一段移动提前收尾（更快到位），不跳帧、不倒序
  const mono = keys => { for (let i = keys.length - 2; i >= 0; i--) keys[i][0] = Math.min(keys[i][0], keys[i + 1][0]); return keys; };

  // 来源角标：小、半透明、晚于主体出现，不抢焦点
  function tag({ text: s, x, y, f0, f1, at = f0 + 10 }) {
    const n = h('div', 'el tag'); n.textContent = s; css(n, { left: x + 'px', top: y + 'px' });
    custom({ f0, f1, node: n, update: f => { n.style.opacity = EASE.out((f - at) / DUR.med); } });
  }

  // 扫描对比表：muted 行代表旧方式（可变暗）；sweep 行由黄色扫描线逐格点亮，结果用弹簧落定
  function scanTable({ x, y, w = 1000, labelW = 230, resultW = 230, headers, rows, f0, f1 }) {
    const n = h('div', 'el tbl'), nCol = headers.length - 1, colW = (w - labelW - resultW) / nCol;
    const cols = Array.from({ length: nCol }, (_, i) => labelW + colW * (i + .5)), res = w - resultW / 2, rowTop = i => 78 + i * 118;
    css(n, { left: x + 'px', top: y + 'px', width: w + 'px', height: (78 + rows.length * 118 - 2) + 'px' });
    headers.forEach((s, i) => n.append(css(h('div', 'th', s), { left: [...cols, res][i] + 'px', top: '22px' })));
    n.append(css(h('div', 'hair'), { top: '70px' }));
    for (let i = 1; i < rows.length; i++) n.append(css(h('div', 'hair'), { top: (rowTop(i) - 8) + 'px' }));
    const ups = [], sweeps = [];
    rows.forEach((r, ri) => {
      const row = css(h('div', 'row'), { top: rowTop(ri) + 'px' }); n.append(row);
      if (r.kind !== 'sweep') {
        row.append(h('div', 'lab', r.label));
        r.cells.forEach((c, i) => row.append(css(h('div', 'cell hand', c), { left: cols[i] + 'px' })));
        row.append(css(h('div', 'cell hours', r.result), { left: res + 'px' }));
        const dim = r.dimAt !== undefined ? track([[r.dimAt, 1], [r.dimAt + DUR.med, .3, 'out']]) : () => 1;
        ups.push(f => { row.style.opacity = dim(f); });
        return;
      }
      const at = r.enterAt, [s0, s1] = r.sweep, lab = h('div', 'lab'), mk = h('div', 'mask'); lab.append(mk); row.append(lab);
      const lchars = [...r.label].map(c => { const sp = h('span', 'ch'); sp.textContent = c === ' ' ? ' ' : c; mk.append(sp); return sp; });
      const x0 = labelW + 6, x1 = w - resultW - 10, phX = track([[s0, x0], [s1, x1, 'move']]);
      const litAt = cols.map(cx => { for (let f = s0; f <= s1 + 4; f++) if (phX(f) + 2 >= cx) return f; return s1 + 4; });
      const cells = cols.map((cx, i) => {
        const dash = css(h('div', 'cell dash'), { left: cx + 'px' }), c = css(h('div', 'cell ai'), { left: cx + 'px' }), m = h('div', 'mask'), sp = h('span', 'ch');
        sp.textContent = r.cells[i]; m.append(sp); c.append(m); row.append(dash, c); return { dash, sp, at: litAt[i] };
      });
      const resAt = r.resultAt ?? s1 + 1, sec = css(h('div', 'cell sec', r.result), { left: res + 'px' }); row.append(sec);
      const trail = css(h('div', 'trail'), { left: x0 + 'px', top: (rowTop(ri) + 98) + 'px' }); n.append(trail);
      ups.push(f => {
        row.style.display = f >= at ? '' : 'none';
        lchars.forEach((s, i) => { s.style.transform = `translateY(${(1 - EASE.out((f - at - i * 1.2) / 14)) * 118}%)`; });
        for (const c of cells) { c.dash.style.opacity = f < c.at ? clamp((f - at - 4) / DUR.fast) : 0; c.sp.style.transform = `translateY(${(1 - EASE.out((f - c.at) / 10)) * 118}%)`; }
        sec.style.opacity = EASE.out((f - resAt) / DUR.fast); sec.style.transform = `translate(-50%,-50%) scale(${.6 + .4 * EASE.spring((f - resAt) / 16)})`;
        trail.style.display = f >= s0 ? '' : 'none'; trail.style.width = Math.max(0, phX(f) - x0) + 'px';
      });
      sweeps.push({ ri, s0, s1, phX, y: rowTop(ri) + 22 });
    });
    custom({ f0, f1, node: n, update: f => ups.forEach(u => u(f)) });
    for (const s of sweeps) box({ f0: s.s0 - 6, f1, parent: n, rect: f => [s.phX(f), s.y, 4, 60], radius: 2, opacity: track([[s.s0 - 4, 0], [s.s0, 1, 'out'], [s.s1 + 1, 1], [s.s1 + 7, 0, 'in']]), style: { background: Y }, blur: true });
    return { node: n, sweeps };
  }

  // 分段选择器：黄色指示块跟着口播滑到当前选项；可在 morph 时把指示块交给下一个组件（例如压成标尺）
  function selector({ cx, cy, w = 720, h: H = 104, options, picks, exitAt, morph, size = 42 }) {
    const at = picks[0], left = cx - w / 2, top = cy - H / 2, segW = (w - 16) / options.length, ih = H - 16;
    const seg = i => [left + 8 + i * segW, top + 8, segW, ih];
    const c = css(h('div', 'el segc'), { left: left + 'px', top: top + 'px', width: w + 'px', height: H + 'px' });
    custom({ f0: at, f1: exitAt + DUR.fast, node: c, update(f) {
      const p = EASE.out((f - at) / 14); let op = clamp((f - at) / DUR.fast); if (f >= exitAt) op *= 1 - EASE.in((f - exitAt) / DUR.fast);
      c.style.opacity = op; c.style.transform = `translateY(${(1 - p) * 36}px)`;
    } });
    const keys = [[at + 2, grow(seg(0), -6)], [at + 12, seg(0), 'out']];
    for (let k = 1; k < picks.length; k++) keys.push([picks[k] - 2, seg(k - 1)], [picks[k] + 8, seg(k), 'move']);
    const last = seg(picks.length - 1), rk = [[at + 2, ih / 2]];
    if (morph) { keys.push([morph.at, last], [morph.at + 18, morph.rect, 'move']); rk.push([morph.at, ih / 2], [morph.at + 18, morph.rect[3] / 2, 'move']); }
    const ind = track(mono(keys));
    box({ f0: at + 2, f1: morph ? morph.f1 : exitAt + DUR.fast, rect: ind, radius: track(rk), opacity: track([[at + 2, 0], [at + 8, 1, 'out']]), style: { background: Y }, blur: true });
    options.forEach((s, i) => {
      const r = seg(i);
      text({ text: s, x: r[0] + r[2] / 2, y: cy - 27, size, align: 'center', f0: at, f1: exitAt + DUR.fast, at: at + 4 + i * 2, stagger: 1.5, exitAt, ls: '0',
        colorFn: f => { if (f < at + 2) return 'rgba(244,244,242,.62)'; const q = ind(f), ov = clamp((Math.min(q[0] + q[2], r[0] + r[2]) - Math.max(q[0], r[0])) / r[2]);
          return `rgba(${lerp(244, 17, ov)},${lerp(244, 17, ov)},${lerp(242, 17, ov)},${lerp(.62, 1, ov)})`; } });
    });
    return { indicator: ind, seg };
  }

  // 标尺：通常接住上一个组件交来的黄色细线；刻度从中心向两边出现
  function ruler({ rect, ticks = 10, ticksAt, label, labelY, labelSize = 128, labelAt, f0, f1 }) {
    const [x, y, w] = rect;
    if (label) text({ text: label, x: x + w / 2, y: labelY, size: labelSize, align: 'center', f0, f1, at: labelAt, stagger: 2, ls: '0', shadow: '0 4px 30px rgba(0,0,0,.6)' });
    for (let k = 0; k <= ticks; k++) {
      const major = k === 0 || k === ticks || k * 2 === ticks, hgt = major ? 26 : 13, at = ticksAt + Math.abs(k - ticks / 2);
      box({ f0, f1, rect: f => [x + k * w / ticks - 1, y + 4, 2, hgt * EASE.out((f - at) / 8)], style: { background: major ? Y : 'rgba(255,255,255,.55)' } });
    }
  }

  // 章节标题：大字遮罩上推建立，再缩成下一镜左上角的段落角标（不消失）
  function chapter({ text: s, size = 150, cx = 540, y, at, f0, f1, demote }) {
    const n = [...s].length, x = cx - (n * size + .08 * size) / 2, d1 = demote.at + (demote.dur || 16);
    text({ text: s, x, y, size, f0, f1, at, stagger: 2, ls: '0',
      tx: track([[demote.at, 0], [d1, demote.x - x, 'move']]), ty: track([[demote.at, 0], [d1, demote.y - y, 'move']]), scale: track([[demote.at, 1], [d1, demote.scale, 'move']]) });
    const uy = y + size * 1.4, th = Math.floor(size * demote.scale * .9), g1 = Math.min(at + 22, demote.at);   // 缩小前没画完下划线时，提前收尾
    box({ f0: at + 4, f1, rect: track([[at + 6, [cx, uy, 0, 6]], [g1, [cx - 120, uy, 240, 6], 'out'], [demote.at, [cx - 120, uy, 240, 6]], [d1, [demote.x - 24, demote.y + 7, 6, th], 'move']]),
      radius: 3, style: { background: Y }, blur: true });
  }

  // 原文高亮（挂在图片 media.marks 上，使用原图坐标，跟相机一起运动）：一条高亮按口播移动，离开处留细线
  function docMarks({ rects, seq }) {
    return inner => {
      const seen = new Set(), traces = [];
      for (let k = 1; k < seq.length; k++) { const ri = seq[k - 1][1]; if (seen.has(ri)) continue; seen.add(ri); const r = rects[ri];
        const d = css(h('div', 'trace'), { left: r[0] + 'px', top: (r[1] + r[3] - 2.5) + 'px', width: r[2] + 'px', height: '2.5px', opacity: 0 }); inner.append(d); traces.push({ d, f: seq[k][0] }); }
      const hl = h('div', 'hlx'); inner.append(hl);
      const r0 = rects[seq[0][1]], keys = [[seq[0][0], [r0[0], r0[1], 0, r0[3]]], [seq[0][0] + 10, r0, 'out']];
      for (let k = 1; k < seq.length; k++) keys.push([seq[k][0], rects[seq[k - 1][1]]], [seq[k][0] + 12, rects[seq[k][1]], 'move']);
      const rect = track(mono(keys));
      return f => {
        hl.style.display = f >= seq[0][0] ? 'block' : 'none'; const r = rect(f);
        css(hl, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' });
        for (const t of traces) t.d.style.opacity = f >= t.f ? .55 * EASE.out((f - t.f) / DUR.med) : 0;
      };
    };
  }

  // 人物/选项卡：同一个黄框在卡之间移动（带运动模糊），未选中的卡变暗；'all' 时黄框张开包住全部
  function picker({ x, y, w, h: H, gap, items, enterAt, picks, f0, f1 }) {
    const R = i => [x + i * (w + gap), y, w, H], I = i => grow(R(i), 7), all = [x - 7, y - 7, items.length * w + (items.length - 1) * gap + 14, H + 14];
    const states = [[f0, null], ...picks];
    items.forEach(([nm, rl], i) => {
      const n = h('div', 'el card', `<div class="nm">${nm}</div><div class="rl mute">${rl}</div><div class="rl hot">${rl}</div>`), r = R(i), hot = n.querySelector('.hot');
      css(n, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' });
      const opOf = a => a === null || a === 'all' || a === i ? 1 : .38, ok = [[states[0][0], 1]], hk = [[states[0][0], 0]];
      for (let k = 1; k < states.length; k++) {
        const [fk, a] = states[k], pa = states[k - 1][1];
        ok.push([fk, opOf(pa)], [fk + 8, opOf(a), 'out']); hk.push([fk, pa === i ? 1 : 0], [fk + 8, a === i ? 1 : 0, 'out']);
      }
      const op = track(ok), hotOp = track(hk), at = enterAt + 3 * i;
      custom({ f0, f1, node: n, update(f) {
        const p = EASE.out((f - at) / 16); n.style.transform = `translateY(${(1 - p) * 48}px)`;
        n.style.opacity = clamp((f - at) / DUR.fast) * op(f); hot.style.opacity = hotOp(f);
      } });
    });
    const rectOf = a => a === 'all' ? all : I(a), [p0, a0] = picks[0], keys = [[p0, grow(I(a0), 10)], [p0 + 10, I(a0), 'out']];
    for (let k = 1; k < picks.length; k++) {
      const [fk, a] = picks[k], pa = picks[k - 1][1], far = a === 'all' || Math.abs(a - pa) > 1;
      keys.push([fk, rectOf(pa)], [fk + (far ? 14 : 12), rectOf(a), 'move']);
    }
    box({ f0: p0, f1, cls: 'ind', blur: true, radius: 28, opacity: track([[p0, 0], [p0 + 6, 1, 'out']]), rect: track(mono(keys)) });
  }

  // 结论字：多行遮罩上推，强调词用唯一强调色；可在指定词下画线（位置按实际字形测量）
  function lockup({ lines, x, y, size = 168, leading = 180, f0, f1, underline }) {
    const made = lines.map((ln, i) => text({ parts: ln.parts, x, y: y + i * leading, size, f0, f1, at: ln.at, stagger: 2, shadow: SHADOW }));
    if (!underline) return;
    const { line, part, at } = underline, start = lines[line].parts.slice(0, part).reduce((a, p) => a + [...p[0]].length, 0), len = [...lines[line].parts[part][0]].length;
    let geo = null;
    const measure = () => { const cs = made[line].chars, a = cs[start], b = cs[start + len - 1];
      return [x + a.offsetLeft, y + line * leading + Math.round(size * 1.15), b.offsetLeft + b.offsetWidth - a.offsetLeft]; };
    box({ f0: at, f1, radius: 3, style: { background: Y }, rect: f => { geo ||= measure(); return [geo[0], geo[1], geo[2] * EASE.out((f - at) / DUR.med), 7]; } });
  }

  window.C = { VERSION: '0.1.0', grow, tag, scanTable, selector, ruler, chapter, docMarks, picker, lockup };
})();
