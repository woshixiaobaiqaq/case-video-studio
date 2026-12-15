// 玻璃大厅厚玻璃工厂：深色烟心衬底铺到边、细而清透的折射边、左上细高光线、入场扫光。
import {THREE,getHall,V,cl,P,lerp,eio,eout,back,COL} from './hall.js';

const H=()=>getHall();
/* ---------- material + geometry ---------- */
export function glassMat(o={}){const h=H();const m=new THREE.MeshPhysicalMaterial(Object.assign({color:0xffffff,metalness:0,roughness:.015,transmission:1,thickness:.2,ior:1.5,dispersion:.9,
 attenuationColor:new THREE.Color(0xc8d2da),attenuationDistance:4,clearcoat:1,clearcoatRoughness:0,specularIntensity:1,envMap:h.ENV,envMapIntensity:.5,envMapRotation:new THREE.Euler(.5,2.4,0),depthWrite:false},o));
 m.userData.rimK={value:1};
 m.onBeforeCompile=sh=>{sh.uniforms.uRimDir={value:h.rimDirView};sh.uniforms.uRimK=m.userData.rimK;
  sh.fragmentShader='uniform vec3 uRimDir;uniform float uRimK;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
  `#include <emissivemap_fragment>
   { vec3 vd=normalize(vViewPosition); float fr=1.-clamp(abs(dot(normal,vd)),0.,1.);
     float ln=smoothstep(.80,.97,fr); float side=clamp(dot(normal,uRimDir),0.,1.);
     totalEmissiveRadiance += vec3(.94,.97,1.)*uRimK*ln*(.07+1.9*pow(side,1.4)); }`)};
 m.customProgramCacheKey=()=>'rimglass';return m}
export function rrShape(w,h,r){const s=new THREE.Shape();const x0=-w/2,y0=-h/2;r=Math.min(r,w/2-1e-4,h/2-1e-4);
 s.moveTo(x0+r,y0);s.lineTo(x0+w-r,y0);s.quadraticCurveTo(x0+w,y0,x0+w,y0+r);s.lineTo(x0+w,y0+h-r);s.quadraticCurveTo(x0+w,y0+h,x0+w-r,y0+h);
 s.lineTo(x0+r,y0+h);s.quadraticCurveTo(x0,y0+h,x0,y0+h-r);s.lineTo(x0,y0+r);s.quadraticCurveTo(x0,y0,x0+r,y0);return s}
export function slabGeo(w,h,d,r,bev,shape){const s=shape||rrShape(w,h,r);
 const g=new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:8,curveSegments:shape?96:14});g.translate(0,0,-d/2);g.userData.shape=s;return g}
const proxyMat=new THREE.MeshBasicMaterial({colorWrite:false});
// glass mesh: a flat back-face proxy keeps transparent things behind from painting over it; layer 1 = glass depth pass for DOF
export function glassMesh(geo,mat){const m=new THREE.Mesh(geo,mat);m.castShadow=false; // glass casts no dark spot shadow (it would land behind the subtitles); use hall.contactShadow()
 geo.computeBoundingBox();
 const p=new THREE.Mesh(new THREE.ShapeGeometry(geo.userData.shape,12),proxyMat);p.position.z=geo.boundingBox.min.z;m.add(p);H().noReflect(p);m.layers.enable(1);return m}
export function canvasTex(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return [c,c.getContext('2d'),t]}
export function layer(w,h,tex,z){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false,fog:false}));
 m.position.z=z;m.renderOrder=3;H().noReflect(m);return m}
