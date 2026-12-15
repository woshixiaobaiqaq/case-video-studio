import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILE = Object.freeze({width:1080,height:1920,fps:30,
  main:{x:54.2832,y:404.8918,width:971.4337,height:728.5753},
  frame:{x:44.2333,y:397.3544,width:991.5333,height:743.65},
  captionFontSize:60,titleFontSize:84});
export const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
export const bufferSha = b => crypto.createHash('sha256').update(b).digest('hex');
export const readJSON = p => JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
export const writeJSON = (p,value) => {fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(value,null,2)+'\n');};
export const isMain = url => process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===url;
export function parseArgs(argv=process.argv.slice(2)) {
  const result={};
  for(let i=0;i<argv.length;i++) {
    const flag=argv[i];
    if(flag==='--help'){result.help=true;continue;}
    if(!flag.startsWith('--')||!argv[i+1]||argv[i+1].startsWith('--')) throw Error('Expected --key value: '+flag);
    const key=flag.slice(2);if(key in result)throw Error('Repeated option: '+flag);
    result[key]=argv[++i];
  }
  return result;
}
export function allowArgs(args, keys){for(const key of Object.keys(args))if(!['help',...keys].includes(key))throw Error('Unknown option: --'+key);}
export function inside(root, relative) {
  if(typeof relative!=='string'||path.isAbsolute(relative)||relative.includes('\\')||relative.includes('\0'))throw Error('Project-relative POSIX path required: '+relative);
  const full=path.resolve(root,relative),rel=path.relative(root,full);
  if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Path escapes project: '+relative);
  if(fs.existsSync(full)) {
    const real=fs.realpathSync(full),base=fs.realpathSync(root),r=path.relative(base,real);
    if(r==='..'||r.startsWith('..'+path.sep)||path.isAbsolute(r))throw Error('Symlink escapes project: '+relative);
  }
  return full;
}
export function offlineRoot(project) {
  if(!project)throw Error('--project is required');
  const root=fs.realpathSync(path.resolve(project));
  const active=path.resolve(os.homedir(),'Movies/JianyingPro/User Data/Projects');
  if(root===active||root.startsWith(active+path.sep))throw Error('Installed Jianying projects are outside this tool');
  if(!fs.statSync(root).isDirectory())throw Error('Project must be a directory');
  return root;
}
export function newOutputFile(raw,project) {
  if(!raw||!path.isAbsolute(raw))throw Error('--output must be an absolute new filename');
  const requested=path.resolve(raw);let existing=requested;const suffix=[];
  while(!fs.existsSync(existing)) {
    try{fs.lstatSync(existing);throw Error('Output traverses a broken symlink: '+existing);}catch(error){if(error.code!=='ENOENT')throw error;}
    const parent=path.dirname(existing);if(parent===existing)throw Error('No existing output ancestor');suffix.unshift(path.basename(existing));existing=parent;
  }
  const output=path.join(fs.realpathSync(existing),...suffix);
  if(fs.existsSync(output)||!suffix.length)throw Error('Output exists; nothing was overwritten: '+output);
  const forbidden=[skillRoot,path.join(os.homedir(),'Movies/JianyingPro/User Data/Projects'),...['assets','runtime','production'].map(name=>path.join(project,name))];
  for(let base of forbidden){if(fs.existsSync(base))base=fs.realpathSync(base);if(output===base||output.startsWith(base+path.sep))throw Error('Output overlaps protected inputs/application files: '+base);}
  return output;
}
export function walk(root) {
  if(!fs.statSync(root).isDirectory())throw Error('Directory required: '+root);
  const result=[];
  for(const entry of fs.readdirSync(root,{withFileTypes:true})) {
    const full=path.join(root,entry.name);
    if(entry.isSymbolicLink())throw Error('Unexpected symlink: '+full);
    if(entry.isDirectory())result.push(...walk(full));else if(entry.isFile())result.push(full);
  }
  return result;
}
export function child(command,args,options={}) {
  return new Promise((resolve,reject)=>{
    const proc=spawn(command,args,{windowsHide:true,...options});let stdout='',stderr='';
    proc.stdout?.on('data',b=>{stdout+=b;if(stdout.length>32e6){proc.kill();reject(Error('Command output limit exceeded'));}});
    proc.stderr?.on('data',b=>{stderr+=b;if(stderr.length>16e6)stderr=stderr.slice(-8e6);});
    proc.once('error',reject);proc.once('close',code=>resolve({code,stdout,stderr}));
  });
}
export async function run(command,args,options={}){const result=await child(command,args,options);if(result.code!==0)throw Error(`${command} failed (${result.code}): ${result.stderr.slice(-6000)}`);return result;}
const binary=(override,name)=>override||(['/opt/homebrew/bin/','/usr/local/bin/','/usr/bin/'].map(p=>p+name).find(p=>fs.existsSync(p)))||name;
export const ffmpeg=()=>binary(process.env.YIYI_DOTGRID_FFMPEG,'ffmpeg');
export const ffprobe=()=>binary(process.env.YIYI_DOTGRID_FFPROBE,'ffprobe');
export async function probe(file,{countFrames=false}={}){return JSON.parse((await run(ffprobe(),['-v','error',...(countFrames?['-count_frames']:[]),'-show_streams','-show_format','-of','json',file])).stdout);}
export function verifyBuild(project) {
  const root=offlineRoot(project),receiptPath=inside(root,'production/build-receipt.json'),receipt=readJSON(receiptPath),planPath=inside(root,'production/plan.json'),plan=readJSON(planPath),errors=[];
  if(receipt.schema_version!=='yiyi-dotgrid-build/1'||receipt.ok!==true)errors.push('receipt_schema_or_status');
  if(receipt.plan_sha256!==sha(planPath))errors.push('plan_hash_drift');
  if(receipt.input_sha256!==sha(inside(root,'input.json')))errors.push('input_hash_drift');
  if(!receipt.file_hashes||typeof receipt.file_hashes!=='object'||Array.isArray(receipt.file_hashes))throw Error('Missing file_hashes build locks');
  const locks=new Map(Object.entries(receipt.file_hashes));
  for(const file of ['index.html','input.json','production/plan.json','assets/mix.wav'])if(!locks.has(file))errors.push('required_lock_missing:'+file);
  for(const [relative,hash] of locks) {
    if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid SHA256 lock: '+relative);
    if(relative.startsWith('qc/')||relative==='production/build-receipt.json')throw Error('Mutable receipt/QC must not be included in build locks');
    const file=inside(root,relative);
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()||sha(file)!==hash)errors.push('file_hash_drift:'+relative);
  }
  for(const directory of ['runtime','assets'])for(const file of walk(inside(root,directory))) {
    const relative=path.relative(root,file).split(path.sep).join('/');
    if(!locks.has(relative))errors.push('unlocked_project_file:'+relative);
  }
  if(plan.fps!==30||!Number.isInteger(plan.frames)||plan.frames<1)errors.push('plan_timing');
  if(!Array.isArray(plan.scenes)||!plan.scenes.length||!Array.isArray(plan.captions))errors.push('plan_scene_or_caption_schema');
  let end=0;
  for(const scene of plan.scenes||[]) {
    if(!Number.isInteger(scene.start_frame)||scene.start_frame!==end||!Number.isInteger(scene.end_frame)||scene.end_frame<=end)errors.push('scene_coverage:'+scene.id);
    end=scene.end_frame;
    for(const binding of scene.bindings||[]) {
      const files=binding.kind==='video'?binding.frames:[binding.path];
      if(!Array.isArray(files)||!files.length)errors.push('empty_binding:'+scene.id+'/'+binding.slot);
      if(binding.kind==='video'&&files.length!==scene.end_frame-scene.start_frame)errors.push('video_frame_count:'+scene.id+'/'+binding.slot);
      for(const file of files||[])if(!locks.has(file))errors.push('unlocked_binding:'+file);
    }
  }
  if(end!==plan.frames)errors.push('scene_coverage_end');
  end=0;
  for(const caption of plan.captions||[]){if(!Number.isInteger(caption.start_frame)||!Number.isInteger(caption.end_frame)||caption.start_frame<end||caption.end_frame<=caption.start_frame||caption.end_frame>plan.frames)errors.push('caption_intervals:'+caption.id);end=caption.end_frame;}
  if(errors.length)throw Error('BUILD_INTEGRITY_FAILED '+errors.join(', '));
  return {root,plan,receipt,checkedFiles:locks.size,plan_sha256:sha(planPath),receipt_sha256:sha(receiptPath)};
}
export function verifySnapshot(snapshot) {
  const current=verifyBuild(snapshot.root);
  if(current.plan_sha256!==snapshot.plan_sha256||current.receipt_sha256!==snapshot.receipt_sha256)throw Error('Build receipt or plan changed during verification/render');
  return current;
}
export function loadPlaywright() {
  const roots=[process.env.YIYI_DOTGRID_PLAYWRIGHT_ROOT,skillRoot,path.resolve(skillRoot,'..','..'),path.join(os.homedir(),'.case-video-studio','runtime')].filter(Boolean).map(r=>path.resolve(r));
  let last=null;
  for(const base of roots){try{const require=createRequire(path.join(base,'package.json'));return {pw:require('playwright'),version:require('playwright/package.json').version,root:base};}catch(error){last=error;}}
  throw Error('Existing Playwright unavailable. 在插件根目录运行 npm install，或设置 YIYI_DOTGRID_PLAYWRIGHT_ROOT。This tool does not download browsers. '+(last&&last.message));
}
export function browserPath(pw) {
  const explicit=process.env.YIYI_DOTGRID_BROWSER;
  if(explicit){if(!fs.existsSync(explicit)||!fs.statSync(explicit).isFile())throw Error('YIYI_DOTGRID_BROWSER is not an existing executable');return path.resolve(explicit);}
  const candidates=[pw.chromium.executablePath(),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',path.join(os.homedir(),'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser'];
  for(const cache of [process.env.PLAYWRIGHT_BROWSERS_PATH,path.join(os.homedir(),'Library/Caches/ms-playwright'),path.join(os.homedir(),'.cache/ms-playwright'),process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'ms-playwright')].filter(Boolean)) {
    if(!fs.existsSync(cache))continue;
    for(const dir of fs.readdirSync(cache).filter(n=>/^chromium(?:_headless_shell)?-/.test(n)).sort().reverse())for(const rel of ['chrome-headless-shell-mac-arm64/chrome-headless-shell','chrome-headless-shell-mac-x64/chrome-headless-shell','chrome-headless-shell-linux64/chrome-headless-shell','chrome-headless-shell-win64/headless_shell.exe','chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing','chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing','chrome-linux/chrome','chrome-win/chrome.exe'])candidates.push(path.join(cache,dir,rel));
  }
  const found=candidates.find(p=>p&&fs.existsSync(p)&&fs.statSync(p).isFile());
  if(!found)throw Error('No cached browser found. Set YIYI_DOTGRID_BROWSER to an existing executable; automatic downloads are disabled.');
  return found;
}
export async function launchBrowser() {
  const {pw,version}=loadPlaywright(),executablePath=browserPath(pw);
  const browser=await pw.chromium.launch({executablePath,headless:true,args:['--disable-gpu','--force-color-profile=srgb','--disable-partial-raster','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run']});
  return {browser,info:{playwright:version,browser:browser.version(),executablePath,headless:true,downloaded_browser:false,raster_policy:'disable-partial-raster; sRGB'}};
}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.otf':'font/otf','.ttf':'font/ttf','.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.wav':'audio/wav','.mp4':'video/mp4'};
export async function serve(root,{port=0}={}) {
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid local server port');
  const base=fs.realpathSync(root);
  const server=http.createServer((request,response)=>{
    try {
      if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return;}
      const raw=decodeURIComponent((request.url||'/').split('?')[0]);
      if(raw.includes('\0')||raw.split(/[\\/]/).includes('..'))throw Error('traversal');
      const file=inside(base,raw.replace(/^\/+/, '')||'index.html');
      if(!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}
      const size=fs.statSync(file).size;let start=0,end=size-1,status=200;
      const headers={'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
      if(request.headers.range) {
        const match=/^bytes=(\d+)-(\d*)$/.exec(request.headers.range);
        if(!match){response.writeHead(416);response.end();return;}
        start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),end):end;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size){response.writeHead(416,{'Content-Range':`bytes */${size}`});response.end();return;}
        status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;
      }
      headers['Content-Length']=size?end-start+1:0;response.writeHead(status,headers);
      if(request.method==='HEAD'||!size)response.end();else fs.createReadStream(file,{start,end}).pipe(response);
    }catch{response.writeHead(403);response.end('Forbidden');}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(resolve=>server.close(resolve))};
}
export async function openPage(browser,url,{scale=1}={}) {
  const page=await browser.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:scale,serviceWorkers:'block',reducedMotion:'no-preference'});
  const origin=new URL(url).origin;
  await page.route('**/*',route=>{const target=route.request().url();return target.startsWith(origin+'/')||/^(?:data|blob):/.test(target)?route.continue():route.abort('blockedbyclient');});
  await page.goto(url,{waitUntil:'load',timeout:60000});
  await page.evaluate(async()=>{if(!window.ready||typeof window.seekFrame!=='function'||typeof window.inspect!=='function')throw Error('RUNTIME_API_MISSING');await window.ready;await document.fonts.ready;});
  return page;
}
export async function seek(page,frame) {
  await page.evaluate(async frame=>{await window.ready;await window.seekFrame(frame);const state=window.inspect();if(state.frame!==frame)throw Error('FRAME_NOT_PRESENTED');},frame);
}
export async function doctor() {
  const report={ok:false,checks:[],network_accessed:false,ui_accessed:false,browser_downloaded:false,installed_draft_written:false};
  try{const loaded=loadPlaywright();report.checks.push({name:'playwright',ok:true,version:loaded.version,root:loaded.root});const executablePath=browserPath(loaded.pw);report.checks.push({name:'existing_browser',ok:true,path:executablePath,launch_test:'not performed by doctor'});}catch(error){report.checks.push({name:'browser_dependencies',ok:false,error:error.message});}
  for(const [name,command] of [['ffmpeg',ffmpeg()],['ffprobe',ffprobe()]])try{const result=await run(command,['-version']);report.checks.push({name,ok:true,command,version:result.stdout.split('\n')[0]});}catch(error){report.checks.push({name,ok:false,error:error.message});}
  const runtime=path.join(skillRoot,'assets/runtime');
  if(fs.existsSync(runtime)){const files=walk(runtime);report.checks.push({name:'runtime_assets',ok:files.length>0,files:files.map(file=>({path:path.relative(skillRoot,file),sha256:sha(file)}))});}else report.checks.push({name:'runtime_assets',ok:false,error:'assets/runtime is missing'});
  const fonts=path.join(skillRoot,'assets/fonts');
  if(fs.existsSync(fonts)) {
    const files=walk(fonts).filter(file=>/\.(?:otf|ttf|woff2?)$/i.test(file));
    report.checks.push({name:'font_files',ok:files.length>=2,files:files.map(file=>({path:path.relative(skillRoot,file),bytes:fs.statSync(file).size,sha256:sha(file)})),browser_font_loading:'verified by check_project, not doctor'});
  }else report.checks.push({name:'font_files',ok:false,error:'assets/fonts is missing'});
  report.ok=report.checks.every(check=>check.ok);return report;
}
