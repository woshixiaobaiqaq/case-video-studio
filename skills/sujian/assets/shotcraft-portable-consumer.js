(function installShotcraftPortableConsumer(global) {
  'use strict';

  const ABI = 'shotcraft-hyperframes-consumer-plan-v1';
  const PROFILE_ID = 'window-956x998-locked-v1';
  const PROGRESS_CHANNELS = new Set(['mask.progress', 'path.progress', 'color.progress', 'text.progress', 'data.progress', 'scene.progress', 'ui.progress', 'media.progress']);
  const TEXT_MODES = Object.freeze({
    'cel-flash-stomp': 'STAGGER', 'document-typewriter-reveal': 'TYPEWRITER',
    'drift-assembly': 'STAGGER', 'error-retype': 'RETYPE',
    'font-weight-pump': 'PULSE', 'gradient-word-sweep': 'GRADIENT',
    'karaoke-fill-sync': 'GRADIENT', 'letter-drop-physics': 'DROP',
    'marker-underline-title': 'UNDERLINE', 'paper-title-card': 'UNDERLINE',
    'pill-slot-cycle': 'SLOT', 'scramble-decode': 'SCRAMBLE',
    'split-flap-title': 'SCRAMBLE', 'split-text-stagger': 'STAGGER',
    'terminal-typewriter': 'TYPEWRITER', 'text-column-converge': 'CONVERGE',
    'text-on-path': 'PATH', 'title-demote-to-label': 'DEMOTE',
    'tracking-expand': 'TRACKING', 'word-relay-filmstrip': 'RELAY'
  });

  const fail = (code, detail) => {
    const error = new Error(`${code}${detail ? `:${detail}` : ''}`);
    error.code = code;
    throw error;
  };
  const requireValue = (condition, code, detail) => { if (!condition) fail(code, detail); };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const numberAttribute = (element, name) => Number(element.getAttribute(name));
  const near = (left, right) => Math.abs(left - right) <= 0.5;
  const phaseWindow = (phase, durationFrames) => {
    const end = Math.max(1, durationFrames - 1);
    const windows = {BUILD: [0, Math.round(end * 0.22)], REVEAL: [0, Math.round(end * 0.38)], HOLD: [Math.round(end * 0.38), Math.round(end * 0.66)], SETTLE: [Math.round(end * 0.66), Math.round(end * 0.84)], EXIT: [Math.round(end * 0.84), end]};
    return windows[phase] || windows.REVEAL;
  };

  const verifyRect = (element, rootRect, expected, code) => {
    requireValue(element, `${code}_MISSING`);
    const rect = element.getBoundingClientRect();
    requireValue(near(rect.left - rootRect.left, expected.x) && near(rect.top - rootRect.top, expected.y)
      && near(rect.width, expected.width) && near(rect.height, expected.height), `${code}_GEOMETRY_DRIFT`, `${rect.left - rootRect.left},${rect.top - rootRect.top},${rect.width},${rect.height}`);
  };
  const verifyFixedPackaging = (root, plan) => {
    requireValue(root.getAttribute('data-composition-id') === plan.compositionId, 'SHOTCRAFT_COMPOSITION_ID_MISMATCH');
    requireValue(numberAttribute(root, 'data-width') === 1080 && numberAttribute(root, 'data-height') === 1920, 'SHOTCRAFT_CANVAS_DRIFT');
    requireValue(root.getAttribute('data-shotcraft-profile') === PROFILE_ID, 'SHOTCRAFT_PROFILE_MARKER_MISSING');
    const rootRect = root.getBoundingClientRect();
    requireValue(near(rootRect.width, 1080) && near(rootRect.height, 1920), 'SHOTCRAFT_CANVAS_LAYOUT_DRIFT');
    verifyRect(root.querySelector(`[data-shotcraft-window-shell="${PROFILE_ID}"]`), rootRect, {x: 43, y: 215, width: 992, height: 1380}, 'SHOTCRAFT_WINDOW');
    verifyRect(root.querySelector(`[data-shotcraft-content-master="${PROFILE_ID}"]`), rootRect, {x: 61, y: 324, width: 956, height: 998}, 'SHOTCRAFT_CONTENT_MASTER');
  };
  const findTarget = (root, target) => {
    const matches = Array.from(root.querySelectorAll('[data-shotcraft-layer]')).filter((element) => element.getAttribute('data-shotcraft-layer') === target.layerId);
    requireValue(matches.length === 1, 'SHOTCRAFT_TARGET_CARDINALITY', `${target.layerId}:${matches.length}`);
    const element = matches[0];
    if (target.assetId !== null) {
      requireValue(element.getAttribute('data-shotcraft-asset-id') === target.assetId, 'SHOTCRAFT_TARGET_ASSET_ID_MISMATCH', target.layerId);
      requireValue(element.getAttribute('data-shotcraft-asset-sha256') === target.assetSha256, 'SHOTCRAFT_TARGET_ASSET_HASH_MISMATCH', target.layerId);
    }
    return element;
  };
  const normalizeValue = (route, value) => {
    const min = route.program.valueDomain?.min ?? 0;
    const max = route.program.valueDomain?.max ?? 1;
    return max === min ? clamp(value, 0, 1) : clamp((value - min) / (max - min), 0, 1);
  };
  const requiredNumber = (element, name, route) => {
    const value = Number(element.getAttribute(name));
    requireValue(Number.isFinite(value), 'SHOTCRAFT_HOST_ATTRIBUTE_REQUIRED', `${route.atomId}:${name}`);
    return value;
  };
  const hexRgb = (value, route) => {
    const match = String(value || '').match(/^#([0-9a-f]{6})$/i);
    requireValue(match, 'SHOTCRAFT_COLOR_HEX_REQUIRED', route.atomId);
    const n = Number.parseInt(match[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mixColor = (from, to, progress) => `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * progress)).join(',')})`;

  const applyScalar = ({element, route, value}) => {
    const channel = route.targetChannel;
    const progress = normalizeValue(route, value);
    if (channel === 'opacity') return {property: 'opacity', value: clamp(value, 0, 1)};
    if (channel === 'filter.blur') return {cssVar: '--shotcraft-blur-px', value: `${value}px`, setup: () => { requireValue(element.getAttribute('data-shotcraft-filter-host') === 'blur', 'SHOTCRAFT_FILTER_HOST_REQUIRED', route.atomId); element.style.filter = 'blur(var(--shotcraft-blur-px))'; }};
    if (channel === 'transform.rotation') return {property: 'rotation', value};
    if (channel === 'transform.x') return {property: 'x', value};
    if (channel === 'transform.y') return {property: 'y', value};
    if (channel === 'transform.scale') return {property: 'scale', value};
    if (channel === 'transform.translate') {
      const component = route.translateComponent || element.getAttribute('data-shotcraft-translate-component');
      requireValue(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'rotationX', 'rotationY'].includes(component), 'SHOTCRAFT_TRANSLATE_COMPONENT_REQUIRED', route.atomId);
      return {property: component, value};
    }
    if (channel === 'mask.progress') return {cssVar: '--shotcraft-mask-inset', value: `${(1 - progress) * 50}%`, setup: () => { requireValue(element.getAttribute('data-shotcraft-mask-host') === 'inset-x', 'SHOTCRAFT_MASK_HOST_REQUIRED', route.atomId); element.style.clipPath = 'inset(0 var(--shotcraft-mask-inset) 0 var(--shotcraft-mask-inset))'; }};
    if (channel === 'path.progress') {
      requireValue(typeof element.getTotalLength === 'function', 'SHOTCRAFT_PATH_ELEMENT_REQUIRED', route.atomId);
      const length = element.getTotalLength();
      return {cssVar: '--shotcraft-path-offset', value: `${(1 - progress) * length}`, setup: () => { element.style.strokeDasharray = `${length}`; element.style.strokeDashoffset = 'var(--shotcraft-path-offset)'; }};
    }
    if (channel === 'numeric.value') return {text: String(Math.round(value))};
    if (channel === 'color.progress') {
      const property = element.getAttribute('data-shotcraft-color-property');
      requireValue(['color', 'backgroundColor', 'borderColor'].includes(property), 'SHOTCRAFT_COLOR_PROPERTY_REQUIRED', route.atomId);
      const from = hexRgb(element.getAttribute('data-shotcraft-color-from'), route);
      const to = hexRgb(element.getAttribute('data-shotcraft-color-to'), route);
      return {styleProperty: property, value: mixColor(from, to, progress)};
    }
    if (channel === 'text.progress') {
      const text = element.getAttribute('data-shotcraft-approved-text') ?? element.textContent;
      return {text: text.slice(0, Math.round(text.length * progress))};
    }
    if (['data.progress', 'scene.progress', 'ui.progress', 'media.progress'].includes(channel)) return {cssVar: `--shotcraft-${channel.replace('.', '-')}`, value: String(progress)};
    fail('SHOTCRAFT_TARGET_CHANNEL_UNSUPPORTED', channel);
  };

  const applyState = (element, state) => {
    if (state.setup) state.setup();
    if (state.cssVar) element.style.setProperty(state.cssVar, state.value);
    else if (state.styleProperty) element.style[state.styleProperty] = state.value;
    else if (state.text !== undefined) element.textContent = state.text;
  };
  const tweenStates = ({timeline, element, route, points, fps}) => {
    const first = applyScalar({element, route, value: points[0].value});
    if (first.property) timeline.set(element, {[first.property]: first.value}, points[0].frame / fps);
    else applyState(element, first);
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1]; const point = points[index];
      requireValue(point.frame >= previous.frame, 'SHOTCRAFT_MOTION_POINT_INVALID', route.atomId);
      const state = applyScalar({element, route, value: point.value});
      const duration = Math.max(0, point.frame - previous.frame) / fps;
      if (state.property) timeline.to(element, {[state.property]: state.value, duration, ease: point.ease || 'none'}, previous.frame / fps);
      else {
        const proxy = {value: previous.value};
        timeline.to(proxy, {value: point.value, duration, ease: point.ease || 'none', onUpdate: () => applyState(element, applyScalar({element, route, value: proxy.value}))}, previous.frame / fps);
      }
    }
  };
  const springProgress = (t, config) => {
    const omega0 = Math.sqrt(config.stiffness / config.mass);
    const zeta = config.damping / (2 * Math.sqrt(config.stiffness * config.mass));
    if (zeta < 1) { const omegaD = omega0 * Math.sqrt(1 - zeta * zeta); return 1 - Math.exp(-zeta * omega0 * t) * (Math.cos(omegaD * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(omegaD * t)); }
    return 1 - Math.exp(-omega0 * t);
  };
  const registerScalar = ({timeline, root, route, fps}) => {
    const element = findTarget(root, route.target);
    if (route.program.kind === 'POINTS') tweenStates({timeline, element, route, points: route.program.points, fps});
    else if (route.program.kind === 'SPRING') {
      const from = requiredNumber(element, 'data-shotcraft-value-from', route); const to = requiredNumber(element, 'data-shotcraft-value-to', route);
      const points = Array.from({length: 25}, (_, index) => { const ratio = index / 24; const p = springProgress((route.program.durationFrames / fps) * ratio, route.program.config); return {frame: route.program.startFrame + Math.round(route.program.durationFrames * ratio), value: from + (to - from) * p, ease: 'none'}; });
      tweenStates({timeline, element, route: {...route, program: {...route.program, valueDomain: {min: Math.min(from, to), max: Math.max(from, to)}}}, points, fps});
    } else fail('SHOTCRAFT_SCALAR_PROGRAM_REQUIRED', route.atomId);
    return element;
  };

  const splitApprovedText = (element, byWord) => {
    const text = element.getAttribute('data-shotcraft-approved-text') ?? element.textContent;
    requireValue(text.trim().length > 0, 'SHOTCRAFT_APPROVED_TEXT_REQUIRED');
    const units = byWord ? text.split(/(\s+)/) : Array.from(text);
    element.textContent = '';
    return units.map((unit) => { const span = document.createElement('span'); span.textContent = unit; span.style.display = 'inline-block'; element.appendChild(span); return span; });
  };
  const registerTextProgram = ({timeline, root, route, fps}) => {
    const element = findTarget(root, route.target); const program = route.program; const p = program.parameters; const mode = TEXT_MODES[program.programId];
    requireValue(mode, 'SHOTCRAFT_TEXT_PROGRAM_UNSUPPORTED', program.programId);
    const scale = Math.max(0.01, (phaseWindow(route.phase, Math.max(2, Math.round((p.readableHoldFrame || 90) * 1.1)))[1] || 1) / Math.max(1, p.readableHoldFrame || p.settleFrame || 90));
    const at = (frame) => Math.max(0, Number(frame || 0) * scale / fps);
    if (['TYPEWRITER', 'RETYPE', 'SCRAMBLE'].includes(mode)) {
      const approved = element.getAttribute('data-shotcraft-approved-text') ?? element.textContent; const proxy = {count: 0}; element.textContent = '';
      const total = approved.length; const duration = at(p.settleFrame || p.readableHoldFrame || total * 2);
      timeline.to(proxy, {count: total, duration, ease: 'none', onUpdate: () => { const count = Math.round(proxy.count); if (mode === 'SCRAMBLE' && count < total) element.textContent = `${approved.slice(0, count)}${'·'.repeat(Math.min(3, total - count))}`; else element.textContent = approved.slice(0, count); }}, at(p.entryStartFrame));
    } else {
      const units = splitApprovedText(element, ['GRADIENT', 'UNDERLINE', 'RELAY'].includes(mode));
      const stagger = Math.max(0, Number(p.staggerFrames || 0) * scale / fps);
      const start = at(p.entryStartFrame); const duration = Math.max(0.12, at((p.enterFrames || p.riseFrames || p.wordEntryFrames || 12)));
      const vars = mode === 'DROP' ? {y: 0, opacity: 1} : mode === 'PATH' ? {x: 0, y: 0, opacity: 1} : {y: 0, opacity: 1, scale: 1};
      units.forEach((unit, index) => {
        const from = mode === 'DROP' ? {y: -(p.dropDistancePx || 300), opacity: 0} : mode === 'PATH' ? {x: -(p.finalBaselineY || 300), y: p.finalBaselineY || 300, opacity: 0} : {y: mode === 'CONVERGE' ? (index % 2 ? 80 : -80) : 36, opacity: 0, scale: p.wordStartScale || 0.92};
        timeline.fromTo(unit, from, {...vars, duration, ease: 'power2.out'}, start + index * stagger);
      });
      if (mode === 'TRACKING') timeline.fromTo(element, {scaleX: p.startScaleX || 0.92, opacity: p.startOpacity || 0.6}, {scaleX: 1, opacity: 1, duration: at(p.expandFrames || 30), ease: 'power2.out'}, start);
      if (mode === 'PULSE') timeline.to(element, {scaleX: p.accentScaleX || 1.06, duration: at(p.decayFrames || 8), yoyo: true, repeat: Math.max(0, Number(p.beatCount || 1) - 1), ease: 'power2.inOut'}, at(p.firstBeatFrame || 20));
      if (mode === 'DEMOTE') timeline.to(element, {x: (p.finalX || 150) - (p.startX || 0), y: (p.finalY || 110) - (p.startY || 0), scale: p.finalScale || 0.3, duration: at(p.demoteFrames || 20), ease: 'power2.inOut'}, at(p.demoteStartFrame || 30));
      if (mode === 'GRADIENT') timeline.fromTo(element, {opacity: 0.55}, {opacity: 1, duration: at((p.fillEndFrame || p.lastWordEndFrame || 60) - (p.fillStartFrame || p.firstWordStartFrame || 0)), ease: 'none'}, at(p.fillStartFrame || p.firstWordStartFrame));
      if (mode === 'UNDERLINE') { const underline = document.createElement('span'); underline.setAttribute('data-shotcraft-generated', 'underline'); underline.style.cssText = 'display:block;width:100%;height:6px;background:currentColor;transform-origin:left center'; element.appendChild(underline); timeline.fromTo(underline, {scaleX: 0}, {scaleX: 1, duration: at((p.underlineEndFrame || 40) - (p.underlineStartFrame || 30)), ease: 'power2.out'}, at(p.underlineStartFrame || 30)); }
    }
    return element;
  };
  const registerLayerProgram = ({timeline, root, route, plan}) => {
    const element = findTarget(root, route.target); const p = route.program.parameters; const [phaseStart, phaseEnd] = phaseWindow(route.phase, plan.durationFrames); const fps = plan.fps;
    if (route.program.layerKind === 'SLOW_PUSH_IN') {
      timeline.fromTo(element, {scale: p.scaleFrom}, {scale: p.scaleTo, duration: Math.max(1, phaseEnd - phaseStart) / fps, ease: p.easing === 'IN_QUAD' ? 'power2.in' : 'none'}, phaseStart / fps);
      const vignette = root.querySelector(`[data-shotcraft-vignette-for="${route.target.layerId}"]`);
      if (vignette) timeline.fromTo(vignette, {opacity: p.vignetteOpacityFrom}, {opacity: p.vignetteOpacityTo, duration: Math.max(1, phaseEnd - phaseStart) / fps, ease: 'none'}, phaseStart / fps);
    } else if (route.program.layerKind === 'FLASH_CUT') {
      const peak = phaseStart + Math.round((p.peakProgress || 0.4) * p.durationFrames); const end = Math.min(phaseEnd, phaseStart + p.durationFrames);
      timeline.set(element, {opacity: p.opacityFrom}, phaseStart / fps).to(element, {opacity: p.opacityPeak, duration: Math.max(1, peak - phaseStart) / fps, ease: 'power2.out'}, phaseStart / fps).to(element, {opacity: p.opacityTo, duration: Math.max(1, end - peak) / fps, ease: 'power2.in'}, peak / fps);
    } else if (route.program.layerKind === 'STROBE_BLACK_FRAMES') {
      const sourceDuration = p.sourceDurationFrames || 120; const span = Math.max(1, phaseEnd - phaseStart);
      for (const sourceFrame of p.pulseFrames) { const start = phaseStart + Math.round((sourceFrame / sourceDuration) * span); timeline.set(element, {opacity: 1}, start / fps).set(element, {opacity: 0}, Math.min(phaseEnd, start + p.pulseDurationFrames) / fps); }
    } else fail('SHOTCRAFT_LAYER_PROGRAM_UNSUPPORTED', route.program.layerKind);
    return element;
  };

  const register = ({root, timeline, plan}) => {
    requireValue(root && typeof root.querySelectorAll === 'function', 'SHOTCRAFT_ROOT_REQUIRED');
    requireValue(timeline && typeof timeline.set === 'function' && typeof timeline.to === 'function', 'SHOTCRAFT_PAUSED_TIMELINE_REQUIRED');
    requireValue(plan?.abiVersion === ABI && plan?.status === 'READY', 'SHOTCRAFT_CONSUMER_PLAN_NOT_READY');
    requireValue(Number.isInteger(plan.fps) && plan.fps > 0, 'SHOTCRAFT_FPS_INVALID');
    verifyFixedPackaging(root, plan);
    const registered = [];
    for (const route of plan.routes || []) {
      if (route.program.kind === 'POINTS' || route.program.kind === 'SPRING') registerScalar({timeline, root, route, fps: plan.fps});
      else if (route.program.kind === 'TEXT_PROGRAM') registerTextProgram({timeline, root, route, fps: plan.fps});
      else if (route.program.kind === 'LAYER_PROGRAM') registerLayerProgram({timeline, root, route, plan});
      else fail('SHOTCRAFT_PROGRAM_KIND_UNSUPPORTED', route.program.kind);
      registered.push({atomId: route.atomId, layerId: route.target.layerId, executorKind: route.executorKind, driverKind: route.driverKind, targetChannel: route.targetChannel});
    }
    requireValue(registered.length > 0, 'SHOTCRAFT_NO_ROUTES_REGISTERED');
    const receipt = Object.freeze({kind: 'shotcraft-hyperframes-consumer-runtime-receipt', compositionId: plan.compositionId, planHash: plan.planHash, routesRegistered: registered.length, routes: registered, status: 'READY'});
    global.__shotcraftConsumerReceipts = global.__shotcraftConsumerReceipts || {}; global.__shotcraftConsumerReceipts[plan.compositionId] = receipt; return receipt;
  };
  global.ShotcraftPortableConsumer = Object.freeze({abiVersion: ABI, register, supportedTextPrograms: Object.freeze(Object.keys(TEXT_MODES)), supportedProgressChannels: Object.freeze(Array.from(PROGRESS_CHANNELS))});
})(window);
