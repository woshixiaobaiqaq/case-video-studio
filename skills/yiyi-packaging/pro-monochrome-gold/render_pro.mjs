#!/usr/bin/env node
/**
 * 一亿·黑白金高定活剪确定性逐帧渲染器 (render_pro.mjs)
 * 支持静帧预检板 (--stills) 与双路限流视频渲染 (并发硬顶 <= 2，自动清理临时目录)
 *
 * 用法：
 *   node render_pro.mjs --html stage.html --stills 20,120,330 --stills-dir ./qc
 *   node render_pro.mjs --html stage.html --audio master.wav --out out.mp4 --frames 2474 --width 1080 --height 1920 --workers 2
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '../../..');

function loadPlaywright() {
  const candidates = [
    path.join(PLUGIN_ROOT, 'package.json'),
    path.join(process.env.HOME || '', '.case-video-studio/package.json'),
  ];
  for (const pkg of candidates) {
    if (fs.existsSync(pkg)) {
      try {
        return createRequire(pkg)('playwright');
      } catch {}
    }
  }
  return createRequire(import.meta.url)('playwright');
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) { out[key] = true; }
      else { out[key] = next; i++; }
    }
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function startServer(root) {
  const base = fs.realpathSync(root);
  const s = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
    const file = path.join(base, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'max-age=3600',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => s.listen(0, '127.0.0.1', () => r({
    url: `http://127.0.0.1:${s.address().port}`,
    close: () => new Promise(c => s.close(c)),
  })));
}

function ff(args) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-threads', '2', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let e = ''; p.stderr.on('data', d => e += d);
    p.on('close', c => c === 0 ? res() : rej(new Error(e || `ffmpeg exit ${c}`)));
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.html) {
    console.error('缺少 --html <stage.html>');
    process.exit(2);
  }
  const htmlPath = path.resolve(String(args.html));
  const workDir = path.dirname(htmlPath);
  const htmlName = path.basename(htmlPath);
  const width = Number(args.width || 1080);
  const height = Number(args.height || 1920);
  const fps = Number(args.fps || 30);

  const pw = loadPlaywright();
  const t0 = Date.now();
  const srv = await startServer(workDir);
  const browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu-sandbox'] });

  try {
    if (args.stills) {
      const picks = String(args.stills).split(',').map(s => Number(s.trim())).filter(Number.isFinite);
      const stillsDir = path.resolve(String(args['stills-dir'] || path.join(workDir, 'qc_stills')));
      fs.mkdirSync(stillsDir, { recursive: true });
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${srv.url}/${htmlName}`, { waitUntil: 'load' });
      await page.evaluate(() => window.ready);
      for (let i = 0; i < picks.length; i++) {
        await page.evaluate(f => window.renderFrame(f), picks[i]);
        await page.screenshot({ path: path.join(stillsDir, `${String(i).padStart(2, '0')}_f${picks[i]}.jpg`), type: 'jpeg', quality: 90 });
      }
      await page.close();
      console.log(`STILLS_OK: ${picks.length} -> ${stillsDir}`);
      return;
    }

    const totalFrames = Number(args.frames || 0);
    const outMp4 = args.out ? path.resolve(String(args.out)) : '';
    if (!totalFrames || !outMp4) {
      console.error('渲染视频需指定 --frames <N> 和 --out <out.mp4>');
      process.exit(2);
    }
    const maxW = Math.max(1, Math.min(2, Number(args.workers || process.env.YIYI_MAX_WORKERS || 2)));
    const tmpDir = fs.mkdtempSync(path.join(workDir, '.tmp_pro_'));
    fs.mkdirSync(path.dirname(outMp4), { recursive: true });

    try {
      const parts = Array.from({ length: maxW }, (_, i) => ({
        i,
        a: Math.floor(i * totalFrames / maxW),
        b: Math.floor((i + 1) * totalFrames / maxW),
        file: path.join(tmpDir, `p${i}.mp4`),
      }));
      console.log(`[RENDER_PRO] ${width}x${height} @${fps}fps frames=0..${totalFrames - 1} (${(totalFrames / fps).toFixed(2)}s) workers=${maxW}`);

      await Promise.all(parts.map(async pt => {
        const page = await browser.newPage({ viewport: { width, height } });
        await page.goto(`${srv.url}/${htmlName}`, { waitUntil: 'load' });
        await page.evaluate(() => window.ready);
        const enc = spawn('ffmpeg', [
          '-hide_banner', '-loglevel', 'error', '-threads', '2', '-y',
          '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
          '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p',
          '-frames:v', String(pt.b - pt.a), pt.file,
        ], { stdio: ['pipe', 'ignore', 'pipe'] });
        let es = ''; enc.stderr.on('data', d => es += d);
        const done = new Promise((r, j) => enc.on('close', c => c === 0 ? r() : j(new Error(es || `enc ${c}`))));
        for (let f = pt.a; f < pt.b; f++) {
          await page.evaluate(fn => window.renderFrame(fn), f);
          const buf = await page.screenshot({ type: 'jpeg', quality: 94 });
          if (!enc.stdin.write(buf)) await new Promise(r => enc.stdin.once('drain', r));
          if ((f - pt.a) % 200 === 0 || f === pt.b - 1) {
            console.log(`  [W${pt.i}] ${f - pt.a + 1}/${pt.b - pt.a} (f=${f}) elapsed=${((Date.now() - t0) / 1000).toFixed(1)}s`);
          }
        }
        enc.stdin.end();
        await done;
        await page.close();
      }));

      const listF = path.join(tmpDir, 'concat.txt');
      fs.writeFileSync(listF, parts.map(p => `file '${p.file}'`).join('\n') + '\n');
      const vOnly = path.join(tmpDir, 'v.mp4');
      await ff(['-y', '-f', 'concat', '-safe', '0', '-i', listF, '-c', 'copy', vOnly]);

      if (args.audio) {
        const audioPath = path.resolve(String(args.audio));
        await ff([
          '-y', '-i', vOnly, '-i', audioPath,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart',
          outMp4,
        ]);
      } else {
        await ff(['-y', '-i', vOnly, '-c', 'copy', '-movflags', '+faststart', outMp4]);
      }
      const mb = (fs.statSync(outMp4).size / 1024 / 1024).toFixed(2);
      console.log(`RENDER_PRO_OK -> ${outMp4} (${mb} MB, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch(e => { console.error(e); process.exit(1); });
