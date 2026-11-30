import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {canonicalHash, canonicalizeValue} from '../template-lock/canonicalize.mjs';
import {composeAtomicMotionStack, evaluateAtomicPairCompatibility} from './compose-atomic-motion-stack.mjs';

const geometryReady = (required, input) => required === 'CURRENT_ASSET'
  || (required === 'VERIFIED_RECT' && input.sourceGeometryStatus === 'VERIFIED')
  || (required === 'VERIFIED_DESTINATION' && input.hasRealDestination)
  || (required === 'SEPARATE_ELEMENT_GEOMETRY' && input.hasElementCutouts && input.sourceGeometryStatus === 'VERIFIED')
  || (required === 'VERIFIED_STATE_PAIR' && input.hasRealStateChange);

const memoryNeedEvidenceReady = (required, input) => required === 'CURRENT_ASSET'
  || (required === 'VERIFIED_RECT' && input.sourceGeometryStatus === 'VERIFIED')
  || (required === 'VERIFIED_NUMERIC_SOURCE' && input.materialType === 'numeric-result')
  || (required === 'SEPARATE_LAYER_GEOMETRY' && input.hasElementCutouts && input.sourceGeometryStatus === 'VERIFIED');

const choreographyNeeds = ({shot, approvedTextAvailable}) => {
  if (!shot) return [];
  const needs = [
    {capability: 'OPACITY_REVEAL', targetLayer: 'EVIDENCE', phase: 'BUILD', requiredGeometry: 'CURRENT_ASSET', required: true},
    {capability: 'PROGRESS_DRIVER', targetLayer: 'EVIDENCE', phase: 'REVEAL', requiredGeometry: 'CURRENT_ASSET', required: true}
  ];
  if (shot.tier === 'CREATIVE_PEAK') needs.push({capability: 'RHYTHM_ACCENT', targetLayer: 'COMPOSITION', phase: 'HOLD', requiredGeometry: 'CURRENT_ASSET', required: false});
  if (shot.transitionToNext !== 'END') needs.push({capability: 'ATTENTION_HANDOFF', targetLayer: 'COMPOSITION', phase: 'EXIT', requiredGeometry: 'CURRENT_ASSET', required: false});
  if (approvedTextAvailable) needs.push({capability: 'APPROVED_TEXT_PROGRAM', targetLayer: 'TEXT', phase: 'HOLD', requiredGeometry: 'CURRENT_ASSET', required: false});
  return needs;
};

