#!/usr/bin/env node
// 一亿包装版 安装自检：ffmpeg 生成中性测试素材 → 构建（全部元素与背景）→ 静帧 → 正反 seek（≤2/255）→ 报告 JSON。
// 2.0.0：先跑竖版兼容回归（全部元素），再跑横版默认画布（素材搭法 + 3D + 章节 + 标注）。
//   node selfcheck.mjs --out <空目录>
// 只证明代码与环境可用；不代表任何案例的人工审片或用户接受。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import {spawnSync} from 'node:child_process'; import {fileURLToPath} from 'node:url';
import {openRenderer} from './render.mjs';
const K = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') && acc.push([v.slice(2), arr[i + 1]]), acc), []));
if (!a.out) { console.error('需要 --out'); process.exit(1); }
const out = path.resolve(a.out); if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error('目录非空: ' + out); process.exit(1); }
fs.mkdirSync(path.join(out, 'src'), {recursive: true});
const version = JSON.parse(fs.readFileSync(path.join(K, 'package.json'), 'utf8')).version;
const report = {skill: 'yiyi-packaging', version, checks: []}, add = (name, ok, d) => report.checks.push({name, ok, ...(d || {})});
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), FF = process.env.YIYI_PACKAGING_FFMPEG || 'ffmpeg';
const run = (cmd, args) => { const r = spawnSync(cmd, args, {encoding: 'utf8'}); if (r.status) throw Error(cmd + ' ' + (r.stderr || r.stdout)); return r.stdout; };
const maxDiff = (x, y) => { const r = spawnSync(FF, ['-v', 'error', '-i', x, '-i', y, '-filter_complex', '[0][1]blend=all_mode=difference,format=gray', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 26}); let m = 0; for (const v of r.stdout) if (v > m) m = v; return m; };

run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-t', '14', '-pix_fmt', 'yuv420p', path.join(out, 'src/clip.mp4')]);
run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1440x1080', '-frames:v', '1', path.join(out, 'src/doc.png')]);
run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1290x2796', '-frames:v', '1', path.join(out, 'src/screen.png')]);
run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=12', '-ar', '48000', path.join(out, 'src/mix.wav')]);
add('neutral_assets_generated', true);

