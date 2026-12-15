import fs from 'node:fs';
import path from 'node:path';
import {PROFILE,verifyBuild,verifySnapshot,offlineRoot,inside,launchBrowser,serve,openPage,seek,writeJSON,bufferSha,probe,isMain,parseArgs,allowArgs} from './runtime-tools.mjs';

export function framesFor(plan,domActions=[]) {
  const frames=new Set([0,Math.floor(plan.frames/2),plan.frames-1]);
  const add=frame=>{if(Number.isInteger(frame)&&frame>=0&&frame<plan.frames)frames.add(frame);};
  const boundary=frame=>{add(frame-1);add(frame);};
  for(const scene of plan.scenes) {
    for(const frame of [scene.start_frame,scene.end_frame-1,Math.floor((scene.start_frame+scene.end_frame)/2)])add(frame);
    boundary(scene.start_frame);boundary(scene.end_frame);
    if(scene.transition!=='cut')for(const local of [1,4,8,9,10])add(scene.start_frame+local<scene.end_frame?scene.start_frame+local:-1);
    for(const key of scene.camera||[])boundary(scene.start_frame+key.at_frame);
    for(const mark of scene.highlights||[]) {boundary(scene.start_frame+mark.start_frame);boundary(scene.start_frame+mark.end_frame);}
    for(const local of scene.action_frames||[])add(scene.start_frame+local);
    for(const local of [Math.floor(.32*plan.fps),Math.floor(.64*plan.fps),plan.fps])if(scene.start_frame+local<scene.end_frame)add(scene.start_frame+local);
  }
  for(const cue of [...plan.captions,...(plan.flowers||[])]) {
    boundary(cue.start_frame);boundary(cue.end_frame);add(Math.floor((cue.start_frame+cue.end_frame)/2));
    if(cue.effect){add(cue.start_frame+Math.ceil(.32*plan.fps));boundary(cue.end_frame-Math.ceil(.18*plan.fps));}
  }
  for(const frame of plan.action_frames||[])add(frame);
  for(const frame of domActions)boundary(frame);
  return [...frames].sort((a,b)=>a-b);
}

function inspectActionSchedule() {
  const result=[];
  for(const scene of document.querySelectorAll('[data-scene-id]')) {
    const start=Number(scene.dataset.start),duration=Number(scene.dataset.duration);
    for(const node of scene.querySelectorAll('[data-anim],[data-scroll-y],[data-count-to],[data-draw],[data-motion-path],[data-rotate-to],[data-scale-to],[data-progress]')) {
      const data=node.dataset,delay=Number(data.delay||0),spans=[Number(data.span||.45)];
      for(const [trigger,key,defaultSpan] of [['scrollY','scrollDuration',1],['countTo','countDuration',1],['motionPath','motionDuration',1],['rotateTo','rotateDuration',1],['scaleTo','scaleDuration',1]])if(data[trigger]!==undefined)spans.push(Number(data[key]||defaultSpan));
      for(const span of spans)for(const fraction of [0,.25,.5,.75,1]) {
        const local=delay+span*fraction;if(local>=0&&local<duration)result.push({scene:scene.dataset.sceneId,frame:Math.ceil((start+local)*30-1e-7),reason:'data animation phase'});
      }
      if(data.progress!==undefined)for(const phase of [Number(data.progress),Number(data.progress)+.12])if(phase>=0&&phase<1)result.push({scene:scene.dataset.sceneId,frame:Math.ceil((start+duration*phase)*30-1e-7),reason:'data progress phase'});
    }
  }
  return result;
}

