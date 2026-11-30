#!/usr/bin/env node

/** Standalone read/resolve/compatibility CLI for a Shotcraft atomic snapshot. */

import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const readJson = async (relative) => JSON.parse(await readFile(path.join(root, relative), 'utf8'));
const args = process.argv.slice(2);
const command = args.shift() ?? 'help';

const options = {};
for (let index = 0; index < args.length; index += 1) {
  const token = args[index];
  if (!token.startsWith('--')) throw new Error(`unexpected argument: ${token}`);
  const key = token.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const value = args[index + 1]?.startsWith('--') || args[index + 1] === undefined ? true : args[++index];
  if (options[key] === undefined) options[key] = value;
  else options[key] = Array.isArray(options[key]) ? [...options[key], value] : [options[key], value];
}

const asList = (value) => value === undefined ? [] : Array.isArray(value) ? value : String(value).split(',').filter(Boolean);
const output = (value) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
const fail = (message, code) => { const error = new Error(message); error.code = code; throw error; };
const importLocal = (relative) => import(pathToFileURL(path.join(root, relative)).href);

const [registry, matrix, portrait, catalog] = await Promise.all([
  readJson('assets/shotcraft-atomic-motion-registry.json'),
  readJson('assets/shotcraft-atomic-compatibility-matrix.json'),
  readJson('assets/shotcraft-portrait-atomic-compatibility.json'),
  readJson('catalog/atoms.index.json')
]);
const byAtom = new Map(catalog.atoms.map((atom) => [atom.atomId, atom]));
const portraitByAtom = new Map(portrait.entries.map((entry) => [entry.atomId, entry]));
const effectiveMaxAtoms = Math.min(registry.policy.maxAtomsPerShot, matrix.policy.maxAtomsPerShot);

const help = () => output({
  commands: {
    stats: 'Library counts and effective limits',
    list: '--capability NAME --layer NAME --phase NAME --geometry NAME --portrait-ready true --limit 20',
    show: '--atom-id FULL_ID',
    'check-pair': '--left FULL_ID --right FULL_ID',
    compose: '--atom-id ID1,ID2 (post-resolver or read-only compatibility audit only)',
    resolve: '--request semantic-request.json'
  },
  rule: 'Before approval request semantic capabilities; only resolver output may become a production atomId reference.'
});

