#!/usr/bin/env node

import {createHash} from 'node:crypto';
import {mkdir, readFile, rename, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {compileProgram} from './compile_shotcraft_hyperframes_consumer.mjs';

const DEFAULT_LIBRARY_HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vendor/shotcraft-atomic-library');
const RUNTIME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'shotcraft-portable-consumer.js');
const SUPPORTED_CHANNELS = new Set(['opacity', 'filter.blur', 'transform.rotation', 'transform.x', 'transform.y', 'transform.scale', 'transform.translate', 'mask.progress', 'path.progress', 'numeric.value', 'color.progress', 'text.progress', 'data.progress', 'scene.progress', 'ui.progress', 'media.progress', 'text.program', 'scene.handoff', 'scene.rhythm']);
const TEXT_PROGRAMS = new Set(['cel-flash-stomp', 'document-typewriter-reveal', 'drift-assembly', 'error-retype', 'font-weight-pump', 'gradient-word-sweep', 'karaoke-fill-sync', 'letter-drop-physics', 'marker-underline-title', 'paper-title-card', 'pill-slot-cycle', 'scramble-decode', 'split-flap-title', 'split-text-stagger', 'terminal-typewriter', 'text-column-converge', 'text-on-path', 'title-demote-to-label', 'tracking-expand', 'word-relay-filmstrip']);
const LAYER_PROGRAMS = new Set(['FLASH_CUT', 'SLOW_PUSH_IN', 'STROBE_BLACK_FRAMES']);

const fail = (message, code = 'SHOTCRAFT_CONSUMER_AUDIT_ERROR') => { const error = new Error(message); error.code = code; throw error; };
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const canonicalize = (value) => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])) : value;
const canonicalHash = (value) => sha256(Buffer.from(`${JSON.stringify(canonicalize(value))}\n`));
const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const toObject = (map) => Object.fromEntries([...map].sort(([left], [right]) => left.localeCompare(right)));