export function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
export function sweepPlane(w,h,z,round=false){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
 uniforms:{uP:{value:-1},uA:{value:.26},uC:{value:round?1:0}},vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform float uP;uniform float uA;uniform float uC;varying vec2 vU;void main(){float d=vU.x-uP+(vU.y-.5)*.32;float a=exp(-d*d*260.)*uA;
  float e=smoothstep(0.,.03,vU.x)*smoothstep(1.,.97,vU.x)*smoothstep(0.,.05,vU.y)*smoothstep(1.,.95,vU.y);if(uC>0.)e=smoothstep(.5,.46,length(vU-.5));gl_FragColor=vec4(vec3(1.)*a*e,1.);}`}));
 m.position.z=z;m.renderOrder=9;H().noReflect(m);return m}
export function setSweep(sp,f,a,d=30){const u=P(f,a,d);sp.material.uniforms.uP.value=u<=0||u>=1?-1:lerp(-.25,1.25,eio(u))}
export const FONT='"PingFang SC"';
export function gradFill(c,x0,x1,stops=['#a8d0f2','#94dcc0','#86d6b0']){const g=c.createLinearGradient(x0,0,x1,0);stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));return g}

/* ---------- panel ----------
 panel({w,h,radius=.13,depth=.18,bevel=.02,px=1000,backing=.965,inset=.022,sweep=true,content})
 content: undefined -> a canvas you draw into (p.ctx, logical size p.W x p.H, call p.update())
          THREE.Texture (image / video frames) -> shown full-bleed inside the rim
 Extra canvas layers at other depths: p.addLayer(z) -> {ctx,W,H,update}. Back layer = p.back (backing is drawn there; p.drawBacking(alpha)). */
export function panel(o={}){const h=H();const w=o.w??3.4,hh=o.h??1.56,r=o.radius??.13,d=o.depth??.18,bev=o.bevel??.02,inset=o.inset??.022,px=o.px??1000;
 const g=new THREE.Group();const mat=glassMat({thickness:d+2*bev});const mesh=glassMesh(slabGeo(w,hh,d,r,bev),mat);g.add(mesh);
 const iw=w-inset*2,ih=hh-inset*2;const W=px,HH=Math.round(px*ih/iw);const sc=o.scale??2;
 const mk=(z)=>{const [c,x,t]=canvasTex(W*sc,HH*sc);x.scale(sc,sc);const L=layer(iw,ih,t,z);g.add(L);return {ctx:x,W,H:HH,tex:t,mesh:L,canvas:c,update(){t.needsUpdate=true},clear(){x.save();x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);x.restore()}}};
 const backL=mk(-d/4);const rc=Math.max(0,(r-inset))/iw*W;
 const p={group:g,mesh,mat,w,h:hh,d,bev,W,H:HH,back:backL,layers:[backL],
  drawBacking(a=o.backing??.965){backL.clear();if(a>0){rr(backL.ctx,0,0,W,HH,rc);backL.ctx.fillStyle=`rgba(3,4,6,${a})`;backL.ctx.fill()}backL.update()},
  addLayer(z){const L=mk(z);p.layers.push(L);return L}};
 p.drawBacking();
 if(o.content&&o.content.isTexture){const m=layer(iw,ih,o.content,d/4-.01);g.add(m);p.media=m;p.setTexture=t=>{m.material.map=t;m.material.needsUpdate=true}}
 else{const L=p.addLayer(.03);Object.assign(p,{ctx:L.ctx,update:L.update,clear:L.clear,front:L})}
 if(o.sweep!==false){p.sweepMesh=sweepPlane(w,hh,d/2+bev+.002);g.add(p.sweepMesh);p.sweep=(f,a,dur=32)=>setSweep(p.sweepMesh,f,a,dur)}else p.sweep=()=>{};
 p.setThick=(k)=>{mat.thickness=(d+2*bev)*k};
 return p}

/* ---------- chip: small glass pill with dot + text ---------- */
export function chip({text='通过',tone='ok',w=.84,h=.31,font=64}={}){const p=panel({w,h,radius:h/2-.001,depth:.06,bevel:.01,inset:.012,px:320,backing:.0,sweep:false});
 const x=p.ctx;x.textBaseline='middle';const cy=p.H/2;const g=x.createRadialGradient(48,cy-2,2,52,cy,16);
 if(tone==='ok'){g.addColorStop(0,'#e8fff3');g.addColorStop(.5,'#86d6b0');g.addColorStop(1,'#4f9f7c')}else if(tone==='bad'){g.addColorStop(0,'#f0f2f5');g.addColorStop(.55,'#9aa0a8');g.addColorStop(1,'#5d636b')}else{g.addColorStop(0,'#fff');g.addColorStop(1,'#9cc4ea')}
 x.fillStyle=g;x.beginPath();x.arc(52,cy,14,0,Math.PI*2);x.fill();x.font=`700 ${font*p.H/112}px ${FONT}`;x.fillStyle='#fff';x.fillText(text,82,cy+2);p.update();p.mat.thickness=.08;return p}

/* ---------- readout plate: label + big number (optional mint gradient) ---------- */
export function readout({label='',value='',w=2.2,h=1.0,grad=true}={}){const p=panel({w,h,radius:.12,depth:.14,bevel:.018});
 p.set=(val=value,lab=label,alpha=1)=>{const x=p.ctx;p.clear();x.globalAlpha=alpha;x.textBaseline='alphabetic';x.font=`600 ${p.H*.16}px ${FONT}`;x.fillStyle='rgba(255,255,255,.72)';x.fillText(lab,p.W*.07,p.H*.3);
  x.font=`800 ${p.H*.46}px ${FONT}`;x.fillStyle=grad?gradFill(x,p.W*.07,p.W*.07+x.measureText(val).width):'#fff';x.fillText(val,p.W*.07,p.H*.82);x.globalAlpha=1;p.update()};
 p.set();return p}

/* ---------- quote card: typed lines + dark circle switch ----------
 lines:[{text,at,per,grad}] ; circleAt: frame the dark circle wipes in ; source text bottom-right.
 Lines with `group` 0 fade out when the circle comes in; group 1 types after it. */
export function quoteCard({w=3.9,h=1.48,lines=[],source='',circleAt=null,fs=72,markAt=null}={}){const p=panel({w,h,radius:.13,depth:.154,bevel:.018,px:1300});
 p.draw=(f)=>{const x=p.ctx,W=p.W,HH=p.H;p.clear();
  if(circleAt!=null){const sw=cl(P(f,circleAt,20));if(sw>0){const r=lerp(0,W*.6,eio(sw));x.save();rr(x,0,0,W,HH,40);x.clip();x.beginPath();x.arc(W/2,HH*.49,r,0,Math.PI*2);
   x.fillStyle=`rgba(1,2,3,${.78*(1-.2*eio(P(f,circleAt+30,24)))})`;x.fill();x.shadowColor='rgba(134,214,176,.8)';x.shadowBlur=14;x.lineWidth=2.2;x.strokeStyle='rgba(195,238,220,.95)';x.stroke();x.restore()}}
  const km=back(P(f,markAt??(lines[0]?.at??0)-20,16));if(km>0){x.save();x.translate(70,128);x.scale(.6+.4*km,.6+.4*km);x.fillStyle=gradFill(x,0,90,['#d2e7fb','#9fe3c4']);x.font='800 240px Georgia,"Songti SC",serif';x.textBaseline='alphabetic';x.fillText('“',-10,84);x.restore()}
  x.textBaseline='middle';const out=circleAt!=null?1-eio(P(f,circleAt+2,10)):1;
  lines.forEach(L=>{const alpha=(L.group===0)?out:1;if(alpha<=0)return;const size=L.fs??fs;x.font=`700 ${size}px ${FONT}`;let cx=L.x??150;const y=L.y;
   [...L.text].forEach((c,i)=>{const k=eout(P(f,L.at+i*(L.per??2.4),9));const cw=x.measureText(c).width+2;
    if(k>0){x.globalAlpha=k*alpha;x.fillStyle=L.grad?gradFill(x,L.x??150,(L.x??150)+size*L.text.length):'#fff';x.fillText(c,cx,y+(1-k)*14)}cx+=cw});x.globalAlpha=1});
  if(source){x.font=`500 22px ${FONT}`;x.fillStyle='rgba(255,255,255,.6)';x.textAlign='right';x.fillText(source,W-56,HH-42);x.textAlign='left'}
  p.update()};
 return p}

/* ---------- glass button (B5): thick rounded key that depresses ---------- */
export function button({label='通过',tone='ok',size=.9}={}){const p=panel({w:size,h:size,radius:size*.22,depth:size*.22,bevel:.025,px:400,backing:.9});
 const x=p.ctx;x.textBaseline='middle';x.textAlign='center';x.font=`800 ${p.H*.3}px ${FONT}`;x.fillStyle=tone==='ok'?gradFill(x,p.W*.25,p.W*.75):'#c9ced4';x.fillText(label,p.W/2,p.H/2);p.update();
 const inner=p.group;p.press=(k)=>{inner.scale.z=1-.35*k;inner.position.z=-p.d*.2*k};p.lock=(k)=>{p.layers.forEach(L=>L.mesh.material.color.setScalar(1-.6*k))};return p}

/* ---------- glass box (B9): hollow box with a fill level ---------- */
export function box({w=1.6,h=1.2,d=1.0,wall=.04,fillColor=COL.mint}={}){const h_=H();const g=new THREE.Group();const mat=glassMat({thickness:wall*2,roughness:.03});
 const parts=[[w,h,wall,0,0,d/2],[w,h,wall,0,0,-d/2],[wall,h,d,w/2,0,0],[wall,h,d,-w/2,0,0],[w,wall,d,0,-h/2,0]];
 parts.forEach(([a,b,c,x,y,z])=>{const m=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),mat);m.position.set(x,y,z);m.layers.enable(1);g.add(m)});
 const fm=new THREE.MeshStandardMaterial({color:fillColor,emissive:new THREE.Color(fillColor),emissiveIntensity:.6,transparent:true,opacity:.55,roughness:.3});
 const fill=new THREE.Mesh(new THREE.BoxGeometry(w-wall*2.2,1,d-wall*2.2),fm);fill.renderOrder=2;g.add(fill);
 const b={group:g,mat,fill,setFill(k){k=cl(k);fill.visible=k>.001;fill.scale.y=Math.max(.001,(h-wall)*k);fill.position.y=-h/2+wall/2+(h-wall)*k/2}};b.setFill(0);return b}

/* ---------- disc (avatar / round badge) ---------- */
export function disc({r=.4,tex=null,depth=.08,bevel=.014}={}){const g=new THREE.Group();const s=new THREE.Shape();s.absarc(0,0,r,0,Math.PI*2);
 const geo=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:8,curveSegments:96});geo.translate(0,0,-depth/2);geo.userData.shape=s;
 const mat=glassMat({thickness:.11});const m=glassMesh(geo,mat);g.add(m);
 let face=null;if(tex){face=new THREE.Mesh(new THREE.CircleGeometry(r*.9,64),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false,fog:false}));face.position.z=-.005;face.renderOrder=3;H().noReflect(face);g.add(face)}
 const sw=sweepPlane(r*2,r*2,depth/2+bevel+.006,true);g.add(sw);return {group:g,mesh:m,mat,face,sweepMesh:sw,sweep:(f,a,d=24)=>setSweep(sw,f,a,d)}}

/* ---------- frame-accurate video/image sequence texture ----------
 Pre-extract: ffmpeg -i clip.mp4 -q:v 3 dir/f_%04d.jpg  (served under http://hall.local/<path relative to the project root>)
 const vt=frames('/assets/xxx/f_%04d.jpg',{first:1,count:300}); await vt.set(localIndex) inside window.render. */
export function frames(pattern,{first=1,count=1e9}={}){const tex=new THREE.Texture();tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;let cur=-1;const cache=new Map();
 const url=i=>pattern.replace(/%0(\d)d/,(m,n)=>String(i).padStart(+n,'0'));
 const load=async i=>{if(cache.has(i))return cache.get(i);const r=await fetch(url(i));const bm=await createImageBitmap(await r.blob(),{imageOrientation:'flipY'});cache.set(i,bm);if(cache.size>8){const k=cache.keys().next().value;cache.get(k).close?.();cache.delete(k)}return bm};
 tex.flipY=false;
 return {tex,async set(i){i=Math.max(first,Math.min(first+count-1,Math.round(i)+first));if(i===cur)return;tex.image=await load(i);tex.needsUpdate=true;cur=i}}}
export async function image(url){const t=await new THREE.TextureLoader().loadAsync(url);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
