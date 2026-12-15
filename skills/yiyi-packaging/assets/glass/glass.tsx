// 深色玻璃拟态（2026-12-08，一亿“可以就要这种效果，可以作为一种新的风格”）宿主公共件。
//
// 用法要点（各段适配版必须遵守）：
// 1. 底：<GlassGround f0={成片起始帧}/>，3D 受光方块阵，全片连续游走，按成片帧号对齐。
// 2. 玻璃：<Glass x y w h r> 或 <GlassTray rect pad>（白纸原文卡背后的玻璃托盘）。
//    玻璃靠 backdrop-filter 读背后画面。祖先层只要有 opacity<1、filter（含 blur(0px)）、mask、clip-path、mix-blend-mode，
//    折射就会失效、只剩底色。所以：
//    - 玻璃要淡入淡出，用 Glass 的 o 参数（只淡自身各层），不要给祖先层设 opacity；
//    - 祖先层不用模糊时 filter 必须是 'none'（不能留 blur(0px)）；
//    - 转场里短暂失效可以接受，停住的画面里必须有折射（抽帧看边缘方块是否被弯折）。
// 3. 字：深色底白字。正文 GT.ink，次级 GT.mid；强调只用雾蓝→薄荷渐变（GradText），每帧 1–2 处。
// 4. 白纸原文卡上的高亮：GMark（薄荷浅底，multiply），不用橙色。
// 5. 光向统一左上：所有自绘元素（胶囊、按钮、圆点）顶部高光、底部暗边、投影。
import React, {useMemo} from 'react';
import {AbsoluteFill, Easing, OffthreadVideo, interpolate, staticFile, useCurrentFrame} from 'remotion';

export const GT = {
  bg: '#040405', ink: '#FFFFFF', mid: 'rgba(255,255,255,.66)', dim: 'rgba(255,255,255,.42)', line: 'rgba(255,255,255,.14)',
  g0: '#a9cdef', g1: '#b7e1d1', mint: '#86d6b0', ok: '#5be08e',
  markRGB: '120,205,170',
};
export const GGRAD = `linear-gradient(100deg, #96b5d8 0%, #a9cdef 30%, #a9d8de 62%, #b7e1d1 82%, #d4ead0 100%)`;
export const GradText: React.CSSProperties = {background: GGRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent'};
export const TextShadow = '0 2px 14px rgba(0,0,0,.55)';
const clampE = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// ---------- 底 ----------
export const GlassGround: React.FC<{f0: number}> = ({f0}) => (
  <AbsoluteFill style={{background: GT.bg}}>
    <OffthreadVideo src={staticFile('ground_glass_v15.mp4')} muted trimBefore={f0} style={{width: '100%', height: '100%'}} />
  </AbsoluteFill>
);

// ---------- 折射贴图（圆角矩形边缘透镜）：按尺寸缓存 ----------
const MAP_CACHE = new Map<string, string>();
function dispMap(W: number, H: number, rad: number, bev: number): string {
  const key = `${W}x${H}r${rad}b${bev}`;
  const hit = MAP_CACHE.get(key); if (hit) return hit;
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!; const d = x.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const qx = Math.abs(X + .5 - W / 2) - (W / 2 - rad), qy = Math.abs(y + .5 - H / 2) - (H / 2 - rad);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    const dist = -(Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - rad);
    let nx = 0, ny = 0;
    if (qx > 0 || qy > 0) { const L = Math.hypot(ox, oy) || 1; nx = ox / L; ny = oy / L; } else if (qx > qy) nx = 1; else ny = 1;
    nx *= Math.sign(X + .5 - W / 2); ny *= Math.sign(y + .5 - H / 2);
    const m = dist < bev ? Math.pow(1 - Math.max(dist, 0) / bev, 2.2) : 0; const i = (y * W + X) * 4;
    d.data[i] = 128 - nx * 127 * m; d.data[i + 1] = 128 - ny * 127 * m; d.data[i + 2] = 128; d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0); const url = c.toDataURL(); MAP_CACHE.set(key, url); return url;
}

