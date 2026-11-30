import React from 'react';
import {Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame} from 'remotion';
import type {BoundShotcraftAsset, BoundShotcraftField, BoundShotcraftGeometry, ShotcraftFamilyBinding} from '../../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const sha256Pattern = /^[a-f0-9]{64}$/;
const forbiddenSourcePattern = /(?:fake|fixture|placeholder|lorem|sample)/i;

export const CLEAN_ROOM_TRANSITION_TIMING = {
  'shot-transitions-4': {
    sourceDurationFrames: 132,
    outgoingDepthTravel: [20, 58],
    darkField: [58, 62],
    incomingDepthTravel: [62, 80]
  },
  'shot-transitions-5': {
    sourceDurationFrames: 132,
    outgoingDefocus: [54, 70],
    incomingVisibility: [57, 73],
    incomingRefocus: [57, 81],
    focusStartOffsetFrames: 3
  },
  'shot-transitions-6': {
    sourceDurationFrames: 71,
    outgoingFade: [0, 8],
    titleCard: [8, 63],
    incomingFade: [63, 71],
    referenceTitleDurationFrames: 55
  }
} as const;

type TransitionStyleId = keyof typeof CLEAN_ROOM_TRANSITION_TIMING;

const sourceFrame = (frame: number, durationFrames: number, sourceDurationFrames: number) =>
  frame / Math.max(1, durationFrames - 1) * (sourceDurationFrames - 1);

const assertProvenance = (item: BoundShotcraftAsset | BoundShotcraftField | BoundShotcraftGeometry, label: string, allowedSourceKinds: string[]) => {
  const provenance = item.provenance;
  if (!provenance?.sourceId || !provenance.field || !sha256Pattern.test(provenance.sha256) || !allowedSourceKinds.includes(provenance.sourceKind)) {
    throw new Error(`SHOTCRAFT_TRANSITION_PROVENANCE_REQUIRED:${label}`);
  }
};

const resolveAsset = (binding: ShotcraftFamilyBinding, role: 'OUTGOING_SCENE' | 'INCOMING_SCENE') => {
  const matches = binding.assets.filter((asset) => asset.role === role);
  if (matches.length !== 1) throw new Error(`SHOTCRAFT_TRANSITION_ASSET_ROLE_AMBIGUOUS:${role}`);
  const asset = matches[0];
  assertProvenance(asset, role, ['MULTIMODAL_OBSERVATION', 'CURRENT_RUN_EVIDENCE', 'CURRENT_RUN_MATERIAL']);
  if (!asset.evidenceId || !asset.assetId || !sha256Pattern.test(asset.assetSha256)) {
    throw new Error(`SHOTCRAFT_TRANSITION_ASSET_IDENTITY_REQUIRED:${role}`);
  }
  if (!asset.sourceUri || forbiddenSourcePattern.test(asset.sourceUri)) {
    throw new Error(`SHOTCRAFT_TRANSITION_PRODUCTION_SOURCE_REQUIRED:${role}`);
  }
  if (!Number.isFinite(asset.sourceWidth) || !Number.isFinite(asset.sourceHeight) || asset.sourceWidth <= 0 || asset.sourceHeight <= 0) {
    throw new Error(`SHOTCRAFT_TRANSITION_SOURCE_DIMENSIONS_REQUIRED:${role}`);
  }
  if (!['image', 'svg', 'video', 'screen-recording'].includes(asset.assetKind)) {
    throw new Error(`SHOTCRAFT_TRANSITION_ASSET_KIND_UNSUPPORTED:${asset.assetKind}`);
  }
  return asset;
};

const resolveGeometry = (binding: ShotcraftFamilyBinding, name: 'OUTGOING_VISIBLE_CROP' | 'INCOMING_VISIBLE_CROP', asset: BoundShotcraftAsset) => {
  const matches = binding.geometries.filter((geometry) => geometry.name === name);
  if (matches.length !== 1) throw new Error(`SHOTCRAFT_TRANSITION_GEOMETRY_AMBIGUOUS:${name}`);
  const geometry = matches[0];
  assertProvenance(geometry, name, ['MULTIMODAL_OBSERVATION', 'APPROVED_LAYOUT', 'SOURCE_GEOMETRY']);
  if (geometry.coordinateSpaceAssetId !== asset.assetId) throw new Error(`SHOTCRAFT_TRANSITION_GEOMETRY_SPACE_MISMATCH:${name}`);
  const {x, y, width, height} = geometry.rect;
  if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > asset.sourceWidth || y + height > asset.sourceHeight) {
    throw new Error(`SHOTCRAFT_TRANSITION_GEOMETRY_OUT_OF_BOUNDS:${name}`);
  }
  return geometry;
};

