'use strict';
// 一亿包装版 yiyi-packaging 1.2.0 运行时：源自基准案例 v04 的运行时（v11_runtime，审片接受）。
// 每帧状态只由帧号决定（可任意正反 seek）。相对 v11：大数字海报 bignum（原 poster12）的文字改为参数；style.css 去掉 will-change；seekFrame 每帧重建栅格。
(() => {
  const D = document, FPS = 30, errors = [];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = p => 1 - Math.pow(1 - clamp(p), 3);
  const prEase = p => { p = clamp(p); return 1 - Math.pow(1 - p, 3.2); };
  const back = p => { p = clamp(p); const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
  const h = (tag, cls, html) => { const e = D.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let plan, frame = 0, ready = false, CW = 1080, CH = 1920;   // 2.0.0：画布取 plan.canvas；没有该字段的旧工程按竖版
  // 1.2.0：效果库扩展（three3d.js + fx/registry.json）。plan 里出现核心类型以外的元素时才动态加载，旧工程不加载、不受影响。
  const CORE = ['chrome', 'chapter', 'bubble', 'chip', 'numcard', 'bar', 'vcards', 'poster', 'stamp', 'tag', 'pip', 'strike', 'timeline', 'bignum', 'poster12', 'matrix', 'button'];
  let x3 = null; const isX = t => !!x3 && x3.TYPES.includes(t);
  const sceneEls = new Map(), elNodes = [];

  function sceneAt(f) { return plan.scenes.find(s => f >= s.f0 && f < s.f1); }
  function camAt(cam, f) {
    let a = cam[0], z = cam[0];
    for (const k of cam) { if (k[0] <= f) a = k; if (k[0] >= f) { z = k; break; } z = k; }
    const p = a === z ? 0 : ease((f - a[0]) / (z[0] - a[0]));
    return a[1].map((v, i) => v + (z[1][i] - v) * p);
  }

  function buildScene(s) {
    const root = h('div', 'layer scene'); root.style.display = 'none';
    s._media = s.media.map(m => {
      const box = h('div', 'media' + (m.border ? ' bordered' : ''));
      Object.assign(box.style, { left: m.box[0] + 'px', top: m.box[1] + 'px', width: m.box[2] + 'px', height: m.box[3] + 'px', borderRadius: (m.radius || 0) + 'px' });
      const inner = h('div'); inner.style.position = 'absolute'; inner.style.transformOrigin = '0 0';
      const img = h('img'); inner.append(img); box.append(inner);
      if (m.kind === 'video') { img.style.width = m.box[2] + 'px'; img.style.height = m.box[3] + 'px'; }
      else { img.src = m.src; img.style.width = m.iw + 'px'; img.style.height = m.ih + 'px'; inner.style.width = m.iw + 'px'; inner.style.height = m.ih + 'px'; }
      if (m.filter) box.style.filter = m.filter;
      const hls = (m.highlights || []).map(([f, r]) => { const d = h('div', 'hl ' + (m.hl || 'marker')); Object.assign(d.style, { left: r[0] + 'px', top: r[1] + 'px', height: r[3] + 'px' }); inner.append(d); return { f, r, d }; });
      let tf = null;
      if (m.tech) {   // 2.8.2 科技感描边：发丝边常驻 → 入场一段橙光沿边走一圈 → 落定橙渐变细边 + 底边橙光（一亿 12-04“带圆框的，可以加一些描边，做一些科技感的描边”）
        const W = m.box[2], H = m.box[3], r = Math.max(0, (m.radius || 0) - 0.75), gid = 'tfg' + s.id + '_' + m.asset;
        const svg = `<svg class="tf" width="${W}" height="${H}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7882F"/><stop offset="1" stop-color="#EE5A36"/></linearGradient>
<linearGradient id="${gid}b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F7882F" stop-opacity="0"/><stop offset=".3" stop-color="#F7882F"/><stop offset=".7" stop-color="#EE5A36"/><stop offset="1" stop-color="#EE5A36" stop-opacity="0"/></linearGradient></defs>
<rect class="hair" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="${r}" fill="none" stroke="rgba(29,29,31,.10)" stroke-width="1.5"/>
<rect class="rest" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="${r}" fill="none" stroke="url(#${gid})" stroke-width="1.5" opacity="0"/>
<rect class="run" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="${r}" fill="none" stroke="url(#${gid})" stroke-width="2.4" pathLength="1" stroke-dasharray=".22 .78" stroke-linecap="round" opacity="0"/>
<rect class="bot" x="${W * 0.1}" y="${H - 2}" width="${W * 0.8}" height="2" fill="url(#${gid}b)" opacity="0"/></svg>`;
        box.insertAdjacentHTML('beforeend', svg); const q = box.querySelector('svg.tf');
        tf = { rest: q.querySelector('.rest'), run: q.querySelector('.run'), bot: q.querySelector('.bot'), start: m.tech === true ? 0 : (m.tech.start || 0) };
      }
      root.append(box);
      return { m, box, inner, img, hls, tf };
    });
    return root;
  }
  function updateScene(s, f) {
    const local = f - s.f0;
    for (const o of s._media) {
      const m = o.m;
      if (m.kind === 'video') {
        const i = Math.min(local, m.count - 1) + 1;
        const src = `${m.dir}/${String(i).padStart(5, '0')}.jpg`;
        if (o.img.getAttribute('src') !== src) o.img.setAttribute('src', src);
      } else {
        const r = camAt(m.camera, f), bw = m.box[2], bh = m.box[3];
        const sc = Math.max(bw / r[2], bh / r[3]);
        const tx = -r[0] * sc + (bw - r[2] * sc) / 2, ty = -r[1] * sc + (bh - r[3] * sc) / 2;
        o.inner.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`;
        for (const hl of o.hls) { const q = clamp((f - hl.f) / 8); hl.d.style.display = f >= hl.f ? 'block' : 'none'; hl.d.style.width = (hl.r[2] * ease(q)) + 'px'; }
      }
      if (o.tf) {
        const t = local - o.tf.start, k = (a, b) => clamp((t - a) / (b - a));
        const tr = k(4, 40), seg = Math.min(k(4, 10), 1 - k(34, 44));
        o.tf.run.setAttribute('stroke-dashoffset', String(-(tr < .5 ? 4 * tr * tr * tr : 1 - Math.pow(-2 * tr + 2, 3) / 2)));
        o.tf.run.setAttribute('opacity', String(Math.max(0, seg)));
        o.tf.rest.setAttribute('opacity', String(0.55 * ease(k(28, 46))));
        o.tf.bot.setAttribute('opacity', String(ease(k(30, 48))));
      }
      if (s.whip && local < 7) {
        const p = ease(local / 7); o.box.style.transform = `translateX(${-260 * (1 - p)}px)`;
        D.getElementById('whipblur').setAttribute('stdDeviation', `${46 * (1 - p)} 0`); o.box.style.filter = (m.filter || '') + ' url(#whip)';
      } else if (m.cam25d) {
        // 2.2.0：连续 2.5D 空间摄像机透视运镜（glide_right / glide_left / orbit_tilt / dolly_push / kitchen_hold / fullbleed_push / fullbleed_pull）
        const c = m.cam25d === true ? {} : (typeof m.cam25d === 'string' ? { preset: m.cam25d } : m.cam25d);
        const preset = c.preset || 'glide_right';
        const dur = Math.max(1, (s.f1 - s.f0) - 1);
        const prog = clamp(local / dur), sm = prog * prog * (3 - 2 * prog), inP = prEase(local / (c.enterFrames || 22));
        let rx0 = 6.2, rx1 = 1.6, ry0 = -7.2, ry1 = 3.2, rz0 = -1.2, rz1 = 0.5, sc0 = 0.99, sc1 = 1.055, dx0 = 0, dx1 = 0, dy0 = 0, dy1 = 0;
        if (preset === 'glide_left')         { rx0 = 6.0; rx1 = 1.6; ry0 = 7.2;  ry1 = -3.2; rz0 = 1.1;  rz1 = -0.5; sc0 = 0.99;  sc1 = 1.055; }
        else if (preset === 'orbit_tilt')    { rx0 = 8.2; rx1 = 2.0; ry0 = 6.2;  ry1 = -3.4; rz0 = 1.2;  rz1 = -0.6; sc0 = 0.985; sc1 = 1.05;  }
        else if (preset === 'dolly_push')    { rx0 = 8.4; rx1 = 1.8; ry0 = -6.4; ry1 = 2.4;  rz0 = -1.3; rz1 = -0.4; sc0 = 0.985; sc1 = 1.075; }
        else if (preset === 'kitchen_hold')  { rx0 = 5.4; rx1 = 1.4; ry0 = -5.2; ry1 = 2.8;  rz0 = -0.8; rz1 = 0.4;  sc0 = 0.99;  sc1 = 1.055; }
        else if (preset === 'fullbleed_push'){ rx0 = 1.8; rx1 = 0.0; ry0 = -2.2; ry1 = 1.6;  rz0 = -0.4; rz1 = 0.3;  sc0 = 1.055; sc1 = 1.125; }
        else if (preset === 'fullbleed_pull'){ rx0 = 0.0; rx1 = 1.6; ry0 = 2.0;  ry1 = -1.8; rz0 = 0.3;  rz1 = -0.3; sc0 = 1.125; sc1 = 1.055; }
        if (Array.isArray(c.rx))    [rx0, rx1] = c.rx;
        if (Array.isArray(c.ry))    [ry0, ry1] = c.ry;
        if (Array.isArray(c.rz))    [rz0, rz1] = c.rz;
        if (Array.isArray(c.scale)) [sc0, sc1] = c.scale;
        if (Array.isArray(c.dx))    [dx0, dx1] = c.dx;
        if (Array.isArray(c.dy))    [dy0, dy1] = c.dy;
        const isFull = preset.startsWith('fullbleed');
        const rx = rx0 + (rx1 - rx0) * sm + (isFull ? 0 : 2.8 * (1 - inP));
        const ry = ry0 + (ry1 - ry0) * sm;
        const rz = rz0 + (rz1 - rz0) * sm;
        const sc = sc0 + (sc1 - sc0) * sm - (isFull ? 0 : 0.025 * (1 - inP));
        const tx = dx0 + (dx1 - dx0) * sm;
        const ty = dy0 + (dy1 - dy0) * sm + (isFull ? 0 : 22 * (1 - inP));
        o.box.style.transformOrigin = '50% 50%';
        o.box.style.transform = `perspective(${Number(c.perspective || 1320)}px) translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) scale(${sc.toFixed(5)})`;
        o.box.style.filter = m.filter || 'none';
      } else { o.box.style.transform = 'none'; o.box.style.filter = m.filter || 'none'; }
    }
  }

  const SPARK = '<svg viewBox="-50 -50 100 100" width="90" height="90"><path d="M0-48C4-10 10-4 48 0 10 4 4 10 0 48-4 10-10 4-48 0-10-4-4-10 0-48Z" fill="#fff"/><circle r="9" fill="#fff" opacity=".9"/></svg>';
  function chromeHTML(text, en, size) { return `<div class="zh" style="font-size:${size}px">${esc(text)}</div>${en ? `<div class="en">${esc(en)}</div>` : ''}`; }
  function place(n, x, y) { n.style.left = x + 'px'; n.style.top = y + 'px'; }

  function build(e) {
    let n, st = {};
    switch (e.type) {
      case 'chrome': n = h('div', 'el chrome', chromeHTML(e.text, e.en, e.size)); place(n, e.x, e.y);
        if (e.sparkle) { const sp = h('div', 'spark', SPARK); sp.style.left = '-40px'; sp.style.top = '-30px'; n.append(sp); st.sp = sp; } st.zh = n.querySelector('.zh'); break;
      case 'chapter': n = h('div', 'el chapter');
        n.innerHTML = `<div class="tone"></div><svg class="ring" viewBox="0 0 800 800"><defs><linearGradient id="rg${e.f0}" x2="1" y2="1"><stop stop-color="#9ec9ff" stop-opacity=".9"/><stop offset=".5" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#9ec9ff" stop-opacity=".9"/></linearGradient></defs><circle cx="400" cy="400" r="380" fill="none" stroke="url(#rg${e.f0})" stroke-width="5"/><circle cx="400" cy="400" r="340" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="2" stroke-dasharray="4 14"/></svg><div class="ttl chrome">${chromeHTML(e.text, e.en, 190)}</div>`;
        st.noCenter = true; st.ring = n.querySelector('.ring'); st.ttl = n.querySelector('.ttl'); st.zh = n.querySelector('.zh'); break;
      case 'bubble': n = h('div', 'el bubble', `<div class="zh">${esc(e.text)}</div><div class="en">${esc(e.en)}</div>`);
        Object.assign(n.style, { width: e.r * 2 + 'px', height: e.r * 2 + 'px', background: `radial-gradient(circle at 34% 28%, rgba(255,255,255,.55) 0, ${e.color} 38%, ${e.color} 62%, #0b0b0e 100%)` }); place(n, e.x, e.y); break;
      case 'chip': n = h('div', 'el chip', `<div class="zh">${esc(e.text)}</div><div class="en">${esc(e.en || '')}</div>`); n.style.background = `linear-gradient(180deg, ${e.color}, #141416)`; place(n, e.x, e.y); break;
      case 'numcard': n = h('div', 'el numcard', `<div class="t">${esc(e.title)}</div><div class="en">${esc(e.en)}</div><div class="panel" style="height:${e.small ? 104 : 120}px"><div class="v" style="font-size:${e.small ? 76 : 96}px">${esc(e.value)}</div></div>${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}`);
        n.style.width = e.w + 'px'; place(n, e.x, e.y); break;
      case 'bar': {
        n = h('div', 'el bar'); n.style.width = e.w + 'px'; n.style.left = e.x + 'px'; n.style.top = e.y + 'px';
        if (e.header) { const hd = h('div', 'hdr', e.header.map(t => `<div>${esc(t)}</div>`).join('')); if (e.rows.some(v => v.pill)) hd.style.paddingRight = '250px'; n.append(hd); }
        st.rows = e.rows.map(r => {
          const row = h('div', 'row'), lab = h('div', 'lab', `<div class="zh">${esc(r.label)}</div><div class="en">${esc(r.en)}</div>`);
          lab.style.background = `linear-gradient(135deg, ${r.color}, ${r.color}99)`; const cells = h('div', 'cells'); if (e.rows.some(v => v.pill)) cells.style.paddingRight = '250px'; row.append(lab, cells);
          const cs = r.cells.map(c => { const d = h('div', 'cell' + (c.kind === 'chip' ? ' chip' : '')); cells.append(d); return { c, d }; });
          let pill = null; if (r.pill) { pill = h('div', 'pill', esc(r.pill.text)); pill.style.background = r.pill.color; cells.append(pill); }
          n.append(row); return { r, row, cs, pill };
        }); break; }
      case 'vcards': {
        n = h('div', 'el'); const W = e.cards.length * e.w + (e.cards.length - 1) * e.gap; Object.assign(n.style, { width: W + 'px', height: e.h + 'px' }); place(n, e.x, e.y);
        st.cards = e.cards.map((c, i) => { const d = h('div', 'vcard on', `<div class="zh">${esc(c.title)}</div><div class="en">${esc(c.en)}</div><div class="ic">${esc(c.icon)}</div><div class="role">${esc(c.role)}</div>`);
          Object.assign(d.style, { left: i * (e.w + e.gap) + 'px', top: 0, width: e.w + 'px', height: e.h + 'px' }); n.append(d); return { c, d }; }); break; }
      case 'poster': n = h('div', 'el poster', `<div class="en">${esc(e.en)}</div><div class="zh">${esc(e.text)}</div>`); Object.assign(n.style, { width: e.w + 'px', height: e.h + 'px' }); place(n, e.x, e.y); break;
      case 'stamp': n = h('div', 'el stamp', esc(e.text)); place(n, e.x, e.y); break;
      case 'tag': { n = h('div', 'el tag', esc(e.text)); const s = plan.scenes.find(v => v.id === e.scene), b = s.light ? [0, 0, CW, CH] : s.media[0].box;   // 2.8.2 白底镜头角标贴屏幕角，不压在卡片上
        n.style.left = (b[0] + 18) + 'px'; n.style.top = (s.light ? 4 : Math.max(b[1] + 18, 96)) + 'px'; st.noCenter = true; break; }
      case 'pip': n = h('div', 'el pip', `<img src="assets/${e.img}.png">`); Object.assign(n.style, { width: e.d + 'px', height: e.d + 'px' }); place(n, e.x, e.y); break;
      case 'strike': n = h('div', 'el strike', `${esc(e.text)}<div class="line"></div>`); place(n, e.x, e.y); st.line = n.querySelector('.line'); break;
      case 'timeline': {
        n = h('div', 'el tline'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: '260px' }); st.noCenter = true;
        st.axis = h('div', 'axis'); n.append(st.axis);
        st.nodes = e.items.map((it, i) => { const d = h('div', 'node', `<div class="dot"></div><div class="date">${esc(it.date)}</div><div class="txt">${esc(it.text)}</div>`); d.style.left = (e.w * (0.18 + 0.64 * i / Math.max(1, e.items.length - 1))) + 'px'; n.append(d); return { it, d }; }); break; }
      case 'bignum': case 'poster12': n = h('div', 'el p12'); st.noCenter = true;
        n.innerHTML = `<div class="tone"></div><svg class="burst" viewBox="-100 -100 200 200"><polygon fill="#f3c6b8" points="${Array.from({ length: 28 }, (_, i) => { const a = i * Math.PI / 14, r = i % 2 ? 62 : 98; return (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1); }).join(' ')}"/></svg><div class="en">${esc(e.en || '')}</div><div class="num">${esc(e.num)}</div><div class="unit">${esc(e.unit)}</div>${e.badge ? `<div class="x">${esc(e.badge)}</div>` : ''}`;
        st.burst = n.querySelector('.burst'); st.num = n.querySelector('.num'); break;
      case 'matrix': {
        n = h('div', 'el matrix'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px' }); st.noCenter = true;
        const plate = h('div', 'plate'); n.append(plate); st.plate = plate;
        plate.append(h('div', 'hdr', `<div style="width:270px">${esc(e.header[0])}</div><div style="flex:1">${esc(e.header[1])}</div><div style="flex:1">${esc(e.header[2])}</div>`));
        st.rows = e.rows.map(r => {
          const row = h('div', 'row', `<div class="who" style="background:linear-gradient(135deg,${r.color},${r.color}99)">${esc(r.who)}</div><div class="step">${r.step === '?' ? '<div class="q">?</div>' : `<div class="val red">${esc(r.step)}</div>`}</div><div class="ans">${r.ans === '?' ? '<div class="q">?</div>' : `<div class="val">✓ ${esc(r.ans)}</div>`}</div>`);
          plate.append(row); return { r, row, qs: [...row.querySelectorAll('.q')] };
        }); break; }
      case 'button': n = h('div', 'el btn', `<div class="glow"></div><div class="face">${esc(e.text)}</div>`); place(n, e.x, e.y); st.face = n.querySelector('.face'); st.glow = n.querySelector('.glow'); break;
      default: if (isX(e.type)) ({ n, st } = x3.build(e)); else { errors.push('未知元素 ' + e.type); n = h('div'); }
    }
    D.getElementById('els').append(n); elNodes.push({ e, n, st });
  }

  function update(o, f) {
    const { e, n, st } = o, vis = f >= e.f0 && f < e.f1; n.style.display = vis ? '' : 'none'; if (!vis) return;
    const l = f - e.f0, sc0 = sceneAt(e.f1 - 1), cutExit = sc0 && sc0.f1 === e.f1;
    let s = 1, dy = 0, op = 1;
    const enter = e.enter || ((['bar', 'matrix', 'timeline', 'bignum', 'poster12', 'chapter', 'tag', 'vcards'].includes(e.type) || isX(e.type)) ? 'none' : 'pop');
    if (enter === 'pop') { const p = clamp(l / 9); s = 0.35 + 0.65 * back(p); op = clamp(p * 2.2); }
    if (enter === 'drop') { const p = ease(l / 9); dy = -90 * (1 - p); op = p; }
    if (!cutExit) { const left = e.f1 - f; if (left < 6) { op *= left / 6; s *= 0.94 + 0.06 * left / 6; } }
    const center = st.noCenter || e.type === 'bar' ? '' : 'translate(-50%,-50%) ';
    let extra = '';
    switch (e.type) {
      case 'chrome': case 'chapter': {
        const p = clamp(l / 26); st.zh.style.backgroundPosition = `${100 - 100 * ease(p)}% 0, 0 0`;
        if (st.sp) { st.sp.style.transform = `scale(${0.4 + 0.8 * Math.abs(Math.sin(l / 7))}) rotate(${l * 3}deg)`; }
        if (e.type === 'chapter') { const q = ease(l / 10); st.ttl.style.transform = `scale(${1.28 - 0.28 * q})`; st.ttl.style.filter = `blur(${12 * (1 - q)}px)`; st.ttl.style.opacity = String(q); st.ring.style.transform = `rotate(${l * 0.8}deg) scale(${0.85 + 0.15 * q})`; }
        break; }
      case 'bubble': dy += 9 * Math.sin((l + e.x) / 11); break;
      case 'bar': {
        const p = ease(l / 8); dy = 60 * (1 - p); op *= p;
        for (const R of st.rows) {
          const shown = f >= R.r.f0; R.row.style.display = shown ? 'flex' : 'none'; if (!shown) continue;
          const q = ease((f - R.r.f0) / 8); R.row.style.transform = `translateX(${-50 * (1 - q)}px)`; R.row.style.opacity = String(q * (R.r.dim_at && f >= R.r.dim_at ? 0.42 : 1));
          R.row.style.filter = R.r.dim_at && f >= R.r.dim_at ? 'saturate(.2)' : 'none';
          for (const C of R.cs) {
            const on = f >= C.c.f; C.d.className = 'cell' + (C.c.kind === 'chip' ? ' chip' : '') + (on ? ' on' : ''); C.d.textContent = on ? C.c.text : '';
            C.d.style.background = on ? ({ hand: 'radial-gradient(circle at 35% 30%,#ff8a7a,#b3363a 60%,#5a1418)', ai: 'radial-gradient(circle at 35% 30%,#8cf0a8,#2f8f5b 60%,#103d24)' }[C.c.kind] || `linear-gradient(180deg,${R.r.color},#121614)`) : 'transparent';
            C.d.style.transform = on ? `scale(${0.4 + 0.6 * back(clamp((f - C.c.f) / 7))})` : 'none';
          }
          if (R.pill) { const pv = f >= R.r.pill.f; R.pill.style.display = pv ? '' : 'none'; if (pv) R.pill.style.transform = `scale(${0.3 + 0.7 * back(clamp((f - R.r.pill.f) / 7))})`; }
        }
        n.style.transform = `translateY(${dy}px)`; n.style.opacity = String(op); return; }
      case 'vcards':
        { let state = e.states[0][1]; for (const [sf, sv] of e.states) if (f >= sf) state = sv;
          st.cards.forEach((C, i) => { const q = clamp((f - C.c.f0) / 9); C.d.style.opacity = String(f >= C.c.f0 ? clamp(q * 2) : 0); C.d.className = 'vcard ' + state[i];
            C.d.style.transform = `translateY(${60 * (1 - ease(q))}px) scale(${state[i] === 'lit' ? 1.07 : 1})`; }); break; }
      case 'stamp': { const p = clamp(l / 6); s = 2.2 - 1.2 * ease(p); op = clamp(p * 1.5); extra = ` rotate(${e.rot}deg)`; if (l >= 6 && l < 10) dy = (l % 2 ? 4 : -4); break; }
      case 'poster': extra = ' rotate(-3deg)'; break;
      case 'strike': st.line.style.width = (f >= e.fs ? (n.offsetWidth - 40) * ease((f - e.fs) / 6) : 0) + 'px'; break;
      case 'timeline': { st.axis.style.width = (e.w * ease(l / 18)) + 'px';
        for (const N of st.nodes) { const v = f >= N.it.f; N.d.style.opacity = v ? '1' : '0'; N.d.style.transform = v ? `scale(${0.4 + 0.6 * back(clamp((f - N.it.f) / 8))})` : 'none'; } break; }
      case 'bignum': case 'poster12': { st.burst.style.transform = `rotate(${l * 0.6}deg)`; const p = ease(l / 7); st.num.style.transform = `scale(${1.5 - 0.5 * p}) rotate(${-4 * (1 - p)}deg)`; break; }
      case 'matrix': { const p = ease(l / 12); st.plate.style.transform = `translateX(${200 * (1 - p)}px) rotateY(-16deg) rotateX(8deg)`; st.plate.style.opacity = String(p);
        for (const R of st.rows) { const v = f >= R.r.f0, q = ease((f - R.r.f0) / 8); R.row.style.opacity = v ? String(q) : '0'; R.row.style.transform = `translateX(${70 * (1 - q)}px)`;
          for (const qd of R.qs) qd.style.transform = f >= e.pulse ? `scale(${1 + 0.16 * Math.abs(Math.sin((f - e.pulse) / 5))})` : 'none';
          for (const qd of R.qs) qd.style.borderColor = f >= e.pulse ? '#ffd400' : ''; }
        break; }
      case 'button': { const k = f - e.fp; let press = 0; if (k >= 0 && k < 3) press = k / 3; else if (k >= 3 && k < 9) press = 1 - (k - 3) / 6;
        st.face.style.transform = `translateY(${16 * press}px)`; st.face.style.boxShadow = `0 ${22 - 16 * press}px 0 #6d0a0f, 0 ${30 - 10 * press}px 50px rgba(0,0,0,.6)`;
        const g = k >= 0 ? ((k % 36) / 36) : -1; if (g >= 0) { const d = 300 + 700 * ease(g); Object.assign(st.glow.style, { width: d + 'px', height: d + 'px', marginLeft: -d / 2 + 'px', marginTop: -d / 2 + 'px', opacity: String(1 - g), display: '' }); } else st.glow.style.display = 'none'; break; }
      default: if (isX(e.type)) x3.update(e, st, f, l);
    }
    n.style.transform = `${center}translateY(${dy}px) scale(${s})${extra}`; n.style.opacity = String(op);
  }

  function apply(f) {
    window.__xlFrame = f;   // 2026-11-25：给 three3d 的动态材质（流动星空）取帧号，保持只由帧号决定
    frame = Math.round(clamp(f, 0, plan.frames - 1)); const s = sceneAt(frame);
    if (!s) { errors.push('无镜头 ' + frame); return; }
    for (const v of plan.scenes) sceneEls.get(v.id).style.display = v === s ? 'block' : 'none';
    updateScene(s, frame);
    const bg = D.getElementById('bg'); bg.className = s.bg;
    D.getElementById('root').classList.toggle('light', !!s.light);   // 2.8.2 白底镜头
    bg.style.backgroundPosition = s.bg === 'dots' ? `${-26.4 * frame / FPS}px 0` : '';
    bg.style.transform = s.bg === 'bars' ? `translateX(${(frame % 2 ? 36 : -24)}px)` : 'none';
    D.getElementById('shade').style.display = s.media.some(m => m.box[3] >= CH * 0.78 && !s.chapter) ? 'block' : 'none';
    const cap = plan.captions.find(c => frame >= c.f0 && frame < c.f1), capEl = D.getElementById('cap');
    capEl.textContent = cap && s.bg !== 'bars' ? cap.text : ''; capEl.style.top = s.capY + 'px';
    for (const o of elNodes) update(o, frame);
  }
  async function settle() {
    const imgs = [...D.querySelectorAll('img')].filter(i => i.offsetParent !== null);
    await Promise.all(imgs.map(i => i.complete && i.naturalWidth ? null : i.decode().catch(() => errors.push('图片失败 ' + i.src))));
  }
  // 每帧截图前让画面树重建一次：浏览器会沿用上一帧的栅格再缩放，弹入元素在顺序渲染时会发虚，且正反 seek 不一致。
  window.seekFrame = async f => { await window.ready; apply(f); await settle(); const r = D.getElementById('root'); r.style.display = 'none'; void r.offsetHeight; r.style.display = ''; r.getBoundingClientRect(); return window.inspect(); };
  window.inspect = () => ({ frame, mediaReady: ready, fontsReady: D.fonts.status === 'loaded', errors: [...errors], scene: plan && sceneAt(frame)?.id });
  window.ready = (async () => {
    plan = await (await fetch('plan.json')).json();
    if (Array.isArray(plan.canvas)) [CW, CH] = plan.canvas;
    D.documentElement.style.setProperty('--W', CW + 'px'); D.documentElement.style.setProperty('--H', CH + 'px');
    D.getElementById('root').classList.toggle('land', CW > CH); window.CANVAS = [CW, CH];
    await Promise.all(['60px Title', '60px Sans', '60px Heavy'].map(x => D.fonts.load(x, '点阵AI转印稿0123456789$')));
    await D.fonts.ready;
    if (plan.elements.some(e => !CORE.includes(e.type))) { x3 = await import('./three3d.js'); await x3.init(plan); }
    for (const s of plan.scenes) { const el = buildScene(s); sceneEls.set(s.id, el); D.getElementById('scenes').append(el); }
    for (const e of plan.elements) build(e);
    apply(0); await settle(); ready = true; return true;
  })().catch(e => { errors.push(String(e)); throw e; });
})();