export type GlassKind = 'card' | 'tray' | 'chip';
const PRESET: Record<GlassKind, {bev: number; scale: number; blur: number; tint: string; shadow: string}> = {
  card: {bev: 46, scale: 90, blur: 1.6, tint: 'rgba(14,14,17,.26)', shadow: '0 50px 90px rgba(0,0,0,.55),0 12px 26px rgba(0,0,0,.4)'},
  tray: {bev: 30, scale: 60, blur: 1.1, tint: 'rgba(14,14,17,.22)', shadow: '0 40px 80px rgba(0,0,0,.55),0 10px 22px rgba(0,0,0,.4)'},
  chip: {bev: 16, scale: 26, blur: 0.7, tint: 'rgba(14,14,17,.26)', shadow: '0 8px 16px rgba(0,0,0,.45)'},
};

// ---------- 玻璃 ----------
// x,y,w,h：在父容器坐标里的外框；r：圆角；o：自身淡入淡出（0–1）；sweepAt：入场扫光起始帧（本 Sequence 帧号，可省）
export const Glass: React.FC<{x: number; y: number; w: number; h: number; r?: number; o?: number; kind?: GlassKind; sweepAt?: number;
  style?: React.CSSProperties; children?: React.ReactNode}> = ({x, y, w, h, r = 28, o = 1, kind = 'card', sweepAt, style, children}) => {
  const frame = useCurrentFrame();
  const P = PRESET[kind];
  const W = Math.max(8, Math.round(w)), H = Math.max(8, Math.round(h));
  // 尺寸按 4px 取整缓存，动画里改尺寸也不会每帧重算
  const qW = Math.round(W / 4) * 4, qH = Math.round(H / 4) * 4;
  const rad = Math.min(r, qW / 2, qH / 2);
  const id = `gf_${kind}_${qW}_${qH}_${Math.round(rad)}`;
  const url = useMemo(() => dispMap(qW, qH, rad, P.bev), [qW, qH, rad, P.bev]);
  const ang = 118 + (frame / 30) * 3.5;
  const sx = sweepAt === undefined ? -60 : (() => { const u = (frame - sweepAt) / 33; return u <= 0 ? -60 : u >= 1 ? 160 : -60 + 220 * Easing.inOut(Easing.cubic)(u); })();
  if (o <= 0) return null;
  const s = P.scale;
  const layer: React.CSSProperties = {position: 'absolute', inset: 0, borderRadius: rad, opacity: o};
  return (
    <div style={{position: 'absolute', left: x, top: y, width: W, height: H, borderRadius: rad, ...style}}>
      <svg width={0} height={0} style={{position: 'absolute'}}>
        <filter id={id} x={0} y={0} width={qW} height={qH} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={url} x={0} y={0} width={qW} height={qH} result="m" preserveAspectRatio="none" />
          <feDisplacementMap in="SourceGraphic" in2="m" scale={s} xChannelSelector="R" yChannelSelector="G" result="dr" />
          <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r" />
          <feDisplacementMap in="SourceGraphic" in2="m" scale={s * 1.06} xChannelSelector="R" yChannelSelector="G" result="dg" />
          <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g" />
          <feDisplacementMap in="SourceGraphic" in2="m" scale={s * 1.12} xChannelSelector="R" yChannelSelector="G" result="db" />
          <feColorMatrix in="db" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="b" />
          <feBlend in="r" in2="g" mode="screen" result="rg" /><feBlend in="rg" in2="b" mode="screen" result="rgb" />
          <feGaussianBlur in="rgb" stdDeviation={P.blur} result="bl" />
          <feComponentTransfer in="bl"><feFuncR type="linear" slope={1.12} intercept={0.02} /><feFuncG type="linear" slope={1.12} intercept={0.02} /><feFuncB type="linear" slope={1.12} intercept={0.025} /></feComponentTransfer>
        </filter>
      </svg>
      {/* 折射层 */}
      <div style={{...layer, background: P.tint, backdropFilter: `url(#${id})`, WebkitBackdropFilter: `url(#${id})`}} />
      {/* 面光 + 厚度 + 投影 */}
      <div style={{...layer, pointerEvents: 'none',
        background: 'radial-gradient(120% 90% at 8% 0%,rgba(255,255,255,.16),transparent 45%),linear-gradient(180deg,rgba(255,255,255,.06),transparent 30%,transparent 78%,rgba(0,0,0,.12))',
        boxShadow: `${P.shadow},inset 0 1.5px 0 rgba(255,255,255,.55),inset 0 -1.5px 0 rgba(0,0,0,.45),inset 0 22px 34px -26px rgba(255,255,255,.35),inset 0 -26px 40px -30px rgba(0,0,0,.6)`}} />
      {children !== undefined && <div style={{position: 'absolute', inset: 0, opacity: o}}>{children}</div>}
      {/* 边光：左上亮、右下弱，角度随时间慢转 */}
      <div style={{...layer, padding: 1.6, pointerEvents: 'none',
        background: `linear-gradient(${ang}deg,rgba(255,255,255,.95),rgba(255,255,255,.28) 22%,rgba(255,255,255,.07) 48%,rgba(255,255,255,.10) 70%,rgba(255,255,255,.55) 100%)`,
        WebkitMask: 'linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor', maskComposite: 'exclude'} as React.CSSProperties} />
      {/* 入场扫光 */}
      {sx > -60 && sx < 160 && (
        <div style={{...layer, overflow: 'hidden', pointerEvents: 'none'}}>
          <div style={{position: 'absolute', top: '-50%', bottom: '-50%', width: '34%', left: `${sx}%`, transform: 'rotate(18deg)',
            background: 'linear-gradient(90deg,transparent,rgba(255,255,255,.09) 40%,rgba(255,255,255,.22) 50%,rgba(255,255,255,.09) 60%,transparent)'}} />
        </div>
      )}
    </div>
  );
};

