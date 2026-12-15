// 白底科技 · Shotcraft 段共用主题（Remotion 工程里用，配合插件 sujian 里的 Shotcraft 原子库快照）
// 一亿 2026-12-04：“我已经看腻了…那80个动效库里的那种效果…从Shader Craft库里找一找特效，或者找一些最近我们融合进去的PR效果”
// 动作参数/结构取自 Shotcraft 源码（_export/<styleId>），配色换成本账号品牌色：
//   黑底点阵（同一亿包装版 #bg.dots：#070707 + #3a3a3a 点，22×20.5px）、大字雾蓝→薄荷渐变 #96b5d8 → #d4ead0、最亮 #f2fbf7、
//   暗部 #1c3a5c / #1b4a44；不用黄、金、红、紫；不写英文小标签/编号/角标。
import React from 'react';
import { MODE } from './theme_mode';
import { interpolate, Easing, staticFile, delayRender, continueRender, useCurrentFrame as __ucf, OffthreadVideo } from 'remotion';

const h = delayRender('fonts');
Promise.all([
  new FontFace('SHSHeavy', `url(${staticFile('fonts/SourceHanSansCN-Heavy.otf')})`).load(),
  new FontFace('SHSMedium', `url(${staticFile('fonts/SourceHanSansCN-Medium.otf')})`).load(),
]).then((fs) => { fs.forEach((x) => document.fonts.add(x)); continueRender(h); });

