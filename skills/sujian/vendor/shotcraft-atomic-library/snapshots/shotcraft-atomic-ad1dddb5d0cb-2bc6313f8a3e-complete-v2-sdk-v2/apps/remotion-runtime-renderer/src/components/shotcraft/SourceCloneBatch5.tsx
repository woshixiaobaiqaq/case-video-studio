import React from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {BoundShotcraftAsset, ShotcraftFamilyBinding} from '../../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const W = 1920;
const H = 1080;

const assetsFor = (binding: ShotcraftFamilyBinding, role: string, count: number) => {
  const matches = binding.assets.filter((asset) => asset.role === role);
  if (matches.length !== count) throw new Error(`SHOTCRAFT_BATCH5_ASSET_COUNT_INVALID:${role}:${count}`);
  for (const asset of matches) if (asset.cropRect === null) throw new Error(`SHOTCRAFT_BATCH5_CROP_REQUIRED:${role}`);
  return matches;
};

const approvedText = (binding: ShotcraftFamilyBinding, name: string) => {
  const matches = binding.fields.filter((field) => field.name === name);
  if (matches.length !== 1 || typeof matches[0].value !== 'string' || matches[0].value.trim() === '') throw new Error(`SHOTCRAFT_BATCH5_APPROVED_TEXT_INVALID:${name}`);
  return matches[0].value;
};

const approvedNumber = (binding: ShotcraftFamilyBinding, name: string) => {
  const matches = binding.fields.filter((field) => field.name === name);
  if (matches.length !== 1 || typeof matches[0].value !== 'number' || !Number.isFinite(matches[0].value)) throw new Error(`SHOTCRAFT_BATCH5_APPROVED_NUMBER_INVALID:${name}`);
  return matches[0].value;
};

const geometryFor = (binding: ShotcraftFamilyBinding, name: string) => {
  const matches = binding.geometries.filter((geometry) => geometry.name === name);
  if (matches.length !== 1) throw new Error(`SHOTCRAFT_BATCH5_GEOMETRY_INVALID:${name}`);
  const geometry = matches[0];
  const space = geometry.coordinateSpaceAssetId === 'COMPOSITION'
    ? {sourceWidth: W, sourceHeight: H}
    : binding.assets.find((asset) => asset.assetId === geometry.coordinateSpaceAssetId);
  if (!space) throw new Error(`SHOTCRAFT_BATCH5_GEOMETRY_SPACE_MISSING:${name}`);
  return {
    x: geometry.rect.x / space.sourceWidth * W,
    y: geometry.rect.y / space.sourceHeight * H,
    width: geometry.rect.width / space.sourceWidth * W,
    height: geometry.rect.height / space.sourceHeight * H
  };
};

const CropFill: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding}> = ({asset, binding}) => {
  const crop = asset.cropRect;
  if (!crop) throw new Error(`SHOTCRAFT_BATCH5_CROP_REQUIRED:${asset.role}`);
  const {fps} = useVideoConfig();
  const style: React.CSSProperties = {
    position: 'absolute', left: `${-crop.x / crop.width * 100}%`, top: `${-crop.y / crop.height * 100}%`,
    width: `${asset.sourceWidth / crop.width * 100}%`, height: `${asset.sourceHeight / crop.height * 100}%`, objectFit: 'fill'
  };
  const src = staticFile(asset.sourceUri);
  if (asset.assetKind === 'video' || asset.assetKind === 'screen-recording') {
    const ranges = binding.timeRanges.filter((range) => range.assetId === asset.assetId);
    if (ranges.length !== 1) throw new Error(`SHOTCRAFT_BATCH5_VIDEO_TIME_RANGE_REQUIRED:${asset.assetId}`);
    return <OffthreadVideo src={src} muted startFrom={Math.round(ranges[0].startSeconds * fps)} endAt={Math.round(ranges[0].endSeconds * fps)} style={style} />;
  }
  if (asset.assetKind === 'image') return <Img src={src} style={style} />;
  throw new Error(`SHOTCRAFT_BATCH5_ASSET_KIND_INVALID:${asset.assetKind}`);
};

