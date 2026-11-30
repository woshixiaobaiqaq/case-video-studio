#!/usr/bin/env node
// 生成中性测试素材（ffmpeg testsrc2），只用于跑通示例工程，不是案例素材、不得进成片。
//   node make_test_assets.mjs --project <工程目录>
// 生成：assets/panel.png(645×1398)  assets/doc.png(1440×1080)  assets/icon.png(120×120)  assets/frames/v/00001–00060.jpg(1080×1584)
import fs from 'node:fs'; import path from 'node:path'; import {spawnSync} from 'node:child_process';
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') && acc.push([v.slice(2), arr[i + 1]]), acc), []));
if (!a.project) { console.error('需要 --project'); process.exit(1); }
const A = path.join(path.resolve(a.project), 'assets'), ff = process.env.YINGHUO_FFMPEG || 'ffmpeg';
fs.mkdirSync(path.join(A, 'frames/v'), {recursive: true});
const run = args => { const r = spawnSync(ff, ['-v', 'error', '-y', ...args], {encoding: 'utf8'}); if (r.status) throw Error('ffmpeg ' + r.stderr); };
run(['-f', 'lavfi', '-i', 'testsrc2=s=645x1398', '-frames:v', '1', path.join(A, 'panel.png')]);
run(['-f', 'lavfi', '-i', 'testsrc2=s=1440x1080', '-frames:v', '1', path.join(A, 'doc.png')]);
run(['-f', 'lavfi', '-i', 'testsrc2=s=120x120', '-frames:v', '1', path.join(A, 'icon.png')]);
run(['-f', 'lavfi', '-i', 'testsrc2=s=1080x1584:r=30', '-frames:v', '60', '-q:v', '4', path.join(A, 'frames/v/%05d.jpg')]);
console.log(JSON.stringify({status: 'TEST_ASSETS_OK', dir: A}));
