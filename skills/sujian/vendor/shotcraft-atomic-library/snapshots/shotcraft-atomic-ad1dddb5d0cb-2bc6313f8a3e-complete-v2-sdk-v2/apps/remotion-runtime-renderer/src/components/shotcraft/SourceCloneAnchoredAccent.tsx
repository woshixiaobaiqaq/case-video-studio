import React from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {BoundShotcraftAsset, Rect, ShotcraftFamilyBinding} from '../../types';

const W = 1920;
const H = 1080;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const durations: Record<string, number> = {
  'anime-impact': 120, 'attention-bounce': 150, 'beat-pump': 140, 'confetti-crossfire': 160,
  'corner-spotlight-reveal': 105, 'flyline-arc': 140, 'glow-orb-ambient': 150,
  'glow-wake-sleep-panel': 135, 'halation-bloom': 145, 'impact-burst-kit': 140,
  'kanada-perspective-snap': 130, 'line-boil': 140, 'line-unfold-panel': 140,
  'misregistration-hit': 120, 'orb-flyline-relay': 155, 'pop-burst-confirm': 120,
  'reticle-lock-on': 140, 'score-slam': 135, 'sheen-sweep': 140, 'spotlight-sweep': 160
};
export const shotcraftAnchoredAccentStyleIds = Object.freeze(Object.keys(durations));

const assetFor = (binding: ShotcraftFamilyBinding) => {
  const assets = binding.assets.filter((item) => item.role === 'PRIMARY_MEDIA');
  if (assets.length !== 1 || !assets[0].cropRect) throw new Error('SHOTCRAFT_ANCHORED_ACCENT_PRIMARY_MEDIA_REQUIRED');
  return assets[0];
};
const rectFor = (binding: ShotcraftFamilyBinding, name: string) => {
  const matches = binding.geometries.filter((item) => item.name === name);
  if (matches.length !== 1 || matches[0].coordinateSpaceAssetId !== 'COMPOSITION') throw new Error(`SHOTCRAFT_ANCHORED_ACCENT_GEOMETRY_REQUIRED:${name}`);
  return matches[0].rect;
};
const colorFor = (binding: ShotcraftFamilyBinding) => {
  const fields = binding.fields.filter((item) => item.name === 'APPROVED_ACCENT_COLOR');
  if (fields.length !== 1 || typeof fields[0].value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(fields[0].value)) throw new Error('SHOTCRAFT_ANCHORED_ACCENT_COLOR_REQUIRED');
  return fields[0].value;
};
const center = (rect: Rect) => ({x: rect.x + rect.width / 2, y: rect.y + rect.height / 2});
const hash = (value: number) => {
  const n = Math.sin(value * 127.3) * 43758.5453;
  return n - Math.floor(n);
};

const EvidencePixels: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding}> = ({asset, binding}) => {
  const crop = asset.cropRect;
  if (!crop) throw new Error('SHOTCRAFT_ANCHORED_ACCENT_CROP_REQUIRED');
  const scale = W / crop.width;
  const style: React.CSSProperties = {position: 'absolute', left: -crop.x * scale, top: -crop.y * scale, width: asset.sourceWidth * scale, height: asset.sourceHeight * scale, objectFit: 'fill'};
  const src = staticFile(asset.sourceUri);
  if (asset.assetKind === 'image') return <Img src={src} style={style} />;
  const {fps} = useVideoConfig();
  const ranges = binding.timeRanges.filter((item) => item.assetId === asset.assetId);
  if (ranges.length !== 1) throw new Error('SHOTCRAFT_ANCHORED_ACCENT_TIME_RANGE_REQUIRED');
  return <OffthreadVideo src={src} muted startFrom={Math.round(ranges[0].startSeconds * fps)} endAt={Math.round(ranges[0].endSeconds * fps)} style={style} />;
};

const Page: React.FC<{binding: ShotcraftFamilyBinding; style?: React.CSSProperties}> = ({binding, style}) => {
  const asset = assetFor(binding);
  return <div style={{position: 'absolute', inset: 0, overflow: 'hidden', ...style}}><EvidencePixels asset={asset} binding={binding} /></div>;
};
const Target: React.FC<{binding: ShotcraftFamilyBinding; rect: Rect; style?: React.CSSProperties}> = ({binding, rect, style}) => (
  <div style={{position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height, overflow: 'hidden', ...style}}>
    <div style={{position: 'absolute', left: -rect.x, top: -rect.y, width: W, height: H}}><Page binding={binding} /></div>
  </div>
);