const Scene: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding}> = ({asset, binding}) => <AbsoluteFill style={{overflow: 'hidden'}}><CropFill asset={asset} binding={binding} /></AbsoluteFill>;
const hashUnit = (value: number) => {
  const sample = Math.sin(value * 127.3) * 43758.5453;
  return sample - Math.floor(sample);
};

export const ShotcraftGlitchDisplaceSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 134;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const tearing = sourceFrame >= 45 && sourceFrame < 62;
  const active = sourceFrame >= 58 ? incoming : outgoing;
  if (!tearing) return <Scene asset={active} binding={binding} />;
  const rise = interpolate(sourceFrame, [45, 48], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const decay = interpolate(sourceFrame, [56, 62], [1, 0], clamp);
  const envelope = Math.min(rise, decay);
  const strips = 16;
  const stripHeight = H / strips;
  return <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#111'}}>
    <Scene asset={active} binding={binding} />
    <AbsoluteFill style={{transform: 'translateX(12px)', opacity: 0.35 * envelope, filter: 'brightness(0.45)'}}><Scene asset={active} binding={binding} /></AbsoluteFill>
    <AbsoluteFill style={{transform: 'translateX(-12px)', opacity: 0.28 * envelope, filter: 'invert(1)'}}><Scene asset={active} binding={binding} /></AbsoluteFill>
    {Array.from({length: strips}, (_, index) => {
      const dx = (hashUnit(index * 31 + sourceFrame * 7) * 2 - 1) * 70 * envelope;
      return <div key={index} style={{position: 'absolute', left: 0, top: index * stripHeight, width: W, height: stripHeight, overflow: 'hidden'}}>
        <div style={{position: 'absolute', left: dx, top: -index * stripHeight, width: W, height: H}}><Scene asset={active} binding={binding} /></div>
      </div>;
    })}
  </AbsoluteFill>;
};

const BlindSlice: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding; x: number}> = ({asset, binding, x}) => <div style={{position: 'absolute', width: W, height: H, left: -x}}><Scene asset={asset} binding={binding} /></div>;

export const ShotcraftBlindsSliceSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 149;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const stripWidth = 160;
  const waveEnd = 52;
  if (sourceFrame >= waveEnd) return <Scene asset={incoming} binding={binding} />;
  const seams: Array<{x: number; opacity: number}> = [];
  const strips = Array.from({length: 12}, (_, index) => {
    const x = index * stripWidth;
    const start = 20 + index * 2;
    const end = start + 10;
    if (sourceFrame < start) return <div key={index} style={{position: 'absolute', left: x, top: 0, width: stripWidth, height: H, overflow: 'hidden'}}><BlindSlice asset={outgoing} binding={binding} x={x} /></div>;
    if (sourceFrame >= end) return <div key={index} style={{position: 'absolute', left: x, top: 0, width: stripWidth, height: H, overflow: 'hidden'}}><BlindSlice asset={incoming} binding={binding} x={x} /></div>;
    const progress = interpolate(sourceFrame, [start, end], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
    const seamOpacity = Math.min(interpolate(sourceFrame, [start, start + 2], [0, 1], clamp), interpolate(sourceFrame, [end - 2, end], [1, 0], clamp));
    seams.push({x: x + stripWidth * (1 - progress), opacity: seamOpacity});
    return <div key={index} style={{position: 'absolute', left: x, top: 0, width: stripWidth, height: H, overflow: 'hidden'}}>
      <div style={{position: 'absolute', inset: 0, overflow: 'hidden', transform: `scaleX(${1 - progress})`, transformOrigin: '0% 50%'}}><BlindSlice asset={outgoing} binding={binding} x={x} /></div>
      <div style={{position: 'absolute', inset: 0, overflow: 'hidden', transform: `scaleX(${progress})`, transformOrigin: '100% 50%'}}><BlindSlice asset={incoming} binding={binding} x={x} /></div>
    </div>;
  });
  return <AbsoluteFill style={{overflow: 'hidden'}}>{strips}<svg width={W} height={H} style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>{seams.map((seam, index) => <g key={index} opacity={seam.opacity}><line x1={seam.x} y1={0} x2={seam.x} y2={H} stroke="rgba(255,255,255,0.45)" strokeWidth={16} /><line x1={seam.x} y1={0} x2={seam.x} y2={H} stroke="rgba(0,0,0,0.55)" strokeWidth={6} /><line x1={seam.x} y1={0} x2={seam.x} y2={H} stroke="rgba(255,255,255,0.95)" strokeWidth={3} /></g>)}</svg></AbsoluteFill>;
};