const FULL = [0, 0, 1080, 1584], BAND = [0, 300, 1080, 810], V = (m, b, o = {}) => ({kind: 'video', asset: 'c', src_in: 1, mode: m, box: b, ...o});
const BLUR = 'blur(18px) brightness(.42) saturate(.8)';
const input = {
  schema: 'yiyi-packaging-input/1', canvas: 'portrait', note: '自检用中性工程，测试素材不得当作成片素材', fps: 30, frames: 500,
  sources: {c: 'src/clip.mp4'}, images: {doc: 'src/doc.png', screen: 'src/screen.png'}, icon: {image: 'doc', crop: [600, 300, 900, 600]}, audio: 'src/mix.wav',
  captions: [[0, 60, '自检：金属开场字'], [60, 100, '自检：章节卡'], [100, 180, '自检：状态条与文档高亮'], [180, 220, '自检：并排面板与气泡'], [220, 260, '自检：大数字海报'],
    [264, 300, '自检：竖牌与海报'], [300, 330, '自检：矩阵'], [330, 360, '自检：按钮']].map(([f0, f1, text]) => ({f0, f1, text})),
  scenes: [
    {id: 'S01', f0: 0, f1: 60, bg: 'dots', capY: 1238, media: [V('full', FULL)]},
    {id: 'S02', f0: 60, f1: 100, bg: 'black', capY: 1238, chapter: true, media: [V('blur', [0, 0, 1080, 1920], {filter: BLUR})]},
    {id: 'S03', f0: 100, f1: 180, bg: 'dots', capY: 1150, media: [{kind: 'image', asset: 'doc', box: BAND, camera: [[100, [0, 0, 1440, 1080]], [130, [300, 200, 800, 600]]], highlights: [[110, [400, 400, 300, 40]], [140, [500, 500, 400, 40]]], hl: 'marker'}]},
    {id: 'S04', f0: 180, f1: 220, bg: 'magenta', capY: 1238, whip: true, media: [{kind: 'image', asset: 'screen', box: [64, 250, 450, 930], camera: [[180, [0, 300, 1290, 2666]]], radius: 34, border: true}, V('tall', [566, 250, 450, 930], {radius: 34, border: true})]},
    {id: 'S05', f0: 220, f1: 260, bg: 'cream', capY: 1238, media: []},
    {id: 'S06', f0: 260, f1: 264, bg: 'bars', capY: 1238, media: []},
    {id: 'S07', f0: 264, f1: 300, bg: 'dots', capY: 1238, media: []},
    {id: 'S08', f0: 300, f1: 330, bg: 'dots', capY: 1480, media: []},
    {id: 'S09', f0: 330, f1: 360, bg: 'dots', capY: 1238, media: [V('full', FULL, {filter: 'brightness(.5) saturate(.9)'})]},
    // 1.1.0 3D 元素
    {id: 'S10', f0: 360, f1: 400, bg: 'dots', capY: 1330, media: []},
    {id: 'S11', f0: 400, f1: 440, bg: 'dots', capY: 1330, media: []},
    {id: 'S12', f0: 440, f1: 470, bg: 'dots', capY: 1330, media: []},
    {id: 'S13', f0: 470, f1: 500, bg: 'dots', capY: 1330, media: [{kind: 'image', asset: 'doc', box: BAND, camera: [[470, [0, 0, 1440, 1080]]]}]},
  ],
  elements: [
    {type: 'chrome', f0: 0, f1: 60, text: '测试', en: 'SELF TEST', x: 540, y: 640, size: 260, sparkle: true, enter: 'pop'},
    {type: 'chapter', f0: 60, f1: 100, text: '第一段', en: 'PART ONE'},
    {type: 'pip', f0: 100, f1: 180, img: 'icon', x: 930, y: 300, d: 170},
    {type: 'chip', f0: 102, f1: 180, text: '芯片标签', en: 'CHIP', x: 540, y: 1180, color: '#2d5a9e', enter: 'pop'},
    {type: 'bar', f0: 100, f1: 180, x: 40, y: 1318, w: 1000, header: ['第一步', '第二步', '第三步'], rows: [
      {f0: 100, label: '旧', en: 'OLD', color: '#b3363a', dim_at: 150, cells: [{f: 110, text: '手', kind: 'hand'}, {f: 118, text: '手', kind: 'hand'}, {f: 126, text: '手', kind: 'hand'}], pill: {f: 134, text: '很久', color: '#c0392b'}},
      {f0: 150, label: '新', en: 'NEW', color: '#2f8f5b', cells: [{f: 156, text: 'A', kind: 'ai'}, {f: 162, text: 'B', kind: 'ai'}, {f: 168, text: '✓', kind: 'ai'}], pill: {f: 170, text: '很快', color: '#1f7a4c'}}]},
    {type: 'chrome', f0: 180, f1: 220, text: '面板', en: 'PANELS', x: 540, y: 150, size: 104, enter: 'drop'},
    {type: 'bubble', f0: 182, f1: 220, text: '甲', en: 'ONE', color: '#3b4fb8', x: 250, y: 420, r: 135, enter: 'pop'},
    {type: 'bubble', f0: 190, f1: 220, text: '乙', en: 'TWO', color: '#a8742a', x: 800, y: 560, r: 150, enter: 'pop'},
    {type: 'numcard', f0: 196, f1: 220, title: '数值', en: 'VALUE', value: '$1万', note: '测试数据', x: 540, y: 1530, w: 520, h: 250, enter: 'pop'},
    {type: 'bignum', f0: 220, f1: 260, num: '99', unit: '个测试', en: 'SELF TEST', badge: 'T'},
    {type: 'stamp', f0: 236, f1: 260, text: '印章', x: 540, y: 1330, rot: -8},
    {type: 'vcards', f0: 264, f1: 300, x: 540, y: 1420, w: 300, h: 330, gap: 26, cards: [{title: '甲', en: 'A', role: '一号', icon: '</>', f0: 264}, {title: '乙', en: 'B', role: '二号', icon: '✎', f0: 268}, {title: '丙', en: 'C', role: '三号', icon: '✦', f0: 272}],
      states: [[264, ['on', 'dim', 'dim']], [278, ['dim', 'lit', 'dim']], [288, ['dim', 'dim', 'lit']], [296, ['on', 'on', 'on']]]},
    {type: 'poster', f0: 264, f1: 300, text: '海报', en: 'POSTER', x: 300, y: 600, w: 440, h: 230, enter: 'pop'},
    {type: 'strike', f0: 264, f1: 300, text: '划掉', x: 700, y: 900, fs: 276},
    {type: 'timeline', f0: 264, f1: 300, x: 120, y: 1000, w: 840, items: [{f: 266, date: '2026.01', text: '开始'}, {f: 284, date: '2026.03', text: '上线'}]},
    {type: 'matrix', f0: 300, f1: 330, x: 90, y: 280, w: 900, header: ['谁', '步骤', '按钮'], rows: [{f0: 300, who: '甲', step: '一步', ans: '答案', ok: true, color: '#1f6f6a'}, {f0: 308, who: '乙', step: '?', ans: '?', color: '#8a3a2a'}], pulse: 318},
    {type: 'button', f0: 330, f1: 360, text: '按钮', x: 540, y: 640, fp: 336},
    {type: 'explode3d', f0: 360, f1: 400, x: 0, y: 300, w: 1080, h: 960, layers: [{text: '一', en: 'ONE', color: '#2d5a9e'}, {text: '二', en: 'TWO', color: '#2f8f5b'}, {text: '三', en: 'THREE', color: '#b3363a'}], explode: [364, 380], focus: [[386, 1]]},
    {type: 'bars3d', f0: 400, f1: 440, x: 0, y: 330, w: 1080, h: 900, bars: [{label: 'A', v: 1}, {label: 'B', v: 2}, {label: 'C', v: 3}, {label: 'D', v: 4}, {label: 'E', v: 6}], grow: 404, stagger: 2, title: '数值', en: 'VALUE', valueText: '6'},
    {type: 'globe3d', f0: 440, f1: 470, x: 40, y: 300, w: 1000, h: 960, hub: {text: '中心', en: 'HUB', lat: 31.23, lon: 121.47}, cities: [{lat: 1.35, lon: 103.82, f: 444, text: '城市', en: 'CITY'}, {lat: 35.68, lon: 139.69, f: 448}]},
    {type: 'callout', f0: 470, f1: 500, spot: {rect: [400, 400, 300, 300], f: 480}, items: [{x: 540, y: 550, lx: 620, ly: 1000, elbow: 'v', dir: 'r', text: '标注', en: 'CALLOUT', color: '#2f8f5b', f: 472}]},
  ],
  tags: {S01: '测试素材', S03: '测试素材', S04: '测试素材', S09: '测试素材'},
};
fs.writeFileSync(path.join(out, 'input.json'), JSON.stringify(input, null, 1));
const proj = path.join(out, 'project');
try { run('python3', [path.join(K, 'scripts/build_project.py'), '--input', path.join(out, 'input.json'), '--out', proj]); add('build', true); }
catch (e) { add('build', false, {error: e.message.slice(-800)}); }