const Flyline: React.FC<{frame: number; start: number; from: Rect; to: Rect; accent: string; fadeAfter?: boolean}> = ({frame, start, from, to, accent, fadeAfter = false}) => {
  const duration = fadeAfter ? 24 : 22;
  if (frame < start || (fadeAfter && frame >= start + duration + 18)) return null;
  const progress = interpolate(frame, [start, start + duration], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const fade = fadeAfter ? interpolate(frame, [start + duration + 4, start + duration + 18], [1, 0], clamp) : 1;
  const a = center(from); const b = center(to);
  const c1 = {x: a.x + (b.x - a.x) * 0.34, y: a.y - Math.max(120, Math.abs(b.x - a.x) * 0.18)};
  const c2 = {x: a.x + (b.x - a.x) * 0.72, y: b.y + Math.max(90, Math.abs(b.x - a.x) * 0.12)};
  const point = (t: number) => {const u = 1 - t; return {x: u ** 3 * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * b.y};};
  const points = Array.from({length: Math.max(2, Math.ceil(progress * 100) + 1)}, (_, index) => point(Math.min(progress, index / 100)));
  const head = point(progress);
  return <svg width={W} height={H} style={{position: 'absolute', inset: 0, opacity: fade}}>
    <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth={12} strokeLinecap="round" />
    <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={accent} strokeWidth={5} strokeLinecap="round" />
    {frame < start + duration ? <><circle cx={head.x} cy={head.y} r={24} fill={accent} opacity={0.22} /><circle cx={head.x} cy={head.y} r={7} fill={accent} /></> : null}
  </svg>;
};

const Bursts: React.FC<{frame: number; at: number; anchor: Rect; accent: string; count: number; distance?: number; duration?: number}> = ({frame, at, anchor, accent, count, distance = 250, duration = 18}) => {
  const t = interpolate(frame, [at, at + duration], [0, 1], clamp);
  if (frame < at || frame >= at + duration) return null;
  const c = center(anchor);
  return <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>{Array.from({length: count}).map((_, index) => {
    const angle = index / count * Math.PI * 2 + (hash(index + 8) - 0.5) * 0.25;
    const d = distance * Easing.out(Easing.cubic)(t) * (0.72 + hash(index + 18) * 0.38);
    const len = 44 * (1 - t);
    return <line key={index} x1={c.x + Math.cos(angle) * d} y1={c.y + Math.sin(angle) * d} x2={c.x + Math.cos(angle) * (d + len)} y2={c.y + Math.sin(angle) * (d + len)} stroke={index % 3 === 0 ? accent : '#202020'} strokeWidth={8} strokeLinecap="round" opacity={1 - t} />;
  })}</svg>;
};

const AccentMotion: React.FC<{styleId: string; binding: ShotcraftFamilyBinding; frame: number}> = ({styleId, binding, frame}) => {
  const anchor = rectFor(binding, 'APPROVED_ANCHOR_RECT');
  const accent = colorFor(binding);
  const c = center(anchor);

  if (styleId === 'anime-impact') {
    const p = interpolate(frame, [24, 30], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
    const impact = frame >= 30 && frame <= 32;
    const since = frame - 33;
    const env = since >= 0 ? 6 * Math.exp(-since / 2.2) : 0;
    const tx = (W / 2 - c.x) * p + env * Math.sin(since * 3.7);
    const ty = (H / 2 - c.y) * p + env * 0.7 * Math.sin(since * 5.1 + 0.9);
    return <AbsoluteFill style={{background: impact ? '#111' : '#fff', overflow: 'hidden'}}>
      <Page binding={binding} style={{transform: `translate(${tx}px,${ty}px) scale(${interpolate(p, [0, 1], [1, 2.4])})`, transformOrigin: `${c.x}px ${c.y}px`, filter: impact ? 'invert(1) grayscale(1)' : undefined}} />
      {impact ? <Bursts frame={frame} at={30} anchor={anchor} accent={accent} count={30} distance={850} /> : null}
    </AbsoluteFill>;
  }

  if (styleId === 'attention-bounce') {
    const jumps = [{start: 12, dur: 16, peak: 0.5}, {start: 30, dur: 18, peak: 0.75}, {start: 50, dur: 20, peak: 0.95}, {start: 72, dur: 24, peak: 1.2}];
    let y = 0; let squash = 0; let stretch = 0;
    for (const jump of jumps) {const t = (frame - jump.start) / jump.dur; if (t > 0 && t < 1) {y = jump.peak * anchor.height * 4 * t * (1 - t); stretch = Math.abs(1 - 2 * t) * 0.14;} const land = jump.start + jump.dur; if (frame >= land && frame < land + 6) squash = Math.max(squash, 1 - (frame - land) / 6);}
    if (frame >= 9 && frame < 12) squash = Math.max(squash, (frame - 9) / 3 * 0.7);
    const sx = 1 + squash * 0.2 - stretch * 0.5; const sy = 1 - squash * 0.2 + stretch;
    const zoom = 1 + 0.08 * interpolate(frame, [72, 88], [0, 1], {...clamp, easing: Easing.inOut(Easing.quad)});
    return <><Page binding={binding} style={{filter: 'brightness(0.72)', transform: `scale(${zoom})`, transformOrigin: `${c.x}px ${c.y}px`}} /><Target binding={binding} rect={anchor} style={{transform: `translateY(${-y}px) scale(${sx},${sy})`, transformOrigin: '50% 100%', boxShadow: '0 18px 40px rgba(0,0,0,0.28)'}} /></>;
  }

  if (styleId === 'beat-pump') {
    const hits = [30, 54, 78, 102]; let index = -1; for (let i = 0; i < hits.length; i++) if (frame >= hits[i]) index = i;
    const t = index < 0 ? 999 : frame - hits[index]; const pump = t < 14 ? 1 + 0.08 * Math.exp(-t / 3) : 1;
    const split = t < 12 ? Math.cos((2 * Math.PI * t) / 6) * Math.exp(-t / 3) * [4, 7, 11, 16][Math.max(0, index)] : 0;
    return <AbsoluteFill style={{transform: `scale(${pump})`}}><Page binding={binding} /><Target binding={binding} rect={anchor} style={{transform: `translate(${split}px,${-split * 0.45}px)`, mixBlendMode: 'multiply', opacity: Math.abs(split) ? 0.65 : 0}} /><Target binding={binding} rect={anchor} style={{transform: `translate(${-split}px,${split * 0.45}px)`, mixBlendMode: 'multiply', opacity: Math.abs(split) ? 0.65 : 0, outline: `3px solid ${accent}`}} /></AbsoluteFill>;
  }

  if (styleId === 'confetti-crossfire') {
    const fire = 16; const decay = 0.9; const gravity = 1.5; const age = frame - fire;
    const scale = interpolate(frame, [0, 14], [0.6, 1], {...clamp, easing: Easing.out(Easing.back(1.8))});
    const particles = (side: -1 | 1) => Array.from({length: 50}).map((_, index) => {if (age <= 0) return null; const angle = ((side === 1 ? 120 : 60) + (hash(index + side * 17) - 0.5) * 55) * Math.PI / 180; const speed = 70 + hash(index + 22) * 25; const sum = (1 - decay ** age) / (1 - decay); const x = (side < 0 ? 120 : W - 120) + Math.cos(angle) * speed * sum; const g = gravity * (age - (decay - decay ** (age + 1)) / (1 - decay)) / (1 - decay); const y = H - 30 - Math.sin(angle) * speed * sum + g; if (x < -80 || x > W + 80 || y > H + 80) return null; return <div key={`${side}:${index}`} style={{position: 'absolute', left: x, top: y, width: 12 + hash(index + 31) * 12, height: 8 + hash(index + 41) * 8, background: index % 3 === 0 ? accent : '#555', transform: `rotate(${hash(index + 51) * 360 + age * (8 + hash(index + 61) * 7)}deg)`}} />;});
    return <><Page binding={binding} style={{filter: 'brightness(0.78)'}} /><Target binding={binding} rect={anchor} style={{transform: `scale(${scale})`, transformOrigin: '50% 50%', boxShadow: `0 0 0 4px ${accent}`}} />{particles(-1)}{particles(1)}</>;
  }

  if (styleId === 'corner-spotlight-reveal') {
    const radius = interpolate(frame, [0, 100], [160, 1300], clamp); const feather = radius * 0.85;
    const cx = interpolate(frame, [0, 96], [anchor.x, c.x], clamp); const cy = interpolate(frame, [0, 96], [anchor.y, c.y], clamp);
    const mask = `radial-gradient(circle ${radius + feather}px at ${cx}px ${cy}px, #000 0%, transparent 100%)`;
    return <AbsoluteFill style={{background: '#000'}}><Page binding={binding} style={{WebkitMaskImage: mask, maskImage: mask}} /></AbsoluteFill>;
  }

  if (styleId === 'flyline-arc' || styleId === 'orb-flyline-relay') {
    const second = rectFor(binding, 'APPROVED_SECONDARY_ANCHOR_RECT'); const third = rectFor(binding, 'APPROVED_TERTIARY_ANCHOR_RECT');
    const relay = styleId === 'orb-flyline-relay'; const t = relay ? (frame <= 95 ? frame : 95 + interpolate(frame, [95, 120], [0, 15], {...clamp, easing: Easing.out(Easing.sin)})) : frame;
    return <><Page binding={binding} style={{filter: relay ? 'brightness(0.42)' : 'brightness(0.82)'}} />
      {relay ? [second, third].map((rect, index) => <div key={index} style={{position: 'absolute', left: center(rect).x - 260, top: center(rect).y - 260, width: 520, height: 520, borderRadius: '50%', background: `radial-gradient(circle, ${accent}55, transparent 68%)`, filter: 'blur(100px)', transform: `translate(${Math.sin((t + index * 31) / 17) * 80}px,${Math.cos((t + index * 19) / 21) * 60}px)`}} />) : null}
      <Flyline frame={frame} start={relay ? 18 : 10} from={anchor} to={second} accent={accent} fadeAfter={relay} />
      <Flyline frame={frame} start={relay ? 52 : 46} from={second} to={third} accent={accent} fadeAfter={relay} />
      {[anchor, second, third].map((rect, index) => <div key={index} style={{position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height, borderRadius: 12, outline: `3px solid ${accent}`, opacity: frame >= [0, relay ? 42 : 32, relay ? 76 : 68][index] ? 1 : 0.2}} />)}
    </>;
  }

  if (styleId === 'glow-orb-ambient') {
    const t = frame <= 90 ? frame : 90 + interpolate(frame, [90, 120], [0, 18], {...clamp, easing: Easing.out(Easing.sin)});
    return <><Page binding={binding} style={{filter: 'brightness(0.32)'}} />{[0, 1, 2].map((index) => {const x = c.x + Math.sin(t / (15 + index * 3) + index) * (180 + index * 30); const y = c.y + Math.cos(t / (18 + index * 2) + index * 2) * (150 + index * 25); return <div key={index} style={{position: 'absolute', left: x - 300, top: y - 300, width: 600, height: 600, borderRadius: '50%', background: `radial-gradient(circle, ${accent}${index === 0 ? '66' : '44'}, transparent 70%)`, filter: 'blur(100px)', opacity: interpolate(frame, [0, 20], [0, 1], clamp)}} />;})}<div style={{position: 'absolute', left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height, borderRadius: 16, boxShadow: `0 0 28px 10px ${accent}55`}} /></>;
  }

  if (styleId === 'glow-wake-sleep-panel') {
    const sx = interpolate(frame, [4, 120], [-260, W + 260], clamp);
    const env = interpolate(frame, [0, 16, 100, 130], [0, 1, 1, 0], clamp);
    const tail = interpolate(frame, [100, 116, 132], [0, 0.8, 0.25], clamp);
    const drift = interpolate(frame, [0, 132], [-150, 150], clamp); const driftY = interpolate(frame, [0, 132], [-36, 36], clamp);
    const localX = sx - anchor.x;
    const mask = `radial-gradient(circle 640px at ${localX}px ${anchor.height * 0.25}px, rgba(0,0,0,1), rgba(0,0,0,${0.28 * env}) 58%, rgba(0,0,0,0.015) 92%)`;
    return <AbsoluteFill style={{background: '#040308', perspective: 1700}}><div style={{position: 'absolute', inset: 0, transform: `translate(${drift}px,${driftY}px) scale(1.05) rotateY(-13deg) rotateX(9deg) rotateZ(-17deg)`, transformOrigin: `${c.x}px ${c.y}px`}}><Page binding={binding} style={{filter: `brightness(${0.45 + env * 0.55})`}} /><Target binding={binding} rect={anchor} style={{WebkitMaskImage: mask, maskImage: mask, boxShadow: `0 0 28px ${accent}`, opacity: Math.max(env, tail)}} /><div style={{position: 'absolute', left: sx - 520, top: anchor.y - 300, width: 1040, height: 700, background: `radial-gradient(ellipse, ${accent}88, transparent 65%)`, filter: 'blur(34px)', opacity: env}} /></div></AbsoluteFill>;
  }

  if (styleId === 'halation-bloom') {
    const zoom = frame < 15 ? interpolate(frame, [8, 15], [2.4, 0.94], {...clamp, easing: Easing.in(Easing.quad)}) : interpolate(frame, [15, 17], [0.94, 1], {...clamp, easing: Easing.out(Easing.quad)});
    const bloomScale = interpolate(frame, [15, 21], [1, 1.3], {...clamp, easing: Easing.out(Easing.cubic)});
    const bloomFall = interpolate(frame, [21, 41], [1, 0.35], clamp); const bloomSettle = interpolate(frame, [41, 56], [0.35, 0.22], {...clamp, easing: Easing.out(Easing.quad)}); const bloom = frame < 41 ? bloomFall : bloomSettle;
    return <><Page binding={binding} style={{filter: 'brightness(0.52)'}} />{frame >= 15 ? <Target binding={binding} rect={anchor} style={{filter: 'blur(22px) brightness(1.8)', transform: `scale(${bloomScale})`, transformOrigin: '50% 50%', opacity: bloom, boxShadow: `0 0 48px ${accent}`}} /> : null}<Target binding={binding} rect={anchor} style={{transform: `scale(${zoom})`, transformOrigin: '50% 50%', opacity: interpolate(frame, [8, 11], [0, 1], clamp)}} /></>;
  }

  if (styleId === 'impact-burst-kit') {
    const impact = 20; const drop = interpolate(frame, [14, impact], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)}); const mainScale = interpolate(drop, [0, 1], [1.8, 1]); const mainY = interpolate(drop, [0, 1], [-120, 0]); const sq = interpolate(frame, [impact, impact + 3, impact + 6], [0, 1, 0], {...clamp, easing: Easing.out(Easing.quad)});
    const ringP = interpolate(frame, [impact, impact + 14], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const ringR = interpolate(ringP, [0, 1], [80, 900]); const ringOn = frame >= impact && frame < impact + 14;
    return <><Page binding={binding} style={{filter: 'brightness(0.72)'}} /><Target binding={binding} rect={anchor} style={{transform: `translateY(${mainY}px) scale(${mainScale * (1 + 0.07 * sq)},${mainScale * (1 - 0.1 * sq)})`, transformOrigin: '50% 100%', outline: `4px solid ${accent}`}} /><Bursts frame={frame} at={impact} anchor={anchor} accent={accent} count={14} distance={340} duration={22} />{ringOn ? <div style={{position: 'absolute', left: c.x - ringR, top: c.y - ringR, width: ringR * 2, height: ringR * 2, border: `4px solid ${accent}`, borderRadius: '50%', opacity: 0.75 * (1 - ringP)}} /> : null}</>;
  }

  if (styleId === 'kanada-perspective-snap') {
    const p = interpolate(frame, [0, 18], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const perspective = interpolate(p, [0, 1], [300, 1500]); const angle = interpolate(p, [0, 1], [58, 0]); const scale = interpolate(p, [0, 1], [1.7, 1]); const tx = interpolate(p, [0, 1], [-700, 0]); const rotY = frame <= 18 ? interpolate(frame, [14, 18], [0, 5], clamp) : interpolate(frame, [18, 22], [5, 0], {...clamp, easing: Easing.out(Easing.cubic)});
    return <AbsoluteFill style={{perspective, background: '#111'}}><Page binding={binding} style={{transform: `translateX(${tx}px) scale(${scale}) rotate3d(0.5, 1, 0.1, ${angle}deg) rotateY(${rotY}deg)`, transformOrigin: `${c.x}px ${c.y}px`, filter: frame < 18 ? 'blur(2px)' : undefined}} /></AbsoluteFill>;
  }

  if (styleId === 'line-boil') {
    const boiling = frame >= 35 && frame < 105; const seed = Math.floor(frame / 3);
    return <>{boiling ? <svg width={0} height={0}><defs><filter id="production-line-boil" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.015" numOctaves="2" seed={seed} result="noise" /><feDisplacementMap in="SourceGraphic" in2="noise" scale="8" xChannelSelector="R" yChannelSelector="G" /></filter></defs></svg> : null}<Page binding={binding} /><svg width={W} height={H} style={{position: 'absolute', inset: 0, filter: boiling ? 'url(#production-line-boil)' : undefined}}><rect x={anchor.x} y={anchor.y} width={anchor.width} height={anchor.height} rx={16} fill="none" stroke={accent} strokeWidth={6} /></svg></>;
  }

  if (styleId === 'line-unfold-panel') {
    const line = interpolate(frame, [14, 28], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const panel = interpolate(frame, [28, 46], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
    return <><Page binding={binding} style={{filter: 'brightness(0.68)'}} /><div style={{position: 'absolute', left: anchor.x, top: c.y - 3, width: anchor.width, height: 6, background: accent, transform: `scaleX(${line})`}} /><Target binding={binding} rect={anchor} style={{clipPath: `inset(${(1 - panel) * 50}% 0)`, outline: `3px solid ${accent}`}} /></>;
  }

  if (styleId === 'misregistration-hit') {
    const age = frame - 30; const split = age >= 0 && age < 12 ? 18 * Math.cos(age * Math.PI / 3) * Math.exp(-age / 3) : interpolate(frame, [24, 30], [0, 18], clamp);
    return <><Page binding={binding} /><Target binding={binding} rect={anchor} style={{transform: `translateX(${split}px)`, mixBlendMode: 'multiply', opacity: Math.abs(split) > 0.2 ? 0.62 : 0, outline: `3px solid ${accent}`}} /><Target binding={binding} rect={anchor} style={{transform: `translateX(${-split}px)`, mixBlendMode: 'multiply', opacity: Math.abs(split) > 0.2 ? 0.62 : 0, filter: 'grayscale(1)'}} /></>;
  }

  if (styleId === 'pop-burst-confirm') {
    const pop = 27; let scale = 1; if (frame > 20 && frame <= 23) scale = interpolate(frame, [20, 23], [1, 0.6], {easing: Easing.in(Easing.quad)}); else if (frame > 23 && frame <= pop) scale = 0.6; else if (frame <= 33 && frame > pop) scale = interpolate(frame, [pop, 33], [0.6, 1.35], {easing: Easing.out(Easing.cubic)}); else if (frame > 33) scale = interpolate(frame, [33, 44], [1.35, 1], {...clamp, easing: Easing.out(Easing.back(2))});
    return <><Page binding={binding} style={{filter: 'brightness(0.74)'}} /><Target binding={binding} rect={anchor} style={{transform: `scale(${scale})`, transformOrigin: '50% 50%', borderRadius: '50%'}} /><Bursts frame={frame} at={pop} anchor={anchor} accent={accent} count={10} distance={320} />{frame >= pop && frame < pop + 20 ? <div style={{position: 'absolute', left: c.x - (anchor.width / 2 + interpolate(frame, [pop, pop + 20], [0, anchor.width], clamp)), top: c.y - (anchor.width / 2 + interpolate(frame, [pop, pop + 20], [0, anchor.width], clamp)), width: anchor.width + interpolate(frame, [pop, pop + 20], [0, anchor.width * 2], clamp), height: anchor.width + interpolate(frame, [pop, pop + 20], [0, anchor.width * 2], clamp), borderRadius: '50%', border: `8px solid ${accent}`, opacity: interpolate(frame, [pop, pop + 20], [0.8, 0], clamp)}} /> : null}</>;
  }

  if (styleId === 'reticle-lock-on') {
    const fly = interpolate(frame, [14, 24], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const shrink = interpolate(frame, [24, 38, 43, 46], [2.2, 1.06, 0.94, 1], {...clamp, easing: Easing.inOut(Easing.cubic)}); const hw = (anchor.width / 2 + 14) * shrink; const hh = (anchor.height / 2 + 14) * shrink; const arm = 56;
    return <><Page binding={binding} />{frame >= 14 ? <div style={{position: 'absolute', inset: 0, transform: `translate(${(1 - fly) * 1100}px,${(1 - fly) * 620}px)`}}>{[[-1,-1],[1,-1],[-1,1],[1,1]].map(([sx,sy], index) => <div key={index} style={{position: 'absolute', left: c.x + sx * hw, top: c.y + sy * hh, width: arm, height: arm, borderLeft: sx < 0 ? `8px solid ${accent}` : undefined, borderRight: sx > 0 ? `8px solid ${accent}` : undefined, borderTop: sy < 0 ? `8px solid ${accent}` : undefined, borderBottom: sy > 0 ? `8px solid ${accent}` : undefined}} />)}</div> : null}</>;
  }

  if (styleId === 'score-slam') {
    const impact = 14; const entry = frame < impact ? interpolate(frame, [8, impact], [2.5, 0.97], {...clamp, easing: Easing.in(Easing.quad)}) : interpolate(frame, [impact, 22], [0.97, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const age = frame - impact; const shake = age >= 0 && age < 5 ? 18 * Math.exp(-age * 0.9) : 0;
    return <AbsoluteFill style={{transform: `translate(${shake * (hash(frame * 7) * 2 - 1)}px,${shake * (hash(frame * 13) * 2 - 1)}px)`}}><Page binding={binding} style={{filter: 'brightness(0.62) blur(2px)'}} /><Target binding={binding} rect={anchor} style={{transform: `scale(${entry})`, transformOrigin: '50% 50%', boxShadow: '0 12px 35px rgba(0,0,0,0.28)'}} /><Bursts frame={frame} at={impact} anchor={anchor} accent={accent} count={8} distance={300} /></AbsoluteFill>;
  }

  if (styleId === 'sheen-sweep') {
    const active = frame >= 40 && frame <= 68; const x = interpolate(frame, [40, 68], [-anchor.width * 1.6, anchor.width], {...clamp, easing: Easing.inOut(Easing.cubic)});
    return <><Page binding={binding} /><div style={{position: 'absolute', left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height, borderRadius: 18, overflow: 'hidden'}}>{active ? <div style={{position: 'absolute', left: x, top: 0, width: anchor.width * 1.6, height: anchor.height, background: `linear-gradient(115deg, transparent 42%, ${accent}99 50%, transparent 58%)`}} /> : null}</div></>;
  }

  if (styleId === 'spotlight-sweep') {
    const period = 55; const sweepEnd = 110; const revealEnd = 125; const x = c.x + Math.max(anchor.width, 360) * Math.sin(2 * Math.PI * Math.min(frame, sweepEnd) / period); const brighten = interpolate(frame, [sweepEnd, revealEnd], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)}); const mask = `radial-gradient(circle ${Math.max(anchor.width, 380)}px at ${x}px ${c.y}px, #000, transparent 100%)`;
    return <AbsoluteFill style={{background: '#171717'}}><Page binding={binding} style={{opacity: 0.08 + brighten * 0.92}} />{frame < revealEnd ? <Page binding={binding} style={{WebkitMaskImage: mask, maskImage: mask, opacity: 1 - brighten}} /> : null}</AbsoluteFill>;
  }

  throw new Error(`SHOTCRAFT_ANCHORED_ACCENT_STYLE_UNSUPPORTED:${styleId}`);
};

export const ShotcraftAnchoredAccentSourceClone: React.FC<{styleId: string; binding: ShotcraftFamilyBinding; durationFrames: number}> = ({styleId, binding, durationFrames}) => {
  const sourceDuration = durations[styleId];
  if (!sourceDuration || binding.styleId !== styleId || binding.adapterFamilyId !== 'ANCHORED_ACCENT_OVERLAY') throw new Error(`SHOTCRAFT_ANCHORED_ACCENT_BINDING_MISMATCH:${styleId}`);
  const current = useCurrentFrame();
  const frame = current / Math.max(1, durationFrames - 1) * (sourceDuration - 1);
  return <AbsoluteFill style={{overflow: 'hidden', background: '#f5f5f3'}}><AccentMotion styleId={styleId} binding={binding} frame={frame} /></AbsoluteFill>;
};