const resolveField = (binding: ShotcraftFamilyBinding, name: 'TITLE_PRIMARY' | 'TITLE_EMPHASIS') => {
  const matches = binding.fields.filter((field) => field.name === name);
  if (matches.length !== 1) throw new Error(`SHOTCRAFT_TRANSITION_FIELD_AMBIGUOUS:${name}`);
  const field = matches[0];
  assertProvenance(field, name, ['APPROVED_SCRIPT', 'APPROVED_CAPTION', 'EVIDENCE_STRUCTURED_DATA']);
  if (typeof field.value !== 'string' || !field.value.trim() || forbiddenSourcePattern.test(field.value)) {
    throw new Error(`SHOTCRAFT_TRANSITION_APPROVED_TEXT_REQUIRED:${name}`);
  }
  return field.value;
};

const assertBinding = (binding: ShotcraftFamilyBinding, styleId: TransitionStyleId) => {
  if (binding.kind !== 'shotcraft-family-binding' || binding.styleId !== styleId || binding.adapterFamilyId !== 'SCENE_PAIR_TRANSITION') {
    throw new Error(`SHOTCRAFT_TRANSITION_BINDING_IDENTITY_MISMATCH:${styleId}`);
  }
  const outgoing = resolveAsset(binding, 'OUTGOING_SCENE');
  const incoming = resolveAsset(binding, 'INCOMING_SCENE');
  return {
    outgoing,
    incoming,
    outgoingCrop: resolveGeometry(binding, 'OUTGOING_VISIBLE_CROP', outgoing),
    incomingCrop: resolveGeometry(binding, 'INCOMING_VISIBLE_CROP', incoming)
  };
};

const assetSource = (sourceUri: string) => /^(?:https?:|data:|blob:)/.test(sourceUri) ? sourceUri : staticFile(sourceUri);

const EvidenceAsset: React.FC<{asset: BoundShotcraftAsset; crop: BoundShotcraftGeometry}> = ({asset, crop}) => {
  const {x, y, width, height} = crop.rect;
  const style: React.CSSProperties = {
    position: 'absolute',
    left: `${-x / width * 100}%`,
    top: `${-y / height * 100}%`,
    width: `${asset.sourceWidth / width * 100}%`,
    height: `${asset.sourceHeight / height * 100}%`,
    objectFit: 'fill'
  };
  const src = assetSource(asset.sourceUri);
  return asset.assetKind === 'video' || asset.assetKind === 'screen-recording'
    ? <OffthreadVideo src={src} muted style={style} />
    : <Img src={src} style={style} />;
};

const EvidenceLayer: React.FC<{
  asset: BoundShotcraftAsset;
  crop: BoundShotcraftGeometry;
  opacity: number;
  scale: number;
  blur: number;
  brightness?: number;
}> = ({asset, crop, opacity, scale, blur, brightness = 1}) => <div style={{
  position: 'absolute', inset: 0, overflow: 'hidden', opacity,
  transform: `scale(${scale})`, transformOrigin: '50% 50%',
  filter: `blur(${blur}px) brightness(${brightness})`
}}><EvidenceAsset asset={asset} crop={crop} /></div>;

