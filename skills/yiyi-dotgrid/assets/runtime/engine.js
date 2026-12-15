'use strict';
(() => {
  const errors=[];let plan,frame=0,active,caption='',mediaReady=false,clock={time:0};
  const FPS=30, D=document, scenes=new Map(), imageCache=new Map(), animations=new WeakMap();
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const ease=p=>1-Math.pow(1-clamp(p),3);
  function prepare(el){
    let v=animations.get(el);if(v)return v;
    v={transform:el.getAttribute('transform')||'',text:el.textContent};
    if(el.dataset.draw==='true'&&typeof el.getTotalLength==='function')v.length=el.getTotalLength();
    if(el.dataset.motionPath){v.path=D.createElementNS('http://www.w3.org/2000/svg','path');v.path.setAttribute('d',el.dataset.motionPath);v.pathLength=v.path.getTotalLength();}
    animations.set(el,v);return v;
  }
  function animateElement(el,t){
    const d=el.dataset,b=animations.get(el),delay=Number(d.delay||0),span=Number(d.span||.45);
    const raw=clamp((t-delay)/span),p=ease(raw);let dx=0,dy=0,scale=1,opacity=1,extras='';
    if(d.anim){opacity=p;
      if(d.anim==='rise')dy=35*(1-p);
      if(d.anim==='slide-left')dx=55*(1-p);
      if(d.anim==='slide-right')dx=-55*(1-p);
      if(d.anim==='scale')scale=.7+.3*p;
      if(d.anim==='bounce'){const q=raw;scale=q===0?.65:1+(.18*Math.sin(q*Math.PI*2.4)*(1-q));dy=30*(1-p);}
      if(d.anim==='reveal'){el.style.clipPath=`inset(${100*(1-p)}% 0 0 0)`;}
    }
    if(d.scaleTo!==undefined)scale*=Number(d.scaleFrom??1)+(Number(d.scaleTo)-Number(d.scaleFrom??1))*ease((t-delay)/Number(d.scaleDuration||1));
    if(d.scrollY!==undefined)dy+=Number(d.scrollY)*ease((t-delay)/Number(d.scrollDuration||1));
    if(d.motionPath){const q=clamp((t-delay)/Number(d.motionDuration||1));const point=b.path.getPointAtLength(q*b.pathLength);dx+=point.x;dy+=point.y;}
    if(d.rotateTo!==undefined){const from=Number(d.rotateFrom||0),r=from+(Number(d.rotateTo)-from)*clamp((t-delay)/Number(d.rotateDuration||1));extras+=` rotate(${r} ${Number(d.rotateCx||0)} ${Number(d.rotateCy||0)})`;}
    if(el instanceof SVGElement){el.setAttribute('transform',`${b.transform} translate(${dx} ${dy}) scale(${scale})${extras}`);}
    else el.style.transform=`translate(${dx}px,${dy}px) scale(${scale})`;
    el.style.opacity=String(opacity);
    if(d.countTo!==undefined){const from=Number(d.countFrom||0),target=Number(d.countTo),p=clamp((t-delay)/Number(d.countDuration||1));const val=from+(target-from)*p;const digits=(String(target).split('.')[1]||'').length;el.textContent=val.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})+(d.countUnit||'');}
    if(b.length!==undefined){el.style.strokeDasharray=String(b.length);el.style.strokeDashoffset=String(b.length*(1-p));}
    if(d.progress!==undefined)el.style.opacity=String(clamp((t/active.duration-Number(d.progress))/.12));
  }
  function cropAt(s,local){
    const b=s.bindings.find(v=>v.slot==='main');
    if(b.kind==='video')return [0,0,b.decoded_width,b.decoded_height];
    const keys=s.camera||[];if(!keys.length)return b.crop;
    let a=keys[0],z=a;for(const k of keys){if(k.at_frame<=local)a=k;if(k.at_frame>=local){z=k;break;}z=k;}
    const p=a===z?0:ease((local-a.at_frame)/(z.at_frame-a.at_frame));return a.rect.map((v,i)=>v+(z.rect[i]-v)*p);
  }
  function sourcesFor(s,local,el){
    const wanted=[];
    for(const b of s.bindings){const source=b.kind==='video'?b.frames[clamp(local,0,b.frames.length-1)]:b.path;wanted.push(source);
      el.querySelectorAll('[data-media-slot="'+b.slot+'"]').forEach(node=>{if(node.getAttribute('href')!==source)node.setAttribute('href',source);});
    }return wanted;
  }
  function transition(el,s,t){
    const p=clamp(t/.3),nodes=el.querySelectorAll('.main-source,.support,.overlay');
    for(const node of nodes){node.style.opacity=s.transition==='fade'?String(p):'1';node.style.transform=s.transition==='slide'?`translateX(${65*(1-ease(p))}px)`:'none';
      node.style.clipPath=s.transition==='wipe'&&p<1?`inset(0 ${100*(1-ease(p))}% 0 0)`:'none';}
  }
  function showFlower(cue,t){
    const anchor=D.getElementById('flower-'+cue.id),el=anchor.firstElementChild;
    const local=t-cue.start_frame/FPS,duration=(cue.end_frame-cue.start_frame)/FPS;
    const visible=local>=0&&local<duration;anchor.style.display=visible?'block':'none';if(!visible){el.style.opacity='0';el.style.transform='translate(0px,0px) scale(1)';el.style.filter='blur(0px)';el.style.clipPath='none';return;}
    const raw=clamp(local/.32),p=ease(raw),exit=clamp((duration-local)/.18);let x=0,y=0,s=1,blur=0,clip='none';
    if(['slide_right','directional_blur_right','feather_wipe_right'].includes(cue.effect))x=-90*(1-p);
    if(cue.effect==='slide_left')x=90*(1-p);
    if(['slide_up','reveal_up','bounce_up'].includes(cue.effect))y=48*(1-p);
    if(cue.effect==='bounce_up')y-=Math.sin(raw*Math.PI*2)*18*(1-raw);
    if(cue.effect==='enlarge')s=.6+.4*p;
    if(cue.effect==='shrink')s=1.5-.5*p;
    if(cue.effect==='directional_blur_right')blur=18*(1-p);
    if(cue.effect==='reveal_up')clip=`inset(${100*(1-p)}% 0 0 0)`;
    if(cue.effect==='feather_wipe_right'){clip=`inset(0 ${100*(1-p)}% 0 0)`;blur=6*(1-p);}
    el.style.opacity=String(p*exit);el.style.transform=`translate(${x}px,${y}px) scale(${s})`;el.style.filter=`blur(${blur}px)`;el.style.clipPath=clip;
    // Recreate glyph paint at the absolute target scale. Retained text textures
    // otherwise differ after a reverse seek in Chromium, despite equal DOM.
    el.textContent=cue.text;
  }
  function applyFrame(f){
    frame=Math.round(clamp(f,0,plan.frames-1));const t=frame/FPS;
    const s=plan.scenes.find(v=>frame>=v.start_frame&&frame<v.end_frame);
    if(!s){errors.push('找不到当前镜头');return [];}
    const local=frame-s.start_frame;
    D.getElementById('main-media')?.removeAttribute('id');
    // Inactive scenes reset to their initial state as well: absolute seeking must
    // produce identical DOM, including hidden scenes, in either direction.
    for(const item of plan.scenes){
      const el=scenes.get(item.id),isActive=item.id===s.id,n=isActive?local:0;
      el.style.display=isActive?'block':'none';active={id:item.id,duration:(item.end_frame-item.start_frame)/FPS};
      el.querySelector('.main-source').setAttribute('viewBox',cropAt(item,n).join(' '));
      for(const node of el.querySelectorAll('[data-anim],[data-scroll-y],[data-count-to],[data-draw],[data-motion-path],[data-rotate-to],[data-scale-to],[data-progress]'))animateElement(node,n/FPS);
      for(const node of el.querySelectorAll('[data-highlight]')){const h=item.highlights[Number(node.dataset.highlight)],q=clamp((n-h.start_frame)/8);node.style.display=n>=h.start_frame&&n<h.end_frame?'':'none';node.setAttribute('width',String(h.rect[2]*q));}
      transition(el,item,n/FPS);if(!isActive)sourcesFor(item,0,el);
    }
    const el=scenes.get(s.id);el.querySelector('.main-wrap').id='main-media';active={id:s.id,duration:(s.end_frame-s.start_frame)/FPS};
    D.getElementById('background').style.backgroundPosition=`${-26.4*t}px 0px`;
    caption=plan.captions.find(v=>frame>=v.start_frame&&frame<v.end_frame)?.text||'';D.getElementById('caption').textContent=caption;
    for(const flower of plan.flowers)showFlower(flower,t);
    mediaReady=false;return sourcesFor(s,local,el);
  }
  async function decode(source){
    if(!imageCache.has(source)){const img=new Image();img.src=source;const promise=img.decode().then(()=>img);imageCache.set(source,promise);if(imageCache.size>96)imageCache.delete(imageCache.keys().next().value);}
    return imageCache.get(source);
  }
  window.seekFrame=async f=>{await window.ready;const target=Math.round(clamp(f,0,plan.frames-1));window.__timelines.main.time(target/FPS,false);const sources=applyFrame(target);await Promise.all(sources.map(decode));D.getElementById('root').getBoundingClientRect();mediaReady=true;return window.inspect();};
  window.inspect=()=>({frame,activeScene:active?.id,caption,mediaReady,fontsReady:D.fonts.status==='loaded',errors:[...errors],detail:{schema:plan?.schema_version,mainCrop:active?scenes.get(active.id).querySelector('.main-source').getAttribute('viewBox'):null}});
  window.ready=(async()=>{
    const res=await fetch('production/plan.json');if(!res.ok)throw new Error('无法读取计划');plan=await res.json();
    await Promise.all([D.fonts.load('60px YiyiSans'),D.fonts.load('84px YiyiTitle'),D.fonts.ready]);
    D.querySelectorAll('[data-scene-id]').forEach(el=>scenes.set(el.dataset.sceneId,el));
    for(const cue of plan.flowers){const a=D.createElement('div');a.className='flower-anchor '+cue.placement;a.id='flower-'+cue.id;a.style.top=({above:324,below:1346,overlay:995})[cue.placement]+'px';a.style.display='none';const e=D.createElement('span');e.className='flower';e.textContent=cue.text;e.dataset.checkText='true';a.append(e);D.getElementById('flowers').append(a);}
    D.querySelectorAll('[data-anim],[data-scroll-y],[data-count-to],[data-draw],[data-motion-path],[data-rotate-to],[data-scale-to],[data-progress]').forEach(prepare);
    const tl=gsap.timeline({paused:true});tl.to(clock,{time:plan.frames/FPS,duration:plan.frames/FPS,ease:'none',onUpdate:()=>applyFrame(Math.round(clock.time*FPS))});
    window.__timelines=window.__timelines||{};window.__timelines.main=tl;
    const sources=applyFrame(0);await Promise.all(sources.map(decode));mediaReady=true;return true;
  })().catch(e=>{errors.push(String(e));throw e;});
  window.addEventListener('hf-seek',event=>{const detail=event.detail||{};const seconds=Number(detail.time??detail.seconds??0);const promise=window.seekFrame(Math.round(seconds*FPS));if(typeof detail.waitUntil==='function')detail.waitUntil(promise);});
})();