export const W = 1920, H = 1080, FPS = 30;
export const FONT = '"SHSHeavy", "PingFang SC", sans-serif';
export const FONT_M = '"SHSMedium", "PingFang SC", sans-serif';
// v06：一亿 12-04“现在整个片子都是黑黑的，可以用浅色……莫兰迪配色……注意不要让文字显得看不清楚”；不喜欢灰蓝带底框
// MODE 切换：dark（v04/v05 原样）| A 燕麦底·雾蓝→鼠尾草 | B 灰绿白底·雾蓝→豆沙
const THEMES = {
  dark: { bg: '#070707', dot: '#3a3a3a', panel: 'rgba(16,20,26,0.92)', panelSolid: '#10141a', line: 'rgba(214,232,240,0.16)',
    ink: '#f2fbf7', mid: '#9aa7b2', dim: '#56606a', mist: '#96b5d8', mint: '#d4ead0', blue: '#7fa8dc', teal: '#7fbcc4', green: '#86c2b4',
    deepBlue: '#1c3a5c', deepTeal: '#1b4a44', g0: '#96b5d8', g1: '#d4ead0', shadow: 'rgba(0,0,0,0.55)',
    bgFilter: 'blur(18px) brightness(0.35)', wash: 'rgba(5,8,12,0.25)' },
  A: { bg: '#EEE9E1', dot: '#DAD2C6', panel: 'rgba(255,255,255,0)', panelSolid: '#E2DBD0', line: 'rgba(84,94,98,0.16)',
    ink: '#36424A', mid: '#7A817E', dim: '#B2B4AD', mist: '#6C8CA2', mint: '#6F937F', blue: '#6C8CA2', teal: '#6F9A9A', green: '#7E9C88',
    deepBlue: '#D3DDE2', deepTeal: '#D4DFD6', g0: '#5B7C93', g1: '#6A8F79', shadow: 'rgba(120,108,92,0.18)',
    bgFilter: 'blur(18px) brightness(1.1) saturate(0.55)', wash: 'rgba(238,233,225,0.66)' },
  // W：一亿 12-04“都很丑，就用白色和一个渐变色，白色可以作为背景……需要一些审美……看一些网站案例”
  //   白底 #FFF、近黑 #1D1D1F / 次级灰 #6E6E73（Apple 白底页通行）、只一个渐变：橙 #F7882F → 朱橘 #EE5A36（一亿 12-04 否掉石青→石绿：“不要这种渐变绿的，可以换一些橙色之类的色系”）
  W: { bg: '#FFFFFF', dot: '#FFFFFF', panel: 'rgba(255,255,255,0)', panelSolid: '#F6F5F3', line: 'rgba(29,29,31,0.12)',
    ink: '#1D1D1F', mid: '#6E6E73', dim: '#AEAEB2', mist: '#F07A2E', mint: '#EE5A36', blue: '#F07A2E', teal: '#EE6A33', green: '#EE5A36',
    deepBlue: '#FDEEE3', deepTeal: '#FCE8E1', g0: '#F7882F', g1: '#EE5A36', shadow: 'rgba(29,29,31,0.10)',
    bgFilter: 'opacity(0)', wash: 'rgba(255,255,255,0)' },
  B: { bg: '#E7EBE7', dot: '#CED6D1', panel: 'rgba(255,255,255,0)', panelSolid: '#DCE2DD', line: 'rgba(70,84,82,0.16)',
    ink: '#34403E', mid: '#79827F', dim: '#AEB5B1', mist: '#6B8698', mint: '#A0847C', blue: '#6B8698', teal: '#6E9690', green: '#7F998C',
    deepBlue: '#D2DBE0', deepTeal: '#E6D9D4', g0: '#5E7D92', g1: '#9C7C74', shadow: 'rgba(90,100,96,0.18)',
    bgFilter: 'blur(18px) brightness(1.1) saturate(0.55)', wash: 'rgba(231,235,231,0.66)' },
};
export const LIGHT = MODE !== 'dark';
export const C = THEMES[MODE];
export const GRAD = `linear-gradient(100deg, ${C.g0} 0%, ${C.g1} 100%)`;
// 渐变字：深色模式用浅渐变；浅色模式用莫兰迪深色调渐变，保证看得清
export const GT: React.CSSProperties = {
  backgroundImage: GRAD, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
  filter: LIGHT ? `drop-shadow(0 3px 10px ${C.shadow})` : 'drop-shadow(0 6px 18px rgba(0,0,0,0.55))',
};
// 底：点阵（和一亿包装版的 dots 镜头一致）
export const Dots: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, backgroundColor: C.bg,
    backgroundImage: `radial-gradient(circle at center, ${C.dot} 0, ${C.dot} 1.1px, transparent 1.5px)`, backgroundSize: '22px 20.5px' }} />
);
export const Stage: React.FC<{ children: React.ReactNode; bg?: React.ReactNode }> = ({ children, bg }) => (
  <div style={{ width: W, height: H, position: 'relative', overflow: 'hidden', backgroundColor: C.bg, fontFamily: FONT }}>
    {bg ?? <Dots />}
    {children}
  </div>
);
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
export const fadeIn = (f: number, a: number, d = 8) => interpolate(f, [a, a + d], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
export const fadeOut = (f: number, a: number, d = 8) => interpolate(f, [a, a + d], [1, 0], { ...clamp, easing: Easing.in(Easing.quad) });
// 字幕区：y ≥ 880 留给成片字幕，Shotcraft 画面主体放在 y 60–860
export const SAFE = { top: 60, bottom: 860 };

// 浅色模式：深色实拍底片提亮 + 莫兰迪洗白，让上面的深色字看得清
export const FOOT_FILTER = LIGHT ? 'brightness(1.5) saturate(0.6) contrast(0.8)' : undefined;
export const LightWash: React.FC<{ a?: number }> = ({ a = MODE === 'W' ? 1 : 0.8 }) => LIGHT ? (
  <div style={{ position: 'absolute', inset: 0, background: C.bg, opacity: a }} />
) : null;

// v06 科技感描边（一亿 12-04“那种比如带圆框的，可以加一些描边，做一些科技感的描边……看YouTube上一些博主的包装”）
// 参考 _ref_youtube/描边参考.md：Raycast 细边 + 橙色底边光、光沿边走一圈。白底版：
//   常驻 1.5px 发丝边 rgba(29,29,31,.10) → 入场 start+4..+40 一段 22% 周长的橙渐变光沿边走一圈 → 落定成 1.5px 橙渐变细边（0.55）+ 底边 2px 橙光（两端渐隐）
// 用法：放在卡片容器里（容器 position:relative），<TechFrame w={宽} h={高} r={圆角} start={卡片出现帧} />
export const TechFrame: React.FC<{ w: number; h: number; r?: number; start?: number; strength?: number }> = ({ w, h, r = 20, start = 0, strength = 1 }) => {
  const f = __ucf();
  const id = 'tf' + React.useId().replace(/:/g, '');
  if (!LIGHT) return null;
  const travel = interpolate(f, [start + 4, start + 40], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const segA = interpolate(f, [start + 4, start + 10, start + 34, start + 44], [0, 1, 1, 0], clamp);
  const rest = interpolate(f, [start + 28, start + 46], [0, 0.55], { ...clamp, easing: Easing.out(Easing.quad) }) * strength;
  const bottom = interpolate(f, [start + 30, start + 48], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }) * strength;
  const hair = interpolate(f, [start, start + 8], [0, 1], clamp);
  const s = 1.5, x = s / 2, y = s / 2, W = w - s, H = h - s, rr = Math.max(0, r - s / 2);
  return (
    <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 5 }}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={C.g0} /><stop offset="1" stopColor={C.g1} /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={C.g0} stopOpacity="0" /><stop offset="0.3" stopColor={C.g0} /><stop offset="0.7" stopColor={C.g1} /><stop offset="1" stopColor={C.g1} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x={x} y={y} width={W} height={H} rx={rr} fill="none" stroke="rgba(29,29,31,0.10)" strokeWidth={s} opacity={hair} />
      <rect x={x} y={y} width={W} height={H} rx={rr} fill="none" stroke={`url(#${id}g)`} strokeWidth={s} opacity={rest} />
      {segA > 0 ? <rect x={x} y={y} width={W} height={H} rx={rr} fill="none" stroke={`url(#${id}g)`} strokeWidth={2.4} pathLength={1}
        strokeDasharray="0.22 0.78" strokeDashoffset={-travel} strokeLinecap="round" opacity={segA * strength} /> : null}
      <rect x={w * 0.1} y={h - 1} width={w * 0.8} height={2} fill={`url(#${id}b)`} opacity={bottom} />
    </svg>
  );
};

// v06 电路网格底（一亿 12-04 看手绘段：“我觉得后边加一些这种效果当背景挺好的，前面那些白色的也可以用这种。”）
// public/ground.mp4 = 手绘引擎的白底网格 + 电路走线 + 橙色脉冲点，4680 帧整片长度。
// 按段落在成片里的起点偏移，切镜时脉冲点位置连续。只在 W 模式出，其他模式返回 null。
export const GROUND_OFF: Record<string, number> = {"SC01": 424, "SC13": 700, "SC02": 878, "SC03": 997, "SC14": 1223, "SC15": 1361, "SC04": 1530, "SC05": 1677, "SC21": 1829, "SC16": 1921, "SC17": 2186, "SC06": 2262, "SC18": 2440, "SC19": 2734, "SC20": 2893, "SC07": 3041, "SC08": 3122, "SC09": 3412, "SC10": 3849, "SC11": 4412};
export const GroundBg: React.FC<{ id: string; opacity?: number }> = ({ id, opacity = 1 }) => MODE === 'W' ? (
  <OffthreadVideo src={staticFile('ground.mp4')} muted trimBefore={GROUND_OFF[id] ?? 0}
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity }} />
) : null;
