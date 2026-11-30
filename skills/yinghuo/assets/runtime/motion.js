'use strict';
// 萤火 yinghuo 0.1.0 运行时（源自一次 A/B 样片的“动效语言 v0”，样片经人审认可为候选新风格）
// 规则：所有时长 / 缓动 / 颜色只从 TOKENS 取；每帧状态只由帧号决定（正反 seek 结果一致）。
(() => {
  const D = document;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ===== Motion Tokens =====
  const DUR = { fast: 6, med: 12, slow: 24 };            // 帧（30fps）：200ms / 400ms / 800ms
  const EASE = {
    linear: p => clamp(p),
    out: p => { p = clamp(p); return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); },          // expo-out：入场
    in: p => { p = clamp(p); return p <= 0 ? 0 : Math.pow(2, 10 * (p - 1)); },          // expo-in：出场
    move: p => { p = clamp(p); return p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }, // cubic in-out：位移
    spring: p => { p = clamp(p); if (p >= 1) return 1; const z = .7, w = 9, wd = w * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w * p) * (Math.cos(wd * p) + (z * w / wd) * Math.sin(wd * p)); },    // 阻尼 0.7：落定
  };
  const COLOR = { ink: '#F4F4F2', mute: 'rgba(244,244,242,.56)', accent: '#FFD43B' };

  // 关键帧轨道：[[帧, 值, 到达该帧所用缓动], ...]，值可为数字或数组
  function track(keys) {
    for (const k of keys) if (k[2] !== undefined && !EASE[k[2]]) throw Error('缓动不在 Token 内: ' + k[2]);
    for (let i = 1; i < keys.length; i++) if (keys[i][0] < keys[i - 1][0]) throw Error('关键帧顺序错误: ' + keys[i][0]);
    return f => {
      if (f <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) {
        const [fb, vb, eb = 'move'] = keys[i];
        if (f < fb) {
          const [fa, va] = keys[i - 1], t = EASE[eb]((f - fa) / (fb - fa));
          return Array.isArray(va) ? va.map((v, j) => lerp(v, vb[j], t)) : lerp(va, vb, t);
        }
      }
      return keys[keys.length - 1][1];
    };
  }
  const K = v => typeof v === 'function' ? v : () => v;

  let frame = 0, fx = 0, captions = [];
  const errors = [], scenes = [], els = [];
  const h = (tag, cls, html) => { const e = D.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
  const css = (e, o) => (Object.assign(e.style, o), e);

  function add(el) { (el.parent || D.getElementById(el.layer || 'els')).append(el.node); el.node.style.display = 'none'; els.push(el); return el; }

  function blurFilter() {
    const NS = 'http://www.w3.org/2000/svg', id = 'mb' + (fx++), f = D.createElementNS(NS, 'filter'), g = D.createElementNS(NS, 'feGaussianBlur');
    for (const [k, v] of [['id', id], ['x', '-50%'], ['y', '-50%'], ['width', '200%'], ['height', '200%']]) f.setAttribute(k, v);
    g.setAttribute('stdDeviation', '0 0'); f.append(g); D.getElementById('fxdefs').append(f); return { id, g };
  }

  // 签名动作：遮罩上推（逐字错峰，expo-out）
  function text(o) {
    const wrap = h('div', 'el txt'), mask = h('div', 'mask'); wrap.append(mask);
    css(wrap, { left: o.x + 'px', top: o.y + 'px', fontFamily: o.font || 'Heavy', fontSize: o.size + 'px', letterSpacing: o.ls ?? '-0.01em', color: o.color || COLOR.ink });
    if (o.shadow) wrap.style.textShadow = o.shadow;
    const chars = [];
    for (const [s, c] of (o.parts || [[o.text]])) for (const ch of s) {
      const sp = h('span', 'ch'); sp.textContent = ch === ' ' ? ' ' : ch; if (c) sp.style.color = c; mask.append(sp); chars.push(sp);
    }
    const at = o.at ?? o.f0, st = o.stagger ?? 1.5, dur = o.dur ?? 14, tx = K(o.tx ?? 0), ty = K(o.ty ?? 0), sc = K(o.scale ?? 1);
    const center = o.align === 'center' ? 'translateX(-50%) ' : '';
    add({ f0: o.f0, f1: o.f1, node: wrap, update(f) {
      chars.forEach((c, i) => { const p = EASE.out((f - at - i * st) / dur); c.style.transform = `translateY(${(1 - p) * 118}%)`; });
      let op = 1, dy = 0;
      if (o.exitAt !== undefined && f >= o.exitAt) { const q = EASE.in((f - o.exitAt) / DUR.fast); op = 1 - q; dy = -14 * q; }
      wrap.style.transform = `translate(${tx(f)}px,${ty(f) + dy}px) ${center}scale(${sc(f)})`;
      wrap.style.opacity = op;
      if (o.colorFn) wrap.style.color = o.colorFn(f);
    } });
    return { wrap, chars };
  }

  // 通用矩形：位置/尺寸/圆角/不透明度都是轨道；按速度加方向运动模糊
  function box(o) {
    const n = h('div', 'el box ' + (o.cls || '')); if (o.style) css(n, o.style);
    const rect = K(o.rect), rad = K(o.radius ?? 0), op = K(o.opacity ?? 1), mb = o.blur ? blurFilter() : null;
    add({ f0: o.f0, f1: o.f1, node: n, parent: o.parent, update(f) {
      const r = rect(f);
      css(n, { left: r[0] + 'px', top: r[1] + 'px', width: Math.max(0, r[2]) + 'px', height: Math.max(0, r[3]) + 'px', borderRadius: rad(f) + 'px', opacity: op(f) });
      if (mb) {
        const p = rect(f - 1), vx = Math.abs(r[0] - p[0]) + Math.abs(r[2] - p[2]) / 2, vy = Math.abs(r[1] - p[1]) + Math.abs(r[3] - p[3]) / 2;
        const sx = Math.min(16, vx * .32), sy = Math.min(16, vy * .32);
        if (sx + sy > .4) { mb.g.setAttribute('stdDeviation', `${sx.toFixed(2)} ${sy.toFixed(2)}`); n.style.filter = `url(#${mb.id})`; } else n.style.filter = 'none';
      }
    } });
    return n;
  }

  function scene(s) {
    const root = h('div', 'layer scene'); root.style.display = 'none'; D.getElementById('scenes').append(root);
    s._m = s.media.map(m => {
      const b = m.box, box = h('div', 'media' + (m.framed ? ' framed' : ''));
      css(box, { left: b[0] + 'px', top: b[1] + 'px', width: b[2] + 'px', height: b[3] + 'px', borderRadius: (m.radius || 0) + 'px' });
      let img, inner = null, marks = null;
      if (m.kind === 'video') { img = h('img', 'v'); box.append(img); }
      else {
        inner = h('div', 'inner'); img = h('img'); img.src = m.src;
        css(img, { width: m.iw + 'px', height: m.ih + 'px', display: 'block' }); css(inner, { width: m.iw + 'px', height: m.ih + 'px' });
        inner.append(img); box.append(inner); if (m.marks) marks = m.marks(inner);
      }
      root.append(box);
      return { m, box, inner, img, marks, cam: m.camera ? track(m.camera) : null };
    });
    s.root = root; scenes.push(s);
  }

  function updateScene(s, f) {
    const local = f - s.f0;
    for (const o of s._m) {
      const m = o.m;
      if (m.kind === 'video') {
        const i = Math.min(Math.max(local, 0), m.count - 1) + 1, src = `${m.dir}/${String(i).padStart(5, '0')}.jpg`;
        if (o.img.getAttribute('src') !== src) o.img.setAttribute('src', src);
      } else {
        const r = o.cam(f), bw = m.box[2], bh = m.box[3], sc = Math.max(bw / r[2], bh / r[3]);
        o.inner.style.transform = `translate(${-r[0] * sc + (bw - r[2] * sc) / 2}px,${-r[1] * sc + (bh - r[3] * sc) / 2}px) scale(${sc})`;
        if (o.marks) o.marks(f);
      }
      let tf = 'none', filt = m.filter || '', op = 1; const e = m.enter;
      if (e && e.type === 'rise') {                     // 面板入场：上推 + 透视回正
        const p = EASE.out((f - e.at) / 18); o.box.style.transformOrigin = '50% 100%';
        tf = `perspective(1600px) translateY(${(1 - p) * 90}px) rotateX(${(1 - p) * 9}deg)`; op = clamp((f - e.at) / 6);
      }
      if (e && e.type === 'settle') {                   // 硬切后落定：轻微缩回 + 提亮
        const p = EASE.out((f - e.at) / 16); o.box.style.transformOrigin = '50% 50%';
        tf = `scale(${1.06 - .06 * p})`; filt = `${filt} brightness(${.62 + .38 * p})`;
      }
      o.box.style.transform = tf; o.box.style.filter = filt.trim() || 'none'; o.box.style.opacity = op;
    }
  }

  function apply(f) {
    frame = Math.round(f);
    const s = scenes.find(v => frame >= v.f0 && frame < v.f1);
    if (!s) { errors.push('无镜头 ' + frame); return; }
    for (const v of scenes) v.root.style.display = v === s ? 'block' : 'none';
    updateScene(s, frame);
    D.getElementById('bg').style.backgroundPosition = `${-26.4 * frame / 30}px 0`;
    const sh = D.getElementById('shade');
    if (s.shadeTop !== undefined) css(sh, { display: 'block', top: s.shadeTop + 'px', height: (1584 - s.shadeTop) + 'px' }); else sh.style.display = 'none';
    const cap = captions.find(c => frame >= c.f0 && frame < c.f1), ce = D.getElementById('cap');
    ce.textContent = cap ? cap.text : ''; ce.style.top = s.capY + 'px';
    for (const el of els) { const vis = frame >= el.f0 && frame < el.f1; el.node.style.display = vis ? '' : 'none'; if (vis) el.update(frame); }
  }

  async function settle() {
    const imgs = [...D.querySelectorAll('img')].filter(i => i.offsetParent !== null);
    await Promise.all(imgs.map(i => i.complete && i.naturalWidth ? null : i.decode().catch(() => errors.push('图片失败 ' + i.src))));
  }

  function start(first) {
    // 每帧截图前让画面树重建一次：浏览器会沿用上一帧的栅格再缩放，缩放中的元素顺序渲染时会发虚、正反 seek 不一致。
    window.seekFrame = async f => { await window.ready; apply(f); await settle(); const r = D.getElementById('root'); r.style.display = 'none'; void r.offsetHeight; r.style.display = ''; r.getBoundingClientRect(); return window.inspect(); };
    window.inspect = () => ({ frame, mediaReady: true, fontsReady: D.fonts.status === 'loaded', errors: [...errors] });
    window.ready = (async () => {
      await Promise.all(['60px Heavy', '60px Medium'].map(x => D.fonts.load(x, '萤火AI0123456789')));
      await D.fonts.ready; apply(first); await settle(); return true;
    })().catch(e => { errors.push(String(e)); throw e; });
  }

  window.M = { VERSION: '0.1.0', DUR, EASE, COLOR, clamp, lerp, track, h, css, text, box, scene, custom: add, setCaptions: c => { captions = c; }, start };
})();
