// 深色玻璃动态底：Playwright 逐帧渲染 ground.html（Three.js 深色圆角方块阵 + 顶部聚光 + 雾 + 镜头游走）。
// 用法：node render_ground.mjs <theme，可空> <输出目录> [fps=30] [秒数=8] [只渲这些帧，逗号分隔]
// 帧数＝整片帧数+10，按成片帧号对齐；之后用 ffmpeg 把 f_0000.jpg… 合成 ground.mp4。
// ES module 不能走 file://，这里用 page.route 从本目录（three.js 从 ../runtime/vendor）供文件。
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..', '..');
function loadPlaywright() {
  const roots = [SKILL, process.env.YIYI_PACKAGING_PLAYWRIGHT_ROOT, path.resolve(SKILL, '..', '..'), path.join(os.homedir(), '.case-video-studio', 'runtime')].filter(Boolean);
  for (const r of roots) { try { return createRequire(path.join(r, 'package.json'))('playwright'); } catch {} }
  throw Error('找不到 Playwright：在插件根目录运行 npm install，或设置 YIYI_PACKAGING_PLAYWRIGHT_ROOT。');
}
const { chromium } = loadPlaywright();
const [,, theme, outDir, fpsArg, durArg, only] = process.argv;
if (!outDir) { console.error('用法：node render_ground.mjs <theme> <输出目录> [fps] [秒数] [帧列表]'); process.exit(2); }
const fps = +fpsArg || 30, dur = +durArg || 8;
fs.mkdirSync(outDir, { recursive: true });
const { browserPath } = await import('../../scripts/render.mjs');   // 和成片渲染用同一套浏览器查找（环境变量 / Playwright / 本机 Chrome）
const browser = await chromium.launch({ executablePath: process.env.CHROME || browserPath({ chromium }) });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.on('console', m => { if (m.type()==='error') console.log('ERR', m.text()) }); page.on('pageerror', e => console.log('PAGEERR', e.message));
const MIME = { '.html':'text/html', '.js':'text/javascript', '.jpg':'image/jpeg', '.png':'image/png' };
const VENDOR = path.join(SKILL, 'assets', 'runtime', 'vendor');
await page.route('http://glass.local/**', r => {
  const name = new URL(r.request().url()).pathname.replace(/^\/+/, '');
  const f = fs.existsSync(path.join(HERE, name)) ? path.join(HERE, name) : path.join(VENDOR, name);
  r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' });
});
await page.goto('http://glass.local/ground.html' + (theme ? `?theme=${encodeURIComponent(theme)}` : ''));

await page.waitForFunction(() => window.__ready === true, null, {timeout: 60000});
await page.waitForTimeout(400);
const frames = only ? only.split(',').map(Number) : [...Array(Math.round(fps * dur)).keys()];
for (const f of frames) {
  await page.evaluate(t => window.render(t), f / fps);
  await page.screenshot({ path: `${outDir}/f_${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
}
await browser.close();