export const ShotcraftDarkFieldDirectTransition: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const {outgoing, incoming, outgoingCrop, incomingCrop} = assertBinding(binding, 'shot-transitions-4');
  const frame = sourceFrame(useCurrentFrame(), durationFrames, CLEAN_ROOM_TRANSITION_TIMING['shot-transitions-4'].sourceDurationFrames);
  const outgoingTravel = interpolate(frame, [20, 58], [0, 1], {...clamp, easing: Easing.bezier(0.7, 0, 0.3, 1)});
  const outgoingOpacity = interpolate(frame, [52, 59], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  const incomingTravel = interpolate(frame, [62, 80], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const incomingOpacity = interpolate(frame, [62, 78], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  const drift = interpolate(frame, [58, 62], [-1.5, 1.5], clamp);
  return <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#030404'}}>
    <div style={{position: 'absolute', inset: '-4%', opacity: interpolate(frame, [56, 60, 64], [0, 0.14, 0], clamp), transform: `translateX(${drift}%)`, background: '#121515'}} />
    <EvidenceLayer asset={outgoing} crop={outgoingCrop} opacity={outgoingOpacity} scale={interpolate(outgoingTravel, [0, 1], [1, 2.15])} blur={interpolate(outgoingTravel, [0, 1], [0, 11])} brightness={interpolate(outgoingTravel, [0, 1], [1, 0.5])} />
    <EvidenceLayer asset={incoming} crop={incomingCrop} opacity={incomingOpacity} scale={interpolate(incomingTravel, [0, 1], [0.6, 1])} blur={interpolate(incomingTravel, [0, 1], [13, 0])} />
  </div>;
};

export const ShotcraftFocusRelayTransition: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const {outgoing, incoming, outgoingCrop, incomingCrop} = assertBinding(binding, 'shot-transitions-5');
  const frame = sourceFrame(useCurrentFrame(), durationFrames, CLEAN_ROOM_TRANSITION_TIMING['shot-transitions-5'].sourceDurationFrames);
  const outgoingFocus = interpolate(frame, [54, 70], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const incomingVisibility = interpolate(frame, [57, 73], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const incomingFocus = interpolate(frame, [57, 81], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  return <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#050505'}}>
    <EvidenceLayer asset={outgoing} crop={outgoingCrop} opacity={1 - outgoingFocus} scale={interpolate(outgoingFocus, [0, 1], [1, 1.035])} blur={interpolate(outgoingFocus, [0, 1], [0, 12])} />
    <EvidenceLayer asset={incoming} crop={incomingCrop} opacity={incomingVisibility} scale={interpolate(incomingFocus, [0, 1], [0.985, 1])} blur={interpolate(incomingFocus, [0, 1], [12, 0])} />
  </div>;
};

const revealedText = (text: string, progress: number) => text.slice(0, Math.floor(text.length * progress));

export const ShotcraftBlackTitleCardTransition: React.FC<{binding: ShotcraftFamilyBinding; durationFrames: number}> = ({binding, durationFrames}) => {
  const {outgoing, incoming, outgoingCrop, incomingCrop} = assertBinding(binding, 'shot-transitions-6');
  const primary = resolveField(binding, 'TITLE_PRIMARY');
  const emphasis = resolveField(binding, 'TITLE_EMPHASIS');
  const frame = sourceFrame(useCurrentFrame(), durationFrames, CLEAN_ROOM_TRANSITION_TIMING['shot-transitions-6'].sourceDurationFrames);
  const titleFrame = frame - 8;
  const primaryProgress = interpolate(titleFrame, [4, 19], [0, 1], clamp);
  const emphasisProgress = interpolate(titleFrame, [19, 36], [0, 1], clamp);
  const titleOpacity = interpolate(titleFrame, [0, 4, 46, 54], [0, 1, 1, 0], clamp);
  const incomingOpacity = interpolate(frame, [63, 70], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outgoingOpacity = interpolate(frame, [0, 8], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  return <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#000'}}>
    <EvidenceLayer asset={outgoing} crop={outgoingCrop} opacity={outgoingOpacity} scale={1} blur={interpolate(frame, [0, 8], [0, 4], clamp)} />
    <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: titleOpacity}}>
      <div style={{maxWidth: '78%', color: '#f3f3f1', fontFamily: 'Songti SC, STSong, Noto Serif CJK SC, serif', fontSize: 'clamp(30px, 4.8vh, 72px)', lineHeight: 1.08, textAlign: 'center', letterSpacing: 0}}>
        <div style={{fontWeight: 700, minHeight: '1.08em'}}>{revealedText(primary, primaryProgress)}</div>
        <div style={{display: 'inline-block', position: 'relative', minHeight: '1.08em', color: '#a6a6a4', fontStyle: 'italic', fontWeight: 600}}>
          {revealedText(emphasis, emphasisProgress)}
          <div style={{position: 'absolute', left: 0, bottom: '-0.18em', width: `${emphasisProgress * 100}%`, height: 2, background: '#8d8d8a'}} />
        </div>
      </div>
    </div>
    <EvidenceLayer asset={incoming} crop={incomingCrop} opacity={incomingOpacity} scale={interpolate(incomingOpacity, [0, 1], [0.985, 1])} blur={interpolate(incomingOpacity, [0, 1], [4, 0])} />
  </div>;
};
