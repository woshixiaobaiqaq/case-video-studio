import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {PROFILE,verifyBuild,verifySnapshot,offlineRoot,inside,newOutputFile,launchBrowser,serve,openPage,seek,writeJSON,sha,run,ffmpeg,probe,isMain,parseArgs,allowArgs} from './runtime-tools.mjs';
import {checkProject} from './check_project.mjs';

const rate=value=>{const [numerator,denominator]=String(value).split('/').map(Number);return numerator/(denominator||1);};
const psnrValue=stderr=>{const match=/average:([\d.]+|inf)/.exec(stderr);if(!match)throw Error('FFmpeg PSNR result is missing');return match[1]==='inf'?Infinity:Number(match[1]);};
function referenceFrames(plan) {
  const candidates=[0,Math.floor(plan.frames/4),Math.floor(plan.frames/2),Math.floor(plan.frames*3/4),plan.frames-1];
  for(const scene of [plan.scenes[0],plan.scenes[Math.floor(plan.scenes.length/2)],plan.scenes.at(-1)]) {
    candidates.push(scene.start_frame,Math.floor((scene.start_frame+scene.end_frame)/2),scene.end_frame-1);
    if(scene.transition!=='cut')candidates.push(Math.min(scene.end_frame-1,scene.start_frame+4));
  }
  return [...new Set(candidates)].filter(f=>f>=0&&f<plan.frames).sort((a,b)=>a-b);
}
async function encodeSegment({browser,url,scale,task,plan,encoders,report,aborted}) {
  const page=await openPage(browser,url,{scale}),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
  let stderr='',inputError=null;
  const encoder=spawn(ffmpeg(),['-hide_banner','-loglevel','error','-nostdin','-n','-f','image2pipe','-vcodec','png','-framerate',String(plan.fps),'-i','pipe:0','-an','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-threads','2','-frames:v',String(task.end-task.start),'-movflags','+faststart',task.file],{stdio:['pipe','ignore','pipe'],windowsHide:true});
  encoders.add(encoder);encoder.stderr.on('data',buffer=>{stderr=(stderr+buffer).slice(-100000);});encoder.stdin.on('error',error=>{inputError=error;});
  const done=new Promise((resolve,reject)=>{encoder.once('error',reject);encoder.once('close',code=>{encoders.delete(encoder);code===0?resolve():reject(Error('Segment encoder failed '+code+': '+stderr));});});done.catch(()=>{});
  try {
    for(let frame=task.start;frame<task.end;frame++) {
      if(aborted.value)throw Error('Another render worker failed');
      if(inputError)throw inputError;
      await seek(page,frame);
      const state=await page.evaluate(()=>window.inspect());
      if(state.mediaReady!==true||state.fontsReady!==true||(Array.isArray(state.errors)?state.errors.length:Boolean(state.errors)))throw Error('Runtime not ready at render frame '+frame);
      if(pageErrors.length)throw Error(pageErrors.join('; '));
      const png=await page.screenshot({type:'png',animations:'disabled'});
      await new Promise((resolve,reject)=>encoder.stdin.write(png,error=>error?reject(error):resolve()));
      if((frame-task.start)%150===0)console.error(`render worker ${task.index+1}: ${frame}/${plan.frames}`);
    }
    encoder.stdin.end();await done;
    report.segments.push({...task,frames:task.end-task.start,sha256:sha(task.file)});
  }catch(error){aborted.value=true;for(const active of encoders)active.kill();throw error;}
  finally{await page.close();}
}