if (command === 'help') help();
else if (command === 'stats') output({
  snapshotId: (await readJson('standalone-manifest.json')).snapshotId,
  styles: registry.effects.length,
  atoms: catalog.atoms.length,
  productionEligible: catalog.atoms.filter((atom) => atom.productionEligible).length,
  portable: catalog.atoms.filter((atom) => atom.independentlyCallable).length,
  portraitReady: portrait.entries.filter((entry) => entry.status === 'READY').length,
  portraitBlocked: portrait.entries.filter((entry) => entry.status !== 'READY').length,
  registryMaxAtomsPerShot: registry.policy.maxAtomsPerShot,
  compatibilityMaxAtomsPerShot: matrix.policy.maxAtomsPerShot,
  effectiveConsumerMaxAtomsPerShot: effectiveMaxAtoms,
  maxConcurrentPrimaryActions: matrix.policy.maxConcurrentPrimaryActions,
  maxConcurrentAuxiliaryActions: matrix.policy.maxConcurrentAuxiliaryActions,
  unknownCompatibilityBehavior: matrix.policy.unknownCompatibilityBehavior
});
else if (command === 'list') {
  let atoms = catalog.atoms.filter((atom) =>
    (!options.capability || atom.capability === options.capability)
    && (!options.layer || atom.targetLayer === options.layer)
    && (!options.phase || atom.phase === options.phase)
    && (!options.geometry || atom.requiredGeometry === options.geometry)
    && (options.portraitReady !== 'true' || atom.portraitCompatibility.status === 'READY')
  );
  const limit = Math.max(1, Math.min(758, Number(options.limit ?? 20)));
  output({totalMatches: atoms.length, atoms: atoms.slice(0, limit)});
} else if (command === 'show') {
  const atom = byAtom.get(options.atomId);
  if (!atom) fail(`unknown atomId: ${options.atomId}`, 'ATOM_NOT_FOUND');
  output(atom);
} else if (command === 'check-pair') {
  const left = byAtom.get(options.left);
  const right = byAtom.get(options.right);
  if (!left || !right) fail('both --left and --right must be known atom IDs', 'ATOM_NOT_FOUND');
  const {evaluateAtomicPairCompatibility} = await importLocal('src/shotcraft-production/compose-atomic-motion-stack.mjs');
  output({left: left.atomId, right: right.atomId, result: evaluateAtomicPairCompatibility({matrix, left, right})});
} else if (command === 'compose') {
  const ids = asList(options.atomId);
  if (!ids.length) fail('--atom-id is required', 'ATOM_IDS_REQUIRED');
  if (ids.length > effectiveMaxAtoms) fail(`effective standalone limit is ${effectiveMaxAtoms} atoms per shot`, 'ATOM_STACK_LIMIT');
  const selected = ids.map((id) => {
    const atom = byAtom.get(id);
    if (!atom) fail(`unknown atomId: ${id}`, 'ATOM_NOT_FOUND');
    return {
      atomId: atom.atomId,
      styleId: atom.styleId,
      phase: atom.phase,
      slot: atom.allowedSlots[0],
      targetLayer: atom.targetLayer,
      propertyDomains: atom.propertyDomains,
      requiredGeometry: atom.requiredGeometry
    };
  });
  const {composeAtomicMotionStack} = await importLocal('src/shotcraft-production/compose-atomic-motion-stack.mjs');
  const composition = composeAtomicMotionStack({shotId: options.shotId ?? 'compatibility-audit', matrix, allocations: selected});
  output({authority: 'POST_RESOLVER_OR_READ_ONLY_AUDIT_ONLY', bindingStillRequired: true, effectiveMaxAtoms, composition});
} else if (command === 'resolve') {
  if (!options.request) fail('--request is required', 'REQUEST_REQUIRED');
  const request = JSON.parse(await readFile(path.resolve(options.request), 'utf8'));
  const forbiddenKeys = [];
  const scan = (value, trail = '') => {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      const next = trail ? `${trail}.${key}` : key;
      if (key === 'atomId' || key === 'styleId') forbiddenKeys.push(next);
      scan(item, next);
    }
  };
  scan(request);
  if (forbiddenKeys.length) fail(`semantic request may not contain atom/style IDs: ${forbiddenKeys.join(', ')}`, 'AI_MAY_NOT_GENERATE_ATOM_ID');
  if (!Array.isArray(request.needs) || !request.needs.length) fail('request.needs must be non-empty', 'SEMANTIC_NEEDS_REQUIRED');
  const atomBudget = Number(request.atomBudget ?? effectiveMaxAtoms);
  if (!Number.isInteger(atomBudget) || atomBudget < 1 || atomBudget > effectiveMaxAtoms || request.needs.length > atomBudget) fail(`atomBudget must be 1..${effectiveMaxAtoms} and cover all requested needs`, 'ATOM_BUDGET_INVALID');
  const {canonicalHash, canonicalizeValue} = await importLocal('src/template-lock/canonicalize.mjs');
  const {resolveAtomicMotionNeeds} = await importLocal('src/shotcraft-production/resolve-atomic-motion-needs.mjs');
  const shotId = request.shotId ?? 'shot-001';
  const guidanceBase = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1', kind: 'standalone-shotcraft-semantic-request', runId: request.runId ?? 'standalone-run', shotId,
    memoryContextRef: {id: 'standalone-semantic-request', sha256: canonicalHash(request), status: 'CURRENT_REQUEST'},
    consumedMemoryIds: [], visualGrammarConstraints: request.visualGrammarConstraints ?? [], motionGrammarConstraints: request.motionGrammarConstraints ?? [],
    attentionPath: request.attentionPath ?? [], phaseGrammar: [],
    atomNeeds: request.needs.map((need, index) => ({...need, priority: 100 - index, sourceMemoryIds: []})),
    forbiddenPatterns: ['HAND_AUTHORED_ATOM_ID', 'TEMPLATE_FIXTURE_IMPORT', 'GUESSED_GEOMETRY'],
    carryoverAudit: {projectFactsCopied: false, assetIdsCopied: false, coordinatesCopied: false, approvalOrQcCopied: false, sourceExcerptExecutedDirectly: false},
    status: 'ACTIVE'
  });
  const guidance = {...guidanceBase, guidanceHash: canonicalHash(guidanceBase)};
  const allocation = await resolveAtomicMotionNeeds({
    skillRoot: root, shotId, guidance, selectionInput: request.selectionInput,
    previousStyleIds: request.previousStyleIds ?? [], approvedTextAvailable: request.approvedTextAvailable === true,
    outputFormatProfileId: request.outputFormatProfileId ?? 'memex-landscape-16x9-v1',
    registeredFocusTrackReady: request.registeredFocusTrackReady === true
  });
  if (allocation.allocations.length > atomBudget) fail('resolver allocation exceeded request atomBudget', 'ATOM_BUDGET_EXCEEDED');
  output({requestAuthority: 'SEMANTIC_ONLY', effectiveMaxAtoms, allocation});
} else fail(`unknown command: ${command}`, 'COMMAND_UNKNOWN');

