// 一亿·玻璃大厅 拍渲染器：逐帧截图（2x 超采样）→ 干净版 mp4 + 审片版 mp4（字幕+口播）+ 总览图 + 安全区报告。
// 在本案工程目录（放拍页面的目录，下面称 <工程>）里跑；正式渲染经主流程闸门：
//   python3 ${CLAUDE_PLUGIN_ROOT}/skills/case-explainer/scripts/case_state.py gate --case <本案> --need DESIGN_APPROVED -- \
//     node ${CLAUDE_PLUGIN_ROOT}/skills/yiyi-packaging/glass-hall/engine/render.mjs --root <工程> --page B2/beat.html --from 859 --to 1364 --out <输出前缀> \
//       [--captions <input.json>] [--audio <mix.wav>] [--workers 1] [--frames 900,1000]
// --root 默认当前目录；页面里的 /engine/、/lib/ 本案没有时从本 Skill 供给。--sheet a,b,... 指定总览的 16 个关键帧（默认均匀取）。
// --from 含、--to 不含（全片帧号）。--frames 只渲测试帧到 <out>_test/ 不出视频。不起 http 服务：page.route 供文件。
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import os from 'os'; import { fileURLToPath } from 'url'; import { spawnSync } from 'child_process';
const ENG = path.dirname(fileURLToPath(import.meta.url)); const KIT = path.dirname(ENG); const SKILL = path.dirname(KIT);
function loadPlaywright() {
  const roots = [SKILL, process.env.YIYI_PACKAGING_PLAYWRIGHT_ROOT, path.resolve(SKILL, '..', '..'), path.join(os.homedir(), '.case-video-studio', 'runtime')].filter(Boolean);
  for (const r of roots) { try { return createRequire(path.join(r, 'package.json'))('playwright'); } catch {} }
  throw Error('找不到 Playwright：在插件根目录运行 npm install，或设置 YIYI_PACKAGING_PLAYWRIGHT_ROOT。');
}
const { chromium } = loadPlaywright();
const { browserPath } = await import(path.join(SKILL, 'scripts', 'render.mjs'));
const A = {}; process.argv.slice(2).forEach((v, i, a) => { if (v.startsWith('--')) A[v.slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[i + 1] : '1'; });
const ROOT = path.resolve(A.root || process.cwd());
const PAGE = A.page, F0 = +A.from, F1 = +A.to, OUT = A.out && path.resolve(A.out), WORKERS = Math.min(+(A.workers || 1), +(process.env.GLASSHALL_MAX_WORKERS || 1)), PR = +(A.pr || 2);
const CAPS = A.captions ? path.resolve(A.captions) : null, AUDIO = A.audio ? path.resolve(A.audio) : null;
if (!PAGE || !(F1 > F0) || !OUT) { console.log('usage: --root <工程> --page <相对工程的拍页面> --from F --to F --out <输出前缀> [--captions input.json] [--audio mix.wav] [--workers N] [--frames a,b] [--query "&x=1"]'); process.exit(2); }
const TMP = A.tmp || path.join(os.tmpdir(), 'glasshall', path.basename(OUT) + (A.frames ? '_testtmp' : '')); const FR = path.join(TMP, 'frames');
const testFrames = A.frames ? A.frames.split(',').map(Number) : null;
const outFrames = testFrames ? OUT + '_test' : FR; fs.mkdirSync(outFrames, { recursive: true });
// 断点续渲：源码签名不变时跳过已渲好的帧；源码改了自动清空旧帧。--fresh 强制重来。
const sigOf = () => { const L = []; const walk = d => { if (!fs.existsSync(d)) return; for (const n of fs.readdirSync(d)) { const f = path.join(d, n); const st = fs.statSync(f); if (st.isDirectory()) { if (!/^(assets|lib|three170)$/.test(n)) walk(f); } else if (/\.(html|js|mjs|json|css)$/.test(n) && n !== 'handoff.json') L.push(f + ':' + st.size + ':' + st.mtimeMs); } }; walk(path.join(ROOT, path.dirname(PAGE))); walk(ENG); walk(path.join(ROOT, 'props_shared')); return L.sort().join('|') + '|' + (A.query || '') + '|' + PR; };
const SIG = sigOf(); const sigFile = path.join(outFrames, '.sig');
if (!testFrames) { if (A.fresh || !fs.existsSync(sigFile) || fs.readFileSync(sigFile, 'utf8') !== SIG) { for (const n of fs.readdirSync(outFrames)) if (n.endsWith('.png')) fs.rmSync(path.join(outFrames, n)); } fs.writeFileSync(sigFile, SIG); }
const CHROME = process.env.CHROME || browserPath({ chromium });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
// 全局渲染队列：整机同时最多 MAXR 个渲染（GLASSHALL_MAX_RENDERS，默认 1），其余排队；<tmp>/glasshall_slots/PAUSE 存在时全部暂停（要腾内存时用）。
const MAXR = +(process.env.GLASSHALL_MAX_RENDERS || 1); const SLOTS = path.join(os.tmpdir(), 'glasshall_slots'); fs.mkdirSync(SLOTS, { recursive: true });
let mySlot = null;
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
while (!mySlot) {
  if (fs.existsSync(path.join(SLOTS, 'PAUSE'))) { console.log('PAUSED 渲染暂停中（删掉 PAUSE 文件继续）…'); await new Promise(r => setTimeout(r, 10000)); continue; }
  for (let i = 0; i < MAXR && !mySlot; i++) {
    const d = path.join(SLOTS, 'slot' + i);
    try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); mySlot = d; }
    catch { try { const pid = +fs.readFileSync(path.join(d, 'pid'), 'utf8'); if (pid && !alive(pid)) fs.rmSync(d, { recursive: true, force: true }); } catch { } }
  }
  if (!mySlot) { console.log('QUEUE 等待渲染位…'); await new Promise(r => setTimeout(r, 5000)); }
}
const release = () => { try { fs.rmSync(mySlot, { recursive: true, force: true }); } catch { } };
process.on('exit', release); process.on('SIGINT', () => process.exit(130)); process.on('SIGTERM', () => process.exit(143));
const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
async function openPage(dsf) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dsf });
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)) });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.route('http://hall.local/**', r => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname);
    let f = path.join(ROOT, p);
    if ((!f.startsWith(ROOT) || !fs.existsSync(f)) && /^\/(engine|lib)\//.test(p)) f = path.join(KIT, p);   // 本案没有就用本 Skill 自带的引擎和 three r170
    if (!(f.startsWith(ROOT) || f.startsWith(KIT)) || !fs.existsSync(f)) { console.log('404', p); return r.fulfill({ status: 404, body: '' }); }
    r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
  });
  return page;
}
// ---------- frames ----------
const all = testFrames || [...Array(F1 - F0).keys()].map(i => F0 + i);
const nW = Math.max(1, Math.min(WORKERS, all.length)); const chunk = Math.ceil(all.length / nW);
const safe = [], margins = []; const t0 = Date.now(); let done = 0;
await Promise.all([...Array(nW).keys()].map(async w => {
  const list = all.slice(w * chunk, (w + 1) * chunk); if (!list.length) return;
  const page = await openPage(PR);
  await page.goto(`http://hall.local/${PAGE}?pr=${PR}${A.query || ''}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
  page.setDefaultTimeout(180000);
  for (const f of list) {
    if (!testFrames && fs.existsSync(`${outFrames}/f_${String(f).padStart(4, '0')}.png`)) { done++; continue; }
    const [bad, mg] = await page.evaluate(async f => { await window.render(f); return [window.__safe || [], window.__margin || []]; }, f);
    if (bad.length) safe.push([f, bad]); if (mg.length) margins.push([f, mg]);
    { const fp = `${outFrames}/f_${String(f).padStart(4, '0')}.png`; await page.screenshot({ path: fp + '.part.png', type: 'png', timeout: 180000 }); fs.renameSync(fp + '.part.png', fp); }
    if (++done % 50 === 0) console.log('frames', done, '/', all.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  await page.close();
}));
console.log('frames done', all.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
if (margins.length) console.log('MARGIN (<60px left/right) in', margins.length, 'frames, first:', JSON.stringify(margins.slice(0, 5)));
if (safe.length) console.log('SAFE-AREA (y>=880) violations in', safe.length, 'frames, first:', JSON.stringify(safe.slice(0, 5)));
// ---------- captions as transparent PNGs ----------
const caps = CAPS ? (JSON.parse(fs.readFileSync(CAPS, 'utf8')).captions || []).filter(c => c.f1 > F0 && c.f0 < F1) : [];
const capDir = path.join(TMP, 'caps'); fs.mkdirSync(capDir, { recursive: true });
const cp = await openPage(1);
for (let i = 0; i < caps.length; i++) {
  const t = caps[i].text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  await cp.setContent(`<html><body style="margin:0;width:1920px;height:1080px;background:transparent"><div style="position:absolute;left:0;right:0;top:922px;text-align:center;font:700 46px 'PingFang SC';letter-spacing:1px;line-height:60px;color:#fff;-webkit-font-smoothing:antialiased;text-shadow:0 2px 6px rgba(0,0,0,.8),0 2px 18px rgba(0,0,0,.6)">${t}</div></body></html>`);
  await cp.evaluate(() => document.fonts.ready);
  await cp.screenshot({ path: path.join(capDir, `c${i}.png`), omitBackground: true });
}
await browser.close();
const ff = (args) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status) { console.log('ffmpeg failed'); process.exit(1); } };
if (testFrames) {
  // test mode: write captioned stills next to the frames
  for (const f of testFrames) { const c = caps.findIndex(c => f >= c.f0 && f < c.f1); const src = `${outFrames}/f_${String(f).padStart(4, '0')}.png`;
    ff(c < 0 ? ['-i', src, '-vf', 'scale=1920:1080:flags=lanczos', `${outFrames}/s_${f}.jpg`] : ['-i', src, '-i', path.join(capDir, `c${c}.png`), '-filter_complex', '[0:v]scale=1920:1080:flags=lanczos[a];[a][1:v]overlay', `${outFrames}/s_${f}.jpg`]); }
  if (margins.length) console.log('MARGINS', JSON.stringify(margins.sort((a, b) => a[0] - b[0])));
  console.log('test stills in', outFrames); process.exit(0);
}
// ---------- encode ----------
const N = F1 - F0; fs.mkdirSync(path.dirname(OUT), { recursive: true });
const inFrames = ['-framerate', '30', '-start_number', String(F0), '-i', `${FR}/f_%04d.png`];
ff([...inFrames, '-vf', 'scale=1920:1080:flags=lanczos', '-frames:v', String(N), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', '30', OUT + '.mp4']);
const capIn = caps.flatMap((c, i) => ['-i', path.join(capDir, `c${i}.png`)]);
{ // 审片版：有 --audio 才带口播；没有音频时字幕输入从 1 号开始
  const aIn = AUDIO ? ['-ss', (F0 / 30).toFixed(6), '-t', (N / 30).toFixed(6), '-i', AUDIO] : [];
  const off = AUDIO ? 2 : 1; let fc2 = '[0:v]scale=1920:1080:flags=lanczos[v0]';
  caps.forEach((c, i) => { const a = Math.max(c.f0, F0) - F0, b = Math.min(c.f1, F1) - F0 - 1; fc2 += `;[v${i}][${i + off}:v]overlay=enable='between(n,${a},${b})'[v${i + 1}]`; });
  ff([...inFrames, ...aIn, ...capIn, '-filter_complex', fc2, '-map', `[v${caps.length}]`, ...(AUDIO ? ['-map', '1:a'] : []), '-frames:v', String(N),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', '30', ...(AUDIO ? ['-c:a', 'aac', '-b:a', '192k'] : []), OUT + '_审片.mp4']);
}
// ---------- overview sheet (16 frames, frame numbers, red line at y=880) ----------
const py = `
import sys,json
from PIL import Image,ImageDraw,ImageFont
FR,F0,F1,out,caps,capdir=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4],json.loads(sys.argv[5]),sys.argv[6]
import os\nF=next((ImageFont.truetype(p,26) for p in ['/System/Library/Fonts/Hiragino Sans GB.ttc','/System/Library/Fonts/PingFang.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'] if os.path.exists(p)),None) or ImageFont.load_default()
fs=json.loads(sys.argv[7]) if len(sys.argv)>7 and sys.argv[7]!='[]' else [round(F0+(F1-1-F0)*i/15) for i in range(16)];fs=(fs+[fs[-1]]*16)[:16];W,H=480,270;S=Image.new('RGB',(W*4,H*4))
for k,f in enumerate(fs):
  im=Image.open(f'{FR}/f_{f:04d}.png').convert('RGB').resize((1920,1080),Image.LANCZOS)
  for i,c in enumerate(caps):
    if c['f0']<=f<c['f1']:
      cp=Image.open(f'{capdir}/c{i}.png').convert('RGBA');im.paste(cp,(0,0),cp)
  d=ImageDraw.Draw(im);d.line([(0,880),(1920,880)],fill=(230,60,60),width=3)
  im=im.resize((W,H),Image.LANCZOS);d=ImageDraw.Draw(im);d.rectangle([0,0,70,32],fill=(0,0,0));d.text((6,2),str(f),font=F,fill=(255,220,0))
  S.paste(im,((k%4)*W,(k//4)*H))
S.save(out,quality=88)`;
const r = spawnSync('python3', ['-c', py, FR, String(F0), String(F1), OUT + '_总览.jpg', JSON.stringify(caps), capDir, JSON.stringify(A.sheet ? A.sheet.split(',').map(Number) : [])], { stdio: 'inherit' });
fs.writeFileSync(OUT + '_安全区.json', JSON.stringify({ from: F0, to: F1, violations: safe, margins }, null, 1));
const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,width,height,nb_read_frames,pix_fmt', '-of', 'csv=p=0', OUT + '_审片.mp4']).stdout.toString().trim();
console.log('OUT', OUT + '.mp4', '|', OUT + '_审片.mp4', '|', OUT + '_总览.jpg', '\n', probe, '\nexpected frames', N, 'safe violations', safe.length, 'total', ((Date.now() - t0) / 1000).toFixed(0) + 's');