// 白纸原文卡背后的玻璃托盘：rect = 白卡在父容器坐标里的位置（舞台像素），pad = 托盘比白卡大出的边
export const GlassTray: React.FC<{rect: {x: number; y: number; w: number; h: number}; pad?: number; r?: number; o?: number; sweepAt?: number}> =
  ({rect, pad = 14, r = 18, o = 1, sweepAt}) => (
    <Glass kind="tray" x={rect.x - pad} y={rect.y - pad} w={rect.w + pad * 2} h={rect.h + pad * 2} r={r + pad} o={o} sweepAt={sweepAt} />
  );

// 胶囊（标签/状态）：顶部高光、底部暗边
export const GlassChip: React.FC<{x: number; y: number; w: number; h?: number; o?: number; sweepAt?: number; children?: React.ReactNode}> =
  ({x, y, w, h = 46, o = 1, sweepAt, children}) => (
    <Glass kind="chip" x={x} y={y} w={w} h={h} r={h / 2} o={o} sweepAt={sweepAt}>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: GT.ink, gap: 10}}>{children}</div>
    </Glass>
  );

// 白纸原文卡上的高亮：薄荷浅底，从左往右铺开（API 同旧 kit.Mark）
export const GMark: React.FC<{r: {x: number; y: number; w: number; h: number}; at: number; dur?: number; pad?: number; alpha?: number}> = ({r, at, dur = 8, pad = 4, alpha = 0.34}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [at, at + dur], [0, 1], {...clampE, easing: Easing.out(Easing.cubic)});
  if (p <= 0) return null;
  return <div style={{position: 'absolute', left: r.x - pad, top: r.y + r.h * 0.08, height: r.h * 0.88, width: (r.w + 2 * pad) * p, background: `rgba(${GT.markRGB},${alpha})`, borderRadius: 4, mixBlendMode: 'multiply'}} />;
};

// 来源小字（深色底：半透明白 + 轻阴影）
export const GSourceTag: React.FC<{x: number; y: number; text: string; size?: number; align?: 'left' | 'center'; font?: string}> = ({x, y, text, size = 24, align = 'left', font}) => (
  <div style={{position: 'absolute', left: x, top: y, fontFamily: font ?? '"SHSMedium", "PingFang SC", sans-serif', fontSize: size, lineHeight: `${size * 1.3}px`,
    color: 'rgba(255,255,255,.58)', textShadow: '0 1px 6px rgba(0,0,0,.5)', whiteSpace: 'nowrap', transform: align === 'center' ? 'translateX(-50%)' : undefined}}>{text}</div>
);

// 发光状态点（绿）
export const GlowDot: React.FC<{x: number; y: number; d?: number}> = ({x, y, d = 22}) => (
  <div style={{position: 'absolute', left: x, top: y, width: d, height: d, borderRadius: '50%',
    background: 'radial-gradient(circle at 35% 30%,#b6ffd2,#4cd27f 45%,#2a9a57)', boxShadow: '0 0 10px rgba(91,224,142,.75),inset 0 -2px 3px rgba(0,0,0,.25)'}} />
);