async function inspectDOM({sceneStart,fps}) {
  const state=window.inspect();
  const rect=element=>{if(!element)return null;const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
  const intersect=(a,b)=>a&&b?{left:Math.max(a.left,b.left),right:Math.min(a.right,b.right),top:Math.max(a.top,b.top),bottom:Math.min(a.bottom,b.bottom)}:a;
  const visible=element=>{for(let e=element;e&&e.nodeType===1;e=e.parentElement){const style=getComputedStyle(e);if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)<.001)return false;}return true;};
  const ink=element=>{
    if(!element)return null;
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d'),walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT),boxes=[];
    while(walker.nextNode()) {
      const node=walker.currentNode;if(!node.textContent.trim())continue;
      const range=document.createRange();range.selectNodeContents(node);const r=range.getBoundingClientRect();if(!r.width||!r.height)continue;
      const style=getComputedStyle(node.parentElement);context.font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const metrics=context.measureText(node.textContent),baseline=r.bottom-metrics.fontBoundingBoxDescent;
      if(!Number.isFinite(baseline)||!Number.isFinite(metrics.actualBoundingBoxAscent))throw Error('ACTUAL_GLYPH_METRICS_UNAVAILABLE');
      boxes.push({left:r.left-metrics.actualBoundingBoxLeft,right:r.left+metrics.actualBoundingBoxRight+Math.max(0,r.width-metrics.width),top:baseline-metrics.actualBoundingBoxAscent,bottom:baseline+metrics.actualBoundingBoxDescent});
    }
    if(!boxes.length)return {left:0,right:0,top:0,bottom:0,width:0,height:0};
    const result={left:Math.min(...boxes.map(b=>b.left)),right:Math.max(...boxes.map(b=>b.right)),top:Math.min(...boxes.map(b=>b.top)),bottom:Math.max(...boxes.map(b=>b.bottom))};
    return {...result,width:result.right-result.left,height:result.bottom-result.top};
  };
  const fontInfo=element=>{
    if(!element)return null;const style=getComputedStyle(element),family=style.fontFamily.split(',')[0].trim().replace(/^['"]|['"]$/g,'');
    const faces=[...document.fonts].filter(face=>face.family.replace(/^['"]|['"]$/g,'')===family);
    return {family,size:parseFloat(style.fontSize),loaded:faces.length>0&&faces.every(face=>face.status==='loaded')&&document.fonts.check(`${style.fontSize} "${family}"`)};
  };
  const root=document.querySelector('#root'),caption=document.querySelector('#caption'),title=document.querySelector('#title');
  const textChecks=[];
  for(const element of document.querySelectorAll('[data-check-text="true"]')) {
    if(!visible(element))continue;
    let actual=rect(element),visibleInk={...actual};
    for(let ancestor=element;ancestor&&ancestor!==root;ancestor=ancestor.parentElement) {
      const style=getComputedStyle(ancestor);
      if(['hidden','clip','scroll','auto'].includes(style.overflow)||['hidden','clip'].includes(style.overflowX)||['hidden','clip'].includes(style.overflowY))visibleInk=intersect(visibleInk,rect(ancestor));
      const clip=ancestor.getAttribute?.('clip-path')||style.clipPath;
      const match=clip&&/url\(["']?#([^)'"\s]+)["']?\)/.exec(clip);
      if(match) {
        const definition=document.getElementById(match[1]),shape=definition?.querySelector('rect'),matrix=ancestor.getScreenCTM?.();
        if(shape&&matrix) {
          const box=shape.getBBox(),points=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
          visibleInk=intersect(visibleInk,{left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))});
        }
      }
    }
    const bounds=rect(element.closest('[data-check-bounds]')||element.closest('svg')||root);
    const animated=element.closest('[data-anim]'),local=(state.frame-sceneStart)/fps;
    const settled=!animated||local>=(Number(animated.dataset.delay||0)+Number(animated.dataset.span||.32));
    textChecks.push({text:element.textContent,ink:actual,visibleInk,bounds,settled,fullyClipped:visibleInk.right<=visibleInk.left||visibleInk.bottom<=visibleInk.top});
  }
  const timelines=window.__timelines||{},timelineNames=Object.keys(timelines),timeline=timelines.main;
  const signature=[...document.querySelectorAll('#root, #root *')].filter(e=>!['SCRIPT','STYLE'].includes(e.tagName)).map(element=>{
    const style=getComputedStyle(element),r=rect(element);
    return {tag:element.tagName,id:element.id||'',text:element.children.length?'':element.textContent,src:element.getAttribute('src')||element.getAttribute('href')||element.getAttribute('xlink:href')||'',display:style.display,visibility:style.visibility,opacity:style.opacity,transform:style.transform,clipPath:style.clipPath,rect:r&&Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Math.round(v*1e5)/1e5]))};
  });
  const svgMedia=await Promise.all([...document.querySelectorAll('svg image[data-media-slot]')].filter(visible).map(async element=>{
    const source=element.getAttribute('href')||element.getAttribute('xlink:href'),slot=element.dataset.mediaSlot;
    try{const image=new Image();image.src=source;await image.decode();return {slot,source,decoded:image.naturalWidth>0&&image.naturalHeight>0,width:image.naturalWidth,height:image.naturalHeight};}
    catch(error){return {slot,source,decoded:false,error:error.message};}
  }));
  return {state,root:rect(root),main:rect(document.querySelector('#main-media')),frame:rect(document.querySelector('#material-frame')),
    caption:{text:caption?.textContent||'',box:rect(caption),ink:ink(caption),font:fontInfo(caption),owners:document.querySelectorAll('[data-caption-owner="ordinary"]').length},
    title:{text:title?.textContent||'',box:rect(title),ink:ink(title),font:fontInfo(title)},textChecks,
    timeline:{names:timelineNames,paused:typeof timeline?.paused==='function'?timeline.paused():false},
    brokenVisibleImages:[...document.images].filter(image=>visible(image)&&(!image.complete||image.naturalWidth===0)).map(image=>image.src),svgMedia,signature};
}

