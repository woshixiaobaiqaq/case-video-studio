#!/usr/bin/env node

/**
 * Compile approved direct-video-packaging jobs into deterministic Shotcraft
 * allocations and HyperFrames portable frame-seek bindings.
 *
 * The storyboard supplies semantic needs only. Atom/style IDs are selected by
 * the independent deterministic resolver after approval; this script never accepts IDs from
 * the review sheet.
 */

import {createHash} from 'node:crypto';
import {readFile, rename, writeFile, mkdir, stat} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const DEFAULT_LIBRARY_HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vendor/shotcraft-atomic-library');
const CONNECTION = 'storyboard -> approval -> deterministic_resolver -> portable_binding -> HyperFrames';
const FIXED_PACKAGING_PROFILE_ID = 'window-956x998-locked-v1';

const fail = (message, code = 'DIRECT_VIDEO_PACKAGING_SHOTCRAFT_BRIDGE_ERROR') => {
  const error = new Error(message);
  error.code = code;
  throw error;
};

const parseArgs = (argv) => {
  const output = {fps: 30, force: false, libraryRoot: process.env.SHOTCRAFT_ATOMIC_LIBRARY_ROOT || DEFAULT_LIBRARY_HOME};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--force') output.force = true;
    else if (token === '--jobs') output.jobs = argv[++index];
    else if (token === '--output') output.output = argv[++index];
    else if (token === '--library-root' || token === '--shotcraft-root') output.libraryRoot = argv[++index];
    else if (token === '--fps') output.fps = Number(argv[++index]);
    else if (token === '--help' || token === '-h') output.help = true;
    else fail(`unknown argument: ${token}`, 'ARGUMENT_ERROR');
  }
  if (output.help) return output;
  if (!output.jobs || !output.output) fail('--jobs and --output are required', 'ARGUMENT_ERROR');
  if (!Number.isInteger(output.fps) || output.fps < 1 || output.fps > 120) fail('--fps must be an integer from 1 to 120', 'ARGUMENT_ERROR');
  return output;
};

const sha256Bytes = (bytes) => createHash('sha256').update(bytes).digest('hex');
const stableCanonical = (value) => Array.isArray(value) ? `[${value.map(stableCanonical).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableCanonical(value[key])}`).join(',')}}`
  : JSON.stringify(value);
const standaloneHash = (value) => sha256Bytes(Buffer.from(stableCanonical(value)));
const readJson = async (file) => {
  let bytes;
  try { bytes = await readFile(file); }
  catch (error) { fail(`cannot read JSON: ${file}: ${error.message}`, 'INPUT_READ_ERROR'); }
  try { return {value: JSON.parse(bytes.toString('utf8')), sha256: sha256Bytes(bytes)}; }
  catch (error) { fail(`invalid JSON: ${file}: ${error.message}`, 'INPUT_JSON_ERROR'); }
};

const atomicWrite = async (file, value, force) => {
  try {
    if (!force) await stat(file).then(() => fail(`output exists; pass --force to replace: ${file}`, 'OUTPUT_EXISTS'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(path.dirname(path.resolve(file)), {recursive: true});
  const temp = path.join(path.dirname(path.resolve(file)), `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temp, file);
};

