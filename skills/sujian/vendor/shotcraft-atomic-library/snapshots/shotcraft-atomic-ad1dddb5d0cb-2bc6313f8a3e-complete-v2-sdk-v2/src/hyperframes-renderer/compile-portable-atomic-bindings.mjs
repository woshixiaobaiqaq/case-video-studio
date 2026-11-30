import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {bindPortableAtomicProgram} from '../shotcraft-atomic-runtime/bind-portable-atomic-program.mjs';
import {loadAtomicMotionProgram} from '../shotcraft-atomic-runtime/load-atomic-motion-program.mjs';
import {canonicalHash, canonicalizeValue} from '../template-lock/canonicalize.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const normalizeName = (value) => String(value ?? '').replace(/[^A-Za-z0-9_.\[\]]/g, '').toLowerCase();
const evaluateLockedArithmetic = (expression) => {
  const tokens = expression.match(/\d+(?:\.\d+)?|[()+\-*/]/g);
  if (!tokens || tokens.join('').replace(/\s/g, '') !== expression.replace(/\s/g, '')) return null;
  let cursor = 0;
  const primary = () => {
    const token = tokens[cursor++];
    if (token === '(') { const value = addSub(); if (tokens[cursor++] !== ')') return null; return value; }
    if (token === '-') { const value = primary(); return value === null ? null : -value; }
    if (token === '+') return primary();
    const value = Number(token);
    return Number.isFinite(value) ? value : null;
  };
  const mulDiv = () => {
    let value = primary();
    while (tokens[cursor] === '*' || tokens[cursor] === '/') {
      const operator = tokens[cursor++];
      const right = primary();
      if (value === null || right === null || (operator === '/' && right === 0)) return null;
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  };
  const addSub = () => {
    let value = mulDiv();
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const operator = tokens[cursor++];
      const right = mulDiv();
      if (value === null || right === null) return null;
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  };
  const result = addSub();
  return cursor === tokens.length && Number.isFinite(result) ? result : null;
};
const outputRange = (loaded) => {
  const values = loaded.parameters.outputRange ?? loaded.parameters.keyframes?.map((item) => item.value) ?? [];
  return Array.isArray(values) ? values.filter(Number.isFinite) : [];
};

const contentSlotRegistryCache = new Map();
const portraitCompatibilityCache = new Map();
const loadContentSlotRegistry = async (skillRoot) => {
  if (contentSlotRegistryCache.has(skillRoot)) return contentSlotRegistryCache.get(skillRoot);
  const registry = JSON.parse(await readFile(path.join(skillRoot, 'assets/shotcraft-atomic-content-slot-registry.json'), 'utf8'));
  const {registryHash, ...withoutHash} = registry;
  if (canonicalHash(withoutHash) !== registryHash || registry.stats.slotCount !== 758) throw new Error('SHOTCRAFT_CONTENT_SLOT_REGISTRY_DRIFT');
  const loaded = {registry, byAtom: new Map(registry.slots.map((item) => [item.atomId, item]))};
  contentSlotRegistryCache.set(skillRoot, loaded);
  return loaded;
};

const loadPortraitCompatibility = async (skillRoot) => {
  if (portraitCompatibilityCache.has(skillRoot)) return portraitCompatibilityCache.get(skillRoot);
  const registry = JSON.parse(await readFile(path.join(skillRoot, 'assets/shotcraft-portrait-atomic-compatibility.json'), 'utf8'));
  const {registryHash, ...withoutHash} = registry;
  if (canonicalHash(withoutHash) !== registryHash || registry.stats.total !== 758 || registry.entries.length !== 758) throw new Error('SHOTCRAFT_PORTRAIT_ATOMIC_COMPATIBILITY_DRIFT');
  const loaded = {registry, byAtom: new Map(registry.entries.map((entry) => [entry.atomId, entry]))};
  portraitCompatibilityCache.set(skillRoot, loaded);
  return loaded;
};

export function resolvePortableAtomicTargetChannel({allocation, loadedProgram}) {
  const portable = loadedProgram.atom.portableProgram;
  if (!portable.requiresExplicitTargetChannel) return portable.targetChannel;
  const signal = normalizeName(allocation.codeRef.binding);
  const capability = allocation.needCapability || loadedProgram.atom.capability;
  if (/opacity|alpha|fade|(^|\.)(op|o)$/.test(signal) || capability === 'OPACITY_REVEAL') return 'opacity';
  if (/blur|dof|sharp/.test(signal) || capability === 'FOCUS_BLUR') return 'filter.blur';
  if (/rot|angle|theta|orbit|roll/.test(signal) || capability === 'ROTATION_ORBIT') return 'transform.rotation';
  if (/(^|\.)(x|left|right|panx|driftx)(\[|$)/.test(signal)) return 'transform.x';
  if (/(^|\.)(y|top|bottom|pany|drifty)(\[|$)/.test(signal)) return 'transform.y';
  if (/camera|zoom|scale|grow|shrink|pulse|press|squash|lift/.test(signal) || capability === 'FOCUS_SCALE' || capability === 'SPRING_IMPACT') return 'transform.scale';
  if (/mask|clip|wipe|iris|curtain|cover/.test(signal) || capability === 'MASK_REVEAL') return 'mask.progress';
  if (/path|trace|stroke|dash|line/.test(signal) || capability === 'PATH_PROGRESS') return 'path.progress';
  if (/count|digit|number|value|metric|range/.test(signal) || capability === 'NUMERIC_PROGRESS') return 'numeric.value';
  if (/color|hue|lit|glow|bright|dark|shade|bloom/.test(signal) || capability === 'COLOR_ACCENT') return 'color.progress';
  if (allocation.targetLayer === 'TEXT') return 'text.progress';
  if (allocation.targetLayer === 'DATA') return 'data.progress';
  if (allocation.targetLayer === 'COMPOSITION') return 'scene.progress';
  if (allocation.targetLayer === 'HUD') return 'ui.progress';
  return 'media.progress';
}

export function classifyPortableAtomicAdapter({allocation, targetChannel}) {
  if (allocation.portableProgram.executorKind === 'TEXT_HOST_PROGRAM' || targetChannel.startsWith('text.')) return 'TYPOGRAPHY';
  if (allocation.portableProgram.executorKind === 'LAYER_HOST_PROGRAM') return allocation.slot === 'CAMERA' ? 'CAMERA' : 'TRANSITION';
  if (targetChannel.startsWith('scene.')) return targetChannel === 'scene.rhythm' ? 'CAMERA' : 'TRANSITION';
  if (targetChannel.startsWith('transform.')) return allocation.targetLayer === 'COMPOSITION' ? 'CAMERA' : 'TRANSFORM';
  if (targetChannel === 'opacity' || targetChannel.startsWith('filter.') || targetChannel === 'color.progress') return 'VISIBILITY_FILTER';
  if (targetChannel.startsWith('mask.') || targetChannel === 'ui.progress') return 'GEOMETRY_MASK';
  if (targetChannel.startsWith('path.') || targetChannel.startsWith('numeric.') || targetChannel === 'data.progress') return 'DATA_PATH';
  return 'MEDIA';
}

const provenance = ({node, asset, fact, sha256 = null}) => ({
  sourceKind: 'CURRENT_RUN_RENDER_CONTRACT',
  sourceId: `${node.shotId}:${asset?.assetId ?? 'composition'}`,
  sha256: sha256 ?? asset?.sha256 ?? canonicalHash({shotId: node.shotId, fact}),
  fact
});

const rectRef = ({geometryId, sourceWidth, sourceHeight, rect, node, asset, fact}) => ({
  geometryId,
  sourceWidth,
  sourceHeight,
  rect,
  provenance: provenance({node, asset, fact})
});

const boundReceiptGeometries = ({node, asset}) => {
  const binding = node.shotcraftBinding?.binding;
  if (!binding) return [];
  const refs = [];
  const addAsset = (bound, suffix) => {
    const rect = bound?.sourceRect ?? bound?.cropRect ?? (bound ? {x: 0, y: 0, width: bound.sourceWidth, height: bound.sourceHeight} : null);
    if (rect) refs.push(rectRef({geometryId: `${node.shotId}:${suffix}`, sourceWidth: bound.sourceWidth, sourceHeight: bound.sourceHeight, rect, node, asset: {assetId: bound.assetId, sha256: bound.assetSha256}, fact: `verified ${suffix} geometry from current Shotcraft binding`}));
  };
  if (binding.kind === 'before-after-binding') { addAsset(binding.before, 'before'); addAsset(binding.after, 'after'); }
  if (binding.kind === 'odometer-binding') addAsset(binding.source, 'numeric-source');
  if (binding.kind === 'panel-to-canvas-binding') {
    addAsset(binding.fullPage, 'full-page');
    for (const [index, item] of binding.items.entries()) {
      addAsset(item.asset, `element-${index}`);
      refs.push(rectRef({geometryId: `${node.shotId}:destination-${index}`, sourceWidth: asset.sourceWidth, sourceHeight: asset.sourceHeight, rect: item.destination.rect, node, asset, fact: `verified destination ${index} from current Shotcraft binding`}));
    }
  }
  if (binding.kind === 'shotcraft-family-binding') {
    for (const [index, geometry] of binding.geometries.entries()) refs.push(rectRef({geometryId: `${node.shotId}:family-${geometry.name}-${index}`, sourceWidth: asset.sourceWidth, sourceHeight: asset.sourceHeight, rect: geometry.rect, node, asset, fact: `verified family geometry ${geometry.name}`}));
  }
  return refs;
};

const geometryRefs = ({node, asset, requiredGeometry}) => {
  const refs = boundReceiptGeometries({node, asset});
  const sourceRect = node.sourceRect ?? (asset.mediaType === 'evidence-group' ? null : {x: 0, y: 0, width: asset.sourceWidth, height: asset.sourceHeight});
  if (sourceRect) refs.unshift(rectRef({geometryId: `${node.shotId}:primary-source`, sourceWidth: asset.sourceWidth, sourceHeight: asset.sourceHeight, rect: sourceRect, node, asset, fact: 'verified primary source geometry from current render asset'}));
  const unique = [...new Map(refs.map((item) => [item.geometryId, item])).values()];
  if (requiredGeometry === 'CURRENT_ASSET') return [];
  if (requiredGeometry === 'VERIFIED_RECT' || requiredGeometry === 'SEPARATE_ELEMENT_GEOMETRY') return unique.slice(0, 1);
  return unique.slice(0, 2);
};

const currentCollectionCount = (node) => {
  const binding = node.shotcraftBinding?.binding;
  if (binding?.kind === 'panel-to-canvas-binding') return binding.items.length;
  if (binding?.kind === 'shotcraft-family-binding') return Math.max(1, ...binding.collections.map((item) => item.items.length), binding.assets.length);
  return 1;
};

const currentDataValue = (node) => {
  const binding = node.shotcraftBinding?.binding;
  if (binding?.kind === 'odometer-binding') return Number(binding.to.value);
  if (binding?.kind === 'shotcraft-family-binding') return binding.fields.find((item) => typeof item.value === 'number')?.value ?? null;
  return null;
};

const phaseValue = ({name, node}) => {
  const key = normalizeName(name);
  const proof = node.motionBinding.proofFrames;
  if (/exit|out|end|done|complete|last/.test(key)) return node.durationFrames - 1;
  if (/hold|settle|land|arrive|merge/.test(key)) return proof.settled;
  if (/peak|beat|hit|cue|flash|switch|swap|takeover|explode|shock/.test(key)) return proof.motionPeak;
  if (/start|t0|in|enter|appear|typed|word/.test(key)) return proof.establish;
  return null;
};

const geometryValue = ({name, rect}) => {
  const key = normalizeName(name);
  if (/(?:from|home|position|point|cam)\[?0\]?$|(?:from|home|position|point|cam)\.x(?:\[0\])?$/i.test(key)) return rect.x;
  if (/(?:from|home|position|point|cam)\[?1\]?$|(?:from|home|position|point|cam)\.y(?:\[1\])?$/i.test(key)) return rect.y;
  if (/\.from\[0\]|\.home\[0\]/.test(key)) return rect.x;
  if (/\.from\[1\]|\.home\[1\]/.test(key)) return rect.y;
  if (/\.x(?:\[0\])?$|(^|[._])x[01]?$|left|sourcex/.test(key)) return rect.x;
  if (/\.y(?:\[1\])?$|(^|[._])y[01]?$|top|sourcey/.test(key)) return rect.y;
  if (/\.w$|width|right/.test(key)) return rect.width;
  if (/\.h$|height|bottom/.test(key)) return rect.height;
  if (/\.r$|radius|rad/.test(key)) return Math.min(rect.width, rect.height) / 2;
  if (/targetx|cx/.test(key)) return rect.x + rect.width / 2;
  if (/targety|cy/.test(key)) return rect.y + rect.height / 2;
  return null;
};

const sourceLiteral = async ({skillRoot, loadedProgram, name}) => {
  const normalized = String(name).replace(/^raw\(([^)]+)\)$/, '$1');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*(?:\[[01]\])?$/.test(normalized)) return null;
  const source = await readFile(path.join(skillRoot, loadedProgram.atom.codeRef.sourcePath), 'utf8');
  const match = normalized.match(/^([A-Za-z_$][A-Za-z0-9_$]*)(?:\[([01])\])?$/);
  const identifier = match[1];
  const index = match[2] === undefined ? null : Number(match[2]);
  const array = source.match(new RegExp(`(?:const|let)\\s+${identifier}\\s*=\\s*\\[\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*\\]`));
  if (array && index !== null) return Number(array[index + 1]);
  if (index !== null) return null;
  const declarations = new Map([...source.matchAll(/(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*([^;\n]+)/g)].map((entry) => [entry[1], entry[2].trim()]));
  const resolve = (id, stack = new Set()) => {
    if (stack.has(id)) return null;
    const expression = declarations.get(id);
    if (!expression || !/^[A-Za-z0-9_$+\-*/().\s]+$/.test(expression)) return null;
    const next = new Set(stack).add(id);
    const substituted = expression.replace(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g, (token) => {
      const value = resolve(token, next);
      return value === null ? token : `(${value})`;
    });
    if (/[A-Za-z_$]/.test(substituted)) return null;
    return evaluateLockedArithmetic(substituted);
  };
  return resolve(identifier);
};

const variableBinding = async ({skillRoot, requirement, loadedProgram, node, asset, primaryRect}) => {
  const name = requirement.name;
  const key = normalizeName(name);
  let value = null;
  let runtimeSource = null;
  let resolution = null;
  if (requirement.bindingKind === 'PHASE_TIMING') { value = phaseValue({name, node}); resolution = 'CURRENT_RUN_TIMING'; }
  if (requirement.bindingKind === 'REGISTERED_TIMING_CONSTANT') { value = /duration|dur|flight|move|fade|grow|stagger|delay/i.test(name) ? Math.max(1, Math.round(node.durationFrames / 3)) : null; resolution = 'CURRENT_RUN_TIMING'; }
  if (requirement.bindingKind === 'CURRENT_GEOMETRY') { value = geometryValue({name, rect: primaryRect}); resolution = 'CURRENT_RUN_GEOMETRY'; }
  if (requirement.bindingKind === 'CURRENT_COLLECTION') { value = currentCollectionCount(node); resolution = 'CURRENT_RUN_COLLECTION'; }
  if (requirement.bindingKind === 'CURRENT_DATA') { value = currentDataValue(node); resolution = 'CURRENT_RUN_DATA'; }
  if (requirement.bindingKind === 'SOURCE_PROGRAM_BINDING') {
    value = await sourceLiteral({skillRoot, loadedProgram, name});
    if (value !== null) resolution = 'INTERNAL_SOURCE_LITERAL';
  }
  const inputExpression = String(loadedProgram.parameters.inputExpression ?? loadedProgram.parameters.frameExpression ?? '');
  if (value === null && inputExpression.includes(name)) {
    value = node.durationFrames;
    runtimeSource = 'NORMALIZED_FRAME';
    resolution = 'INTERNAL_NORMALIZED_FRAME';
  }
  if (value === null && /^(?:progress|p|t|u|s|m|d|df|local|effframe|beatphase|movet|divet|gathert|dropp|landp|ringt|ringp|sweep|takep|floatt|curt|endt|tp|st|e|r|p0|tfly|ringtlin|dusttlin|winin|panelt|checkf|flyf|drop|blow|disperse|bloom|shoff|glintcenter|raw\([^)]+\)|pop|fall|rise|a|b)$/i.test(key)) {
    value = node.durationFrames;
    runtimeSource = 'NORMALIZED_FRAME';
    resolution = 'INTERNAL_NORMALIZED_FRAME';
  }
  if (value === null && /(?:\.length|\[[a-z]+\]|idx|index|count)/i.test(name)) { value = currentCollectionCount(node); resolution = 'CURRENT_RUN_COLLECTION'; }
  if (value === null && /(?:duration|dur|frames|flight|fade|move|delay|stagger|hold|settle)/i.test(name)) { value = node.durationFrames; resolution = 'CURRENT_RUN_TIMING'; }
  if (value === null) { value = phaseValue({name, node}); if (value !== null) resolution = 'CURRENT_RUN_TIMING'; }
  if (value === null) { value = geometryValue({name, rect: primaryRect}); if (value !== null) resolution = 'CURRENT_RUN_GEOMETRY'; }
  if (value === null && /(?:appear|hit|arrive|pipe|icon|speed|logo|inA|inB|outA|outB|stag)/i.test(name)) { value = node.motionBinding.proofFrames.motionPeak; resolution = 'CURRENT_RUN_TIMING'; }
  if (value === null) return {blocker: `PORTABLE_ATOM_VARIABLE_UNRESOLVED:${loadedProgram.atom.atomId}:${name}`};
  return {
    variable: {
      name,
      value,
      bindingKind: requirement.bindingKind,
      resolution,
      ...(runtimeSource ? {runtimeSource} : {}),
      provenance: provenance({node, asset, fact: runtimeSource ? `${name} is bound to current normalized scene frame` : `${name} is derived from current run timing, geometry, collection, data, or source-locked literal`})
    }
  };
};

export const resolvePortableAtomicVariable = variableBinding;

const sourceRef = ({id, value}) => ({id, sha256: canonicalHash(value)});
const resolveContentBinding = ({slot, node, nextNode, asset, target, variables}) => {
  const refs = [];
  const blockers = [];
  if (slot.contentKind === 'APPROVED_EDITORIAL_TEXT') {
    if (!node.captionBinding?.text || !node.captionBinding?.tokenId) blockers.push(`SHOTCRAFT_CONTENT_SLOT_APPROVED_TEXT_REQUIRED:${slot.atomId}`);
    else refs.push(sourceRef({id: `caption:${node.shotId}:${node.captionBinding.tokenId}`, value: {text: node.captionBinding.text, tokenId: node.captionBinding.tokenId}}));
  } else if (slot.contentKind === 'VERIFIED_NUMERIC_VALUE') {
    const value = currentDataValue(node);
    if (!Number.isFinite(value)) blockers.push(`SHOTCRAFT_CONTENT_SLOT_NUMERIC_EVIDENCE_REQUIRED:${slot.atomId}`);
    else refs.push(sourceRef({id: `numeric-evidence:${node.shotId}`, value: {value, binding: node.shotcraftBinding?.binding ?? null}}));
  } else if (slot.contentKind === 'VERIFIED_SCENE_PAIR') {
    if (!nextNode) blockers.push(`SHOTCRAFT_CONTENT_SLOT_DESTINATION_SCENE_REQUIRED:${slot.atomId}`);
    else {
      refs.push(sourceRef({id: `scene:${node.shotId}`, value: {shotId: node.shotId, startFrame: node.startFrame, durationFrames: node.durationFrames}}));
      refs.push(sourceRef({id: `scene:${nextNode.shotId}`, value: {shotId: nextNode.shotId, startFrame: nextNode.startFrame, durationFrames: nextNode.durationFrames}}));
    }
  } else if (slot.contentKind === 'CURRENT_SCENE_CONTAINER') {
    refs.push(sourceRef({id: `scene:${node.shotId}`, value: {shotId: node.shotId, nodeId: node.nodeId, rect: node.rect, motionPlan: node.motionBinding.planSha256}}));
  } else {
    if (!asset?.assetId || !asset?.sha256) blockers.push(`SHOTCRAFT_CONTENT_SLOT_CURRENT_RUN_ASSET_REQUIRED:${slot.atomId}`);
    else refs.push({id: `asset:${asset.assetId}`, sha256: asset.sha256});
  }
  const base = canonicalizeValue({
    slotRef: {id: slot.slotId, sha256: slot.slotHash}, contentKind: slot.contentKind,
    sourceRefs: refs, target: {layerId: target.layerId, channel: target.targetChannel},
    geometryIds: target.geometryRefs.map((item) => item.geometryId), variableNames: variables.map((item) => item.name),
    currentRunOnly: true, templateContentImported: false, resolved: blockers.length === 0
  });
  return {contentBinding: {...base, bindingHash: canonicalHash(base)}, blockers};
};

export async function compilePortableAtomicBindings({skillRoot, runId, node, nextNode = null, asset, outputFormatProfile = null}) {
  const allocation = node.motionBinding.atomicMotionAllocation ?? null;
  if (!allocation || allocation.allocations.length === 0) return null;
  const contentSlots = await loadContentSlotRegistry(skillRoot);
  const portraitCompatibility = outputFormatProfile?.profileId === 'memex-portrait-9x16-v1' ? await loadPortraitCompatibility(skillRoot) : null;
  const routes = [];
  const blockers = [];
  for (const item of allocation.allocations) {
    if (portraitCompatibility) {
      const compatibility = portraitCompatibility.byAtom.get(item.atomId);
      if (!compatibility || compatibility.status !== 'READY') blockers.push(`SHOTCRAFT_PORTRAIT_ATOM_${compatibility?.status ?? 'MISSING'}:${item.atomId}`);
    }
    const loadedProgram = await loadAtomicMotionProgram({skillRoot, atomId: item.atomId, allowReviewOnly: false});
    const targetChannel = resolvePortableAtomicTargetChannel({allocation: item, loadedProgram});
    const refs = geometryRefs({node, asset, requiredGeometry: item.portableProgram.requiredGeometry});
    const primaryRect = refs[0]?.rect ?? node.sourceRect ?? {x: 0, y: 0, width: asset.sourceWidth, height: asset.sourceHeight};
    const variables = [];
    for (const requirement of item.portableProgram.requiredVariables) {
      const resolved = await variableBinding({skillRoot, requirement, loadedProgram, node, asset, primaryRect});
      if (resolved.blocker) blockers.push(resolved.blocker);
      else variables.push(resolved.variable);
    }
    const targetNeedsAsset = !['COMPOSITION', 'TEXT'].includes(item.targetLayer);
    const target = {
      layerId: `${node.shotId}:${item.targetLayer.toLowerCase()}`,
      layerRole: item.targetLayer,
      hostCapability: item.portableProgram.hostCapability,
      targetChannel,
      assetId: targetNeedsAsset ? asset.assetId : null,
      assetSha256: targetNeedsAsset ? asset.sha256 ?? null : null,
      geometryRefs: refs
    };
    const hostBinding = bindPortableAtomicProgram({loadedProgram, runId, shotId: node.shotId, target, variables});
    blockers.push(...hostBinding.blockers);
    const slot = contentSlots.byAtom.get(item.atomId);
    if (!slot) throw new Error(`SHOTCRAFT_CONTENT_SLOT_MISSING:${item.atomId}`);
    const resolvedContent = resolveContentBinding({slot, node, nextNode, asset, target, variables});
    blockers.push(...resolvedContent.blockers);
    routes.push({atomId: item.atomId, adapterClass: classifyPortableAtomicAdapter({allocation: item, targetChannel}), contentBinding: resolvedContent.contentBinding, hostBinding});
  }
  const uniqueBlockers = [...new Set(blockers)].sort();
  const base = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1',
    kind: 'shotcraft-hyperframes-atomic-binding-bundle',
    runId,
    shotId: node.shotId,
    allocationRef: {id: allocation.kind, sha256: allocation.allocationHash},
    contentSlotRegistryRef: {id: contentSlots.registry.registryId, sha256: contentSlots.registry.registryHash},
    ...(portraitCompatibility ? {portraitCompatibilityRef: {id: portraitCompatibility.registry.registryId, sha256: portraitCompatibility.registry.registryHash}} : {}),
    routes,
    adapterCoverage: [...new Set(routes.map((item) => item.adapterClass))].sort(),
    status: uniqueBlockers.length ? 'BLOCKED' : routes.length ? 'READY' : 'NONE',
    blockers: uniqueBlockers
  });
  const bundle = {...base, bundleHash: canonicalHash(base)};
  if (bundle.status === 'BLOCKED') throw Object.assign(new Error(`portable atomic HyperFrames binding blocked: ${uniqueBlockers.join(',')}`), {code: 'SHOTCRAFT_PORTABLE_ATOMIC_BINDING_REQUIRED', blockers: uniqueBlockers, bundle});
  return bundle;
}

export const normalizePortableAtomicValue = ({loadedProgram, value}) => {
  const range = outputRange(loadedProgram);
  if (!range.length) return clamp(value, 0, 1);
  const min = Math.min(...range);
  const max = Math.max(...range);
  return max === min ? clamp(value, 0, 1) : clamp((value - min) / (max - min), 0, 1);
};