export async function resolveAtomicMotionNeeds({skillRoot, shotId, guidance, selectionInput, selectedStyleId = null, previousStyleIds = [], approvedTextAvailable = false, choreographyShot = null, outputFormatProfileId = 'memex-landscape-16x9-v1', registeredFocusTrackReady = false}) {
  const {guidanceHash, ...guidanceWithoutHash} = guidance ?? {};
  if (!guidanceHash || canonicalHash(guidanceWithoutHash) !== guidanceHash || guidance.shotId !== shotId) throw Object.assign(new Error('executable memory guidance hash mismatch'), {code: 'EXECUTABLE_MEMORY_GUIDANCE_HASH_MISMATCH'});
  if (choreographyShot) {
    const {shotPlanHash, ...withoutHash} = choreographyShot;
    if (canonicalHash(withoutHash) !== shotPlanHash || choreographyShot.shotId !== shotId) throw Object.assign(new Error('120-second choreography shot hash mismatch'), {code: 'TWO_MINUTE_CHOREOGRAPHY_SHOT_MISMATCH'});
  }
  const [registry, compatibility, portraitCompatibility] = await Promise.all([
    readFile(path.join(skillRoot, 'assets/shotcraft-atomic-motion-registry.json'), 'utf8').then(JSON.parse),
    readFile(path.join(skillRoot, 'assets/shotcraft-atomic-compatibility-matrix.json'), 'utf8').then(JSON.parse),
    outputFormatProfileId === 'memex-portrait-9x16-v1' ? readFile(path.join(skillRoot, 'assets/shotcraft-portrait-atomic-compatibility.json'), 'utf8').then(JSON.parse) : null
  ]);
  const {registryHash, ...registryWithoutHash} = registry;
  if (canonicalHash(registryWithoutHash) !== registryHash || registry.effects.length !== 161 || registry.policy.aiMayGenerateStyleOrAtomId !== false) throw Object.assign(new Error('atomic motion registry authority mismatch'), {code: 'SHOTCRAFT_ATOMIC_REGISTRY_INVALID'});
  const {matrixHash, ...matrixWithoutHash} = compatibility;
  if (canonicalHash(matrixWithoutHash) !== matrixHash || compatibility.registryRef.sha256 !== registry.registryHash || compatibility.atomContracts.length !== 758) throw Object.assign(new Error('atomic compatibility matrix authority mismatch'), {code: 'SHOTCRAFT_ATOMIC_COMPATIBILITY_MATRIX_INVALID'});
  let portraitByAtom = null;
  if (portraitCompatibility) {
    const {registryHash: portraitHash, ...portraitWithoutHash} = portraitCompatibility;
    if (canonicalHash(portraitWithoutHash) !== portraitHash || portraitCompatibility.stats.total !== 758 || portraitCompatibility.outputProfileId !== outputFormatProfileId) throw Object.assign(new Error('portrait atomic compatibility authority mismatch'), {code: 'SHOTCRAFT_PORTRAIT_ATOMIC_COMPATIBILITY_DRIFT'});
    portraitByAtom = new Map(portraitCompatibility.entries.map((entry) => [entry.atomId, entry]));
  }
  const allocations = [];
  const decisions = [];
  const blockers = [];
  const requestedNeeds = [];
  const seenNeeds = new Set();
  for (const need of [...guidance.atomNeeds, ...choreographyNeeds({shot: choreographyShot, approvedTextAvailable})]) {
    const key = `${need.capability}:${need.targetLayer}:${need.phase}`;
    if (!seenNeeds.has(key)) { requestedNeeds.push(need); seenNeeds.add(key); }
  }
  const atomBudget = choreographyShot?.atomBudget ?? 8;
  if (guidance.atomNeeds.filter((need) => need.required).length > atomBudget) blockers.push('TWO_MINUTE_CHOREOGRAPHY_REQUIRED_MEMORY_EXCEEDS_ATOM_BUDGET');
  for (const need of requestedNeeds.slice(0, atomBudget)) {
    if (!memoryNeedEvidenceReady(need.requiredGeometry, selectionInput)) {
      const code = `MEMORY_ATOM_NEED_EVIDENCE_MISSING:${need.capability}:${need.requiredGeometry}`;
      if (need.required) blockers.push(code);
      decisions.push({needCapability: need.capability, status: 'NONE', atomId: null, styleId: null, score: null, reason: code});
      continue;
    }
    const candidates = registry.effects.flatMap((effect) => effect.atoms.map((atom) => ({effect, atom})))
      .filter(({atom}) => atom.productionEligible && atom.independentlyCallable === true && geometryReady(atom.requiredGeometry, selectionInput))
      .filter(({atom}) => !portraitByAtom || portraitByAtom.get(atom.atomId)?.status === 'READY')
      .filter(({atom}) => atom.capability === need.capability)
      .filter(({atom}) => atom.targetLayer !== 'TEXT' || approvedTextAvailable)
      .map(({effect, atom}) => {
        const fit = atom.semanticFit;
        const semanticScore = (fit.materialTypes.includes(selectionInput.materialType) ? 18 : 0)
          + (fit.semanticActions.includes(selectionInput.semanticAction) ? 18 : 0)
          + (fit.understandingTasks.includes(selectionInput.understandingTask) ? 14 : 0)
          + (fit.timelineRoles.includes(selectionInput.timelineRole) ? 8 : 0)
          + (fit.energies.includes(selectionInput.energy) ? 6 : 0);
        const score = (atom.capability === need.capability ? 50 : 0) + (atom.targetLayer === need.targetLayer ? 22 : 0) + (atom.phase === need.phase ? 12 : 0) + semanticScore
          + (selectedStyleId === effect.styleId ? 4 : 0) - (previousStyleIds.includes(effect.styleId) ? 30 : 0);
        return {effect, atom, score};
      })
      .filter((candidate) => candidate.score >= 45)
      .sort((left, right) => right.score - left.score || left.effect.styleId.localeCompare(right.effect.styleId));
    const candidate = candidates.find(({atom}) => allocations.every((allocated) => evaluateAtomicPairCompatibility({matrix: compatibility, left: allocated, right: atom}).relation !== 'BLOCK')) ?? null;
    if (!candidate) {
      const portraitHardCut = outputFormatProfileId === 'memex-portrait-9x16-v1' && need.capability === 'ATTENTION_HANDOFF';
      const portraitFocusRoute = outputFormatProfileId === 'memex-portrait-9x16-v1' && need.capability === 'VERIFIED_FOCUS' && registeredFocusTrackReady;
      const code = portraitHardCut
        ? 'PORTRAIT_REGISTERED_HARD_CUT_FALLBACK'
        : portraitFocusRoute
          ? 'PORTRAIT_REGISTERED_FOCUS_TRACK_ROUTE'
          : `NO_REGISTERED_PORTABLE_ATOM_FOR_NEED:${need.capability}`;
      if (need.required && !portraitHardCut && !portraitFocusRoute) blockers.push(code);
      decisions.push({needCapability: need.capability, status: 'NONE', atomId: null, styleId: null, score: null, reason: code});
      continue;
    }
    allocations.push({
      needCapability: need.capability, atomId: candidate.atom.atomId, styleId: candidate.effect.styleId, targetLayer: candidate.atom.targetLayer,
      phase: need.phase, slot: candidate.atom.allowedSlots[0], propertyDomains: candidate.atom.propertyDomains, requiredGeometry: candidate.atom.requiredGeometry,
      rendererAdapter: candidate.atom.rendererAdapter, portableRendererAdapter: candidate.atom.portableRendererAdapter, executionScope: candidate.atom.executionScope,
      independentlyCallable: candidate.atom.independentlyCallable, portableProgram: candidate.atom.portableProgram,
      sourceRefs: candidate.atom.sourceRefs, proofRefs: candidate.atom.proofRefs,
      codeRef: candidate.atom.codeRef, programRef: candidate.atom.programRef, score: candidate.score
    });
    decisions.push({needCapability: need.capability, status: 'ALLOCATED', atomId: candidate.atom.atomId, styleId: candidate.effect.styleId, score: candidate.score, reason: 'Deterministic portable-host match by capability, target layer, phase, current-run geometry, semantics, adjacency and property-domain compatibility; the source style template is not loaded.'});
  }
  const composition = composeAtomicMotionStack({shotId, matrix: compatibility, allocations});
  blockers.push(...composition.blockers);
  const status = !choreographyShot && guidance.status === 'NONE' ? 'NONE' : blockers.length ? (allocations.length ? 'PARTIAL_REVIEW_REQUIRED' : 'REVIEW_REQUIRED') : allocations.length ? 'READY' : 'NONE';
  const base = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1', kind: 'shotcraft-atomic-motion-allocation', shotId,
    guidanceRef: {id: guidance.kind, sha256: guidance.guidanceHash}, registryRef: {id: registry.registryId, sha256: registry.registryHash}, compatibilityRef: {id: compatibility.matrixId, sha256: compatibility.matrixHash},
    choreographyShotRef: choreographyShot ? {id: choreographyShot.shotId, sha256: choreographyShot.shotPlanHash} : null,
    selectionInputHash: canonicalHash(selectionInput), outputFormatProfileId,
    portraitCompatibilityRef: portraitCompatibility ? {id: portraitCompatibility.registryId, sha256: portraitCompatibility.registryHash} : null,
    allocations, composition, decisions, blockers: [...new Set(blockers)].sort(),
    productionAllowed: blockers.length === 0, status
  });
  return {...base, allocationHash: canonicalHash(base)};
}
