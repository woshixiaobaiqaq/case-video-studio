/* Seek-safe recipe functions. Pass the composition's single paused GSAP timeline. */
(function installValidatedExpressionRecipes(global){
  const all=(root,selector)=>Array.from(root.querySelectorAll(selector));
  const one=(root,selector)=>root.querySelector(selector);
  const assert=(condition,message)=>{if(!condition)throw new Error(message)};

  function featureTour(root,tl,plan){
    const camera=one(root,'[data-dvp-feature-world]');
    assert(camera&&plan&&plan.establish_camera,'featureTour requires a camera world and compiled plan');
    tl.set(camera,{x:plan.establish_camera.x,y:plan.establish_camera.y,scale:plan.establish_camera.scale,xPercent:0,yPercent:0},0);
    let previous=null;
    for(const focus of plan.focuses||[]){
      const hud=one(root,`[data-semantic-focus-id="${CSS.escape(focus.focus_id)}"]`);
      assert(hud,'featureTour HUD is missing');
      const timing=focus.timeline;
      if(previous)tl.to(previous,{opacity:0,duration:.16,ease:'power1.out'},Math.max(0,timing.camera_start-.16));
      tl.to(camera,{x:focus.camera.x,y:focus.camera.y,scale:focus.camera.scale,duration:timing.camera_duration,ease:'power3.inOut'},timing.camera_start);
      tl.fromTo(hud,{scale:.94,opacity:0},{scale:1,opacity:1,duration:.20,ease:'power3.out'},timing.hud_in_at);
      tl.to(hud,{opacity:0,duration:.16,ease:'power1.out'},Math.max(timing.hud_in_at+.70,timing.hud_out_at-.16));
      previous=hud;
    }
    if(plan.return_at!=null){
      tl.to(camera,{x:plan.establish_camera.x,y:plan.establish_camera.y,scale:plan.establish_camera.scale,duration:.62,ease:'power4.out'},plan.return_at);
      const verdict=one(root,'[data-dvp-verdict]');
      if(verdict)tl.fromTo(verdict,{y:22,opacity:0},{y:0,opacity:1,duration:.34,ease:'power3.out'},plan.verdict_at??plan.return_at+.58);
    }
  }

  function collectionCamera(root,tl,plan){
    const world=one(root,'[data-dvp-collection-world]');
    const panels=all(root,'[data-dvp-source-panel]');
    assert(world&&panels.length>=2&&panels.length<=4,'collectionCamera requires two to four source panels');
    tl.set(world,{x:plan.establish.x,y:plan.establish.y,scale:plan.establish.scale,xPercent:0,yPercent:0},0);
    tl.fromTo(panels,{opacity:0,scale:.94},{opacity:1,scale:1,duration:.32,stagger:.07,ease:'power3.out'},plan.enter_at??.12);
    for(const visit of plan.visits||[]){
      tl.to(world,{x:visit.x,y:visit.y,scale:visit.scale,duration:visit.duration??.72,ease:'power3.inOut'},visit.at);
    }
    if(plan.verdict_at!=null){
      const verdict=one(root,'[data-dvp-verdict]');
      if(verdict)tl.fromTo(verdict,{y:24,opacity:0},{y:0,opacity:1,duration:.36,ease:'power3.out'},plan.verdict_at);
    }
  }

  function dualBrollContrast(root,tl,{enterAt=.28,pushAt=.06,duration}){
    const cards=all(root,'[data-dvp-media-card]');
    const media=all(root,'[data-dvp-card-media]');
    assert(cards.length===2&&media.length===2,'dualBrollContrast requires exactly two cards and two media clips');
    tl.fromTo(cards,{y:34,opacity:0},{y:0,opacity:1,duration:.36,stagger:.16,ease:'power3.out'},enterAt);
    tl.fromTo(media,{scale:1.01},{scale:1.065,duration:Math.max(.8,duration-.12),ease:'none'},pushAt);
  }

  function multiBrollMatrix(root,tl,{enterAt=.28,duration,cueHits=[]}){
    const cards=all(root,'[data-dvp-media-card]');
    const media=all(root,'[data-dvp-card-media]');
    assert(cards.length>=4&&cards.length<=6&&media.length===cards.length,'multiBrollMatrix requires four to six one-to-one media cards');
    tl.fromTo(cards,{y:34,opacity:0},{y:0,opacity:1,duration:.36,stagger:Math.min(.20,Math.max(.09,duration*.015)),ease:'power3.out'},enterAt);
    tl.fromTo(media,{scale:1.01},{scale:1.055,duration:Math.max(.8,duration-.12),ease:'none'},.06);
    for(const hit of cueHits){
      const card=cards[hit.index];
      assert(card,'multiBrollMatrix cue index is outside the card list');
      tl.to(card,{scale:1.025,duration:.18,yoyo:true,repeat:1,ease:'power1.inOut'},hit.at);
    }
  }

  global.DVPValidatedRecipes={featureTour,collectionCamera,dualBrollContrast,multiBrollMatrix};
})(window);
