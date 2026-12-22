/**
 * 一亿·黑白金高定活剪公共动效原语库 (pro_runtime.js)
 * 零外部依赖，浏览器与无界面渲染通用：
 * - prEase / easeOutBack / jyBounce: PR 阻尼平滑曲线与轻弹跳
 * - cam25dTransform: 连续 2.5D 空间摄像机透视运镜（dolly_push / glide_right / glide_left / orbit_tilt / kitchen_hold）
 * - rollingFlipBox: 物理垂直 0-9 滚轮数字翻页箱（支持打字机光标、逆向滚跌、分母稳锁）
 * - buildCircularGauge: 270° 精密香槟金环形刻度仪表盘（替代重复柱状图）
 * - buildAcousticTrackSVG: 双轨声学冲击波脉冲仪（替代重复柱状图）
 * - buildHudMagnifier: 双窗建筑局部放大镜与 2px 金色引线
 * - buildOpticalRings / metalImg / buildWaveSVG / buildPitchWaveSVG / segBar / personSVG
 */

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = t => { t = clamp(t); return 1 - Math.pow(1 - t, 3); };
export const easeInOut = t => { t = clamp(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
export const easeOutBack = (t, s = 1.45) => { t = clamp(t); const p = t - 1; return 1 + p * p * ((s + 1) * p + s); };
export const prEase = t => { const p = clamp(t); return 1 - Math.pow(1 - p, 3.2); };
export const segP = (t, t0, dur) => clamp((t - t0) / Math.max(0.001, dur));

export function jyBounce(t) {
  t = clamp(t);
  if (t <= 0 || t >= 1) return t;
  return 1 + Math.exp(-7.2 * t) * 0.32 * Math.sin((t - 0.075) * (2 * Math.PI) / 0.34);
}

// 连续 2.5D 空间摄像机透视运镜
export function cam25dTransform(localSec, durSec, preset = 'glide_right', spec = {}) {
  const prog = clamp(localSec / Math.max(0.05, durSec));
  const sm = prog * prog * (3 - 2 * prog);
  const inP = prEase(clamp(localSec / 0.72));
  let rx0 = 6.2, rx1 = 1.6, ry0 = -7.2, ry1 = 3.2, rz0 = -1.2, rz1 = 0.5, sc0 = 0.99, sc1 = 1.055, dx0 = 0, dx1 = 0, dy0 = 0, dy1 = 0;
  if (preset === 'glide_left')        { rx0 = 6.0; rx1 = 1.6; ry0 = 7.2;  ry1 = -3.2; rz0 = 1.1;  rz1 = -0.5; sc0 = 0.99;  sc1 = 1.055; }
  else if (preset === 'orbit_tilt')   { rx0 = 8.2; rx1 = 2.0; ry0 = 6.2;  ry1 = -3.4; rz0 = 1.2;  rz1 = -0.6; sc0 = 0.985; sc1 = 1.05;  }
  else if (preset === 'dolly_push')   { rx0 = 8.4; rx1 = 1.8; ry0 = -6.4; ry1 = 2.4;  rz0 = -1.3; rz1 = -0.4; sc0 = 0.985; sc1 = 1.075; }
  else if (preset === 'kitchen_hold') { rx0 = 5.4; rx1 = 1.4; ry0 = -5.2; ry1 = 2.8;  rz0 = -0.8; rz1 = 0.4;  sc0 = 0.99;  sc1 = 1.055; }
  else if (preset === 'fullbleed_push'){ rx0 = 1.8; rx1 = 0.0; ry0 = -2.2; ry1 = 1.6; rz0 = -0.4; rz1 = 0.3;  sc0 = 1.055; sc1 = 1.125; }
  else if (preset === 'fullbleed_pull'){ rx0 = 0.0; rx1 = 1.6; ry0 = 2.0;  ry1 = -1.8; rz0 = 0.3; rz1 = -0.3; sc0 = 1.125; sc1 = 1.055; }
  if (Array.isArray(spec.rx))    [rx0, rx1] = spec.rx;
  if (Array.isArray(spec.ry))    [ry0, ry1] = spec.ry;
  if (Array.isArray(spec.rz))    [rz0, rz1] = spec.rz;
  if (Array.isArray(spec.scale)) [sc0, sc1] = spec.scale;
  if (Array.isArray(spec.dx))    [dx0, dx1] = spec.dx;
  if (Array.isArray(spec.dy))    [dy0, dy1] = spec.dy;
  const isFull = preset.startsWith('fullbleed');
  const rx = rx0 + (rx1 - rx0) * sm + (isFull ? 0 : 2.8 * (1 - inP));
  const ry = ry0 + (ry1 - ry0) * sm;
  const rz = rz0 + (rz1 - rz0) * sm;
  const sc = sc0 + (sc1 - sc0) * sm - (isFull ? 0 : 0.025 * (1 - inP));
  const tx = dx0 + (dx1 - dx0) * sm;
  const ty = dy0 + (dy1 - dy0) * sm + (isFull ? 0 : 22 * (1 - inP));
  const persp = Number(spec.perspective || 1320);
  return `perspective(${persp}px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) scale(${sc.toFixed(5)})`;
}

// 物理级垂直 0-9 滚轮机械翻页箱（含打字机闪烁光标与分母稳锁）
const DRUM_STRIP_HTML = Array.from({ length: 30 }, (_, k) => `<div class="xl-drum-cell">${k % 10}</div>`).join('');

export function rollingFlipBox(targetStr, p, accent = '#F2F4F8', { fromStr = '', spins = 1, caret = false, localSec = 99, rollDur = 0.85 } = {}) {
  const chars = [...String(targetStr)];
  const fromChars = fromStr ? [...String(fromStr)] : [];
  let dIdx = 0;
  const totalDigits = chars.filter(c => c >= '0' && c <= '9').length;
  const slashIdx = String(targetStr).indexOf('/');

  const ds = chars.map((ch, ci) => {
    if (ch < '0' || ch > '9') {
      return `<span style="font-family:'DINCond',sans-serif;font-size:${ch === '$' ? 48 : 46}px;color:${ch === '$' || ch === '+' ? accent : 'rgba(255,255,255,0.52)'};padding:0 ${ch === '.' || ch === ',' ? 1 : 3}px;">${ch}</span>`;
    }
    const targetD = Number(ch);
    const isDenom = slashIdx >= 0 && ci > slashIdx;
    const hasFrom = fromChars[ci] >= '0' && fromChars[ci] <= '9';
    const startD = hasFrom ? Number(fromChars[ci]) : 0;
    let pos;
    if (isDenom) {
      pos = targetD;
    } else if (hasFrom && spins === 0) {
      const stagger = dIdx * 0.08;
      const localP = clamp((p - stagger) / Math.max(0.32, 1 - totalDigits * 0.05));
      pos = startD === targetD ? targetD : lerp(10 + startD, 10 + targetD, prEase(localP));
    } else {
      const stagger = dIdx * 0.09;
      const localP = clamp((p - stagger) / Math.max(0.28, 1 - totalDigits * 0.07));
      const e = prEase(localP);
      const extraSpins = spins + (dIdx >= totalDigits - 2 ? 1 : 0);
      const endPos = targetD + Math.min(2, extraSpins) * 10;
      pos = lerp(startD, endPos, e);
    }
    dIdx++;
    return `<span class="xl-flip-d" style="color:${accent};"><div class="xl-drum" style="transform:translateY(${(-pos * 60).toFixed(2)}px);">${DRUM_STRIP_HTML}</div></span>`;
  }).join('');

  let caretHtml = '';
  if (caret && localSec >= 0 && localSec < rollDur + 0.55) {
    const cOp = localSec < rollDur
      ? 0.92
      : ((Math.floor((localSec - rollDur) * 6) % 2 === 0 ? 0.85 : 0.12) * clamp(1 - (localSec - rollDur - 0.35) / 0.20));
    caretHtml = `<span class="ro-caret" style="opacity:${cOp.toFixed(3)};"></span>`;
  }
  return `<div class="xl-flip">${ds}${caretHtml}</div>`;
}

// 物理级 3D 倒角拉丝金属汉字 PNG 入场 + 实时光学高光扫光
export function metalImg(src, localT, { width = 600, fx = 'stamp_snap', dur = 0.28, sweepDelay = 0.18 } = {}) {
  if (localT < 0) return '';
  const p = clamp(localT / Math.max(0.05, dur));
  let tf = '', op = 1;
  if (fx === 'stamp_snap') {
    const e = easeOutCubic(p);
    tf = `scale(${lerp(1.42, 1.0, e).toFixed(4)})`;
    op = clamp(p * 3.4);
  } else if (fx === 'bounce_up') {
    const b = jyBounce(p);
    tf = `translateY(${((1 - b) * 65).toFixed(1)}px) scale(${lerp(0.86, 1.0, clamp(b, 0, 1.1)).toFixed(4)})`;
    op = clamp(p * 3.0);
  } else if (fx === 'cinema_zoom') {
    const e = easeOutCubic(p);
    tf = `scale(${lerp(1.22, 1.0, e).toFixed(4)}) translateY(${lerp(22, 0, e).toFixed(1)}px)`;
    op = clamp(p * 2.4);
  }
  const swP = segP(localT, sweepDelay, 0.55);
  const bright = (swP > 0 && swP < 1) ? (1.0 + 0.24 * Math.sin(swP * Math.PI)) : 1.0;
  return `<div style="display:inline-block;transform:${tf};opacity:${op.toFixed(3)};filter:brightness(${bright.toFixed(3)});"><img src="${src}" style="width:${width}px;height:auto;display:block;"/></div>`;
}

// 270° 精密物理环形刻度仪表盘
export function buildCircularGauge(pctVal, sweepP, { targetRatio = 0.91, label = '好评率', size = 390 } = {}) {
  const cx = 195, cy = 195, r = 148;
  const startDeg = 135, spanDeg = 270;
  const circ = 2 * Math.PI * r;
  const maxArc = circ * (spanDeg / 360);
  const ratio = clamp(sweepP) * clamp(targetRatio);
  const curArc = maxArc * ratio;
  let ticks = '';
  for (let i = 0; i <= 54; i++) {
    const frac = i / 54;
    const rad = (startDeg + frac * spanDeg) * Math.PI / 180;
    const lit = frac <= ratio;
    const major = i % 9 === 0;
    const r0 = major ? r - 24 : r - 17;
    const r1 = r - 9;
    ticks += `<line x1="${(cx + Math.cos(rad) * r0).toFixed(1)}" y1="${(cy + Math.sin(rad) * r0).toFixed(1)}"
      x2="${(cx + Math.cos(rad) * r1).toFixed(1)}" y2="${(cy + Math.sin(rad) * r1).toFixed(1)}"
      stroke="${lit ? '#FFF2A6' : 'rgba(255,255,255,0.16)'}" stroke-width="${major ? 3 : 1.6}" stroke-linecap="round"/>`;
  }
  const tipRad = (startDeg + spanDeg * ratio) * Math.PI / 180;
  const tx = cx + Math.cos(tipRad) * r, ty = cy + Math.sin(tipRad) * r;
  return `
    <div style="position:relative;width:${size}px;height:${Math.round(size * 0.923)}px;">
      <svg width="${size}" height="${Math.round(size * 0.923)}" viewBox="0 0 390 360">
        <defs>
          <linearGradient id="proGaugeGold" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stop-color="#C99224"/>
            <stop offset="55%" stop-color="#F5DC74"/>
            <stop offset="100%" stop-color="#FFF7C8"/>
          </linearGradient>
        </defs>
        ${ticks}
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="14"
          stroke-dasharray="${maxArc.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round" transform="rotate(${startDeg} ${cx} ${cy})"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#proGaugeGold)" stroke-width="14"
          stroke-dasharray="${curArc.toFixed(1)} ${circ.toFixed(1)}" stroke-linecap="round" transform="rotate(${startDeg} ${cx} ${cy})"/>
        ${sweepP > 0.02 ? `<circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="8" fill="#FFFFFF" stroke="#FFF2A6" stroke-width="3"/>` : ''}
      </svg>
      <div class="abs" style="left:0;right:0;top:128px;text-align:center;">
        <div style="font-family:'DINCond',sans-serif;font-size:122px;line-height:0.90;color:#FFF2A6;font-variant-numeric:tabular-nums;">
          ${String(pctVal).padStart(2, '0')}<span style="font-size:58px;margin-left:2px;">%</span>
        </div>
        <div style="font-family:'SHMed',sans-serif;font-size:24px;color:rgba(236,239,245,0.62);margin-top:8px;letter-spacing:1px;">${label}</div>
      </div>
    </div>
  `;
}

// 双轨声学冲击波脉冲仪
export function buildAcousticTrackSVG(t, peaks, playheadX, color = '#FFF2A6', { width = 936, height = 220, missingLabel = '漏拍静音' } = {}) {
  const W = width, H = height, midY = Math.round(H * 0.57);
  let ticks = '';
  for (let i = 0; i <= 36; i++) {
    const x = 18 + (i / 36) * (W - 36);
    const maj = i % 6 === 0;
    ticks += `<line x1="${x.toFixed(1)}" y1="${H - 22}" x2="${x.toFixed(1)}" y2="${H - (maj ? 8 : 15)}" stroke="rgba(255,255,255,${maj ? 0.26 : 0.12})" stroke-width="1.4"/>`;
  }
  const pts = [];
  const N = 180;
  for (let i = 0; i <= N; i++) {
    const x = 18 + (i / N) * (W - 36);
    let env = 0.025;
    for (const pk of peaks) {
      if (pk.missing || pk.p <= 0) continue;
      const dist = Math.abs(x - pk.x);
      if (dist < 82) env = Math.max(env, Math.exp(-Math.pow(dist / 26, 2)) * pk.p);
    }
    const osc = Math.sin(i * 1.45 - t * 14.0) * (88 * env);
    pts.push(`${x.toFixed(1)},${(midY + osc).toFixed(1)}`);
  }
  let overlays = '';
  for (const pk of peaks) {
    if (pk.missing) {
      if (pk.p > 0.02) {
        overlays += `<g opacity="${pk.p.toFixed(3)}">
          <circle cx="${pk.x}" cy="${midY}" r="34" fill="none" stroke="rgba(232,122,122,0.58)" stroke-width="2" stroke-dasharray="6 5"/>
          <line x1="${pk.x - 13}" y1="${midY - 13}" x2="${pk.x + 13}" y2="${midY + 13}" stroke="#E87A7A" stroke-width="3.4" stroke-linecap="round"/>
          <line x1="${pk.x + 13}" y1="${midY - 13}" x2="${pk.x - 13}" y2="${midY + 13}" stroke="#E87A7A" stroke-width="3.4" stroke-linecap="round"/>
          <text x="${pk.x}" y="${midY - 48}" text-anchor="middle" fill="#E87A7A" font-family="SHMed,sans-serif" font-size="24">${pk.label || missingLabel}</text>
        </g>`;
      }
    } else if (pk.p > 0.05) {
      const r1 = 22 + ((t * 55 + pk.x) % 52);
      const op1 = (1 - (r1 - 22) / 52) * 0.55 * pk.p;
      overlays += `<circle cx="${pk.x}" cy="${midY}" r="${r1.toFixed(1)}" fill="none" stroke="${color}" stroke-width="2" opacity="${op1.toFixed(3)}"/>
        <circle cx="${pk.x}" cy="${midY}" r="7" fill="${color}" opacity="${pk.p.toFixed(3)}"/>
        <text x="${pk.x}" y="${midY - 88}" text-anchor="middle" fill="${color}" font-family="SHHeavy,sans-serif" font-size="26" opacity="${pk.p.toFixed(3)}">${pk.label || ''}</text>`;
    }
  }
  const headX = 18 + clamp(playheadX) * (W - 36);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
    <line x1="18" y1="${midY}" x2="${W - 18}" y2="${midY}" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
    ${ticks}
    <polyline points="${pts.join(' ')}" stroke="${color}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
    ${overlays}
    ${playheadX > 0 && playheadX < 0.995 ? `<line x1="${headX.toFixed(1)}" y1="18" x2="${headX.toFixed(1)}" y2="${H - 16}" stroke="rgba(255,255,255,0.65)" stroke-width="2" stroke-dasharray="4 4"/>` : ''}
  </svg>`;
}

// 双层反向旋转光学同心光环
export function buildOpticalRings(t, cx = 540, cy = 835, rOuter = 545, rInner = 392, op = 1.0, W = 1080, H = 1920) {
  const a1 = (t * 7.5) % 360;
  const a2 = (-t * 5.2) % 360;
  return `<svg class="abs" style="inset:0;pointer-events:none;opacity:${op.toFixed(3)};" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <filter id="proRingBloom" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="8" result="b1"/>
        <feGaussianBlur stdDeviation="2.5" result="b2"/>
        <feMerge><feMergeNode in="b1"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <linearGradient id="proFlareGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="rgba(220,230,245,0)"/>
        <stop offset="50%" stop-color="rgba(236,242,252,0.36)"/>
        <stop offset="100%" stop-color="rgba(220,230,245,0)"/>
      </linearGradient>
    </defs>
    <g transform="rotate(${a1.toFixed(2)} ${cx} ${cy})">
      <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="rgba(210,224,244,0.46)" stroke-width="2.4" filter="url(#proRingBloom)"/>
      <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="rgba(238,244,252,0.82)" stroke-width="1.2" stroke-dasharray="480 90 210 60"/>
    </g>
    <g transform="rotate(${a2.toFixed(2)} ${cx} ${cy})">
      <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="none" stroke="rgba(210,224,244,0.36)" stroke-width="2.0" filter="url(#proRingBloom)"/>
      <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="none" stroke="rgba(238,244,252,0.68)" stroke-width="1.0" stroke-dasharray="310 70 140 40"/>
    </g>
    <rect x="60" y="${cy - 2}" width="${W - 120}" height="3" fill="url(#proFlareGrad)" filter="url(#proRingBloom)"/>
  </svg>`;
}

// 分格竖向能量柱（全片最多用一次，其余数据拍改用环形仪表盘或声学脉冲仪）
export function segBar(total, lit, cTop = '#FFF2A6', cBot = '#D49E2A', w = 256, cellH = 15, gap = 7) {
  let h = `<div style="display:flex;flex-direction:column-reverse;gap:${gap}px;width:${w}px;">`;
  for (let i = 0; i < total; i++) {
    const on = i < lit;
    const isTop = on && i === lit - 1 && lit < total;
    h += `<div style="height:${cellH}px;border-radius:1.5px;background:${on ? `linear-gradient(90deg, ${cBot}, ${cTop})` : 'rgba(255,255,255,0.05)'};${isTop ? 'box-shadow:0 0 14px ' + cTop + ';' : ''}"></div>`;
  }
  return h + '</div>';
}

export function buildWaveSVG(t, w, h, color = '#FFF2A6', amp = 1, seed = 1, bars = 30) {
  const bw = w / bars;
  let rects = '';
  for (let i = 0; i < bars; i++) {
    const env = Math.sin((i / (bars - 1)) * Math.PI);
    const v = 0.18 + 0.82 * env * Math.abs(Math.sin(t * 11.8 + i * 0.68 + seed * 2.1));
    const bh = Math.max(5, h * v * amp);
    const y = (h - bh) / 2;
    rects += `<rect x="${(i * bw + bw * 0.24).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.52).toFixed(1)}" height="${bh.toFixed(1)}" rx="2.5" fill="${color}" />`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${rects}</svg>`;
}

export function personSVG(fill = '#CFD5DF', size = 24) {
  return `<svg width="${size}" height="${Math.round(size * 1.32)}" viewBox="0 0 24 32">
    <circle cx="12" cy="7.2" r="5.2" fill="${fill}"/>
    <path d="M3.5 29 C3.5 19.5 6.8 14.5 12 14.5 C17.2 14.5 20.5 19.5 20.5 29 Z" fill="${fill}"/>
  </svg>`;
}
