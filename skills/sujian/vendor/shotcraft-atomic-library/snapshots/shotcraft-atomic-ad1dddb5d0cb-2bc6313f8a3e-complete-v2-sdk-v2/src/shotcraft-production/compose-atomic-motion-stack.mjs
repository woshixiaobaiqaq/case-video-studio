import {canonicalHash, canonicalizeValue} from '../template-lock/canonicalize.mjs';

const byKey = (items, keyFn) => new Map(items.map((item) => [keyFn(item), item]));
const contractCache = new WeakMap();
const contractsFor = (matrix) => {
  const cached = contractCache.get(matrix);
  if (cached) return cached;
  const contracts = byKey(matrix.atomContracts, (item) => item.atomId);
  contractCache.set(matrix, contracts);
  return contracts;
};

export function evaluateAtomicPairCompatibility({matrix, left, right}) {
  const contracts = contractsFor(matrix);
  const a = contracts.get(left.atomId);
  const b = contracts.get(right.atomId);
  if (!a || !b) return {relation: 'BLOCK', reason: 'ATOM_COMPATIBILITY_CONTRACT_MISSING'};
  if (a.atomId === b.atomId) return {relation: 'BLOCK', reason: 'DUPLICATE_ATOM'};
  if (a.phase !== b.phase) return {relation: 'SEQUENCE', reason: 'DIFFERENT_PHASES'};
  if (a.targetLayer !== b.targetLayer) return {relation: 'PARALLEL', reason: 'SEPARATE_LAYERS'};
  if (a.styleId !== b.styleId && (!a.crossStyleComposable || !b.crossStyleComposable)) return {relation: 'BLOCK', reason: 'ORIGINAL_ADAPTER_STYLE_CONFLICT'};
  if (a.adapterFamilyId !== b.adapterFamilyId && a.executorKind === 'REGISTERED_COMPONENT_PROGRAM' && b.executorKind === 'REGISTERED_COMPONENT_PROGRAM') return {relation: 'BLOCK', reason: 'TWO_COMPONENT_PROGRAMS_REQUIRE_SEPARATE_LAYER_OR_PHASE'};
  if (a.propertyGroup !== b.propertyGroup) return {relation: 'PARALLEL', reason: 'SEPARATE_PROPERTY_GROUPS'};
  const propertyRule = matrix.propertyMatrix.find((item) => item.left === a.propertyGroup && item.right === b.propertyGroup);
  if (propertyRule?.sameLayerSamePhaseRelation === 'BLEND_WITH_REGISTERED_OPERATOR' && a.blendOperator === b.blendOperator) return {relation: 'BLEND', reason: `REGISTERED_${a.blendOperator}_OPERATOR`};
  return {relation: 'BLOCK', reason: `PROPERTY_CONFLICT:${a.concurrencyKey}`};
}

export function composeAtomicMotionStack({shotId, matrix, allocations}) {
  const {matrixHash, ...matrixWithoutHash} = matrix;
  if (canonicalHash(matrixWithoutHash) !== matrixHash || matrix.atomContracts.length !== 758) throw Object.assign(new Error('atomic compatibility matrix mismatch'), {code: 'SHOTCRAFT_ATOMIC_COMPATIBILITY_MATRIX_INVALID'});
  const scheduled = [];
  const decisions = [];
  const blockers = [];
  if (allocations.length > matrix.policy.maxAtomsPerShot) blockers.push(`ATOMIC_STACK_LIMIT_EXCEEDED:${allocations.length}`);
  for (const allocation of allocations) {
    if (scheduled.length >= matrix.policy.maxAtomsPerShot) {
      decisions.push({atomId: allocation.atomId, status: 'BLOCKED', relation: 'BLOCK', withAtomId: null, reason: 'ATOMIC_STACK_LIMIT_EXCEEDED'});
      continue;
    }
    const concurrent = scheduled.filter((prior) => prior.phase === allocation.phase);
    const primarySlots = new Set(['CAMERA', 'PRIMARY']);
    const allocationKind = primarySlots.has(allocation.slot) ? 'PRIMARY' : 'AUXILIARY';
    const concurrentSameKindStyles = new Set(concurrent.filter((prior) => (primarySlots.has(prior.slot) ? 'PRIMARY' : 'AUXILIARY') === allocationKind).map((prior) => prior.styleId));
    if (!concurrentSameKindStyles.has(allocation.styleId)
      && ((allocationKind === 'PRIMARY' && concurrentSameKindStyles.size >= matrix.policy.maxConcurrentPrimaryActions)
        || (allocationKind === 'AUXILIARY' && concurrentSameKindStyles.size >= matrix.policy.maxConcurrentAuxiliaryActions))) {
      const reason = `${allocationKind}_ACTION_CONCURRENCY_LIMIT`;
      blockers.push(`${reason}:${allocation.atomId}`);
      decisions.push({atomId: allocation.atomId, status: 'BLOCKED', relation: 'BLOCK', withAtomId: null, reason});
      continue;
    }
    const pairResults = scheduled.map((prior) => ({prior, result: evaluateAtomicPairCompatibility({matrix, left: prior, right: allocation})}));
    const blocked = pairResults.find((item) => item.result.relation === 'BLOCK');
    if (blocked) {
      const code = `${blocked.result.reason}:${allocation.atomId}`;
      blockers.push(code);
      decisions.push({atomId: allocation.atomId, status: 'BLOCKED', relation: 'BLOCK', withAtomId: blocked.prior.atomId, reason: blocked.result.reason});
      continue;
    }
    const relation = pairResults.some((item) => item.result.relation === 'BLEND') ? 'BLEND'
      : pairResults.some((item) => item.result.relation === 'PARALLEL') ? 'PARALLEL'
      : pairResults.length ? 'SEQUENCE' : 'BASE';
    scheduled.push(allocation);
    decisions.push({atomId: allocation.atomId, status: 'SCHEDULED', relation, withAtomId: null, reason: pairResults.map((item) => item.result.reason).join('|') || 'FIRST_ATOM'});
  }
  const base = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1', kind: 'shotcraft-atomic-motion-composition', shotId,
    compatibilityRef: {id: matrix.matrixId, sha256: matrix.matrixHash}, scheduledAtoms: scheduled,
    decisions, blockers: [...new Set(blockers)].sort(), productionAllowed: blockers.length === 0,
    status: blockers.length ? (scheduled.length ? 'PARTIAL_BLOCKED' : 'BLOCKED') : scheduled.length ? 'READY' : 'NONE'
  });
  return {...base, compositionHash: canonicalHash(base)};
}
