#!/usr/bin/env node
// 萤火 安装自检：中性测试素材 → 全组件静帧 → 正反 seek 一致性 → Token 约束 → 报告 JSON。
//   node selfcheck.mjs --out <空目录>
// 只证明代码与环境可用；不代表任何案例的人工审片或用户接受。
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import {spawnSync} from 'node:child_process'; import {fileURLToPath} from 'node:url';
import {openRenderer} from './render.mjs';
const K = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') && acc.push([v.slice(2), arr[i + 1]]), acc), []));
if (!a.out) { console.error('需要 --out'); process.exit(1); }
const out = path.resolve(a.out); if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error('目录非空: ' + out); process.exit(1); }
const proj = path.join(out, 'project'), report = {skill: 'yinghuo', version: '1.0.0', style_version: '0.1.0', checks: []};
const add = (name, ok, detail) => report.checks.push({name, ok, ...(detail || {})});
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const maxDiff = (a, b) => { const r = spawnSync(process.env.YINGHUO_FFMPEG || 'ffmpeg', ['-v', 'error', '-i', a, '-i', b, '-filter_complex', '[0][1]blend=all_mode=difference,format=gray', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 26});
  let m = 0; for (const v of r.stdout) if (v > m) m = v; return m; };
const run = (cmd, args) => { const r = spawnSync(cmd, args, {encoding: 'utf8'}); if (r.status) throw Error(cmd + ' ' + r.stderr); return r.stdout; };

run('node', [path.join(K, 'scripts/new_project.mjs'), '--dir', proj, '--example', 'selftest']);
fs.mkdirSync(path.join(proj, 'assets/frames/v'), {recursive: true});
const ff = process.env.YINGHUO_FFMPEG || 'ffmpeg';
run(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=645x1398', '-frames:v', '1', path.join(proj, 'assets/panel.png')]);
run(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1440x1080', '-frames:v', '1', path.join(proj, 'assets/doc.png')]);
run(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1584:r=30', '-frames:v', '60', '-q:v', '4', path.join(proj, 'assets/frames/v/%05d.jpg')]);
add('neutral_assets_generated', true);

// Token 约束：运行时与组件不得出现 Token 之外的缓动或 CSS 过渡
const src = ['motion.js', 'components.js'].map(f => fs.readFileSync(path.join(K, 'assets/runtime', f), 'utf8')).join('\n');
const bad = [...src.matchAll(/cubic-bezier|transition\s*:|animation\s*:|\bease(In|Out|InOut)\b/g)].map(m => m[0]);
add('token_only_motion', bad.length === 0, {violations: bad});

const R = await openRenderer(proj);
try {
  const frames = [10, 45, 50, 60, 100, 120, 133, 140, 150, 170, 190, 197, 200, 207, 210, 230, 250, 274, 290], stills = path.join(out, 'stills'); fs.mkdirSync(stills);
  const p = await R.page(), hashes = {}, files = {};
  for (const f of frames) { const b = await R.shot(p, f); hashes[f] = sha(b); files[f] = path.join(stills, `f${String(f).padStart(5, '0')}.png`); fs.writeFileSync(files[f], b); }
  add('all_components_render', true, {frames});
  // 顺序渲染 vs 新页面倒序跳帧（含动作进行中的帧）。动画状态必须一致；浏览器合成层复用会带来 ≤2/255 的噪声，记录但不判失败。
  const q = await R.page(), notExact = [], fail = [], tmp = path.join(out, 'seek-reverse.png');
  for (const f of [...frames].reverse()) {
    const b = await R.shot(q, f); if (sha(b) === hashes[f]) continue;
    fs.writeFileSync(tmp, b); const d = maxDiff(files[f], tmp); notExact.push({frame: f, max_diff: d}); if (d > 2) fail.push(f);
  }
  fs.rmSync(tmp, {force: true});
  add('seek_determinism', fail.length === 0, {frames_compared: frames.length, tolerance: '最大像素差 ≤ 2/255', not_bit_exact: notExact, fail});
  const st = await q.evaluate(() => window.inspect()); add('fonts_loaded', st.fontsReady === true);
  add('runtime_errors', st.errors.length === 0, {errors: st.errors});
} catch (e) { add('render', false, {error: e.message}); } finally { await R.close(); }
for (const f of ['motion.js', 'components.js', 'style.css']) report[`runtime_sha256_${f}`] = sha(fs.readFileSync(path.join(K, 'assets/runtime', f)));
report.status = report.checks.every(c => c.ok) ? 'SELFCHECK_PASS' : 'SELFCHECK_FAIL';
report.scope = '代码与环境自检；不含人工审画、听音、案例素材或用户接受';
fs.writeFileSync(path.join(out, 'selfcheck.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({status: report.status, report: path.join(out, 'selfcheck.json')}));
process.exit(report.status === 'SELFCHECK_PASS' ? 0 : 1);