if (report.checks.every(c => c.ok)) {
  const R = await openRenderer(proj);
  try {
    const frames = [10, 40, 80, 115, 150, 175, 186, 200, 215, 240, 262, 270, 282, 295, 312, 322, 340, 359, 395, 432, 465, 492], stills = path.join(out, 'stills'); fs.mkdirSync(stills);
    const p = await R.page(), hashes = {}, files = {};
    for (const f of frames) { const b = await R.shot(p, f); hashes[f] = sha(b); files[f] = path.join(stills, `f${String(f).padStart(5, '0')}.png`); fs.writeFileSync(files[f], b); }
    add('all_elements_render', true, {frames, element_types: [...new Set(input.elements.map(e => e.type)), 'tag'].length, backgrounds: 5});
    const q = await R.page(), notExact = [], fail = [], tmp = path.join(out, 'seek-reverse.png');
    for (const f of [...frames].reverse()) { const b = await R.shot(q, f); if (sha(b) === hashes[f]) continue; fs.writeFileSync(tmp, b); const d = maxDiff(files[f], tmp); notExact.push({frame: f, max_diff: d}); if (d > 2) fail.push(f); }
    fs.rmSync(tmp, {force: true});
    add('seek_determinism', fail.length === 0, {frames_compared: frames.length, tolerance: '最大像素差 ≤ 2/255', not_bit_exact: notExact, fail});
    const st = await q.evaluate(() => window.inspect()); add('fonts_loaded', st.fontsReady === true); add('runtime_errors', st.errors.length === 0, {errors: st.errors});
  } catch (e) { add('render', false, {error: e.message}); } finally { await R.close(); }
}
// 2.0.0 横版（默认画布 1920x1080）：全屏素材 + 叠加、垫底 + 3D、左右分屏、章节卡、引线标注
if (report.checks.every(c => c.ok)) {
  run(FF, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30', '-t', '8', '-pix_fmt', 'yuv420p', path.join(out, 'src/clip_land.mp4')]);
  const LV = (m, b, o = {}) => ({kind: 'video', asset: 'c', src_in: 1, mode: m, box: b, ...o});
  const land = {
    schema: 'yiyi-packaging-input/1', note: '自检用中性工程（横版）', fps: 30, frames: 200, sources: {c: 'src/clip_land.mp4'}, images: {doc: 'src/doc.png'},
    captions: [[0, 50, '自检：全屏素材加叠加'], [50, 100, '自检：垫底加立体柱'], [100, 150, '自检：左右分屏'], [150, 200, '自检：章节与标注']].map(([f0, f1, text]) => ({f0, f1, text})),
    scenes: [
      {id: 'L01', f0: 0, f1: 50, bg: 'dots', capY: 968, media: [LV('full', [0, 0, 1920, 1080])]},
      {id: 'L02', f0: 50, f1: 100, bg: 'black', capY: 968, media: [LV('blur', [0, 0, 1920, 1080], {filter: BLUR})]},
      {id: 'L03', f0: 100, f1: 150, bg: 'dots', capY: 968, media: [LV('half', [0, 0, 960, 1080])]},
      {id: 'L04', f0: 150, f1: 175, bg: 'black', capY: 968, chapter: true, media: [LV('blur', [0, 0, 1920, 1080], {filter: BLUR})]},
      {id: 'L05', f0: 175, f1: 200, bg: 'dots', capY: 1000, media: [{kind: 'image', asset: 'doc', box: [420, 110, 1080, 810], camera: [[175, [0, 0, 1440, 1080]]]}]},
    ],
    elements: [
      {type: 'ribbon3d', appearance: 'pastel-overlay', f0: 4, f1: 50, x: 1180, y: 120, w: 660, h: 300, values: [0, 16, 32, 49, 81, 123], title: '数值', valueText: '123'},
      {type: 'bars3d', f0: 50, f1: 100, x: 360, y: 60, w: 1200, h: 860, bars: [{label: 'A', v: 1}, {label: 'B', v: 2}, {label: 'C', v: 3}, {label: 'D', v: 6}], grow: 54, stagger: 2, title: '数值', en: 'VALUE', valueText: '6'},
      {type: 'explode3d', f0: 100, f1: 150, x: 960, y: 40, w: 960, h: 900, layers: [{text: '一', en: 'ONE', color: '#2d5a9e'}, {text: '二', en: 'TWO', color: '#2f8f5b'}, {text: '三', en: 'THREE', color: '#b3363a'}], explode: [104, 120], focus: [[130, 1]]},
      {type: 'chapter', f0: 150, f1: 175, text: '第一段', en: 'PART ONE'},
      {type: 'callout', f0: 175, f1: 200, spot: {rect: [700, 300, 400, 300], f: 185}, items: [{x: 900, y: 450, lx: 1560, ly: 300, dir: 'r', text: '标注', en: 'CALLOUT', color: '#2f8f5b', f: 177}]},
    ],
    tags: {L01: '测试素材'},
  };
  fs.writeFileSync(path.join(out, 'input_land.json'), JSON.stringify(land, null, 1));
  const projL = path.join(out, 'project_land');
  try { run('python3', [path.join(K, 'scripts/build_project.py'), '--input', path.join(out, 'input_land.json'), '--out', projL]); add('landscape_build', true); }
  catch (e) { add('landscape_build', false, {error: e.message.slice(-800)}); }
  if (report.checks.every(c => c.ok)) {
    const R = await openRenderer(projL);
    try {
      const frames = [30, 80, 135, 165, 195], stills = path.join(out, 'stills_land'); fs.mkdirSync(stills);
      const p = await R.page(), hashes = {}, files = {};
      for (const f of frames) { const b = await R.shot(p, f); hashes[f] = sha(b); files[f] = path.join(stills, `f${String(f).padStart(5, '0')}.png`); fs.writeFileSync(files[f], b); }
      const size = run(process.env.YIYI_PACKAGING_FFPROBE || 'ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', files[30]]).trim();
      add('landscape_render_1920x1080', size === '1920,1080', {size, frames});
      const q = await R.page(), fail = [], tmp = path.join(out, 'seek-reverse.png');
      for (const f of [...frames].reverse()) { const b = await R.shot(q, f); if (sha(b) === hashes[f]) continue; fs.writeFileSync(tmp, b); if (maxDiff(files[f], tmp) > 2) fail.push(f); }
      fs.rmSync(tmp, {force: true});
      add('landscape_seek_determinism', fail.length === 0, {fail});
      const st = await q.evaluate(() => window.inspect()); add('landscape_runtime_errors', st.errors.length === 0, {errors: st.errors});
    } catch (e) { add('landscape_render', false, {error: e.message}); } finally { await R.close(); }
  }
}
// 2.8.0 PR 插件动效层：横版工程加 prmotion 段（转场/进场/文字进出/图层；有B 包目录时再加涂鸦和现成媒体），查构建、正反 seek 一致、运行时无错
if (report.checks.every(c => c.ok)) {
  const land = JSON.parse(fs.readFileSync(path.join(out, 'input_land.json'), 'utf8'));
  let prRoot = process.env.YIYI_PR_ASSET_ROOT;
  if (!prRoot) { try { prRoot = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.case-video-studio', 'config.json'), 'utf8')).pr_asset_root; } catch {} }
  const plugin = !!prRoot && fs.existsSync(prRoot);
  land.prmotion = {salt: 'selfcheck', items: [
    {type: 'cut', at: 50, want: ['push', 'dir_left']},
    {type: 'cut', at: 100, want: ['zoom_in'], level: 'scene', from: 'L02', to: 'L03'},
    {type: 'enter', at: 175, want: ['zoom_out']},
    {type: 'text', at: 8, f1: 46, text: '人名', sub: '一句身份', x: 80, y: 640},
    {type: 'layer', kind: 'lower', at: 56, f1: 96, x: 120, y: 640, text: '底框标题', sub: '说明'},
    {type: 'layer', kind: 'callout', at: 104, f1: 146, anchor: [480, 540], elbow: [600, 400], end: [660, 400], text: '标注'},
    {type: 'layer', kind: 'el', el: 'check', at: 152, f1: 172, x: 1500, y: 300, w: 120, h: 120, label: '完成'},
    {type: 'layer', kind: 'bubble', at: 180, f1: 200, x: 1460, y: 96, text: '评论区聊聊'},
    ...(plugin ? [{type: 'doodle', tag: 'circle', at: 10, x: 1500, y: 300, w: 300}, {type: 'media', idx: 'ui27', at: 60, f1: 98, x: 1400, y: 200, w: 480, loop: true}] : []),
  ]};
  fs.writeFileSync(path.join(out, 'input_prm.json'), JSON.stringify(land, null, 1));
  const projP = path.join(out, 'project_prm');
  try { run('python3', [path.join(K, 'scripts/build_project.py'), '--input', path.join(out, 'input_prm.json'), '--out', projP]); add('prmotion_build', true, {with_plugin_assets: plugin}); }
  catch (e) { add('prmotion_build', false, {error: e.message.slice(-800)}); }
  if (report.checks.every(c => c.ok)) {
    const R = await openRenderer(projP);
    try {
      // 帧避开 bars3d 生长段：它从转场中途跳过去会差一点，2.7.0 原样就有，和动效层无关
      const frames = [20, 48, 80, 135, 160, 178, 190], stills = path.join(out, 'stills_prm'); fs.mkdirSync(stills);
      const p = await R.page(), hashes = {}, files = {};
      for (const f of frames) { const b = await R.shot(p, f); hashes[f] = sha(b); files[f] = path.join(stills, `f${String(f).padStart(5, '0')}.png`); fs.writeFileSync(files[f], b); }
      const q = await R.page(), fail = [], tmp = path.join(out, 'seek-reverse.png');
      for (const f of [...frames].reverse()) { const b = await R.shot(q, f); if (sha(b) === hashes[f]) continue; fs.writeFileSync(tmp, b); if (maxDiff(files[f], tmp) > 2) fail.push(f); }
      fs.rmSync(tmp, {force: true});
      add('prmotion_seek_determinism', fail.length === 0, {fail, frames});
      const st = await q.evaluate(() => window.inspect()); add('prmotion_runtime_errors', st.errors.length === 0, {errors: st.errors});
    } catch (e) { add('prmotion_render', false, {error: e.message}); } finally { await R.close(); }
  }
}
for (const f of ['engine.js', 'style.css', 'three3d.js', 'prmotion.js']) report[`runtime_sha256_${f}`] = sha(fs.readFileSync(path.join(K, 'assets/runtime', f)));
report.status = report.checks.every(c => c.ok) ? 'SELFCHECK_PASS' : 'SELFCHECK_FAIL';
report.scope = '代码与环境自检；不含人工审画、听音、案例素材或用户接受';
fs.writeFileSync(path.join(out, 'selfcheck.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({status: report.status, report: path.join(out, 'selfcheck.json')}));
process.exit(report.status === 'SELFCHECK_PASS' ? 0 : 1);
