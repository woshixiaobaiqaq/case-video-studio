import {canonicalHash, canonicalizeValue} from '../template-lock/canonicalize.mjs';

const geometryReady = (required, target) => {
  const count = target.geometryRefs?.length ?? 0;
  if (required === 'CURRENT_ASSET') return true;
  if (required === 'VERIFIED_RECT') return count >= 1;
  if (required === 'VERIFIED_DESTINATION' || required === 'VERIFIED_STATE_PAIR') return count >= 2;
  if (required === 'SEPARATE_ELEMENT_GEOMETRY') return count >= 1;
  return false;
};

const geometryWithinSource = (geometry) => geometry.rect.x + geometry.rect.width <= geometry.sourceWidth
  && geometry.rect.y + geometry.rect.height <= geometry.sourceHeight;

export function bindPortableAtomicProgram({loadedProgram, runId, shotId, target, variables = []}) {
  const {atom} = loadedProgram;
  const portable = atom.portableProgram;
  const {programHash, ...portableWithoutHash} = portable ?? {};
  if (!programHash || canonicalHash(portableWithoutHash) !== programHash || portable.abiVersion !== 'shotcraft-portable-atomic-abi-v1') {
    throw Object.assign(new Error(`portable atomic program authority mismatch: ${atom.atomId}`), {code: 'SHOTCRAFT_PORTABLE_ATOMIC_PROGRAM_INVALID'});
  }
  const blockers = [];
  if (portable.templateImportsAllowed || portable.fixtureImportsAllowed || portable.contentPolicy !== 'CURRENT_RUN_BINDING_ONLY') blockers.push('PORTABLE_ATOM_TEMPLATE_ISOLATION_VIOLATION');
  if (target.layerRole !== atom.targetLayer) blockers.push(`PORTABLE_ATOM_TARGET_LAYER_MISMATCH:${target.layerRole}:${atom.targetLayer}`);
  if (target.hostCapability !== portable.hostCapability) blockers.push(`PORTABLE_ATOM_HOST_CAPABILITY_MISMATCH:${target.hostCapability}:${portable.hostCapability}`);
  if (portable.requiresExplicitTargetChannel) {
    if (!target.targetChannel || target.targetChannel === 'custom.progress') blockers.push('PORTABLE_ATOM_EXPLICIT_TARGET_CHANNEL_REQUIRED');
  } else if (target.targetChannel !== portable.targetChannel) blockers.push(`PORTABLE_ATOM_TARGET_CHANNEL_MISMATCH:${target.targetChannel}:${portable.targetChannel}`);
  if (!geometryReady(portable.requiredGeometry, target)) blockers.push(`PORTABLE_ATOM_GEOMETRY_REQUIRED:${portable.requiredGeometry}`);
  for (const geometry of target.geometryRefs ?? []) if (!geometryWithinSource(geometry)) blockers.push(`PORTABLE_ATOM_GEOMETRY_OUT_OF_BOUNDS:${geometry.geometryId}`);
  if (!['COMPOSITION', 'TEXT'].includes(target.layerRole) && (!target.assetId || !target.assetSha256)) blockers.push('PORTABLE_ATOM_CURRENT_RUN_ASSET_REQUIRED');
  if ((target.assetId === null) !== (target.assetSha256 === null)) blockers.push('PORTABLE_ATOM_ASSET_IDENTITY_INCOMPLETE');
  const normalizedVariables = variables.map((item) => ({
    ...item,
    resolution: item.resolution ?? 'EXPLICIT_TEST_BINDING'
  }));
  const variableMap = new Map(normalizedVariables.map((item) => [item.name, item]));
  for (const requirement of portable.requiredVariables) {
    const supplied = variableMap.get(requirement.name);
    if (!supplied || !Number.isFinite(supplied.value)) blockers.push(`PORTABLE_ATOM_VARIABLE_REQUIRED:${requirement.name}`);
    else if (supplied.bindingKind !== requirement.bindingKind) blockers.push(`PORTABLE_ATOM_VARIABLE_KIND_MISMATCH:${requirement.name}`);
  }
  const base = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1',
    kind: 'shotcraft-portable-atomic-host-binding',
    runId,
    shotId,
    atomId: atom.atomId,
    atomProgramRef: {id: atom.atomId, sha256: portable.programHash},
    target,
    variables: [...normalizedVariables].sort((left, right) => left.name.localeCompare(right.name)),
    status: blockers.length ? 'BLOCKED' : 'READY',
    blockers: [...new Set(blockers)].sort()
  });
  return {...base, bindingHash: canonicalHash(base)};
}