const near=(a,b,tolerance=.8)=>Number.isFinite(a)&&Math.abs(a-b)<=tolerance;
const sameBox=(actual,expected)=>actual&&['x','y','width','height'].every(key=>near(actual[key],expected[key]));
const within=(ink,box,tolerance=.8)=>ink&&box&&ink.left>=box.left-tolerance&&ink.right<=box.right+tolerance&&ink.top>=box.top-tolerance&&ink.bottom<=box.bottom+tolerance;

export async function checkProject(project) {
  const root=offlineRoot(project),qc=inside(root,'qc'),report={ok:false,errors:[],samples:[],comparisons:[],scope:'locked build; actual fonts, geometry, visible text, half-open cues, forward/reverse DOM and PNG',listening:'NOT_PERFORMED; no listening review or user acceptance is implied'};
  fs.mkdirSync(qc,{recursive:true});let browser,server;
  try {
    const built=verifyBuild(root),plan=built.plan;
    report.integrity={checkedFiles:built.checkedFiles,plan_sha256:built.plan_sha256,receipt_sha256:built.receipt_sha256};
    const audio=await probe(path.join(root,'assets/mix.wav')),stream=audio.streams.find(s=>s.codec_type==='audio');
    report.audio={duration:Number(audio.format.duration),sample_rate:Number(stream?.sample_rate),channels:stream?.channels};
    if(!stream||Number(stream.sample_rate)!==48000||stream.channels!==2||Math.abs(Number(audio.format.duration)-plan.frames/plan.fps)>1/plan.fps)report.errors.push({code:'mix_audio_profile_or_duration'});
    const launch=await launchBrowser();browser=launch.browser;report.environment=launch.info;
    server=await serve(root);const page=await openPage(browser,server.url);
    page.on('pageerror',error=>report.errors.push({code:'pageerror',message:error.message}));
    const actions=await page.evaluate(inspectActionSchedule),samples=framesFor(plan,actions.map(action=>action.frame)),forward=new Map(),directory=inside(root,'qc/check-frames');fs.mkdirSync(directory,{recursive:true});
    report.action_schedule=actions;
    for(const [sampleIndex,frame] of samples.entries()) {
      if(sampleIndex%100===0||sampleIndex===samples.length-1)console.error(`check forward ${sampleIndex+1}/${samples.length}: frame ${frame}`);
      await seek(page,frame);
      const activeScene=plan.scenes.find(scene=>frame>=scene.start_frame&&frame<scene.end_frame),expected=plan.captions.filter(cue=>frame>=cue.start_frame&&frame<cue.end_frame);
      const dom=await page.evaluate(inspectDOM,{sceneStart:activeScene.start_frame,fps:plan.fps}),errors=[];
      if(dom.state.frame!==frame||dom.state.activeScene!==activeScene.id)errors.push('active_scene_or_frame');
      if(dom.state.mediaReady!==true)errors.push('media_not_ready');
      if(dom.state.fontsReady!==true)errors.push('fonts_not_ready');
      if(Array.isArray(dom.state.errors)?dom.state.errors.length:Boolean(dom.state.errors))errors.push('runtime_errors');
      if(!sameBox(dom.root,{x:0,y:0,width:PROFILE.width,height:PROFILE.height}))errors.push('root_geometry');
      if(!sameBox(dom.main,PROFILE.main))errors.push('fixed_main_geometry');
      if(!sameBox(dom.frame,PROFILE.frame))errors.push('fixed_yellow_frame_geometry');
      if(expected.length>1||dom.state.caption!==(expected[0]?.text||'')||dom.caption.text!==(expected[0]?.text||''))errors.push('caption_half_open_or_literal');
      if(dom.caption.owners!==1)errors.push('caption_owner_count');
      if(!dom.caption.font?.loaded||dom.caption.font.size!==PROFILE.captionFontSize)errors.push('caption_font_loading_or_size');
      if(dom.caption.text&&(!within(dom.caption.ink,dom.caption.box)||!within(dom.caption.ink,dom.root)))errors.push('caption_actual_ink_overflow');
      if(!dom.title.font?.loaded||dom.title.font.size!==PROFILE.titleFontSize)errors.push('title_font_loading_or_size');
      const normalized=s=>s.replace(/\s+/gu,'');
      if(normalized(dom.title.text)!==normalized(plan.title.join('')))errors.push('title_literal');
      if(!within(dom.title.ink,dom.title.box)||!within(dom.title.ink,dom.root))errors.push('title_actual_ink_overflow');
      const textOverflow=dom.textChecks.filter(text=>text.settled&&!text.fullyClipped&&!within(text.visibleInk,text.bounds));
      if(textOverflow.length)errors.push('visible_template_text_overflow');
      if(dom.timeline.names.length!==1||dom.timeline.names[0]!=='main'||dom.timeline.paused!==true)errors.push('unique_paused_timeline');
      if(dom.brokenVisibleImages.length)errors.push('visible_image_not_loaded');
      for(const image of dom.svgMedia) {
        const binding=activeScene.bindings.find(binding=>binding.slot===image.slot),source=binding&&(binding.kind==='video'?binding.frames[frame-activeScene.start_frame]:binding.path);
        if(!image.decoded)errors.push('svg_media_decode');
        if(image.source!==source)errors.push('svg_media_frame_or_binding');
      }
      const png=await page.screenshot({type:'png',animations:'disabled'}),pngSha=bufferSha(png);
      const domSha=bufferSha(Buffer.from(JSON.stringify({frame:dom.state.frame,activeScene:dom.state.activeScene,caption:dom.state.caption,mediaReady:dom.state.mediaReady,fontsReady:dom.state.fontsReady,signature:dom.signature})));
      fs.writeFileSync(inside(root,`qc/check-frames/frame-${String(frame).padStart(6,'0')}.png`),png);forward.set(frame,{png:pngSha,dom:domSha});
      report.samples.push({frame,activeScene:dom.state.activeScene,caption:dom.state.caption,captionInk:dom.caption.ink,titleInk:dom.title.ink,mediaReady:dom.state.mediaReady,fontsReady:dom.state.fontsReady,svgMedia:dom.svgMedia,checkedTextNodes:dom.textChecks.length,textOverflow,dom_sha256:domSha,png_sha256:pngSha,errors});
      for(const code of errors)report.errors.push({frame,code,detail:code==='runtime_errors'?dom.state.errors:undefined});
    }
    for(const [sampleIndex,frame] of [...samples].reverse().entries()) {
      if(sampleIndex%100===0||sampleIndex===samples.length-1)console.error(`check reverse ${sampleIndex+1}/${samples.length}: frame ${frame}`);
      await seek(page,frame);const activeScene=plan.scenes.find(scene=>frame>=scene.start_frame&&frame<scene.end_frame);
      const dom=await page.evaluate(inspectDOM,{sceneStart:activeScene.start_frame,fps:plan.fps});
      const domSha=bufferSha(Buffer.from(JSON.stringify({frame:dom.state.frame,activeScene:dom.state.activeScene,caption:dom.state.caption,mediaReady:dom.state.mediaReady,fontsReady:dom.state.fontsReady,signature:dom.signature}))),reversePng=await page.screenshot({type:'png',animations:'disabled'}),pngSha=bufferSha(reversePng),first=forward.get(frame);
      const comparison={frame,forward_dom:first.dom,reverse_dom:domSha,forward_png:first.png,reverse_png:pngSha,dom_equal:first.dom===domSha,pixels_equal:first.png===pngSha};
      report.comparisons.push(comparison);
      if(!comparison.pixels_equal){comparison.reverse_evidence=`qc/check-frames/reverse-frame-${String(frame).padStart(6,'0')}.png`;fs.writeFileSync(inside(root,comparison.reverse_evidence),reversePng);}
      if(!comparison.dom_equal||!comparison.pixels_equal)report.errors.push({frame,code:'reverse_seek_state_or_pixels'});
    }
    const hfFrame=samples[Math.floor(samples.length/2)];
    const hfState=await page.evaluate(async frame=>{
      const waits=[];window.dispatchEvent(new CustomEvent('hf-seek',{detail:{time:frame/30,waitUntil:promise=>waits.push(Promise.resolve(promise))}}));
      if(waits.length!==1)throw Error('HF_SEEK_WAIT_UNTIL_NOT_REGISTERED');
      await Promise.all(waits);return window.inspect();
    },hfFrame);
    const hfPng=bufferSha(await page.screenshot({type:'png',animations:'disabled'}));
    report.hyperframes_seek={frame:hfFrame,wait_until_resolved:true,presented_frame:hfState.frame,pixels_equal:hfPng===forward.get(hfFrame).png};
    if(hfState.frame!==hfFrame||!report.hyperframes_seek.pixels_equal)report.errors.push({frame:hfFrame,code:'hf_seek_state_or_pixels'});
    report.counts={sampleFrames:samples.length,reverseFrames:samples.length,scenes:plan.scenes.length,captionCues:plan.captions.length};
    verifySnapshot(built);report.ok=report.errors.length===0;
  }catch(error){report.errors.push({code:'check_failed',message:error.stack||error.message});}
  finally{
    for(const cleanup of [()=>browser?.close(),()=>server?.close()])try{await cleanup();}catch(error){report.ok=false;report.errors.push({code:'cleanup_failed',message:error.message});}
    writeJSON(inside(root,'qc/runtime.json'),report);
  }
  return report;
}

if(isMain(import.meta.url)) {
  try{const args=parseArgs();allowArgs(args,['project']);if(args.help){console.log('node scripts/check_project.mjs --project PROJECT');}else{const report=await checkProject(args.project);console.log(JSON.stringify({ok:report.ok,counts:report.counts,errors:report.errors,report:path.resolve(args.project,'qc/runtime.json')},null,2));if(!report.ok)process.exitCode=1;}}
  catch(error){console.error(error.message);process.exitCode=1;}
}
