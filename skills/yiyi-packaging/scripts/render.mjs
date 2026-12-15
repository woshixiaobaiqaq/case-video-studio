#!/usr/bin/env node
// 一亿包装版 渲染器：逐帧截图（无界面 Chromium）→ x264；可选合入配音区间。
//   静帧：node render.mjs --project <工程> --output <目录> --frames 500,640,900
//   区间：node render.mjs --project <工程> --output <x.mp4> --from 496 --to 1010 [--audio mix.wav] [--workers 4]
// 不下载浏览器：Playwright 依次从本包 node_modules、YIYI_PACKAGING_PLAYWRIGHT_ROOT、插件根目录 node_modules、~/.case-video-studio/node_modules 查找。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import {spawn} from 'node:child_process'; import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadPlaywright() {
  const roots = [skillRoot, process.env.YIYI_PACKAGING_PLAYWRIGHT_ROOT, path.resolve(skillRoot, '..', '..'), path.join(os.homedir(), '.case-video-studio', 'runtime')].filter(Boolean);
  for (const r of roots) { try { return createRequire(path.join(r, 'package.json'))('playwright'); } catch {} }
  throw Error('找不到 Playwright：在本包运行 npm install，或设置 YIYI_PACKAGING_PLAYWRIGHT_ROOT。本工具不自动下载浏览器。');
}
export function browserPath(pw) {
  if (process.env.YIYI_PACKAGING_BROWSER) return process.env.YIYI_PACKAGING_BROWSER;
  const c = [pw.chromium.executablePath(), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(cache)) for (const d of fs.readdirSync(cache).filter(n => /^chromium(_headless_shell)?-/.test(n)).sort().reverse())
    for (const rel of ['chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-headless-shell-mac-x64/chrome-headless-shell', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']) c.push(path.join(cache, d, rel));
  const found = c.find(p => p && fs.existsSync(p)); if (!found) throw Error('没有可用的 Chromium；设置 YIYI_PACKAGING_BROWSER。'); return found;
}
const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.otf': 'font/otf', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'};
export async function serve(root) {
  const base = fs.realpathSync(root);
  const server = http.createServer((q, s) => {
    try {
      const raw = decodeURIComponent((q.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
      if (raw.includes('\0') || raw.split(/[\\/]/).includes('..')) throw Error('traversal');
      const file = fs.realpathSync(path.join(base, raw)); if (!file.startsWith(base + path.sep)) throw Error('outside');
      s.writeHead(200, {'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store'}); fs.createReadStream(file).pipe(s);
    } catch (e) { s.writeHead(e.code === 'ENOENT' ? 404 : 403); s.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return {url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r))};
}
export async function openRenderer(project) {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({executablePath: browserPath(pw), headless: true, args: ['--disable-gpu', '--force-color-profile=srgb', '--disable-partial-raster', '--disable-background-timer-throttling', '--disable-renderer-backgrounding']});
  const server = await serve(project);
  // 2.0.0：画布取 plan.json 的 canvas；没有该字段的旧工程按竖版 1080x1920
  let canvas = [1080, 1920]; try { const c = JSON.parse(fs.readFileSync(path.join(project, 'plan.json'), 'utf8')).canvas; if (Array.isArray(c) && c.length === 2) canvas = c; } catch {}
  async function page() {
    const p = await browser.newPage({viewport: {width: canvas[0], height: canvas[1]}}); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(server.url + '/index.html', {waitUntil: 'load'});
    if (errs.length) throw Error('页面错误: ' + errs.join(';'));
    if (!(await p.evaluate(() => typeof window.seekFrame === 'function'))) throw Error('plan.js 没有调用 M.start()');
    await p.evaluate(() => window.ready); p._errs = errs; return p;
  }
  async function shot(p, f) {
    const st = await p.evaluate(f => window.seekFrame(f), f);
    if (st.frame !== f || !st.fontsReady || st.errors.length || p._errs.length) throw Error(`帧 ${f} 未就绪: ${JSON.stringify(st)} ${p._errs.join(';')}`);
    return p.screenshot({type: 'png'});
  }
  return {page, shot, close: async () => { await browser.close(); await server.close(); }};
}
function ff(args) { return new Promise((r, j) => { const c = spawn(process.env.YIYI_PACKAGING_FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], {stdio: ['ignore', 'ignore', 'pipe']}); let e = ''; c.stderr.on('data', d => e += d); c.on('close', k => k ? j(Error(e)) : r()); }); }

async function main() {
  const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') && acc.push([v.slice(2), arr[i + 1]]), acc), []));
  if (!a.project || !a.output) throw Error('需要 --project 与 --output');
  const project = path.resolve(a.project), out = path.resolve(a.output), R = await openRenderer(project);
  try {
    if (a.frames) {
      fs.mkdirSync(out, {recursive: true}); const p = await R.page();
      for (const f of a.frames.split(',').map(Number)) fs.writeFileSync(path.join(out, `f${String(f).padStart(5, '0')}.png`), await R.shot(p, f));
      console.log(JSON.stringify({status: 'STILLS_OK', count: a.frames.split(',').length, output: out}));
      return;
    }
    if (fs.existsSync(out)) throw Error('输出已存在，不覆盖: ' + out);
    const from = Number(a.from), to = Number(a.to), N = to - from + 1, workers = Number(a.workers || 4);
    const work = fs.mkdtempSync(path.join(path.dirname(out), '.yiyi-packaging-'));
    const tasks = Array.from({length: workers}, (_, i) => ({i, a: from + Math.floor(i * N / workers), b: from + Math.floor((i + 1) * N / workers), file: path.join(work, `seg${i}.mp4`)}));
    await Promise.all(tasks.map(async t => {
      const p = await R.page();
      const enc = spawn(process.env.YIYI_PACKAGING_FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', '30', '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p', '-frames:v', String(t.b - t.a), t.file], {stdio: ['pipe', 'ignore', 'pipe']});
      let err = ''; enc.stderr.on('data', d => err += d); const done = new Promise((r, j) => enc.on('close', c => c ? j(Error(err)) : r()));
      for (let f = t.a; f < t.b; f++) { const png = await R.shot(p, f); await new Promise((r, j) => enc.stdin.write(png, e => e ? j(e) : r())); }
      enc.stdin.end(); await done; await p.close();
    }));
    const list = path.join(work, 'list.txt'); fs.writeFileSync(list, tasks.map(t => `file '${t.file}'`).join('\n'));
    const video = a.audio ? path.join(work, 'video.mp4') : out;
    await ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
    if (a.audio) await ff(['-i', video, '-ss', String(from / 30), '-t', String(N / 30), '-i', path.resolve(a.audio), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out]);
    fs.rmSync(work, {recursive: true, force: true});
    console.log(JSON.stringify({status: 'RENDER_OK', frames: N, output: out}));
  } finally { await R.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