export async function renderProject({project,output,concurrency=2,scale=1}) {
  const root=offlineRoot(project),report={ok:false,status:'FAILED_DO_NOT_DELIVER',errors:[],segments:[],encodedComparisons:[],listening:'NOT_PERFORMED; technical verification is not a listening review or user acceptance',installed_draft_written:false},begun=Date.now();
  let browser,server,work;const encoders=new Set();
  try {
    const out=newOutputFile(output,root);report.output=out;
    if(![1,.5].includes(Number(scale)))throw Error('--scale must be 1 or 0.5');
    if(![2,4].includes(Number(concurrency)))throw Error('--concurrency must be 2 or 4');
    if(!out.toLowerCase().endsWith('.mp4'))throw Error('--output must end in .mp4');
    const built=verifyBuild(root),plan=built.plan;
    const check=await checkProject(root);
    if(!check.ok)throw Error('Runtime check failed; see '+path.join(root,'qc/runtime.json'));
    verifySnapshot(built);
    const width=PROFILE.width*Number(scale),height=PROFILE.height*Number(scale);
    Object.assign(report,{plan_sha256:built.plan_sha256,build_receipt_sha256:built.receipt_sha256,runtime_check_sha256:sha(path.join(root,'qc/runtime.json')),frames:plan.frames,fps:plan.fps,duration:plan.frames/plan.fps,width,height,scale:Number(scale),preview:Number(scale)===.5,concurrency:Number(concurrency),capture_format:'PNG pipe',encoded_comparison_policy:'independent browser references; full frame and main-media PSNR >30 dB after matching yuv420p'});
    fs.mkdirSync(path.dirname(out),{recursive:true});work=fs.mkdtempSync(path.join(root,'qc/render-'));report.work=work;
    const launch=await launchBrowser();browser=launch.browser;report.environment=launch.info;server=await serve(root);
    const workers=Math.min(Number(concurrency),plan.frames),aborted={value:false};
    const tasks=Array.from({length:workers},(_,index)=>({index,start:Math.floor(index*plan.frames/workers),end:Math.floor((index+1)*plan.frames/workers),file:path.join(work,`segment-${index}.mp4`)}));
    const results=await Promise.allSettled(tasks.map(task=>encodeSegment({browser,url:server.url,scale:Number(scale),task,plan,encoders,report,aborted})));
    const failures=results.filter(result=>result.status==='rejected');
    if(failures.length)throw Error(failures.map(result=>result.reason?.stack||String(result.reason)).join('\n'));
    report.segments.sort((a,b)=>a.index-b.index);verifySnapshot(built);
    const concat=path.join(work,'concat.txt'),quote=value=>"'"+value.replace(/'/g,"'\\''")+"'";
    fs.writeFileSync(concat,'ffconcat version 1.0\n'+tasks.map(task=>'file '+quote(task.file)).join('\n')+'\n');
    await run(ffmpeg(),['-hide_banner','-loglevel','error','-nostdin','-n','-f','concat','-safe','0','-i',concat,'-i',path.join(root,'assets/mix.wav'),'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','192k','-ar','48000','-ac','2','-af','apad','-t',String(plan.frames/plan.fps),'-movflags','+faststart',out]);
    const metadata=await probe(out,{countFrames:true}),video=metadata.streams.find(stream=>stream.codec_type==='video'),audio=metadata.streams.find(stream=>stream.codec_type==='audio');report.probe=metadata;
    if(!video||video.codec_name!=='h264'||video.pix_fmt!=='yuv420p'||video.width!==width||video.height!==height||rate(video.r_frame_rate)!==30||rate(video.avg_frame_rate)!==30||Number(video.nb_read_frames)!==plan.frames||Number(video.nb_frames)!==plan.frames||Math.abs(Number(video.duration)-plan.frames/30)>1/30)throw Error('Encoded video codec/geometry/fps/frame-count/duration verification failed');
    if(!audio||audio.codec_name!=='aac'||Number(audio.sample_rate)!==48000||audio.channels!==2||Math.abs(Number(audio.duration)-plan.frames/30)>1/30)throw Error('Encoded audio profile/duration verification failed');
    await run(ffmpeg(),['-hide_banner','-loglevel','error','-xerror','-nostdin','-i',out,'-f','null','-']);report.full_decode_passed=true;
    const frames=referenceFrames(plan),encoded=path.join(work,'encoded'),references=path.join(work,'references');fs.mkdirSync(encoded);fs.mkdirSync(references);
    await run(ffmpeg(),['-hide_banner','-loglevel','error','-nostdin','-n','-i',out,'-vf',"select='"+frames.map(frame=>`eq(n,${frame})`).join('+')+"'",'-fps_mode','passthrough','-start_number','0',path.join(encoded,'%04d.png')]);
    const referencePage=await openPage(browser,server.url,{scale:Number(scale)});
    for(let index=0;index<frames.length;index++) {
      const frame=frames[index],reference=path.join(references,`frame-${String(frame).padStart(6,'0')}.png`),actual=path.join(encoded,String(index).padStart(4,'0')+'.png');
      await seek(referencePage,frame);fs.writeFileSync(reference,await referencePage.screenshot({type:'png',animations:'disabled'}));
      if(!fs.existsSync(actual))throw Error('Encoded frame extraction missing at '+frame);
      const main={x:Math.floor(PROFILE.main.x*Number(scale)/2)*2,y:Math.floor(PROFILE.main.y*Number(scale)/2)*2,width:Math.floor(PROFILE.main.width*Number(scale)/2)*2,height:Math.floor(PROFILE.main.height*Number(scale)/2)*2};
      const comparison={frame,reference,encoded:actual,reference_sha256:sha(reference),encoded_sha256:sha(actual)};
      for(const [label,crop] of [['full_frame',''],['main_media',`crop=${main.width}:${main.height}:${main.x}:${main.y},`]]) {
        const result=await run(ffmpeg(),['-hide_banner','-loglevel','info','-nostdin','-i',reference,'-i',actual,'-filter_complex',`[0:v]${crop}format=yuv420p[a];[1:v]${crop}format=yuv420p[b];[a][b]psnr`,'-frames:v','1','-f','null','-']);
        const value=psnrValue(result.stderr);comparison[label+'_psnr']=Number.isFinite(value)?value:'inf';comparison[label+'_passed']=value>30;
      }
      report.encodedComparisons.push(comparison);
      if(!comparison.full_frame_passed||!comparison.main_media_passed)throw Error('Encoded/reference PSNR <=30 dB at frame '+frame);
    }
    await referencePage.close();verifySnapshot(built);
    report.output_sha256=sha(out);report.output_bytes=fs.statSync(out).size;report.ok=true;report.status='ENCODED_AND_TECHNICALLY_VERIFIED';
  }catch(error){report.errors.push(error.stack||error.message);}
  finally {
    for(const encoder of encoders)encoder.kill();
    for(const cleanup of [()=>browser?.close(),()=>server?.close()])try{await cleanup();}catch(error){report.ok=false;report.status='FAILED_DO_NOT_DELIVER';report.errors.push(error.message);}
    report.elapsed_seconds=(Date.now()-begun)/1000;
    if(work)writeJSON(path.join(work,'receipt.json'),report);writeJSON(inside(root,'qc/render.json'),report);
  }
  return report;
}

if(isMain(import.meta.url)) {
  try{const args=parseArgs();allowArgs(args,['project','output','scale','concurrency']);if(args.help){console.log('node scripts/render.mjs --project PROJECT --output /new/video.mp4 [--scale 1|0.5] [--concurrency 2|4]');}else{const report=await renderProject(args);console.log(JSON.stringify({ok:report.ok,status:report.status,output:report.output,frames:report.frames,width:report.width,height:report.height,errors:report.errors,receipt:path.resolve(args.project,'qc/render.json')},null,2));if(!report.ok)process.exitCode=1;}}
  catch(error){console.error(error.message);process.exitCode=1;}
}