const importModule = async (root, relative) => {
  const absolute = path.resolve(root, relative);
  if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`)) fail(`module path escapes Shotcraft root: ${relative}`, 'SHOTCRAFT_PATH_ESCAPE');
  return import(pathToFileURL(absolute).href);
};

const resolveLibraryRoot = async (candidate) => {
  const absolute = path.resolve(candidate);
  try {
    const pointer = JSON.parse(await readFile(path.join(absolute, 'current.json'), 'utf8'));
    if (!pointer.snapshotPath || !pointer.snapshotId) fail(`invalid standalone library pointer: ${absolute}/current.json`, 'LIBRARY_POINTER_INVALID');
    const snapshot = path.resolve(absolute, pointer.snapshotPath);
    if (!snapshot.startsWith(`${absolute}${path.sep}`)) fail('standalone library pointer escapes library home', 'LIBRARY_POINTER_ESCAPE');
    return {root: snapshot, pointer};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {root: absolute, pointer: null};
  }
};

const verifyStandaloneFiles = async ({root, manifest}) => {
  if (!Array.isArray(manifest.files) || manifest.files.length !== manifest.stats?.files) fail('standalone library file manifest is incomplete', 'STANDALONE_LIBRARY_MANIFEST_INVALID');
  for (const ref of manifest.files) {
    const absolute = path.resolve(root, ref.path);
    if (!absolute.startsWith(`${root}${path.sep}`)) fail(`standalone library file escapes snapshot: ${ref.path}`, 'STANDALONE_LIBRARY_PATH_ESCAPE');
    let bytes;
    try { bytes = await readFile(absolute); }
    catch { fail(`standalone library file is missing: ${ref.path}`, 'STANDALONE_LIBRARY_FILE_MISSING'); }
    if (sha256Bytes(bytes) !== ref.sha256) fail(`standalone library file hash mismatch: ${ref.path}`, 'STANDALONE_LIBRARY_FILE_DRIFT');
  }
};

const toSeconds = (raw) => {
  const match = String(raw).trim().match(/^(\d{2}):(\d{2}):(\d{2})[.,](\d{3})$/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
};

const durationFramesFor = (timeRange, fps) => {
  const match = String(timeRange ?? '').match(/^(.+?)-(.+)$/);
  if (!match) fail(`Shotcraft execution requires an exact time_range, got ${JSON.stringify(timeRange)}`, 'TIMING_REQUIRED');
  const start = toSeconds(match[1]);
  const end = toSeconds(match[2]);
  if (start === null || end === null || end <= start) fail(`invalid time_range: ${timeRange}`, 'TIMING_INVALID');
  return Math.max(1, Math.round((end - start) * fps));
};

const firstAsset = ({job, contentMaster, canonicalHash}) => {
  const display = job.material_display_plan;
  const geometry = display.source_geometry;
  const sourceWidth = geometry.source_width ?? contentMaster.width;
  const sourceHeight = geometry.source_height ?? contentMaster.height;
  if (display.source_role === 'support_broll') {
    const binding = job.material_bindings?.[0];
    if (!binding?.asset_id || !binding?.observed_sha256) fail(`${job.shot_id}: support B-roll has no verified compiled asset`, 'CURRENT_RUN_ASSET_REQUIRED');
    return {
      assetId: binding.asset_id,
      sha256: binding.observed_sha256,
      sourceUri: binding.local_path,
      sourceWidth,
      sourceHeight,
      mediaType: display.material_type,
      evidenceLevel: 'D',
      sourceRole: 'support_broll'
    };
  }
  if (display.source_role === 'evidence') {
    const binding = job.evidence_bindings?.[0];
    if (!binding?.asset_id || !binding?.observed_sha256) fail(`${job.shot_id}: evidence route has no verified compiled asset`, 'CURRENT_RUN_ASSET_REQUIRED');
    return {
      assetId: binding.asset_id,
      sha256: binding.observed_sha256,
      sourceUri: binding.path,
      sourceWidth,
      sourceHeight,
      mediaType: display.material_type,
      evidenceLevel: 'A-C',
      sourceRole: 'evidence'
    };
  }
  const identity = {jobId: job.job_id, contentMaster, materialType: display.material_type, sourceRole: display.source_role};
  return {
    assetId: `procedural_${canonicalHash(identity).slice(0, 20)}`,
    sha256: canonicalHash(identity),
    sourceUri: null,
    sourceWidth,
    sourceHeight,
    mediaType: display.material_type,
    evidenceLevel: null,
    sourceRole: display.source_role
  };
};

const proofFramesFor = ({durationFrames, readableHoldFrames}) => {
  const hold = Math.max(1, Math.min(durationFrames - 1, readableHoldFrames || Math.round(durationFrames * 0.35)));
  const settled = Math.max(1, durationFrames - hold);
  return {
    establish: 0,
    motionPeak: Math.max(1, Math.min(settled, Math.round(durationFrames * 0.35))),
    readableHold: settled,
    settled: Math.max(settled, durationFrames - 1)
  };
};

const buildGuidance = ({job, request, jobsSha256, canonicalHash, canonicalizeValue}) => {
  const atomNeeds = request.needs.map((need, index) => ({
    capability: need.capability,
    targetLayer: need.target_layer,
    phase: need.phase,
    requiredGeometry: need.required_geometry,
    required: need.required,
    priority: 100 - index,
    sourceMemoryIds: []
  }));
  const phaseOrder = ['BUILD', 'REVEAL', 'HOLD', 'SETTLE', 'EXIT'];
  const base = canonicalizeValue({
    schemaVersion: '4.3.0-alpha.1',
    kind: 'direct-video-packaging-semantic-atom-guidance',
    runId: job.job_id,
    shotId: job.shot_id,
    memoryContextRef: {id: `approved-generation-jobs:${job.job_id}`, sha256: jobsSha256, status: 'APPROVED_REVIEW'},
    consumedMemoryIds: [],
    visualGrammarConstraints: ['CONTENT_MASTER_BOUND', 'ONE_PRIMARY_VISIBLE_SOURCE', 'SOURCE_FAITHFUL'],
    motionGrammarConstraints: ['BUILD_REVEAL_READABLE_HOLD_SETTLE', 'NO_UNIFORM_DRIFT', 'SINGLE_SEEK_SAFE_TIMELINE'],
    attentionPath: job.material_display_plan.phase_sequence,
    phaseGrammar: phaseOrder.map((phase, order) => ({phase, order, required: atomNeeds.some((need) => need.phase === phase && need.required)})),
    atomNeeds,
    forbiddenPatterns: ['DEMO_CONTENT_IMPORT', 'GUESSED_GEOMETRY', 'HAND_AUTHORED_ATOM_ID', 'TEMPLATE_FIXTURE_IMPORT'],
    carryoverAudit: {projectFactsCopied: false, assetIdsCopied: false, coordinatesCopied: false, approvalOrQcCopied: false, sourceExcerptExecutedDirectly: false},
    status: 'ACTIVE'
  });
  return {...base, guidanceHash: canonicalHash(base)};
};

const buildSelectionInput = ({job}) => {
  const request = job.shotcraft_motion_request;
  const geometry = job.material_display_plan.source_geometry;
  const requestedGeometry = new Set(request.needs.map((need) => need.required_geometry));
  return {
    materialType: job.material_display_plan.material_type,
    semanticAction: request.semantic_action,
    understandingTask: request.understanding_task,
    timelineRole: request.timeline_role,
    energy: request.energy,
    sourceGeometryStatus: geometry.status,
    hasRealDestination: requestedGeometry.has('VERIFIED_DESTINATION') && Boolean(geometry.destination_rect),
    hasElementCutouts: requestedGeometry.has('SEPARATE_ELEMENT_GEOMETRY') && Array.isArray(geometry.element_rects) && geometry.element_rects.length > 0,
    hasRealStateChange: requestedGeometry.has('VERIFIED_STATE_PAIR') && geometry.has_real_state_change === true
  };
};

const opacityProgramValues = (allocation) => {
  try {
    const parameters = JSON.parse(allocation.programRef.parametersJson);
    if (allocation.portableProgram.driverKind === 'INTERPOLATE') return parameters.outputRange;
    if (allocation.portableProgram.driverKind === 'KEYFRAMES') return parameters.keyframes?.map((item) => item.value);
  } catch {}
  return null;
};

const isConsumerSafeOpacityReveal = (allocation) => {
  if (!allocation?.productionAllowed || allocation.allocations?.length !== 1) return false;
  const item = allocation.allocations[0];
  if (item.needCapability !== 'OPACITY_REVEAL' || item.phase !== 'REVEAL'
    || item.portableProgram?.executorKind !== 'SCALAR_CHANNEL'
    || !['INTERPOLATE', 'KEYFRAMES'].includes(item.portableProgram?.driverKind)) return false;
  const values = opacityProgramValues(item);
  if (!Array.isArray(values) || values.length < 2 || values.some((value) => !Number.isFinite(value))) return false;
  const first = values[0];
  const last = values.at(-1);
  return first <= 0.5 && last >= 0.85 && Math.max(...values) >= 0.85 && last > first;
};

const isSingleOpacityRevealRequest = (request) => request.needs?.length === 1
  && request.needs[0].capability === 'OPACITY_REVEAL'
  && request.needs[0].target_layer === 'EVIDENCE'
  && request.needs[0].phase === 'REVEAL'
  && request.needs[0].required_geometry === 'CURRENT_ASSET';

const buildNode = ({job, allocation, asset, contentMaster, durationFrames, canonicalHash}) => {
  const geometry = job.material_display_plan.source_geometry;
  const destination = geometry.destination_rect ?? {x: 0, y: 0, width: contentMaster.width, height: contentMaster.height};
  const proofFrames = proofFramesFor({durationFrames, readableHoldFrames: job.material_display_plan.readable_hold_frames});
  return {
    nodeId: `direct-video-packaging:${job.shot_id}`,
    shotId: job.shot_id,
    startFrame: 0,
    durationFrames,
    rect: destination,
    sourceRect: geometry.source_rect,
    shotcraftBinding: null,
    captionBinding: null,
    motionBinding: {
      atomicMotionAllocation: allocation,
      proofFrames,
      planSha256: canonicalHash({displayPlan: job.material_display_plan, request: job.shotcraft_motion_request, proofFrames})
    },
    assetRef: {id: asset.assetId, sha256: asset.sha256}
  };
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write('Usage: compile_shotcraft_hyperframes_jobs.mjs --jobs generation-jobs.json --output shotcraft-hyperframes-bundle.json [--library-root PATH] [--fps 30] [--force]\n');
    return 0;
  }
  const resolvedLibrary = await resolveLibraryRoot(args.libraryRoot);
  const root = resolvedLibrary.root;
  const {value: libraryManifest} = await readJson(path.join(root, 'standalone-manifest.json'));
  if (libraryManifest.kind !== 'standalone-shotcraft-atomic-sdk-snapshot'
    || libraryManifest.stats?.atoms !== 758
    || libraryManifest.boundary?.runtimeDependsOn43Root !== false) {
    fail('runtime input must be an independent 758-atom SDK snapshot, not a 4.3 project root', 'STANDALONE_LIBRARY_REQUIRED');
  }
  if (resolvedLibrary.pointer && (resolvedLibrary.pointer.snapshotId !== libraryManifest.snapshotId || resolvedLibrary.pointer.snapshotHash !== libraryManifest.snapshotHash)) {
    fail('standalone library current pointer does not match the immutable snapshot manifest', 'STANDALONE_LIBRARY_POINTER_DRIFT');
  }
  await verifyStandaloneFiles({root, manifest: libraryManifest});
  const [{resolveAtomicMotionNeeds}, {compilePortableAtomicBindings}, {canonicalHash, canonicalizeValue}] = await Promise.all([
    importModule(root, 'src/shotcraft-production/resolve-atomic-motion-needs.mjs'),
    importModule(root, 'src/hyperframes-renderer/compile-portable-atomic-bindings.mjs'),
    importModule(root, 'src/template-lock/canonicalize.mjs')
  ]);
  const {snapshotHash, ...libraryManifestWithoutHash} = libraryManifest;
  if (standaloneHash(libraryManifestWithoutHash) !== snapshotHash) fail('standalone SDK manifest self-seal drifted', 'STANDALONE_LIBRARY_MANIFEST_DRIFT');
  const {value: input, sha256: jobsSha256} = await readJson(path.resolve(args.jobs));
  if (input.execution_contract_version !== '1.0.0') fail('generation jobs execution_contract_version must be 1.0.0', 'CONTRACT_VERSION_MISMATCH');
  if (!input.content_master || input.content_master.coordinate_space !== 'CONTENT_MASTER_PIXELS') fail('generation jobs lack a content_master contract', 'CONTENT_MASTER_REQUIRED');
  if (input.review_schema_profile !== 'legacy_review_v1') fail('generation jobs must be compiled from the single legacy review schema', 'REVIEW_SCHEMA_PROFILE_MISMATCH');
  if (input.content_master.profile_id !== FIXED_PACKAGING_PROFILE_ID
    || input.content_master.width !== 956
    || input.content_master.height !== 998
    || input.content_master.fit_policy !== 'offline_semantic_reframe_full_bleed') {
    fail('generation jobs drifted from the locked 956x998 content master', 'FIXED_CONTENT_MASTER_DRIFT');
  }
  const fixedProfile = input.fixed_packaging_profile;
  if (!fixedProfile || fixedProfile.profile_id !== FIXED_PACKAGING_PROFILE_ID || fixedProfile.locked !== true
    || fixedProfile.publisher_canvas?.width !== 1080 || fixedProfile.publisher_canvas?.height !== 1920
    || fixedProfile.publisher_canvas?.background !== '#090b0a'
    || fixedProfile.window_shell?.x !== 43 || fixedProfile.window_shell?.y !== 215
    || fixedProfile.window_shell?.width !== 992 || fixedProfile.window_shell?.height !== 1380
    || fixedProfile.window_shell?.background !== '#f2f0e9' || fixedProfile.window_shell?.ink !== '#0b0d0c'
    || fixedProfile.window_shell?.border_width !== 4 || fixedProfile.window_shell?.titlebar_height !== 109
    || fixedProfile.window_controls?.red !== '#ff4d4d'
    || fixedProfile.window_controls?.yellow !== '#ffd43b'
    || fixedProfile.window_controls?.green !== '#00f59a'
    || fixedProfile.content_master?.x !== 61 || fixedProfile.content_master?.y !== 324
    || fixedProfile.content_master?.relative_x !== 18 || fixedProfile.content_master?.relative_y !== 109
    || fixedProfile.content_master?.width !== 956 || fixedProfile.content_master?.height !== 998
    || fixedProfile.content_master?.background !== '#0b0d0c'
    || fixedProfile.content_master?.accent !== '#00f59a'
    || fixedProfile.content_master?.paper !== '#f2f0e9'
    || fixedProfile.topic_panel?.note_background !== '#b8ff38'
    || fixedProfile.topic_panel?.relative_x !== 18 || fixedProfile.topic_panel?.relative_y !== 1107
    || fixedProfile.topic_panel?.width !== 956 || fixedProfile.topic_panel?.height !== 255
    || fixedProfile.topic_panel?.background !== '#f2f0e9'
    || fixedProfile.caption?.position !== 'bottom_center_inside_content_master'
    || fixedProfile.caption?.left !== 28 || fixedProfile.caption?.right !== 28
    || fixedProfile.caption?.bottom !== 16 || fixedProfile.caption?.height !== 96
    || fixedProfile.caption?.max_visible_lines !== 1
    || fixedProfile.caption?.font_size !== 46 || fixedProfile.caption?.font_weight !== 900
    || fixedProfile.caption?.fill !== '#ffffff'
    || fixedProfile.caption?.stroke !== '#0b0d0c'
    || fixedProfile.caption?.stroke_width !== 6
    || fixedProfile.caption?.text_shadow !== '0 4px 0 #0b0d0c'
    || fixedProfile.caption?.background !== 'none'
    || fixedProfile.caption?.time_base !== 'final_voice_track'
    || fixedProfile.caption?.overflow_policy !== 'next_caption_at_spoken_semantic_boundary'
    || fixedProfile.caption?.shrink_to_fit !== false
    || fixedProfile.title_note?.placement !== 'topic_panel_bottom_left'
    || fixedProfile.title_note?.static !== true
    || fixedProfile.title_note?.avoid_platform_top_and_right !== true
    || fixedProfile.title_note?.content_headline_may_repeat_title !== false
    || fixedProfile.evidence_display?.hud_media_camera_same_group !== true
    || fixedProfile.evidence_display?.endpoint_clamped_to_content_master !== true
    || fixedProfile.background_broll?.shotcraft_required !== false
    || fixedProfile.audio?.voice !== '刘飞 2.0' || fixedProfile.audio?.voice_speed !== 1.0
    || fixedProfile.audio?.technology_bgm_gain_db !== -20
    || fixedProfile.audio?.narration_sidechain !== 'disabled'
    || fixedProfile.audio?.music_may_change_video_duration !== false
    || fixedProfile.audio?.sfx_policy !== 'semantic_key_nodes_only'
    || fixedProfile.audio?.full_minute_min_sfx !== 6
    || fixedProfile.audio?.tail_sfx_count_le_30_seconds !== 2
    || fixedProfile.audio?.tail_sfx_count_gt_30_seconds !== 3
    || fixedProfile.audio?.opening_sfx_required_before_seconds !== 1
    || fixedProfile.audio?.short_prompt_preferred !== true
    || fixedProfile.audio?.short_prompt_max_duration_seconds !== 1.5
    || fixedProfile.audio?.long_sfx_requires_exception_reason !== true
    || fixedProfile.motion?.shell_locked !== true || fixedProfile.motion?.content_only !== true
    || fixedProfile.motion?.single_paused_seek_safe_timeline !== true
    || input.paid_generation_tasks !== 0 || input.minimax_execution !== 'disabled'
    || input.first_layer_fail_closed !== true
    || !/^[0-9a-f]{64}$/.test(input.memory_receipt_sha256 ?? '')
    || !/^[0-9a-f]{64}$/.test(input.design_foundation_sha256 ?? '')
    || !/^[0-9a-f]{64}$/.test(input.review_markdown_sha256 ?? '')) {
    fail('generation jobs drifted from the locked publisher shell, caption, palette, or zero-paid-generation contract', 'FIXED_PACKAGING_PROFILE_DRIFT');
  }
  if (!Array.isArray(input.jobs)) fail('generation jobs root must contain jobs[]', 'JOBS_REQUIRED');

  const compiledShots = [];
  const allBlockers = [];
  const previousStyleIds = [];
  for (let index = 0; index < input.jobs.length; index += 1) {
    const job = input.jobs[index];
    if (job.hyperframes_execution?.connection !== CONNECTION) fail(`${job.shot_id}: connection contract drifted`, 'CONNECTION_CONTRACT_MISMATCH');
    if (!job.shotcraft_required) {
      compiledShots.push({jobId: job.job_id, shotId: job.shot_id, status: 'NOT_REQUIRED', productionAllowed: true, blockers: []});
      continue;
    }
    if (job.shotcraft_motion_request?.status !== 'READY_FOR_RESOLVER') fail(`${job.shot_id}: request is not resolver-ready`, 'SHOTCRAFT_REQUEST_NOT_READY');
    const request = job.shotcraft_motion_request;
    const guidance = buildGuidance({job, request, jobsSha256, canonicalHash, canonicalizeValue});
    const selectionInput = buildSelectionInput({job});
    const durationFrames = durationFramesFor(job.time_range, args.fps);
    let allocation = null;
    let bindingBundle = null;
    let asset = null;
    let blockers = [];
    try {
      const consumerRejectedStyleIds = [];
      for (let attempt = 0; attempt < 64; attempt += 1) {
        allocation = await resolveAtomicMotionNeeds({
          skillRoot: root,
          shotId: job.shot_id,
          guidance,
          selectionInput,
          selectedStyleId: null,
          previousStyleIds: [...consumerRejectedStyleIds, ...previousStyleIds],
          approvedTextAvailable: false,
          choreographyShot: null,
          outputFormatProfileId: request.compatibility_profile,
          registeredFocusTrackReady: job.material_display_plan.source_geometry.status === 'VERIFIED'
        });
        if (!isSingleOpacityRevealRequest(request) || isConsumerSafeOpacityReveal(allocation)) break;
        const rejected = allocation.allocations?.map((item) => item.styleId).filter(Boolean) ?? [];
        if (!rejected.length || rejected.every((styleId) => consumerRejectedStyleIds.includes(styleId))) break;
        consumerRejectedStyleIds.push(...rejected.filter((styleId) => !consumerRejectedStyleIds.includes(styleId)));
      }
      if (isSingleOpacityRevealRequest(request) && !isConsumerSafeOpacityReveal(allocation)) {
        blockers.push('NO_CONSUMER_SAFE_OPACITY_REVEAL');
      }
      blockers.push(...allocation.blockers);
      if (blockers.length || !allocation.productionAllowed || allocation.allocations.length === 0) {
        if (allocation.allocations.length === 0) blockers.push('NO_PORTABLE_ATOM_ALLOCATED');
      } else {
        asset = firstAsset({job, contentMaster: input.content_master, canonicalHash});
        const node = buildNode({job, allocation, asset, contentMaster: input.content_master, durationFrames, canonicalHash});
        const nextJob = input.jobs[index + 1] ?? null;
        const nextNode = nextJob ? {shotId: nextJob.shot_id, startFrame: durationFrames, durationFrames: durationFramesFor(nextJob.time_range, args.fps)} : null;
        bindingBundle = await compilePortableAtomicBindings({
          skillRoot: root,
          runId: input.project_id,
          node,
          nextNode,
          asset,
          outputFormatProfile: {profileId: request.compatibility_profile}
        });
        blockers.push(...(bindingBundle?.blockers ?? []));
      }
    } catch (error) {
      blockers.push(error.code || 'SHOTCRAFT_BRIDGE_EXCEPTION', error.message, ...(error.blockers ?? []));
      if (error.bundle && !bindingBundle) bindingBundle = error.bundle;
    }
    blockers = [...new Set(blockers.filter(Boolean))].sort();
    const productionAllowed = blockers.length === 0 && allocation?.productionAllowed === true && bindingBundle?.status === 'READY';
    if (!productionAllowed) allBlockers.push(...blockers.map((item) => `${job.shot_id}:${item}`));
    compiledShots.push(canonicalizeValue({
      jobId: job.job_id,
      shotId: job.shot_id,
      timeRange: job.time_range,
      durationFrames,
      displayPlan: job.material_display_plan,
      semanticRequestRef: {id: guidance.kind, sha256: guidance.guidanceHash},
      selectionInput,
      asset,
      contentMasterBinding: {profileId: input.content_master.profile_id, coordinateSpace: 'CONTENT_MASTER_PIXELS', rect: {x: 0, y: 0, width: input.content_master.width, height: input.content_master.height}},
      allocation,
      hyperframesBindingBundle: bindingBundle,
      runtimeContract: {
        renderer: 'HyperFrames',
        adapter: 'ShotcraftPortableFrameSeekAdapter',
        mediaOwner: 'HyperFrames',
        timeline: 'single_paused_seek_safe',
        connection: CONNECTION,
        importedTemplateContent: false,
        currentRunBindingsOnly: true
      },
      status: productionAllowed ? 'READY' : 'BLOCKED',
      blockers,
      productionAllowed
    }));
    if (allocation?.allocations?.length) {
      for (const item of allocation.allocations) {
        const at = previousStyleIds.indexOf(item.styleId);
        if (at >= 0) previousStyleIds.splice(at, 1);
        previousStyleIds.unshift(item.styleId);
      }
      if (previousStyleIds.length > 3) previousStyleIds.length = 3;
    }
  }

  const uniqueBlockers = [...new Set(allBlockers)].sort();
  const base = canonicalizeValue({
    schemaVersion: '1.0.0',
    kind: 'direct-video-packaging-shotcraft-hyperframes-bundle',
    projectId: input.project_id,
    reviewSheetVersion: input.review_sheet_version,
    sourceJobsRef: {id: 'approved-generation-jobs', sha256: jobsSha256},
    standaloneLibraryRef: {id: libraryManifest.snapshotId, sha256: libraryManifest.snapshotHash},
    libraryRoot: root,
    contentMaster: input.content_master,
    fixedPackagingProfile: input.fixed_packaging_profile,
    fixedPackagingProfileSha256: input.fixed_packaging_profile_sha256,
    paidGenerationTasks: 0,
    minimaxExecution: 'disabled',
    fps: args.fps,
    connection: CONNECTION,
    shots: compiledShots,
    status: uniqueBlockers.length ? 'BLOCKED' : compiledShots.some((shot) => shot.status === 'READY') ? 'READY' : 'NONE',
    blockers: uniqueBlockers,
    productionAllowed: uniqueBlockers.length === 0
  });
  const payload = {...base, bundleHash: canonicalHash(base)};
  await atomicWrite(path.resolve(args.output), payload, args.force);
  process.stdout.write(`${JSON.stringify({ok: payload.productionAllowed, status: payload.status, shots: compiledShots.length, blocker_count: uniqueBlockers.length, blockers: uniqueBlockers, output: path.resolve(args.output)})}\n`);
  return payload.productionAllowed ? 0 : 1;
};

main().then((code) => { process.exitCode = code; }).catch((error) => {
  process.stderr.write(`ERROR [${error.code || 'UNEXPECTED'}]: ${error.message}\n`);
  process.exitCode = 1;
});
