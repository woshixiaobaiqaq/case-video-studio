#!/usr/bin/env node

/**
 * Compile one READY Shotcraft / HyperFrames bridge shot into a synchronous,
 * browser-consumable plan. This is the formal execution boundary: it verifies
 * the current asset bytes and source program before emitting any tween data.
 */

import {createHash} from 'node:crypto';
import {mkdir, readFile, rename, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ABI = 'shotcraft-hyperframes-consumer-plan-v1';
const PROFILE_ID = 'window-956x998-locked-v1';
const FOUR_THREE_MARKER = `${path.sep}legacy-production-agent-4-3${path.sep}`;
const SUPPORTED_TARGET_CHANNELS = [
  'opacity', 'filter.blur', 'transform.rotation', 'transform.x', 'transform.y',
  'transform.scale', 'transform.translate', 'mask.progress', 'path.progress',
  'numeric.value', 'color.progress', 'text.progress', 'data.progress',
  'scene.progress', 'ui.progress', 'media.progress', 'text.program',
  'scene.handoff', 'scene.rhythm'
];
const SUPPORTED_TEXT_PROGRAMS = [
  'cel-flash-stomp', 'document-typewriter-reveal', 'drift-assembly',
  'error-retype', 'font-weight-pump', 'gradient-word-sweep',
  'karaoke-fill-sync', 'letter-drop-physics', 'marker-underline-title',
  'paper-title-card', 'pill-slot-cycle', 'scramble-decode',
  'split-flap-title', 'split-text-stagger', 'terminal-typewriter',
  'text-column-converge', 'text-on-path', 'title-demote-to-label',
  'tracking-expand', 'word-relay-filmstrip'
];
const SUPPORTED_LAYER_PROGRAMS = ['FLASH_CUT', 'SLOW_PUSH_IN', 'STROBE_BLACK_FRAMES'];

const fail = (message, code = 'SHOTCRAFT_HYPERFRAMES_CONSUMER_ERROR') => {
  const error = new Error(message);
  error.code = code;
  throw error;
};

const parseArgs = (argv) => {
  const output = {force: false};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--bundle') output.bundle = argv[++index];
    else if (token === '--shot-id') output.shotId = argv[++index];
    else if (token === '--composition-id') output.compositionId = argv[++index];
    else if (token === '--output') output.output = argv[++index];
    else if (token === '--receipt') output.receipt = argv[++index];
    else if (token === '--force') output.force = true;
    else if (token === '--help' || token === '-h') output.help = true;
    else fail(`unknown argument: ${token}`, 'ARGUMENT_ERROR');
  }
  if (output.help) return output;
  if (!output.bundle || !output.shotId || !output.compositionId || !output.output || !output.receipt) {
    fail('--bundle, --shot-id, --composition-id, --output and --receipt are required', 'ARGUMENT_ERROR');
  }
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(output.compositionId)) fail('invalid --composition-id', 'ARGUMENT_ERROR');
  return output;
};

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const canonicalize = (value) => Array.isArray(value) ? value.map(canonicalize)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]))
  : value;
const canonicalHash = (value) => sha256(Buffer.from(`${JSON.stringify(canonicalize(value))}\n`));

const readJson = async (file) => {
  const bytes = await readFile(path.resolve(file));
  try { return JSON.parse(bytes.toString('utf8')); }
  catch (error) { fail(`invalid JSON ${file}: ${error.message}`, 'INPUT_JSON_ERROR'); }
};

