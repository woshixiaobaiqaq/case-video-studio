'use strict';
// PR 插件动效运行时层（Demo 版，2026-12-02；v0.2 加图层：录制框/录像带/胶片/画框/光斑背景/标注线/底框标题/评论气泡；
// v0.3 加画面元素 el（爆闪/圈画/下划线/输入中气泡/打勾/打叉/加载圈/AI 声波）和逐字文字 ktext（上浮/弹出/数字跳码/高亮条））。
// 挂在一亿包装版 engine.js 之后，不改引擎本体。读 prmotion.json：{ presets: {id: {frames, tracks, static}}, items: [...] }。
// 每帧状态只由帧号决定（可任意正反 seek）。字幕 #cap 永远在最上层、不参与任何变换。
(() => {
  const D = document, W = () => (window.CANVAS || [1920, 1080])[0], H = () => (window.CANVAS || [1920, 1080])[1];
  let P = null, plan = null, sceneRoots = [], overlay = null, textNodes = [], bars = null, layers = [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const EASE = [0.4, 0, 0.2, 1];
  const ramp = (f, a, n) => bez(EASE, clamp((f - a) / n, 0, 1));          // a 起 n 帧 0→1
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // cubic-bezier(x1,y1,x2,y2) 在 x=p 处的 y
  function bez(e, p) {
    if (e === 'hold') return 0;
    if (!Array.isArray(e)) return p;
    const [x1, y1, x2, y2] = e;
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    let t = p;
    for (let i = 0; i < 8; i++) {
      const x = ((ax * t + bx) * t + cx) * t - p, d = (3 * ax * t + 2 * bx) * t + cx;
      if (Math.abs(x) < 1e-5) break; if (Math.abs(d) < 1e-6) break; t -= x / d;
    }
    t = clamp(t, 0, 1);
    if (Math.abs(((ax * t + bx) * t + cx) * t - p) > 1e-3) {
      let a = 0, b = 1; t = p;
      for (let i = 0; i < 30; i++) { const x = ((ax * t + bx) * t + cx) * t; if (x < p) a = t; else b = t; t = (a + b) / 2; }
    }
    return ((ay * t + by) * t + cy) * t;
  }
  function evalTrack(keys, l) {
    if (l <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [f0, v0, e] = keys[i], [f1, v1] = keys[i + 1];
      if (l <= f1) { const p = f1 > f0 ? (l - f0) / (f1 - f0) : 1; return v0 + (v1 - v0) * bez(e, p); }
    }
    return keys[keys.length - 1][1];
  }
  function sample(it, f) {
    const pr = P.presets[it.preset]; if (!pr) return null;
    const speed = it.speed || 1;
    let l = (f - it.start) * speed;
    if (it.reverse) l = pr.frames - l;
    const v = {};
    for (const [k, keys] of Object.entries(pr.tracks)) {
      if (it.drop && it.drop.includes(k)) continue;
      let x = evalTrack(keys, l);
      if ((k === 'tx' || k === 'ty') && it.rel) x -= it.rel === 'end' ? keys[keys.length - 1][1] : keys[0][1];
      if (it.amp && it.amp[k] !== undefined) {
        const base = { scale: 1, scaleX: 1, opacity: 1, bright: 1, contrast: 1, sat: 1 }[k] ?? 0;
        x = base + (x - base) * it.amp[k];
      }
      v[k] = x;
    }
    return v;
  }
  function compose(list) {
    const o = { tx: 0, ty: 0, scale: 1, scaleX: 1, rot: 0, skew: 0, opacity: 1, blur: 0, bright: 1, contrast: 1, sat: 1, hue: 0, invert: 0, rgb: 0, rotX: 0, rotY: 0, clipL: 0, clipT: 0, clipR: 0, clipB: 0, wipe: null };
    for (const v of list) {
      if (!v) continue;
      o.tx += v.tx || 0; o.ty += v.ty || 0; o.rot += v.rot || 0; o.skew += v.skew || 0; o.rotX += v.rotX || 0; o.rotY += v.rotY || 0;
      if (v.scale !== undefined) o.scale *= v.scale; if (v.scaleX !== undefined) o.scaleX *= v.scaleX;
      if (v.opacity !== undefined) o.opacity *= clamp(v.opacity, 0, 1);
      if (v.blur !== undefined) o.blur += Math.max(0, v.blur);
      if (v.bright !== undefined) o.bright *= v.bright; if (v.contrast !== undefined) o.contrast *= v.contrast;
      if (v.sat !== undefined) o.sat *= v.sat; if (v.hue !== undefined) o.hue += v.hue; if (v.invert !== undefined) o.invert = Math.max(o.invert, clamp(v.invert, 0, 1));
      for (const c of ['rgbR', 'rgbG', 'rgbB']) if (v[c] !== undefined) o.rgb = Math.max(o.rgb, Math.abs(v[c]));
      for (const c of ['clipL', 'clipT', 'clipR', 'clipB']) if (v[c] !== undefined) o[c] = Math.max(o[c], v[c]);
      if (v.wipe !== undefined) o.wipe = v.wipe;
    }
    return o;
  }
  function css(o, wipeRight) {
    const persp = (o.rotX || o.rotY) ? 'perspective(1600px) ' : '';
    const w = o.wipe !== null ? (wipeRight ? `inset(-20% ${(clamp(o.wipe, 0, 1) * 100).toFixed(2)}% -20% -5%)` : `inset(0 0 0 ${(o.wipe * 100).toFixed(2)}%)`) : '';
    return {
      transform: `${persp}translate(${o.tx.toFixed(2)}px,${o.ty.toFixed(2)}px) rotate(${o.rot.toFixed(3)}deg) rotateX(${o.rotX.toFixed(2)}deg) rotateY(${o.rotY.toFixed(2)}deg) skewX(${o.skew.toFixed(3)}deg) scale(${(o.scale * o.scaleX).toFixed(4)},${o.scale.toFixed(4)})`,
      filter: [o.blur > 0.05 ? `blur(${o.blur.toFixed(2)}px)` : '', Math.abs(o.bright - 1) > 0.002 ? `brightness(${o.bright.toFixed(3)})` : '', Math.abs(o.contrast - 1) > 0.002 ? `contrast(${o.contrast.toFixed(3)})` : '', Math.abs(o.sat - 1) > 0.002 ? `saturate(${o.sat.toFixed(3)})` : '', Math.abs(o.hue) > 0.2 ? `hue-rotate(${o.hue.toFixed(1)}deg)` : '', o.invert > 0.002 ? `invert(${o.invert.toFixed(3)})` : '',
        o.rgb > 0.3 ? `drop-shadow(${(o.rgb * 0.9).toFixed(1)}px 0 0 rgba(255,40,90,.55)) drop-shadow(${(-o.rgb * 0.9).toFixed(1)}px 0 0 rgba(40,220,255,.55))` : ''].join(' ').trim(),
      opacity: String(o.opacity),
      clip: (o.clipL || o.clipT || o.clipR || o.clipB) ? `inset(${(o.clipT * 100).toFixed(2)}% ${(o.clipR * 100).toFixed(2)}% ${(o.clipB * 100).toFixed(2)}% ${(o.clipL * 100).toFixed(2)}%)` : w,
    };
  }
  const active = (it, f) => f >= it.f0 && f < it.f1;
  const life = (it, f, inN = 8, outN = 8) => Math.min(ramp(f, it.f0, inN), 1 - ramp(f, it.f1 - outN, outN));
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }

  // ---------- 图层构建 ----------
  const mk = (cls, html) => { const e = D.createElement('div'); e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  function build() {
    sceneRoots = [...D.querySelectorAll('#scenes > .scene')];
    overlay = mk('layer'); overlay.id = 'prm';
    D.getElementById('root').insertBefore(overlay, D.getElementById('cap'));
    overlay.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute"><filter id="prmvhs" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/><feOffset in="r" dx="-6" result="r2"/>
<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g"/>
<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="b"/><feOffset in="b" dx="6" result="b2"/>
<feBlend in="r2" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b2" mode="screen"/></filter></svg>`);
    bars = mk('prm-bars', '<div class="t"></div><div class="b"></div>'); overlay.append(bars);
    const order = ['seq', 'recframe', 'vhs', 'callout', 'lower', 'bubble', 'el', 'ktext'];
    for (const it of [...P.items].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
      let n = null, st = {};
      switch (it.kind) {
        case 'seq': {   // 图片序列叠层（胶片划痕/灰尘、光斑）：scene 指定时插在该镜背景和卡片之间（背景层），否则整帧
          n = mk('prm-seq'); const img = D.createElement('img'); n.append(img); st.img = img;
          Object.assign(n.style, { mixBlendMode: it.blend || 'screen', filter: it.filter || '' });
          if (it.box) { const [bx, by, bw, bh] = it.box; Object.assign(n.style, { inset: 'auto', left: bx + 'px', top: by + 'px', width: bw + 'px', height: bh + 'px', overflow: 'visible' }); }
          if (it.scene) { const root = sceneRoots[plan.scenes.findIndex(s => s.id === it.scene)]; root.insertBefore(n, root.children[it.after ?? 1] || null); }
          else overlay.append(n);
          break;
        }
        case 'recframe':
          n = mk('prm-rec', `<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><i class="focus"></i>
<div class="dot"></div><div class="bat"><b></b></div><div class="tc"></div>`); st.tc = n.querySelector('.tc'); st.dot = n.querySelector('.dot'); overlay.append(n); break;
        case 'vhs':
          n = mk('prm-vhs', `<canvas class="noise" width="320" height="180"></canvas><div class="scan"></div><div class="band"><canvas width="320" height="12"></canvas></div><div class="osd">${esc(it.osd || '')}</div>`);
          st.noise = n.querySelector('.noise'); st.band = n.querySelector('.band'); st.bandc = n.querySelector('.band canvas'); overlay.append(n); break;
        case 'callout': {
          const [ax, ay] = it.anchor, [ex, ey] = it.elbow, [tx, ty] = it.end;
          const len = Math.hypot(ex - ax, ey - ay) + Math.hypot(tx - ex, ty - ey);
          n = mk('prm-callout', `<svg width="${W()}" height="${H()}"><defs><linearGradient id="cg${it.f0}" x1="0" x2="1"><stop stop-color="#e8f3ff"/><stop offset="1" stop-color="#b8f2dc"/></linearGradient></defs>
<polyline class="u" points="${ax},${ay} ${ex},${ey} ${tx},${ty}" fill="none" stroke="#0f2b33" stroke-opacity=".85" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${len}" stroke-dashoffset="${len}"/>
<polyline points="${ax},${ay} ${ex},${ey} ${tx},${ty}" fill="none" stroke="url(#cg${it.f0})" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${len}" stroke-dashoffset="${len}"/>
<circle cx="${ax}" cy="${ay}" r="20" fill="rgba(15,43,51,.25)" stroke="#0f2b33" stroke-width="7"/><circle cx="${ax}" cy="${ay}" r="20" fill="none" stroke="#b8f2dc" stroke-width="3"/><circle cx="${ax}" cy="${ay}" r="9" fill="#fff"/></svg>
<div class="lab" style="left:${tx + (it.side === 'left' ? 0 : 14)}px;top:${ty}px"><div class="m">${esc(it.text)}</div>${it.sub ? `<div class="s">${esc(it.sub)}</div>` : ''}</div>`);
          if (it.side === 'left') n.querySelector('.lab').style.transform = 'translate(calc(-100% - 14px),-50%)';
          st.lines = n.querySelectorAll('polyline'); st.len = len; st.rings = n.querySelectorAll('circle'); st.lab = n.querySelector('.lab'); overlay.append(n); break;
        }
        case 'lower':
          n = mk('prm-lower' + (it.small ? ' small' : ''), `<div class="bar"></div><div class="col"><div class="m"><span>${esc(it.text)}</span></div>${it.sub ? `<div class="s"><span>${esc(it.sub)}</span></div>` : ''}</div>`);
          Object.assign(n.style, { left: it.x + 'px', top: it.y + 'px' }); st.bar = n.querySelector('.bar'); st.m = n.querySelector('.m'); st.s = n.querySelector('.s'); overlay.append(n); break;
        case 'bubble':
          n = mk('prm-bubble', `<div class="b"><span class="ic"></span>${esc(it.text)}</div>`);
          Object.assign(n.style, { left: it.x + 'px', top: it.y + 'px' }); overlay.append(n); break;
        case 'text': {
          n = mk('prm-text ' + (it.style || 'key'), `<div class="m">${esc(it.text)}</div>${it.sub ? `<div class="s">${esc(it.sub)}</div>` : ''}`);
          Object.assign(n.style, { left: it.x + 'px', top: it.y + 'px', fontSize: (it.size || 96) + 'px', textAlign: it.align || 'left' });
          overlay.append(n); textNodes.push({ it, n }); continue;
        }
        case 'pframe': {   // 画框：挂在素材盒子里，跟着盒子的一切变换走
          const root = sceneRoots[plan.scenes.findIndex(s => s.id === it.scene)];
          const box = root && root.querySelectorAll(':scope > .media')[it.index]; if (!box) continue;
          n = mk('prm-pf ' + (it.style || 'card')); box.append(n); break;
        }
        case 'ktext': {   // 逐字文字动画（B 包 动态标题 / C 包 Kinetic、Digital、Minimal 的展示方式，按预览重写）
          n = mk('prm-k ' + (it.color || 'light') + (it.cls ? ' ' + it.cls : ''));
          Object.assign(n.style, { left: it.x + 'px', top: it.y + 'px', fontSize: (it.size || 96) + 'px', textAlign: it.align || 'left' });
          st.lines = it.lines.map((ln, li) => {
            const L = mk('ln' + (ln.accent ? ' a' : '')); if (ln.size) L.style.fontSize = ln.size + 'px';
            const bar = (ln.mode || it.mode) === 'bar' ? mk('bar') : null; if (bar) L.append(bar);
            const chars = [...ln.t].map(c => { const sp = D.createElement('span'); sp.className = 'ch'; sp.textContent = c === ' ' ? ' ' : c; L.append(sp); return { c, sp }; });
            n.append(L);
            return { ln, L, bar, chars, mode: ln.mode || it.mode || 'rise', at: ln.at ?? (it.f0 + li * 8) };
          });
          overlay.append(n); break;
        }
        case 'el': {      // 画面元素（B 包 发光涂鸦 / 界面项目，按预览重画，配色换雾蓝→薄荷）
          n = mk('prm-el ' + it.type + (it.ink ? ' ink' : ''));
          Object.assign(n.style, { left: it.x + 'px', top: it.y + 'px', width: (it.w || 200) + 'px', height: (it.h || 200) + 'px' });
          const w = it.w || 200, h = it.h || 200, r = rng(it.f0 * 3 + 1);
          if (it.type === 'burst') {
            const rays = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2 + r() * 0.2; return `<line data-a="${a.toFixed(3)}" stroke-linecap="round"/>`; }).join('');
            n.innerHTML = `<svg width="${w}" height="${h}">${rays}<path class="star" d="M0,-26 C3,-6 6,-3 26,0 C6,3 3,6 0,26 C-3,6 -6,3 -26,0 C-6,-3 -3,-6 0,-26Z"/><path class="star s2" d="M0,-26 C3,-6 6,-3 26,0 C6,3 3,6 0,26 C-3,6 -6,3 -26,0 C-6,-3 -3,-6 0,-26Z"/></svg>`;
            st.rays = [...n.querySelectorAll('line')]; st.stars = [...n.querySelectorAll('.star')];
          } else if (it.type === 'circle' || it.type === 'underline') {
            let d = '';
            if (it.type === 'circle') {   // 手绘椭圆：转 1.12 圈，半径带一点抖动
              const cx = w / 2, cy = h / 2, rx = w / 2 - 10, ry = h / 2 - 10, N = 64, a0 = -2.2;
              for (let i = 0; i <= N; i++) { const t = i / N, a = a0 + t * Math.PI * 2 * 1.12, k = 1 + 0.035 * Math.sin(t * 9 + 1.3) - 0.04 * t; d += (i ? 'L' : 'M') + (cx + rx * k * Math.cos(a)).toFixed(1) + ',' + (cy + ry * k * Math.sin(a)).toFixed(1); }
            } else {
              const N = 40; for (let i = 0; i <= N; i++) { const t = i / N; d += (i ? 'L' : 'M') + (8 + t * (w - 16)).toFixed(1) + ',' + (h / 2 + 7 * Math.sin(t * Math.PI * 3.2) * (0.6 + 0.4 * t)).toFixed(1); }
            }
            n.innerHTML = `<svg width="${w}" height="${h}"><path class="u" d="${d}"/><path class="s" d="${d}"/></svg>`;
            st.paths = [...n.querySelectorAll('path')]; st.len = st.paths[1].getTotalLength();
            st.paths.forEach(q => { q.style.strokeDasharray = st.len; q.style.strokeDashoffset = st.len; });
          } else if (it.type === 'typing') {
            n.innerHTML = `<div class="bub"><div class="dots"><i></i><i></i><i></i></div><div class="txt"></div></div>`;
            st.bub = n.querySelector('.bub'); st.dots = [...n.querySelectorAll('.dots i')]; st.dotsBox = n.querySelector('.dots'); st.txt = n.querySelector('.txt');
          } else if (it.type === 'check' || it.type === 'cross' || it.type === 'spinner') {
            n.innerHTML = `<div class="disc"><svg viewBox="0 0 100 100"><circle class="ring" cx="50" cy="50" r="40"/><path class="mark" d="${it.type === 'cross' ? 'M34,34 L66,66 M66,34 L34,66' : 'M29,52 L44,66 L72,36'}"/></svg></div>${it.label ? `<div class="lab">${esc(it.label)}</div>` : ''}`;
            st.disc = n.querySelector('.disc'); st.mark = n.querySelector('.mark'); st.ring = n.querySelector('.ring'); st.lab = n.querySelector('.lab');
            st.mark.style.strokeDasharray = 100; st.mark.style.strokeDashoffset = 100;
          } else if (it.type === 'wave') {
            n.innerHTML = `<svg width="${w}" height="${h}"><path class="w1"/><path class="w2"/><path class="w3"/></svg>`;
            st.waves = [...n.querySelectorAll('path')];
          }
          overlay.append(n); break;
        }
        default: continue;
      }
      n.style.display = 'none'; layers.push({ it, n, st });
    }
    const st = D.createElement('style');
    st.textContent = `#prm{pointer-events:none}
#prm>*{z-index:31}
.prm-text{position:absolute;white-space:nowrap;line-height:1.08}
.prm-text .m{font-family:Title,Heavy,sans-serif;background:linear-gradient(100deg,#ffffff 0%,#e8f3ff 40%,#bfe3ff 70%,#b8f2dc 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 6px 22px rgba(0,0,0,.55)) drop-shadow(0 2px 3px rgba(0,0,0,.5))}
.prm-text .s{font-family:Sans,sans-serif;font-size:.36em;color:rgba(255,255,255,.88);margin-top:.28em;letter-spacing:.04em;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.prm-text.name .s{border-top:3px solid rgba(184,242,220,.85);padding-top:.3em;display:inline-block}
.prm-text.film .m{font-family:Heavy,sans-serif;letter-spacing:.32em;background:linear-gradient(180deg,#fff,#dceeff);-webkit-background-clip:text;background-clip:text}
.prm-text.film .s{letter-spacing:.5em;font-size:.26em;color:rgba(232,243,255,.8);text-align:center;margin-top:.5em}
.prm-bars{position:absolute;inset:0;display:none}.prm-bars div{position:absolute;left:0;right:0;background:#000}.prm-bars .t{top:0}.prm-bars .b{bottom:0}
.prm-seq{position:absolute;inset:0;overflow:hidden}.prm-seq img{width:100%;height:100%;object-fit:cover;display:block}
.prm-rec{position:absolute;inset:0}
.prm-rec .c{position:absolute;width:86px;height:86px;border:0 solid rgba(255,255,255,.92);filter:drop-shadow(0 1px 3px rgba(0,0,0,.6))}
.prm-rec .tl{left:56px;top:56px;border-left-width:5px;border-top-width:5px}.prm-rec .tr{right:56px;top:56px;border-right-width:5px;border-top-width:5px}
.prm-rec .bl{left:56px;bottom:56px;border-left-width:5px;border-bottom-width:5px}.prm-rec .br{right:56px;bottom:56px;border-right-width:5px;border-bottom-width:5px}
.prm-rec .focus{position:absolute;left:50%;top:50%;width:150px;height:96px;margin:-48px 0 0 -75px;border:2px solid rgba(255,255,255,.55);border-radius:6px}
.prm-rec .dot{position:absolute;right:196px;top:97px;width:26px;height:26px;border-radius:50%;background:#ff3b3b;box-shadow:0 0 14px rgba(255,59,59,.8)}
.prm-rec .bat{position:absolute;right:100px;top:96px;width:64px;height:28px;border:3px solid rgba(255,255,255,.9);border-radius:5px}
.prm-rec .bat:after{content:'';position:absolute;right:-9px;top:6px;width:5px;height:10px;background:rgba(255,255,255,.9);border-radius:0 2px 2px 0}
.prm-rec .bat b{position:absolute;left:3px;top:3px;bottom:3px;width:70%;background:#b8f2dc;border-radius:2px}
.prm-rec .tc{position:absolute;right:100px;bottom:96px;font:600 34px/1 Menlo,monospace;color:#fff;letter-spacing:.06em;text-shadow:0 2px 6px rgba(0,0,0,.7)}
.prm-vhs{position:absolute;inset:0}
.prm-vhs .noise{position:absolute;inset:0;width:100%;height:100%;opacity:.10;mix-blend-mode:screen;image-rendering:pixelated}
.prm-vhs .scan{position:absolute;inset:0;background:repeating-linear-gradient(180deg,rgba(0,0,0,.22) 0 2px,transparent 2px 5px);mix-blend-mode:multiply}
.prm-vhs .band{position:absolute;left:0;right:0;height:46px;opacity:.38;mix-blend-mode:screen}.prm-vhs .band canvas{width:100%;height:100%;image-rendering:pixelated}
.prm-vhs .osd{position:absolute;right:110px;top:84px;font:700 54px/1 Menlo,monospace;color:#f2f7ff;letter-spacing:.08em;text-shadow:3px 0 0 rgba(255,60,90,.55),-3px 0 0 rgba(60,200,255,.55),0 2px 8px rgba(0,0,0,.6)}
.prm-pf{position:absolute;inset:0;border-radius:inherit;pointer-events:none}
.prm-pf.card{padding:8px;background:linear-gradient(135deg,#ffffff 0%,#e8f3ff 35%,#bfe3ff 65%,#b8f2dc 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.prm-pf.cell{box-shadow:inset 0 0 0 7px rgba(232,243,255,.95),inset 0 0 0 9px rgba(184,242,220,.6)}
.prm-callout{position:absolute;inset:0}.prm-callout svg{position:absolute;inset:0;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}
.prm-callout .lab{position:absolute;transform:translateY(-50%);white-space:nowrap;display:flex;flex-direction:column;align-items:flex-start}
.prm-lower .m span,.prm-callout .lab .m{display:inline-block;font-family:Title,Heavy,sans-serif;color:#0f2b33;background:linear-gradient(100deg,#ffffff 0%,#e8f3ff 45%,#b8f2dc 100%);padding:10px 22px 8px;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.prm-callout .lab .m{font-size:52px}
.prm-lower .s span,.prm-callout .lab .s{display:inline-block;font-family:Sans,sans-serif;color:#eef6ff;background:rgba(12,24,30,.78);padding:8px 18px;border-radius:5px;margin-top:8px;letter-spacing:.04em}
.prm-callout .lab .s{font-size:30px}
.prm-lower{position:absolute;display:flex;gap:16px;align-items:stretch;white-space:nowrap}
.prm-lower .bar{width:10px;border-radius:5px;background:linear-gradient(180deg,#e8f3ff,#b8f2dc);transform-origin:50% 0;box-shadow:0 4px 14px rgba(0,0,0,.4)}
.prm-lower .m span{font-size:64px}.prm-lower .s span{font-size:32px}
.prm-lower.small{gap:10px}.prm-lower.small .bar{width:7px}.prm-lower.small .m span{font-size:40px;padding:8px 16px 6px}
.prm-bubble{position:absolute;transform-origin:10% 100%}
.prm-bubble .b{position:relative;font-family:Title,Heavy,sans-serif;font-size:60px;color:#0f2b33;background:linear-gradient(100deg,#ffffff 0%,#e8f3ff 45%,#b8f2dc 100%);padding:18px 34px 16px 30px;border-radius:22px;box-shadow:0 14px 36px rgba(0,0,0,.45);white-space:nowrap;display:flex;align-items:center;gap:16px}
.prm-bubble .b:after{content:'';position:absolute;left:46px;bottom:-24px;border:14px solid transparent;border-top:16px solid #f1f8ff;border-left-color:#f1f8ff}
.prm-bubble .ic{width:44px;height:34px;border-radius:12px;background:#0f2b33;position:relative;flex:none}
.prm-bubble .ic:after{content:'';position:absolute;left:8px;bottom:-8px;border:6px solid transparent;border-top:8px solid #0f2b33;border-left-color:#0f2b33}
.prm-k{position:absolute;white-space:nowrap;line-height:1.12;font-family:Title,Heavy,sans-serif}
.prm-k .ln{position:relative;display:block}.prm-k .ch{display:inline-block;will-change:transform}
.prm-k.light .ch{color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.6),0 2px 3px rgba(0,0,0,.5)}.prm-k.light .a .ch{color:#b8f2dc}
.prm-k.ink .ch{color:#0f2b33}.prm-k.ink .a .ch{color:#13806f}
.prm-k .bar{position:absolute;left:-.12em;right:-.12em;top:52%;bottom:2%;transform-origin:0 50%;border-radius:.08em;z-index:-1}
.prm-k.ink .bar{background:linear-gradient(90deg,#bfe3ff,#b8f2dc)}.prm-k.light .bar{background:linear-gradient(90deg,rgba(191,227,255,.55),rgba(184,242,220,.55))}
.prm-k .ln{isolation:isolate}.prm-k.list .ln+.ln{margin-top:.32em}
.prm-el{position:absolute}.prm-el svg{position:absolute;left:0;top:0;overflow:visible}
.prm-el.burst line{stroke:#e8f3ff;stroke-width:6}.prm-el.burst .star{fill:#f4fbff}
.prm-el.burst svg{filter:drop-shadow(0 0 8px rgba(184,242,220,.95)) drop-shadow(0 0 22px rgba(191,227,255,.7))}
.prm-el.circle path,.prm-el.underline path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.prm-el path.u{stroke:rgba(15,43,51,.85);stroke-width:13}.prm-el path.s{stroke:#b8f2dc;stroke-width:6}
.prm-el.ink path.u{stroke:rgba(255,255,255,.9);stroke-width:12}.prm-el.ink path.s{stroke:#13806f;stroke-width:7}
.prm-el svg{filter:drop-shadow(0 0 6px rgba(184,242,220,.6))}.prm-el.ink svg{filter:none}
.prm-el.typing .bub{position:absolute;left:0;bottom:0;transform-origin:12% 100%;background:linear-gradient(100deg,#ffffff,#e8f3ff 55%,#d9f7ec);border-radius:34px;padding:22px 34px;box-shadow:0 14px 36px rgba(0,0,0,.4);white-space:nowrap}
.prm-el.typing .bub:before{content:'';position:absolute;left:18px;bottom:-12px;width:26px;height:26px;border-radius:50%;background:#eef7fb}
.prm-el.typing .bub:after{content:'';position:absolute;left:4px;bottom:-26px;width:13px;height:13px;border-radius:50%;background:#eef7fb}
.prm-el.typing .dots{display:flex;gap:14px}.prm-el.typing .dots i{width:20px;height:20px;border-radius:50%;background:#0f2b33;display:block}
.prm-el.typing .txt{font-family:Title,Heavy,sans-serif;font-size:50px;color:#0f2b33;line-height:1}
.prm-el .disc{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#e8f3ff,#b8f2dc 70%);box-shadow:0 10px 30px rgba(0,0,0,.4)}
.prm-el.cross .disc{background:radial-gradient(circle at 35% 30%,#f2f4f6,#c9d1d8 70%)}
.prm-el .disc svg{width:100%;height:100%}.prm-el .disc .ring{fill:none;stroke:none}
.prm-el .disc .mark{fill:none;stroke:#0f2b33;stroke-width:10;stroke-linecap:round;stroke-linejoin:round}
.prm-el.spinner .disc{background:rgba(15,43,51,.55)}.prm-el.spinner .disc .ring{stroke:#b8f2dc;stroke-width:9;stroke-linecap:round;stroke-dasharray:180 400;transform-origin:50px 50px}
.prm-el .lab{position:absolute;left:50%;top:calc(100% + 12px);transform:translateX(-50%);font-family:Title,Heavy,sans-serif;font-size:34px;color:#eef6ff;white-space:nowrap;background:rgba(15,43,51,.88);padding:6px 14px 4px;border-radius:6px;box-shadow:0 6px 16px rgba(0,0,0,.35)}
.prm-el.wave path{fill:none;stroke-width:5;stroke-linecap:round}.prm-el.wave .w1{stroke:#bfe3ff}.prm-el.wave .w2{stroke:#b8f2dc}.prm-el.wave .w3{stroke:#ffffff;stroke-width:3}
.prm-el.wave svg{filter:drop-shadow(0 0 10px rgba(184,242,220,.9)) drop-shadow(0 0 26px rgba(191,227,255,.6))}`;
    D.head.append(st);
  }

  const pending = [];
  function setSeq(img, it, f) {
    let raw = Math.round((f - it.f0) * (it.speed || 1)) + (it.offset || 0);
    if (it.holdAt != null && raw > it.holdAt) raw = Math.max(it.holdAt, raw - Math.round((it.holdLen || 0) * (it.speed || 1)));   // 涂鸦画满后停住再收
    const i = it.once ? Math.min(Math.max(raw, 0), it.count - 1) + 1 : (raw % it.count + it.count) % it.count + 1;   // once：素材播一遍停在最后一帧（涂鸦画完要停住）
    const src = `${it.dir}/${String(i).padStart(it.digits || 5, '0')}.jpg`;
    if (img.getAttribute('src') !== src) { img.setAttribute('src', src); pending.push(img.decode().catch(() => {})); }
  }
  function drawNoise(cv, seed, k) {
    const c = cv.getContext('2d'), w = cv.width, h = cv.height, d = c.createImageData(w, h), r = rng(seed);
    for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255 * k; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    c.putImageData(d, 0, 0);
  }

  function applyPR(f) {
    const curScene = plan.scenes.findIndex(s => f >= s.f0 && f < s.f1);
    sceneRoots.forEach((root, i) => {
      if (i !== curScene) return;
      const s = plan.scenes[i];
      const list = P.items.filter(it => it.kind === 'scene' && it.scene === s.id && active(it, f)).map(it => sample(it, f));
      const c = css(compose(list));
      root.style.transformOrigin = '50% 50%';
      root.style.transform = list.length ? c.transform : '';
      root.style.filter = list.length ? c.filter : '';
      root.style.opacity = list.length ? c.opacity : '';
      root.style.clipPath = list.length ? c.clip : '';
      const boxes = [...root.querySelectorAll(':scope > .media')];
      for (const it of P.items.filter(it => it.kind === 'media' && it.scene === s.id)) {
        const b = boxes[it.index]; if (!b || !active(it, f)) continue;
        const cc = css(compose([sample(it, f)]));
        b.style.transformOrigin = '50% 50%';
        b.style.transform = cc.transform; b.style.opacity = cc.opacity;
        if (cc.filter) b.style.filter = ((b.style.filter && b.style.filter !== 'none') ? b.style.filter + ' ' : '') + cc.filter;
      }
    });
    // 整帧（画面 + 一亿包装版元素一起，字幕不动）
    const fl = P.items.filter(it => it.kind === 'frame' && active(it, f)).map(it => sample(it, f));
    const fc = css(compose(fl));
    const grades = [];
    for (const g of P.items.filter(it => it.kind === 'grade' && active(it, f))) {
      const k = life(g, f, g.inFrames || 8, g.outFrames || 8);
      if (g.vhs && k > 0.5) grades.push('url(#prmvhs)');
      if (g.saturate !== undefined) grades.push(`saturate(${(1 + (g.saturate - 1) * k).toFixed(3)})`);
      if (g.flicker) grades.push(`brightness(${(1 + g.flicker * k * (rng(f * 7919)() * 2 - 1)).toFixed(3)})`);
      if (g.contrast) grades.push(`contrast(${(1 + (g.contrast - 1) * k).toFixed(3)})`);
    }
    for (const id of ['scenes', 'els']) {
      const n = D.getElementById(id); n.style.transformOrigin = '50% 50%';
      n.style.transform = fl.length ? fc.transform : '';
      n.style.filter = [fl.length ? fc.filter : '', ...grades].join(' ').trim();
    }
    // 文字
    for (const { it, n } of textNodes) {
      const vis = f >= it.f0 && f < it.f1; n.style.display = vis ? '' : 'none'; if (!vis) continue;
      const list = [];
      if (it.in) list.push(sample({ preset: it.in, start: it.f0, rel: 'end', speed: it.inSpeed, amp: it.inAmp, drop: it.inDrop }, Math.min(f, it.f0 + (P.presets[it.in].frames / (it.inSpeed || 1)))));
      if (it.out) { const fr = P.presets[it.out].frames / (it.outSpeed || 1), s0 = it.f1 - fr; if (f >= s0) list.push(sample({ preset: it.out, start: s0, rel: 'start', speed: it.outSpeed, amp: it.outAmp, drop: it.outDrop }, f)); }
      const c = css(compose(list), true);
      n.style.transform = (it.align === 'center' ? 'translateX(-50%) ' : '') + c.transform;
      n.style.transformOrigin = it.align === 'center' ? '50% 50%' : '0 50%';
      n.style.filter = c.filter; n.style.opacity = c.opacity; n.style.clipPath = c.clip;
    }
    // 新图层
    for (const { it, n, st } of layers) {
      const vis = active(it, f); n.style.display = vis ? '' : 'none'; if (!vis) continue;
      const t = f - it.f0;
      switch (it.kind) {
        case 'seq': setSeq(st.img, it, f); n.style.opacity = ((it.opacity ?? 1) * life(it, f, it.inFrames ?? 6, it.outFrames ?? 6)).toFixed(3); break;
        case 'pframe': n.style.opacity = ramp(f, it.f0 + (it.delay || 0), 8).toFixed(3); break;
        case 'recframe': {
          n.style.opacity = life(it, f, it.inFrames ?? 4, it.outFrames ?? 6).toFixed(3);
          const g = f - it.f0 + (it.tc0 || 0), fr = g % 30, ss = Math.floor(g / 30) % 60, mm = Math.floor(g / 1800);
          st.tc.textContent = `00:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(fr).padStart(2, '0')}`;
          st.dot.style.opacity = Math.floor(g / 15) % 2 ? '0.25' : '1';
          break;
        }
        case 'vhs': {
          n.style.opacity = life(it, f, 3, 3).toFixed(3);
          drawNoise(st.noise, f * 31 + 7, 1); drawNoise(st.bandc, f * 17 + 3, 1.2);
          const span = H() + 200; st.band.style.top = (((t * 9) % span) - 100) + 'px';
          break;
        }
        case 'callout': {
          const out = 1 - ramp(f, it.f1 - 10, 10);
          const pop = bez([0.34, 1.56, 0.64, 1], clamp(t / 7, 0, 1));
          st.rings.forEach(c => { c.style.transformOrigin = `${it.anchor[0]}px ${it.anchor[1]}px`; c.style.transform = `scale(${pop.toFixed(3)})`; });
          st.lines.forEach(l => l.setAttribute('stroke-dashoffset', (st.len * (1 - ramp(f, it.f0 + 4, 12))).toFixed(1)));
          const q = ramp(f, it.f0 + 14, 10);
          st.lab.style.clipPath = `inset(-20% ${((1 - q) * 100).toFixed(1)}% -20% -5%)`;
          st.lab.style.opacity = q > 0 ? '1' : '0';
          n.style.opacity = out.toFixed(3);
          break;
        }
        case 'lower': {
          const out = ramp(f, it.f1 - 10, 10);
          st.bar.style.transform = `scaleY(${ramp(f, it.f0, 8).toFixed(3)})`;
          const qm = ramp(f, it.f0 + 5, 12) * (1 - out), qs = ramp(f, it.f0 + 11, 12) * (1 - out);
          st.m.style.clipPath = `inset(-20% ${((1 - qm) * 100).toFixed(1)}% -20% -5%)`;
          if (st.s) st.s.style.clipPath = `inset(-20% ${((1 - qs) * 100).toFixed(1)}% -20% -5%)`;
          n.style.opacity = (1 - ramp(f, it.f1 - 4, 4)).toFixed(3);
          break;
        }
        case 'ktext': {
          const out = ramp(f, it.f1 - 8, 8);
          const OS = [0.34, 1.45, 0.64, 1], POP = [0.34, 1.7, 0.64, 1];
          for (const L of st.lines) {
            const stg = it.stagger ?? 2, dur = it.dur ?? 10;
            if (L.mode === 'bar') {
              if (L.bar) L.bar.style.transform = `scaleX(${ramp(f, L.at, 9).toFixed(3)})`;
              const q = ramp(f, L.at + 5, 10);
              L.L.style.clipPath = `inset(-30% ${((1 - q) * 100).toFixed(1)}% -30% -10%)`;
              L.chars.forEach(({ sp }) => { sp.style.transform = ''; sp.style.opacity = '1'; });
            }
            L.chars.forEach(({ c, sp }, i) => {
              if (L.mode === 'bar') return;
              const q = clamp((f - L.at - i * stg) / dur, 0, 1);
              let tr = '', op = q > 0 ? clamp(q * 3, 0, 1) : 0;
              if (L.mode === 'pop') tr = `scale(${bez(POP, q).toFixed(3)})`;
              else tr = `translateY(${((1 - bez(OS, q)) * 0.7).toFixed(3)}em)`;
              if (L.mode === 'decode' && /[0-9]/.test(c)) { sp.textContent = q < 1 && q > 0 ? String(Math.floor(rng(f * 131 + i * 7)() * 10)) : c; tr = ''; }
              const oy = out * -0.35;
              sp.style.transform = `translateY(${oy.toFixed(3)}em) ${tr}`;
              sp.style.opacity = (op * (1 - out)).toFixed(3);
            });
            if (L.mode === 'bar') L.L.style.opacity = (1 - out).toFixed(3);
          }
          break;
        }
        case 'el': {
          const w = it.w || 200, h = it.h || 200;
          const fade = 1 - ramp(f, it.f1 - 8, 8);
          n.style.opacity = fade.toFixed(3);
          if (it.type === 'burst') {
            const e = bez([0.2, 0.8, 0.3, 1], clamp(t / 14, 0, 1)), a = 1 - ramp(f, it.f0 + 10, 12);
            st.rays.forEach((ln, i) => { const ang = +ln.dataset.a, r0 = w * (0.12 + 0.26 * e), r1 = r0 + w * 0.16 * (1 - 0.7 * e) * (i % 2 ? 0.7 : 1);
              ln.setAttribute('x1', (w / 2 + r0 * Math.cos(ang)).toFixed(1)); ln.setAttribute('y1', (h / 2 + r0 * Math.sin(ang)).toFixed(1));
              ln.setAttribute('x2', (w / 2 + r1 * Math.cos(ang)).toFixed(1)); ln.setAttribute('y2', (h / 2 + r1 * Math.sin(ang)).toFixed(1)); ln.style.opacity = a.toFixed(3); });
            st.stars.forEach((sp, i) => { const q = clamp((t - 3 - i * 4) / 9, 0, 1), sc = bez([0.34, 1.7, 0.64, 1], q) * (1 - ramp(f, it.f0 + 16 + i * 4, 10)) * (i ? 0.7 : 1);
              const [px, py] = i ? [w * 0.18, h * 0.8] : [w * 0.84, h * 0.2]; sp.setAttribute('transform', `translate(${px},${py}) rotate(${(t * 3).toFixed(1)}) scale(${sc.toFixed(3)})`); });
          } else if (it.type === 'circle' || it.type === 'underline') {
            const q = ramp(f, it.f0, it.drawFrames || 12);
            st.paths.forEach(p => { p.style.strokeDashoffset = (st.len * (1 - q)).toFixed(1); });
          } else if (it.type === 'typing') {
            const pop = bez([0.34, 1.56, 0.64, 1], clamp(t / 8, 0, 1)); st.bub.style.transform = `scale(${pop.toFixed(3)})`;
            const tx = it.textAt ? it.textAt - it.f0 : 1e9;
            st.dotsBox.style.display = t < tx ? 'flex' : 'none'; st.txt.style.display = t < tx ? 'none' : 'block';
            st.dots.forEach((d, i) => { d.style.transform = `translateY(${(-9 * Math.max(0, Math.sin((t - i * 3) / 3.2))).toFixed(1)}px)`; d.style.opacity = (0.45 + 0.55 * Math.max(0, Math.sin((t - i * 3) / 3.2))).toFixed(2); });
            if (t >= tx) { const k = Math.min(it.text.length, Math.floor((t - tx) / 1.5) + 1); st.txt.textContent = [...it.text].slice(0, k).join(''); }
          } else if (it.type === 'check' || it.type === 'cross' || it.type === 'spinner') {
            const done = it.type === 'spinner' ? (it.doneAt ?? it.f1) - it.f0 : 0;
            const pop = bez([0.34, 1.7, 0.64, 1], clamp(t / 8, 0, 1)); st.disc.style.transform = `scale(${pop.toFixed(3)})`;
            if (it.type === 'spinner' && t < done) { st.ring.style.display = ''; st.ring.style.transform = `rotate(${(t * 14).toFixed(1)}deg)`; st.mark.style.strokeDashoffset = 100; }
            else {
              if (it.type === 'spinner') { st.ring.style.display = 'none'; st.disc.style.background = 'radial-gradient(circle at 35% 30%,#e8f3ff,#b8f2dc 70%)'; }
              st.mark.style.strokeDashoffset = (100 * (1 - ramp(f, it.f0 + done + 3, 9))).toFixed(1);
            }
            if (st.lab) st.lab.style.opacity = ramp(f, it.f0 + done + 6, 8).toFixed(3);
          } else if (it.type === 'wave') {
            const env = ramp(f, it.f0, 10) * (1 - ramp(f, it.f1 - 10, 10));
            st.waves.forEach((p, k) => { let d = ''; const N = 90, A = h * 0.42 * env * (k === 2 ? 0.55 : 1);
              for (let i = 0; i <= N; i++) { const x = i / N, g = Math.pow(Math.sin(Math.PI * x), 2.2), y = h / 2 + A * g * Math.sin(x * (9 + k * 3) + t * (0.35 + k * 0.08) + k * 2) * (0.75 + 0.25 * Math.sin(t * 0.21 + k));
                d += (i ? 'L' : 'M') + (x * w).toFixed(1) + ',' + y.toFixed(1); }
              p.setAttribute('d', d); });
          }
          break;
        }
        case 'bubble': {
          const sp = it.inSpeed || 1.6;
          const c = css(compose([sample({ preset: it.in, start: it.f0, rel: 'end', speed: sp, drop: ['rot', 'blur', 'tx', 'ty'] }, Math.min(f, it.f0 + P.presets[it.in].frames / sp))]));
          n.style.transform = c.transform; n.style.opacity = (1 - ramp(f, it.f1 - 8, 8)).toFixed(3);
          break;
        }
      }
    }
    // 电影黑边
    const lb = P.items.find(it => it.kind === 'letterbox' && active(it, f));
    if (lb) {
      const vin = sample({ preset: lb.preset, start: lb.f0 }, f);
      let k = 1; const outStart = lb.f1 - (lb.outFrames || 12); if (f >= outStart) k = 1 - bez(EASE, (f - outStart) / (lb.outFrames || 12));
      if (lb.inFrames) k *= bez(EASE, clamp((f - lb.f0) / lb.inFrames, 0, 1));
      const t = (vin.clipT || 0) * k, b = (vin.clipB || 0) * k;
      bars.style.display = 'block'; bars.children[0].style.height = (t * H()).toFixed(1) + 'px'; bars.children[1].style.height = (b * H()).toFixed(1) + 'px';
    } else bars.style.display = 'none';
  }

  const origSeek = window.seekFrame;
  const mine = (async () => {
    await window.ready;
    [P, plan] = await Promise.all([fetch('prmotion.json').then(r => r.json()), fetch('plan.json').then(r => r.json())]);
    build(); return true;
  })();
  window.ready = Promise.all([window.ready, mine]).then(() => true);
  window.seekFrame = async f => {
    await mine;
    await origSeek(f);
    pending.length = 0;
    applyPR(Math.round(f));
    await Promise.all(pending);
    const r = D.getElementById('root'); r.style.display = 'none'; void r.offsetHeight; r.style.display = ''; r.getBoundingClientRect();
    return window.inspect();
  };
})();