const stepValue = (frame: number, steps: Array<[number, number]>) => {
  let value = steps[0][1];
  for (const [threshold, next] of steps) if (frame >= threshold) value = next;
  return value;
};

export const ShotcraftColorBlockStepWipeSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 149;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const [primaryElement] = assetsFor(binding, 'PRIMARY_ELEMENT', 1);
  const [secondaryElement] = assetsFor(binding, 'SECONDARY_ELEMENT', 1);
  if (sourceFrame < 78) {
    const width = stepValue(sourceFrame, [[0, 0], [8, 280], [16, 820], [24, 1340], [32, 1920], [44, 1920]]);
    const height = stepValue(sourceFrame, [[0, 0], [8, 96], [16, 96], [24, 320], [32, 580], [44, 1080]]);
    const elementScale = stepValue(sourceFrame, [[0, 0], [52, 0.55], [58, 1.12], [63, 1]]);
    return <AbsoluteFill style={{overflow: 'hidden'}}><Scene asset={outgoing} binding={binding} /><div style={{position: 'absolute', left: W / 2 - width / 2, top: H / 2 - height / 2, width, height, backgroundColor: '#2383e2'}} />{sourceFrame >= 52 ? <div style={{position: 'absolute', left: 790, top: 370, width: 340, height: 340, overflow: 'hidden', borderRadius: 12, transform: `scale(${elementScale})`, boxShadow: '0 6px 24px rgba(0,0,0,0.18)'}}><CropFill asset={primaryElement} binding={binding} /></div> : null}</AbsoluteFill>;
  }
  const progress = stepValue(sourceFrame, [[78, 0], [84, 42], [96, 106], [108, 200]]);
  const positionIndex = stepValue(sourceFrame, [[78, 0], [84, 1], [96, 2], [108, 3]]);
  const positions: Array<[number, number]> = [[2100, 1180], [1480, 800], [980, 560], [560, 350]];
  const [x, y] = positions[positionIndex];
  const clipPath = progress <= 0 ? 'polygon(100% 100%, 100% 100%, 100% 100%)' : `polygon(${100 - progress}% 100%, 100% ${100 - progress}%, 100% 100%)`;
  return <AbsoluteFill style={{overflow: 'hidden'}}><Scene asset={incoming} binding={binding} /><AbsoluteFill style={{backgroundColor: '#e8503a', clipPath}} />{progress > 0 ? <div style={{position: 'absolute', left: x - 210, top: y - 145, width: 420, height: 290, overflow: 'hidden', transform: 'rotate(-4deg)', borderRadius: 12, boxShadow: '0 18px 50px rgba(0,0,0,0.3)'}}><CropFill asset={secondaryElement} binding={binding} /></div> : null}</AbsoluteFill>;
};

export const ShotcraftInkBleedRevealSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 129;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const radiusBase = interpolate(sourceFrame, [20, 98], [0, 1450], {...clamp, easing: Easing.out(Easing.quad)});
  const wobble = interpolate(sourceFrame, [78, 98], [1, 0], clamp);
  const radius = Math.max(0, radiusBase * (1 + 0.08 * Math.sin(sourceFrame * 0.32) * wobble));
  const displacement = interpolate(sourceFrame, [20, 98], [60, 160], clamp);
  if (sourceFrame >= 100) return <Scene asset={incoming} binding={binding} />;
  return <AbsoluteFill style={{overflow: 'hidden'}}><Scene asset={outgoing} binding={binding} /><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute', inset: 0}}><defs><filter id="shotcraft-batch5-ink" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves={3} seed={7} result="noise" /><feDisplacementMap in="SourceGraphic" in2="noise" scale={displacement} xChannelSelector="R" yChannelSelector="G" /></filter><mask id="shotcraft-batch5-ink-mask" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}><rect width={W} height={H} fill="black" />{radius > 0.5 ? <circle cx={800} cy={420} r={radius} fill="white" filter="url(#shotcraft-batch5-ink)" /> : null}</mask></defs><foreignObject width={W} height={H} mask="url(#shotcraft-batch5-ink-mask)"><div style={{position: 'relative', width: W, height: H}}><Scene asset={incoming} binding={binding} /></div></foreignObject></svg></AbsoluteFill>;
};

export const ShotcraftLetterformZoomSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 139;
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const text = approvedText(binding, 'APPROVED_TEXT');
  const fontSize = approvedNumber(binding, 'fontSize');
  const fontWeight = approvedNumber(binding, 'fontWeight');
  const measuredWidth = approvedNumber(binding, 'measuredWidth');
  const measuredHeight = approvedNumber(binding, 'measuredHeight');
  const origin = geometryFor(binding, 'APPROVED_LETTERFORM_ORIGIN');
  const textBox = geometryFor(binding, 'APPROVED_TEXT_BOX');
  if (measuredWidth > textBox.width || measuredHeight > textBox.height) throw new Error('SHOTCRAFT_BATCH5_TEXT_OVERFLOW');
  const originX = origin.x + origin.width / 2;
  const originY = origin.y + origin.height / 2;
  const progress = interpolate(sourceFrame, [25, 85], [0, 1], {...clamp, easing: Easing.bezier(0.6, 0, 0.85, 0.5)});
  const scale = 28 ** progress;
  const opacity = interpolate(scale, [15, 24], [1, 0], clamp);
  const visualBlur = interpolate(progress, [0, 0.45, 1], [0, 1.5, 16], clamp);
  const incomingScale = sourceFrame < 85 ? interpolate(progress, [0, 1], [1, 1.1]) : interpolate(sourceFrame, [85, 110], [1.1, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const textStyle: React.CSSProperties = {fontFamily: 'PingFang SC, Hiragino Sans GB, sans-serif', fontWeight, fontSize, letterSpacing: 0};
  const baseline = textBox.y + textBox.height * 0.82;
  return <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#f4f4f2'}}><AbsoluteFill style={{transform: `scale(${incomingScale})`, transformOrigin: `${originX}px ${originY}px`}}><Scene asset={incoming} binding={binding} /></AbsoluteFill>{opacity > 0 ? <div style={{position: 'absolute', inset: 0, transform: `scale(${scale})`, transformOrigin: `${originX}px ${originY}px`, opacity, filter: visualBlur / scale > 0.02 ? `blur(${visualBlur / scale}px)` : undefined}}><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute', inset: 0}}><defs><mask id="shotcraft-batch5-letterform"><rect width={W} height={H} fill="white" /><text x={textBox.x + textBox.width / 2} y={baseline} textAnchor="middle" fill="black" style={textStyle}>{text}</text></mask></defs><rect width={W} height={H} fill="#f4f4f2" mask="url(#shotcraft-batch5-letterform)" /><text x={textBox.x + textBox.width / 2} y={baseline} textAnchor="middle" fill="none" stroke="#1d1d1f" strokeWidth={3} opacity={0.3} style={textStyle}>{text}</text></svg></div> : null}</AbsoluteFill>;
};

export const ShotcraftLightLeakBurnSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 129;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const peak = 52;
  const sweep = interpolate(sourceFrame, [25, 95], [0, 1], {...clamp, easing: Easing.bezier(0.4, 0, 0.3, 1)});
  const rise = interpolate(sourceFrame, [25, peak], [0, 1], {...clamp, easing: Easing.in(Easing.quad)});
  const fall = interpolate(sourceFrame, [peak, 95], [1, 0], {...clamp, easing: Easing.out(Easing.cubic)});
  const intensity = sourceFrame <= peak ? rise : fall;
  const centerX = interpolate(sweep, [0, 1], [2350, -650]);
  const centerY = interpolate(sweep, [0, 1], [-500, 1500]);
  const blobs = [0, 1, 2].map((index) => ({dx: index * 260 - 260 + (Math.sin(index * 127.3) * 43758 % 1) * 90, dy: index * 200 - 200 + (Math.sin(index * 311.7) * 27183 % 1) * 70, diameter: 1500 + index * 450, color: ['#f6c878', '#e8a44a', '#d98a2b'][index], alpha: [0.95, 0.8, 0.55][index]}));
  return <AbsoluteFill style={{overflow: 'hidden'}}><AbsoluteFill style={{filter: `contrast(${1 - intensity * 0.45}) brightness(${1 + intensity * 0.35})`}}><Scene asset={sourceFrame <= peak ? outgoing : incoming} binding={binding} /></AbsoluteFill><AbsoluteFill style={{backgroundColor: '#e8a44a', opacity: intensity * 0.08, mixBlendMode: 'screen'}} />{blobs.map((blob, index) => <div key={index} style={{position: 'absolute', left: centerX + blob.dx - blob.diameter / 2, top: centerY + blob.dy - blob.diameter / 2, width: blob.diameter, height: blob.diameter, borderRadius: '50%', background: `radial-gradient(circle, ${blob.color} 0%, ${blob.color}cc 30%, transparent 68%)`, filter: 'blur(90px)', mixBlendMode: 'screen', opacity: blob.alpha * intensity}} />)}<div style={{position: 'absolute', left: centerX - 550, top: centerY - 550, width: 1100, height: 1100, borderRadius: '50%', background: 'radial-gradient(circle, #fff3dd 0%, #f6c878aa 45%, transparent 70%)', filter: 'blur(80px)', mixBlendMode: 'screen', opacity: intensity * intensity}} /></AbsoluteFill>;
};

export const ShotcraftMaskWipeSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const sourceFrame = frame / Math.max(1, durationFrames - 1) * 119;
  const [fullPage] = assetsFor(binding, 'FULL_PAGE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const [target] = assetsFor(binding, 'TARGET_ELEMENT', 1);
  const sourceRect = geometryFor(binding, 'APPROVED_TARGET_RECT');
  const progress = interpolate(sourceFrame, [40, 85], [0, 1], {...clamp, easing: Easing.bezier(0.5, 0, 0.2, 1)});
  const x = interpolate(progress, [0, 1], [sourceRect.x, 0]);
  const y = interpolate(progress, [0, 1], [sourceRect.y, 0]);
  const width = interpolate(progress, [0, 1], [sourceRect.width, W]);
  const height = interpolate(progress, [0, 1], [sourceRect.height, H]);
  const radius = interpolate(progress, [0, 1], [12, 0]);
  const innerScale = interpolate(progress, [0, 1], [0.42, 1]);
  return <AbsoluteFill style={{overflow: 'hidden'}}><Scene asset={fullPage} binding={binding} /><div style={{position: 'absolute', left: x, top: y, width, height, borderRadius: radius, overflow: 'hidden', boxShadow: progress > 0 && progress < 1 ? '0 16px 56px rgba(31,28,23,0.25)' : 'none'}}><div style={{position: 'absolute', width: W, height: H, left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${innerScale})`, overflow: 'hidden'}}><Scene asset={incoming} binding={binding} /></div><AbsoluteFill style={{opacity: Math.max(0, 1 - progress * 2.2), overflow: 'hidden'}}><CropFill asset={target} binding={binding} /></AbsoluteFill></div></AbsoluteFill>;
};