const ensureVacant = async (file, force) => {
  try {
    await stat(file);
    if (!force) fail(`output exists; pass --force to replace: ${file}`, 'OUTPUT_EXISTS');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

const atomicWrite = async (file, contents, force) => {
  const absolute = path.resolve(file);
  await ensureVacant(absolute, force);
  await mkdir(path.dirname(absolute), {recursive: true});
  const temporary = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${process.pid}.${Date.now()}.tmp`);
  await writeFile(temporary, contents, 'utf8');
  await rename(temporary, absolute);
};

const verifySeal = (value, hashKey, code) => {
  const expected = value?.[hashKey];
  const without = {...value};
  delete without[hashKey];
  if (!expected || canonicalHash(without) !== expected) fail(`${hashKey} mismatch`, code);
};

const phaseWindow = (phase, durationFrames) => {
  const end = Math.max(1, durationFrames - 1);
  const windows = {
    BUILD: [0, Math.round(end * 0.22)],
    REVEAL: [0, Math.round(end * 0.38)],
    HOLD: [Math.round(end * 0.38), Math.round(end * 0.66)],
    SETTLE: [Math.round(end * 0.66), Math.round(end * 0.84)],
    EXIT: [Math.round(end * 0.84), end]
  };
  return windows[phase] ?? windows.REVEAL;
};

const toGsapEase = (expression) => {
  if (expression === null || expression === undefined || expression === '' || expression === 'linear') return 'none';
  const normalized = String(expression).replace(/\s+/g, '').toLowerCase();
  const bezier = normalized.match(/^easing\.bezier\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)$/);
  if (bezier) return `cubic-bezier(${bezier.slice(1).join(',')})`;
  if (normalized.includes('math.pow(1-x,3.2)')) return 'power3.out';
  const direction = normalized.includes('easing.inout') ? 'inOut' : normalized.includes('easing.out') ? 'out' : normalized.includes('easing.in') ? 'in' : null;
  if (direction) {
    const back = normalized.match(/easing\.back\(([-\d.]+)\)/);
    if (back) return `back.${direction}(${back[1]})`;
    if (normalized.includes('easing.sin')) return `sine.${direction}`;
    if (normalized.includes('easing.exp')) return `expo.${direction}`;
    if (normalized.includes('easing.quad')) return `power1.${direction}`;
    if (normalized.includes('easing.cubic')) return `power2.${direction}`;
    if (normalized.includes('easing.poly')) return `power4.${direction}`;
    if (normalized.includes('easing.ease')) return `power1.${direction}`;
  }
  if (normalized === 'easing.linear') return 'none';
  fail(`unsupported source easing: ${expression}`, 'SHOTCRAFT_SOURCE_EASING_UNSUPPORTED');
};

const scaleFrames = ({sourceFrames, phase, durationFrames}) => {
  const [start, end] = phaseWindow(phase, durationFrames);
  const min = Math.min(...sourceFrames);
  const max = Math.max(...sourceFrames);
  if (max === min) return sourceFrames.map((_, index) => Math.round(start + ((end - start) * index) / Math.max(1, sourceFrames.length - 1)));
  return sourceFrames.map((frame) => Math.round(start + ((frame - min) / (max - min)) * (end - start)));
};

const evaluateLockedArithmetic = (expression, variables) => {
  const literal = String(expression ?? '').trim();
  if (variables.has(literal)) return variables.get(literal);
  const raw = literal.replace(/^raw\((.*)\)$/, '$1');
  if (variables.has(raw)) return variables.get(raw);
  let substituted = raw;
  for (const [name, value] of [...variables].sort((left, right) => right[0].length - left[0].length)) {
    if (!Number.isFinite(value)) continue;
    substituted = substituted.split(name).join(String(value));
  }
  const sinMatches = [...substituted.matchAll(/Math\.sin\(([^()]*)\)/g)];
  for (const match of sinMatches) {
    const inner = evaluateLockedArithmetic(match[1], new Map());
    if (!Number.isFinite(inner)) return null;
    substituted = substituted.replace(match[0], String(Math.sin(inner)));
  }
  const ternary = substituted.match(/^(.+?)\s*===\s*(.+?)\s*\?\s*(.+?)\s*:\s*(.+)$/);
  if (ternary) {
    const left = evaluateLockedArithmetic(ternary[1], new Map());
    const right = evaluateLockedArithmetic(ternary[2], new Map());
    return left === right
      ? evaluateLockedArithmetic(ternary[3], new Map())
      : evaluateLockedArithmetic(ternary[4], new Map());
  }
  const tokens = substituted.match(/\d+(?:\.\d+)?|[()+\-*/]/g);
  if (!tokens || tokens.join('') !== substituted.replace(/\s/g, '')) return null;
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

const rangeValues = ({numeric, expressions, variables, atomId, label, expectedCount = null, allowRelativeAnchor = false}) => {
  if (Array.isArray(numeric) && numeric.length >= 2 && numeric.every(Number.isFinite)) return numeric;
  if (Array.isArray(expressions) && expressions.length === 1 && Number.isInteger(expectedCount) && expectedCount >= 2) {
    const base = expressions[0].expression;
    const expanded = Array.from({length: expectedCount}, (_, index) => variables.get(`${base}[${index}]`));
    if (expanded.every(Number.isFinite)) return expanded;
  }
  if (!Array.isArray(expressions) || expressions.length < 2) fail(`${label} missing: ${atomId}`, 'SHOTCRAFT_SOURCE_PARAMETERS_INVALID');
  let values = expressions.map((item) => evaluateLockedArithmetic(item.expression, variables));
  if (allowRelativeAnchor && values.some((value) => !Number.isFinite(value))) {
    const known = new Set(variables.keys());
    const candidates = [...new Set(expressions.flatMap((item) => String(item.expression).match(/\b[A-Za-z_$][A-Za-z0-9_$]*\b/g) ?? []))]
      .filter((name) => !known.has(name) && !['Math', 'sin', 'raw'].includes(name));
    if (candidates.length === 1 && expressions.every((item) => new RegExp(`\\b${candidates[0]}\\b`).test(String(item.expression)))) {
      const anchored = new Map(variables).set(candidates[0], 0);
      values = expressions.map((item) => evaluateLockedArithmetic(item.expression, anchored));
    }
  }
  if (values.some((value) => !Number.isFinite(value))) fail(`${label} unresolved: ${atomId}`, 'SHOTCRAFT_SOURCE_EXPRESSION_UNRESOLVED');
  return values;
};

const routeValueDomain = (values) => ({min: Math.min(...values), max: Math.max(...values)});

const inferTranslateComponent = (allocation) => {
  const signal = `${allocation.codeRef?.binding ?? ''} ${(allocation.propertyDomains ?? []).join(' ')}`.toLowerCase();
  if (/(?:scale|(^|[^a-z])s[xy]([^a-z]|$)|insx|insy|outsx|outsy|sqx|sqy)/.test(signal)) return signal.includes('y') ? 'scaleY' : 'scaleX';
  if (/(?:rot|angle)/.test(signal)) return signal.includes('y') ? 'rotationY' : signal.includes('x') ? 'rotationX' : 'rotation';
  if (/(?:y|top|bottom|cy|ty|dy|rise|fall|drop|lift)/.test(signal) && !/(?:x|cx|tx|dx)/.test(signal)) return 'y';
  if (/(?:x|left|right|cx|tx|dx|slide|pan)/.test(signal) && !/(?:y|cy|ty|dy)/.test(signal)) return 'x';
  return null;
};

const scalarProgram = ({allocation, parameters, binding, durationFrames}) => {
  const driver = allocation.portableProgram.driverKind;
  const variables = new Map((binding.variables ?? []).map((item) => [item.name, item.value]));
  if (driver === 'INTERPOLATE') {
    const sourceFrames = rangeValues({numeric: parameters.inputRange, expressions: parameters.inputRangeExpressions, variables, atomId: allocation.atomId, label: 'inputRange', allowRelativeAnchor: true});
    const values = rangeValues({numeric: parameters.outputRange, expressions: parameters.outputRangeExpressions, variables, atomId: allocation.atomId, label: 'outputRange', expectedCount: sourceFrames.length});
    if (sourceFrames.length !== values.length) fail(`range cardinality mismatch: ${allocation.atomId}`, 'SHOTCRAFT_SOURCE_PARAMETERS_INVALID');
    const frames = scaleFrames({sourceFrames, phase: allocation.phase, durationFrames});
    const ease = toGsapEase(parameters.easingExpression);
    return {kind: 'POINTS', points: values.map((value, index) => ({frame: frames[index], value, ease})), valueDomain: routeValueDomain(values)};
  }
  if (driver === 'KEYFRAMES') {
    const keyframes = parameters.keyframes;
    if (!Array.isArray(keyframes) || keyframes.length < 2 || keyframes.some((item) => !Number.isFinite(item.frame) || !Number.isFinite(item.value))) {
      fail(`invalid source keyframes: ${allocation.atomId}`, 'SHOTCRAFT_SOURCE_PARAMETERS_INVALID');
    }
    const frames = scaleFrames({sourceFrames: keyframes.map((item) => item.frame), phase: allocation.phase, durationFrames});
    const values = keyframes.map((item) => item.value);
    return {kind: 'POINTS', points: keyframes.map((item, index) => ({frame: frames[index], value: item.value, ease: toGsapEase(item.easing)})), valueDomain: routeValueDomain(values)};
  }
  if (driver === 'SPRING') {
    const [startFrame, phaseEnd] = phaseWindow(allocation.phase, durationFrames);
    const duration = Math.max(2, Math.min(phaseEnd - startFrame, parameters.durationInFrames ?? Math.round(durationFrames * 0.3)));
    const config = parameters.config;
    if (!config || !Number.isFinite(config.damping) || !Number.isFinite(config.mass) || !Number.isFinite(config.stiffness)) {
      fail(`invalid spring config: ${allocation.atomId}`, 'SHOTCRAFT_SOURCE_PARAMETERS_INVALID');
    }
    return {kind: 'SPRING', startFrame, durationFrames: duration, config};
  }
  fail(`unsupported source driver: ${driver}`, 'SHOTCRAFT_DRIVER_UNSUPPORTED');
};

const compileProgram = ({allocation, atom, binding, parameters, durationFrames}) => {
  const executor = atom.portableProgram.executorKind;
  if (executor === 'SCALAR_CHANNEL') return scalarProgram({allocation, parameters, binding, durationFrames});
  if (executor === 'TEXT_HOST_PROGRAM') {
    if (atom.portableProgram.driverKind !== 'SOURCE_LOCKED_TYPOGRAPHY_V1' || !SUPPORTED_TEXT_PROGRAMS.includes(parameters.programId)) {
      fail(`unsupported typography program: ${parameters.programId}`, 'SHOTCRAFT_TEXT_PROGRAM_UNSUPPORTED');
    }
    return {kind: 'TEXT_PROGRAM', programId: parameters.programId, contentField: parameters.contentField, alternateContentField: parameters.alternateContentField, parameters: Object.fromEntries(parameters.parameters.map((item) => [item.name, item.value]))};
  }
  if (executor === 'LAYER_HOST_PROGRAM') {
    if (!SUPPORTED_LAYER_PROGRAMS.includes(parameters.kind)) fail(`unsupported layer program: ${parameters.kind}`, 'SHOTCRAFT_LAYER_PROGRAM_UNSUPPORTED');
    return {kind: 'LAYER_PROGRAM', programId: parameters.programId, layerKind: parameters.kind, rendererMode: parameters.rendererMode, minimumDurationFrames: parameters.minimumDurationFrames, parameters: parameters.parameters};
  }
  fail(`unsupported executor: ${executor}`, 'SHOTCRAFT_EXECUTOR_UNSUPPORTED');
};

const verifyFixedProfile = (bundle) => {
  const profile = bundle.fixedPackagingProfile;
  if (bundle.contentMaster?.profile_id !== PROFILE_ID || bundle.contentMaster?.width !== 956 || bundle.contentMaster?.height !== 998
    || profile?.profile_id !== PROFILE_ID || profile?.locked !== true
    || profile.publisher_canvas?.width !== 1080 || profile.publisher_canvas?.height !== 1920
    || profile.window_shell?.x !== 43 || profile.window_shell?.y !== 215 || profile.window_shell?.width !== 992 || profile.window_shell?.height !== 1380
    || profile.content_master?.x !== 61 || profile.content_master?.y !== 324 || profile.content_master?.width !== 956 || profile.content_master?.height !== 998
    || profile.caption?.position !== 'bottom_center_inside_content_master' || profile.caption?.max_visible_lines !== 1
    || profile.caption?.font_size !== 46 || profile.caption?.font_weight !== 900
    || profile.caption?.fill !== '#ffffff' || profile.caption?.stroke !== '#0b0d0c' || profile.caption?.stroke_width !== 6
    || profile.caption?.text_shadow !== '0 4px 0 #0b0d0c'
    || profile.caption?.background !== 'none' || profile.caption?.shrink_to_fit !== false
    || profile.motion?.single_paused_seek_safe_timeline !== true) {
    fail('fixed packaging profile drifted', 'FIXED_PACKAGING_PROFILE_DRIFT');
  }
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write('Usage: compile_shotcraft_hyperframes_consumer.mjs --bundle BUNDLE.json --shot-id S001 --composition-id main --output shotcraft-plan.js --receipt shotcraft-consumer-receipt.json [--force]\n');
    return 0;
  }
  const bundle = await readJson(args.bundle);
  if (bundle.kind !== 'direct-video-packaging-shotcraft-hyperframes-bundle' || bundle.status !== 'READY' || bundle.productionAllowed !== true) {
    fail('bridge bundle is not READY', 'SHOTCRAFT_BRIDGE_NOT_READY');
  }
  verifySeal(bundle, 'bundleHash', 'SHOTCRAFT_BRIDGE_SEAL_DRIFT');
  verifyFixedProfile(bundle);
  const libraryRoot = path.resolve(bundle.libraryRoot);
  if (libraryRoot.includes(FOUR_THREE_MARKER) || /legacy-production-agent-4-3$/.test(libraryRoot)) {
    fail('4.3 roots are forbidden', 'SHOTCRAFT_43_ROOT_FORBIDDEN');
  }
  const shot = bundle.shots.find((item) => item.shotId === args.shotId);
  if (!shot || shot.status !== 'READY' || shot.productionAllowed !== true || shot.hyperframesBindingBundle?.status !== 'READY') {
    fail(`shot is not READY: ${args.shotId}`, 'SHOTCRAFT_SHOT_NOT_READY');
  }
  verifySeal(shot.hyperframesBindingBundle, 'bundleHash', 'SHOTCRAFT_BINDING_SEAL_DRIFT');
  if (!shot.asset?.sourceUri || !shot.asset.assetId || !shot.asset.sha256) fail('current real source asset is required', 'SHOTCRAFT_REAL_ASSET_REQUIRED');
  const assetBytes = await readFile(path.resolve(shot.asset.sourceUri));
  if (sha256(assetBytes) !== shot.asset.sha256) fail('current source asset bytes drifted', 'SHOTCRAFT_CURRENT_ASSET_HASH_DRIFT');
  if (shot.asset.sourceWidth !== 956 || shot.asset.sourceHeight !== 998) fail('source asset is not 956x998', 'SHOTCRAFT_CURRENT_ASSET_GEOMETRY_DRIFT');

  const catalog = await readJson(path.join(libraryRoot, 'catalog/atoms.index.json'));
  const atoms = new Map(catalog.atoms.map((atom) => [atom.atomId, atom]));
  const allocations = new Map(shot.allocation.allocations.map((item) => [item.atomId, item]));
  const routes = [];
  for (const boundRoute of shot.hyperframesBindingBundle.routes) {
    const allocation = allocations.get(boundRoute.atomId);
    const atom = atoms.get(boundRoute.atomId);
    const binding = boundRoute.hostBinding;
    if (!allocation || !atom) fail(`allocation/program missing: ${boundRoute.atomId}`, 'SHOTCRAFT_ATOM_PROGRAM_MISSING');
    if (binding?.status !== 'READY' || binding.blockers?.length || boundRoute.contentBinding?.resolved !== true || boundRoute.contentBinding?.currentRunOnly !== true) {
      fail(`route binding is not READY: ${boundRoute.atomId}`, 'SHOTCRAFT_ROUTE_NOT_READY');
    }
    if (binding.atomProgramRef?.sha256 !== atom.portableProgram?.programHash || allocation.portableProgram?.programHash !== atom.portableProgram?.programHash) {
      fail(`atom program reference drifted: ${boundRoute.atomId}`, 'SHOTCRAFT_ATOM_PROGRAM_DRIFT');
    }
    if (binding.target?.assetId !== null && (binding.target.assetId !== shot.asset.assetId || binding.target.assetSha256 !== shot.asset.sha256)) {
      fail(`route asset identity drifted: ${boundRoute.atomId}`, 'SHOTCRAFT_ROUTE_ASSET_DRIFT');
    }
    if (!SUPPORTED_TARGET_CHANNELS.includes(binding.target.targetChannel)) fail(`${boundRoute.atomId}:${binding.target?.targetChannel}`, 'SHOTCRAFT_CONSUMER_ROUTE_UNSUPPORTED');
    const parameters = JSON.parse(atom.programRef.parametersJson);
    if (canonicalHash(parameters) !== atom.programRef.parametersHash) fail(`parameters drifted: ${boundRoute.atomId}`, 'SHOTCRAFT_SOURCE_PARAMETERS_DRIFT');
    const program = compileProgram({allocation, atom, binding, parameters, durationFrames: shot.durationFrames});
    routes.push({
      atomId: boundRoute.atomId,
      adapterClass: boundRoute.adapterClass,
      executorKind: atom.portableProgram.executorKind,
      driverKind: atom.portableProgram.driverKind,
      hostCapability: binding.target.hostCapability,
      targetChannel: binding.target.targetChannel,
      phase: allocation.phase,
      target: binding.target,
      translateComponent: binding.target.targetChannel === 'transform.translate' ? inferTranslateComponent(allocation) : null,
      propertyDomains: allocation.propertyDomains,
      sourceProgramRef: {id: atom.atomId, sha256: atom.portableProgram.programHash, parametersSha256: atom.programRef.parametersHash},
      program
    });
  }
  if (!routes.length) fail('no executable routes', 'SHOTCRAFT_NO_EXECUTABLE_ROUTES');
  const planBase = {
    abiVersion: ABI,
    kind: 'shotcraft-hyperframes-consumer-plan',
    projectId: bundle.projectId,
    compositionId: args.compositionId,
    shotId: shot.shotId,
    fps: bundle.fps,
    durationFrames: shot.durationFrames,
    fixedPackagingProfileRef: {id: PROFILE_ID, sha256: bundle.fixedPackagingProfileSha256},
    sourceBundleRef: {id: bundle.kind, sha256: bundle.bundleHash},
    sourceAssetRef: {id: shot.asset.assetId, sha256: shot.asset.sha256, sourceUri: shot.asset.sourceUri},
    routes,
    supportedCoverage: {
      atoms: 758,
      executors: ['SCALAR_CHANNEL', 'TEXT_HOST_PROGRAM', 'LAYER_HOST_PROGRAM'],
      targetChannels: SUPPORTED_TARGET_CHANNELS,
      hostCapabilities: ['EXPLICIT_PROPERTY_CHANNEL', 'TRANSFORMABLE_LAYER', 'OPACITY_LAYER', 'APPROVED_TEXT_LAYER', 'PATH_STROKE_LAYER', 'FILTERABLE_LAYER', 'SCENE_FRAME', 'MASKABLE_LAYER'],
      drivers: ['INTERPOLATE', 'KEYFRAMES', 'SPRING', 'SOURCE_LOCKED_TYPOGRAPHY_V1', 'FLASH_CUT', 'SLOW_PUSH_IN', 'STROBE_BLACK_FRAMES']
    },
    status: 'READY',
    blockers: []
  };
  const plan = {...planBase, planHash: canonicalHash(planBase)};
  const planScript = `(function(w){w.__shotcraftConsumerPlans=w.__shotcraftConsumerPlans||{};w.__shotcraftConsumerPlans[${JSON.stringify(args.compositionId)}]=Object.freeze(${JSON.stringify(plan)});})(window);\n`;
  const receipt = {
    kind: 'shotcraft-hyperframes-consumer-compile-receipt',
    compositionId: args.compositionId,
    shotId: shot.shotId,
    sourceBundleSha256: bundle.bundleHash,
    sourceAssetSha256: shot.asset.sha256,
    planSha256: plan.planHash,
    routesCompiled: routes.length,
    status: 'READY'
  };
  await Promise.all([
    atomicWrite(args.output, planScript, args.force),
    atomicWrite(args.receipt, `${JSON.stringify(receipt, null, 2)}\n`, args.force)
  ]);
  process.stdout.write(`${JSON.stringify({ok: true, status: 'READY', shot: shot.shotId, routes: routes.length, target_channels: [...new Set(routes.map((route) => route.targetChannel))].sort(), output: path.resolve(args.output), receipt: path.resolve(args.receipt)})}\n`);
  return 0;
};

export {compileProgram, evaluateLockedArithmetic, inferTranslateComponent, rangeValues};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((error) => {
    process.stderr.write(`ERROR [${error.code || 'UNEXPECTED'}]: ${error.message}\n`);
    process.exitCode = 1;
  });
}
