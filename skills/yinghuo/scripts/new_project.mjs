#!/usr/bin/env node
// 新建萤火工程：复制运行时、字体、模板和 plan.js 骨架。素材由本案自己放进 <工程>/assets/。
//   node new_project.mjs --dir <本案剪辑工程/focus_relay_vNN> [--example selftest|demo-segment]
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const K = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') && acc.push([v.slice(2), arr[i + 1]]), acc), []));
if (!a.dir) { console.error('需要 --dir'); process.exit(1); }
const dir = path.resolve(a.dir);
if (fs.existsSync(dir) && fs.readdirSync(dir).length) { console.error('目录非空，不覆盖: ' + dir); process.exit(1); }
for (const d of ['runtime', 'fonts', 'assets']) fs.mkdirSync(path.join(dir, d), {recursive: true});
for (const f of ['motion.js', 'components.js', 'style.css']) fs.copyFileSync(path.join(K, 'assets/runtime', f), path.join(dir, 'runtime', f));
fs.cpSync(path.join(K, 'assets/fonts'), path.join(dir, 'fonts'), {recursive: true}); // 字体连同 LICENSES/ 一起复制
fs.copyFileSync(path.join(K, 'assets/template/index.html'), path.join(dir, 'index.html'));
const plan = a.example ? fs.readFileSync(path.join(K, 'examples', a.example, 'plan.js'), 'utf8') : `'use strict';
// 本案镜头编排。只用 M（运行时）与 C（组件库）；时长/缓动/颜色只取 Token。
(() => {
  const { COLOR, text, scene } = M, Y = COLOR.accent;
  // scene({ id, f0, f1, capY: 1238, shadeTop?, media: [{ kind: 'video'|'image', ... , enter: { type: 'rise'|'settle', at } }] });
  // M.setCaptions([{ f0, f1, text }]);
  // C.tag / C.scanTable / C.selector / C.ruler / C.chapter / C.docMarks / C.picker / C.lockup
  M.start(0);
})();
`;
fs.writeFileSync(path.join(dir, 'plan.js'), plan);
fs.writeFileSync(path.join(dir, 'runtime', 'VERSION'), 'yinghuo style 0.1.0 (share 1.0.0)\n');
console.log(JSON.stringify({status: 'PROJECT_CREATED', dir, example: a.example || null}));