const parseArgs = (argv) => {
  const args = {libraryRoot: process.env.SHOTCRAFT_ATOMIC_LIBRARY_ROOT || DEFAULT_LIBRARY_HOME, force: false};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--library-root') args.libraryRoot = argv[++index];
    else if (token === '--output') args.output = argv[++index];
    else if (token === '--force') args.force = true;
    else if (token === '--help' || token === '-h') args.help = true;
    else fail(`unknown argument: ${token}`, 'ARGUMENT_ERROR');
  }
  if (!args.help && !args.output) fail('--output is required', 'ARGUMENT_ERROR');
  return args;
};
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const resolveRoot = async (candidate) => {
  const absolute = path.resolve(candidate);
  try { const pointer = await readJson(path.join(absolute, 'current.json')); return path.resolve(absolute, pointer.snapshotPath); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return absolute; }
};
const atomicWrite = async (file, value, force) => {
  const absolute = path.resolve(file);
  try { await stat(absolute); if (!force) fail(`output exists: ${absolute}`, 'OUTPUT_EXISTS'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(path.dirname(absolute), {recursive: true});
  const temporary = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${process.pid}.tmp`);
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temporary, absolute);
};
const validateParameters = (atom, parameters, blockers) => {
  const {executorKind, driverKind} = atom.portableProgram;
  if (executorKind === 'SCALAR_CHANNEL') {
    if (!['INTERPOLATE', 'KEYFRAMES', 'SPRING'].includes(driverKind)) blockers.push(`${atom.atomId}:SCALAR_DRIVER_UNSUPPORTED:${driverKind}`);
    if (driverKind === 'INTERPOLATE') {
      const inputCount = parameters.inputRange?.length ?? parameters.inputRangeExpressions?.length ?? 0;
      const outputCount = parameters.outputRange?.length ?? parameters.outputRangeExpressions?.length ?? 0;
      const arrayExpression = outputCount === 1 && inputCount >= 2 && Array.from({length: inputCount}, (_, index) => `${parameters.outputRangeExpressions[0].expression}[${index}]`).every((name) => atom.portableProgram.requiredVariables.some((item) => item.name === name));
      if (inputCount < 2 || (inputCount !== outputCount && !arrayExpression)) blockers.push(`${atom.atomId}:INTERPOLATE_RANGE_INVALID`);
    }
    if (driverKind === 'KEYFRAMES' && (!Array.isArray(parameters.keyframes) || parameters.keyframes.length < 2 || parameters.keyframes.some((item) => !Number.isFinite(item.frame) || !Number.isFinite(item.value)))) blockers.push(`${atom.atomId}:KEYFRAMES_INVALID`);
    if (driverKind === 'SPRING' && (!parameters.config || !Number.isFinite(parameters.config.damping) || !Number.isFinite(parameters.config.mass) || !Number.isFinite(parameters.config.stiffness))) blockers.push(`${atom.atomId}:SPRING_INVALID`);
  } else if (executorKind === 'TEXT_HOST_PROGRAM') {
    if (driverKind !== 'SOURCE_LOCKED_TYPOGRAPHY_V1' || !TEXT_PROGRAMS.has(parameters.programId) || !Array.isArray(parameters.parameters)) blockers.push(`${atom.atomId}:TEXT_PROGRAM_UNSUPPORTED:${parameters.programId}`);
  } else if (executorKind === 'LAYER_HOST_PROGRAM') {
    if (!LAYER_PROGRAMS.has(parameters.kind) || parameters.kind !== driverKind) blockers.push(`${atom.atomId}:LAYER_PROGRAM_UNSUPPORTED:${parameters.kind}`);
  } else blockers.push(`${atom.atomId}:EXECUTOR_UNSUPPORTED:${executorKind}`);
};

const syntheticVariableValue = (name) => {
  const index = String(name).match(/\[(\d+)\]$/)?.[1];
  if (index !== undefined) return Number(index) * 100;
  if (/(?:progress|ratio|opacity|scale|factor|strength|intensity|zoom|weight)$/i.test(name)) return 0.5;
  if (/(?:duration|frame|end|width|height|size|max|right|bottom)$/i.test(name)) return 120;
  return 12;
};

const compileAtom = ({atom, allocation, parameters, blockers}) => {
  const binding = {variables: (atom.portableProgram.requiredVariables ?? []).map((item) => ({name: item.name, value: syntheticVariableValue(item.name)}))};
  try {
    const program = compileProgram({allocation, atom, binding, parameters, durationFrames: 180});
    if (program.kind === 'POINTS' && (!Array.isArray(program.points) || program.points.length < 2 || program.points.some((point) => !Number.isFinite(point.frame) || !Number.isFinite(point.value)))) {
      blockers.push(`${atom.atomId}:COMPILED_POINTS_INVALID`);
      return false;
    }
    if (!['POINTS', 'SPRING', 'TEXT_PROGRAM', 'LAYER_PROGRAM'].includes(program.kind)) {
      blockers.push(`${atom.atomId}:COMPILED_PROGRAM_KIND_UNSUPPORTED:${program.kind}`);
      return false;
    }
    return true;
  } catch (error) {
    blockers.push(`${atom.atomId}:COMPILE_FAILED:${error.code || error.message}`);
    return false;
  }
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { process.stdout.write('Usage: audit_shotcraft_hyperframes_consumer.mjs --output receipt.json [--library-root PATH] [--force]\n'); return 0; }
  const root = await resolveRoot(args.libraryRoot);
  if (root.includes(`${path.sep}legacy-production-agent-4-3${path.sep}`)) fail('4.3 root forbidden', 'SHOTCRAFT_43_ROOT_FORBIDDEN');
  const [manifest, catalog, runtimeBytes] = await Promise.all([readJson(path.join(root, 'standalone-manifest.json')), readJson(path.join(root, 'catalog/atoms.index.json')), readFile(RUNTIME)]);
  if (manifest.stats?.atoms !== 758 || manifest.boundary?.runtimeDependsOn43Root !== false || catalog.atoms?.length !== 758) fail('independent 758 snapshot required', 'STANDALONE_LIBRARY_REQUIRED');
  const compilerModule = await import(pathToFileURL(path.join(root, 'src/hyperframes-renderer/compile-portable-atomic-bindings.mjs')).href);
  const blockers = []; const channels = new Map(); const executors = new Map(); const drivers = new Map(); const adapters = new Map(); let programsCompiled = 0;
  for (const atom of catalog.atoms) {
    const {programHash, ...portableWithoutHash} = atom.portableProgram;
    if (canonicalHash(portableWithoutHash) !== programHash) blockers.push(`${atom.atomId}:PROGRAM_HASH_DRIFT`);
    const parameters = JSON.parse(atom.programRef.parametersJson);
    if (canonicalHash(parameters) !== atom.programRef.parametersHash) blockers.push(`${atom.atomId}:PARAMETERS_HASH_DRIFT`);
    const allocation = {...atom, needCapability: atom.capability, slot: atom.allowedSlots?.[0]};
    const channel = compilerModule.resolvePortableAtomicTargetChannel({allocation, loadedProgram: {atom}});
    const adapter = compilerModule.classifyPortableAtomicAdapter({allocation, targetChannel: channel});
    if (!SUPPORTED_CHANNELS.has(channel)) blockers.push(`${atom.atomId}:CHANNEL_UNSUPPORTED:${channel}`);
    count(channels, channel); count(executors, atom.portableProgram.executorKind); count(drivers, atom.portableProgram.driverKind); count(adapters, adapter);
    validateParameters(atom, parameters, blockers);
    if (compileAtom({atom, allocation, parameters, blockers})) programsCompiled += 1;
  }
  const unique = [...new Set(blockers)].sort();
  const base = {
    schemaVersion: '1.0.0', kind: 'shotcraft-hyperframes-consumer-coverage-receipt',
    standaloneLibraryRef: {id: manifest.snapshotId, sha256: manifest.snapshotHash}, runtimeAssetSha256: sha256(runtimeBytes),
    atomsTotal: 758, atomsCovered: unique.length ? 758 - new Set(unique.map((item) => item.split(':').slice(0, 3).join(':'))).size : 758, programsCompiled,
    channels: toObject(channels), executors: toObject(executors), drivers: toObject(drivers), adapterClasses: toObject(adapters),
    textProgramsCovered: TEXT_PROGRAMS.size, layerProgramsCovered: LAYER_PROGRAMS.size,
    status: unique.length ? 'BLOCKED' : 'READY', blockers: unique
  };
  const receipt = {...base, receiptHash: canonicalHash(base)};
  await atomicWrite(args.output, receipt, args.force);
  process.stdout.write(`${JSON.stringify({ok: receipt.status === 'READY', status: receipt.status, atoms: receipt.atomsCovered, programsCompiled: receipt.programsCompiled, channels: Object.keys(receipt.channels).length, executors: receipt.executors, drivers: receipt.drivers, blockers: unique.length, output: path.resolve(args.output)})}\n`);
  return receipt.status === 'READY' ? 0 : 1;
};
main().then((code) => { process.exitCode = code; }).catch((error) => { process.stderr.write(`ERROR [${error.code || 'UNEXPECTED'}]: ${error.message}\n`); process.exitCode = 1; });
