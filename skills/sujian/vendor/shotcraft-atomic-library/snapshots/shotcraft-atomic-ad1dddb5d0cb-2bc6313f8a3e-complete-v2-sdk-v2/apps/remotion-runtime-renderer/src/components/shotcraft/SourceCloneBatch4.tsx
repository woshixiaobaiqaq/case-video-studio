import React from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {BoundShotcraftAsset, Rect, ShotcraftFamilyBinding} from '../../types';

const W = 1920;
const H = 1080;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const assetsFor = (binding: ShotcraftFamilyBinding, role: string, count: number) => {
  const assets = binding.assets.filter((asset) => asset.role === role);
  if (assets.length !== count) throw new Error(`SHOTCRAFT_BATCH4_ASSET_COUNT_INVALID:${role}:${count}`);
  for (const asset of assets) if (asset.cropRect === null) throw new Error(`SHOTCRAFT_BATCH4_CROP_REQUIRED:${role}`);
  return assets;
};

const geometryFor = (binding: ShotcraftFamilyBinding, name: string): Rect => {
  const matches = binding.geometries.filter((geometry) => geometry.name === name);
  if (matches.length !== 1) throw new Error(`SHOTCRAFT_BATCH4_GEOMETRY_INVALID:${name}`);
  const geometry = matches[0];
  const space = geometry.coordinateSpaceAssetId === 'COMPOSITION'
    ? {sourceWidth: W, sourceHeight: H}
    : binding.assets.find((asset) => asset.assetId === geometry.coordinateSpaceAssetId);
  if (!space) throw new Error(`SHOTCRAFT_BATCH4_GEOMETRY_SPACE_MISSING:${name}`);
  return {
    x: geometry.rect.x / space.sourceWidth * W,
    y: geometry.rect.y / space.sourceHeight * H,
    width: geometry.rect.width / space.sourceWidth * W,
    height: geometry.rect.height / space.sourceHeight * H
  };
};

const CropFill: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding}> = ({asset, binding}) => {
  const crop = asset.cropRect;
  if (!crop) throw new Error(`SHOTCRAFT_BATCH4_CROP_REQUIRED:${asset.role}`);
  const {fps} = useVideoConfig();
  const style: React.CSSProperties = {
    position: 'absolute', left: `${-crop.x / crop.width * 100}%`, top: `${-crop.y / crop.height * 100}%`,
    width: `${asset.sourceWidth / crop.width * 100}%`, height: `${asset.sourceHeight / crop.height * 100}%`, objectFit: 'fill'
  };
  const src = staticFile(asset.sourceUri);
  if (asset.assetKind === 'image') return <Img src={src} style={style} />;
  if (asset.assetKind === 'video' || asset.assetKind === 'screen-recording') {
    const ranges = binding.timeRanges.filter((range) => range.assetId === asset.assetId);
    if (ranges.length !== 1) throw new Error(`SHOTCRAFT_BATCH4_VIDEO_TIME_RANGE_REQUIRED:${asset.assetId}`);
    return <OffthreadVideo src={src} muted startFrom={Math.round(ranges[0].startSeconds * fps)} endAt={Math.round(ranges[0].endSeconds * fps)} style={style} />;
  }
  throw new Error(`SHOTCRAFT_BATCH4_ASSET_KIND_INVALID:${asset.assetKind}`);
};

const Scene: React.FC<{asset: BoundShotcraftAsset; binding: ShotcraftFamilyBinding}> = ({asset, binding}) => <AbsoluteFill style={{overflow: 'hidden'}}><CropFill asset={asset} binding={binding} /></AbsoluteFill>;

export const ShotcraftJumpCutPunchInSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const sourceFrame = useCurrentFrame() / Math.max(1, durationFrames - 1) * 134;
  const [media] = assetsFor(binding, 'PRIMARY_MEDIA', 1);
  const target = geometryFor(binding, 'APPROVED_TARGET_RECT');
  const scale = sourceFrame < 35 ? 1 : sourceFrame < 70 ? 1.6 : 2.6;
  const brightness = (sourceFrame >= 35 && sourceFrame < 37) || (sourceFrame >= 70 && sourceFrame < 72) ? 0.92 : 1;
  return <AbsoluteFill style={{overflow: 'hidden', filter: `brightness(${brightness})`}}><AbsoluteFill style={{transform: `scale(${scale})`, transformOrigin: `${target.x + target.width / 2}px ${target.y + target.height / 2}px`}}><Scene asset={media} binding={binding} /></AbsoluteFill></AbsoluteFill>;
};

export const ShotcraftDollyZoomSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const sourceFrame = useCurrentFrame() / Math.max(1, durationFrames - 1) * 134;
  const [background] = assetsFor(binding, 'BACKGROUND_PAGE', 1);
  const cards = assetsFor(binding, 'BACKGROUND_CARD', 8);
  const [subject] = assetsFor(binding, 'SUBJECT', 1);
  const subjectRect = geometryFor(binding, 'APPROVED_SUBJECT_RECT');
  const progress = interpolate(sourceFrame, [15, 110], [0, 1], {...clamp, easing: Easing.bezier(0.4, 0, 0.3, 1)});
  return <AbsoluteFill style={{overflow: 'hidden'}}>
    <AbsoluteFill style={{transform: `scale(${1 + progress * 1.25})`, transformOrigin: '960px 540px', filter: `blur(${progress * 3.5}px) saturate(0.9)`}}>
      <AbsoluteFill style={{opacity: 0.55}}><Scene asset={background} binding={binding} /></AbsoluteFill>
      {cards.map((asset, index) => {
        const rect = geometryFor(binding, `APPROVED_BACKGROUND_CARD_${index + 1}`);
        return <div key={asset.assetId} style={{position: 'absolute', ...rect, overflow: 'hidden', borderRadius: 12, opacity: 0.9, boxShadow: '0 6px 20px rgba(31,28,23,0.12)'}}><CropFill asset={asset} binding={binding} /></div>;
      })}
    </AbsoluteFill>
    <div style={{position: 'absolute', ...subjectRect, overflow: 'hidden', borderRadius: 14, boxShadow: `0 ${12 + progress * 16}px ${40 + progress * 28}px rgba(31,28,23,${0.16 + progress * 0.1})`}}><CropFill asset={subject} binding={binding} /></div>
  </AbsoluteFill>;
};

const TickerColumn: React.FC<{binding: ShotcraftFamilyBinding; assets: BoundShotcraftAsset[]; rect: Rect; loopFrames: number; direction: -1 | 1}> = ({binding, assets, rect, loopFrames, direction}) => {
  const frame = useCurrentFrame();
  const progress = (frame % loopFrames) / loopFrames;
  const translateY = direction === -1 ? progress * -50 : -50 + progress * 50;
  return <div style={{position: 'absolute', ...rect, overflow: 'visible'}}><div style={{display: 'flex', flexDirection: 'column', transform: `translateY(${translateY}%)`, willChange: 'transform'}}>{[...assets, ...assets].map((asset, index) => {
    const crop = asset.cropRect;
    if (!crop) throw new Error(`SHOTCRAFT_BATCH4_CROP_REQUIRED:${asset.role}`);
    return <div key={`${asset.assetId}:${index}`} style={{position: 'relative', width: rect.width, height: rect.width * crop.height / crop.width, marginBottom: 30, overflow: 'hidden', borderRadius: 16, boxShadow: '0 12px 40px rgba(0,0,0,0.45)'}}><CropFill asset={asset} binding={binding} /></div>;
  })}</div></div>;
};

export const ShotcraftPageWaterfallWallSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  assetsFor(binding, 'COLLECTION_ITEM', 12);
  const layouts = binding.collections.filter((collection) => collection.role === 'APPROVED_COLUMN_LAYOUT');
  if (layouts.length !== 1 || layouts[0].items.length !== 12) throw new Error('SHOTCRAFT_BATCH4_COLUMN_LAYOUT_INVALID');
  const groups = [1, 2, 3].map((column) => {
    const geometryName = `APPROVED_COLUMN_${column}`;
    const assets = layouts[0].items.filter((item) => item.geometryName === geometryName).map((item) => binding.assets.find((asset) => asset.assetId === item.assetId)).filter((asset): asset is BoundShotcraftAsset => asset !== undefined);
    if (assets.length !== 4) throw new Error(`SHOTCRAFT_BATCH4_COLUMN_ITEM_COUNT_INVALID:${geometryName}`);
    return {assets, rect: geometryFor(binding, geometryName)};
  });
  const push = interpolate(frame, [0, Math.max(1, durationFrames - 1)], [1, 1.06]);
  return <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#101014'}}><AbsoluteFill style={{transform: `scale(${push})`}}><AbsoluteFill style={{transform: 'perspective(1000px) rotateX(20deg) scale(1.2)', transformOrigin: 'center center'}}><TickerColumn binding={binding} assets={groups[0].assets} rect={groups[0].rect} loopFrames={12 * fps} direction={-1} /><TickerColumn binding={binding} assets={groups[1].assets} rect={groups[1].rect} loopFrames={9 * fps} direction={1} /><TickerColumn binding={binding} assets={groups[2].assets} rect={groups[2].rect} loopFrames={14 * fps} direction={-1} /></AbsoluteFill></AbsoluteFill><div style={{position: 'absolute', inset: '0 0 auto', height: 200, background: 'linear-gradient(to bottom, #101014 0%, transparent 100%)'}} /><div style={{position: 'absolute', inset: 'auto 0 0', height: 200, background: 'linear-gradient(to top, #101014 0%, transparent 100%)'}} /></AbsoluteFill>;
};

export const ShotcraftFlashCutSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const sourceFrame = useCurrentFrame() / Math.max(1, durationFrames - 1) * 42;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const cutFrame = 14;
  const flashFrame = sourceFrame - 9;
  const opacity = interpolate(flashFrame, [0, 4, 10], [0, 0.85, 0], clamp);
  const outgoingScale = interpolate(sourceFrame, [0, cutFrame], [1, 1.08], {...clamp, easing: Easing.in(Easing.quad)});
  const incomingScale = interpolate(sourceFrame, [cutFrame, 42], [1.04, 1.14], {...clamp, easing: Easing.out(Easing.cubic)});
  const incomingY = interpolate(sourceFrame, [cutFrame, 42], [0, -120], {...clamp, easing: Easing.bezier(0.3, 0, 0.25, 1)});
  return <AbsoluteFill style={{overflow: 'hidden'}}>
    {sourceFrame < cutFrame
      ? <AbsoluteFill style={{transform: `scale(${outgoingScale})`, transformOrigin: '50% 50%'}}><Scene asset={outgoing} binding={binding} /></AbsoluteFill>
      : <AbsoluteFill style={{transform: `translateY(${incomingY}px) scale(${incomingScale})`, transformOrigin: '50% 25%'}}><Scene asset={incoming} binding={binding} /></AbsoluteFill>}
    <AbsoluteFill style={{pointerEvents: 'none', opacity, background: 'radial-gradient(ellipse at 50% 45%, rgba(255,248,235,0.98), rgba(255,244,224,0.55) 55%, transparent 80%)'}} />
  </AbsoluteFill>;
};

export const ShotcraftBarnDoorSplitSourceClone: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const sourceFrame = useCurrentFrame() / Math.max(1, durationFrames - 1) * 129;
  const [outgoing] = assetsFor(binding, 'OUTGOING_SCENE', 1);
  const [incoming] = assetsFor(binding, 'INCOMING_SCENE', 1);
  const slide = interpolate(sourceFrame, [30, 50], [0, 980], {...clamp, easing: Easing.in(Easing.cubic)});
  const scale = interpolate(sourceFrame, [30, 55], [1.06, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const crack = (sourceFrame >= 18 && sourceFrame < 22) || (sourceFrame >= 25 && sourceFrame < 29);
  const torn = sourceFrame >= 30;
  const half = (side: 'left' | 'right') => <div style={{position: 'absolute', left: side === 'left' ? 0 : 960, top: 0, width: 960, height: H, overflow: 'hidden', transform: `translateX(${side === 'left' ? -slide : slide}px)`}}><div style={{position: 'absolute', left: side === 'left' ? 0 : -960, top: 0, width: W, height: H}}><Scene asset={outgoing} binding={binding} /></div>{torn ? <div style={{position: 'absolute', top: 0, [side === 'left' ? 'right' : 'left']: 0, width: 3, height: H, background: '#171715', boxShadow: side === 'left' ? '-8px 0 14px rgba(0,0,0,0.4)' : '8px 0 14px rgba(0,0,0,0.4)'}} /> : null}</div>;
  return <AbsoluteFill style={{overflow: 'hidden'}}><AbsoluteFill style={{transform: `scale(${scale})`, transformOrigin: '50% 50%'}}><Scene asset={incoming} binding={binding} /></AbsoluteFill>{half('left')}{half('right')}{crack ? <div style={{position: 'absolute', left: 959, top: 0, width: 2, height: H, background: '#171715'}} /> : null}</AbsoluteFill>;
};
