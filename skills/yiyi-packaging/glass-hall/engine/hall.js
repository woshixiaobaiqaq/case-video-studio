// 一亿·玻璃大厅引擎：圆形大厅 + 手机地面（createHall({phones:false}) 可关）+ 灯光预设 + 2x 超采样 + 景深（含玻璃深度）。
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
export {THREE};

/* ---------- small math kit ---------- */
export const V=(x,y,z)=>new THREE.Vector3(x,y,z);
export const cl=x=>x<0?0:x>1?1:x;
export const P=(f,a,d)=>(f-a)/d;                       // progress of frame f in [a, a+d]
export const lerp=(a,b,k)=>a+(b-a)*k;
export const vlerp=(a,b,k)=>a.clone().lerp(b,k);
export const eio=x=>{x=cl(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2};
export const eout=x=>{x=cl(x);return 1-Math.pow(1-x,3)};
export const ein=x=>{x=cl(x);return x*x*x};
export const back=x=>{x=cl(x);if(x>=1)return 1;const c=1.45;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2)};
export const rnd=i=>{const x=Math.sin(i*127.1+3.3)*43758.5453;return x-Math.floor(x)};
export const COL={mint:0x86d6b0,mintHi:0xb7e1d1,mist:0x9cc4ea,grey:0x9aa0a8,warmRed:0xe07a5f,white:0xffffff};
export const Q=new URLSearchParams(location.search);

let HALL=null;export const getHall=()=>HALL;

export function createHall(opt={}){
 const PR=Number(Q.get('pr')||opt.pr||2), W=1920, H=1080;
 let cv=document.getElementById('gl');
 if(!cv){cv=document.createElement('canvas');cv.id='gl';document.body.prepend(cv)}
 cv.style.cssText='position:absolute;left:0;top:0;width:1920px;height:1080px';
 const R=new THREE.WebGLRenderer({canvas:cv,antialias:false,preserveDrawingBuffer:true});
 R.setPixelRatio(PR);R.setSize(W,H,false);R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.08;R.outputColorSpace=THREE.SRGBColorSpace;
 R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;
 if('transmissionResolutionScale' in R)R.transmissionResolutionScale=1;
 const RW=W*PR,RH=H*PR;
 const rt=new THREE.WebGLRenderTarget(RW,RH,{type:THREE.HalfFloatType,samples:4,depthTexture:new THREE.DepthTexture(RW,RH,THREE.FloatType)});
 const rtG=new THREE.WebGLRenderTarget(RW,RH,{depthTexture:new THREE.DepthTexture(RW,RH,THREE.FloatType)});
 const depthOnly=new THREE.MeshBasicMaterial();
 const S=new THREE.Scene();S.background=new THREE.Color(0x040405);S.fog=new THREE.FogExp2(0x040405,.034);
 const pm=new THREE.PMREMGenerator(R);const ENV=pm.fromScene(new RoomEnvironment(),.04).texture;
 const cam=new THREE.PerspectiveCamera(34,W/H,.1,80);
 const rimDirView=new THREE.Vector3();const RIMW=V(-1,1.15,.35).normalize();

 function tileGeo(w,h,dep,r,bt,bs){const sh=new THREE.Shape();
  sh.moveTo(-w/2+r,-h/2);sh.lineTo(w/2-r,-h/2);sh.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);sh.lineTo(w/2,h/2-r);sh.quadraticCurveTo(w/2,h/2,w/2-r,h/2);
  sh.lineTo(-w/2+r,h/2);sh.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);sh.lineTo(-w/2,-h/2+r);sh.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);
  const g=new THREE.ExtrudeGeometry(sh,{depth:dep,bevelEnabled:true,bevelThickness:bt,bevelSize:bs,bevelSegments:4,curveSegments:6});g.userData.shape=sh;return g}
 const m4=new THREE.Matrix4(),q4=new THREE.Quaternion(),s4=new THREE.Vector3(1,1,1);

 /* ---------- wall of shelves ---------- */
 const WR=12.2,NCOL=76,NROW=14;
 const wallMat=new THREE.MeshStandardMaterial({color:0x4a4d54,metalness:.55,roughness:.42});
 const seamMat=new THREE.MeshBasicMaterial({color:new THREE.Color(0x9fb8d0).multiplyScalar(.55),toneMapped:false});
 {const g=tileGeo(.94,.36,.45,.1,.05,.04);g.translate(0,0,-.25);
  const im=new THREE.InstancedMesh(g,wallMat,NCOL*NROW);im.receiveShadow=true;let k=0;const dots=[];
  for(let c=0;c<NCOL;c++){const a=c/NCOL*Math.PI*2;for(let r=0;r<NROW;r++){
   const p=V(Math.sin(a)*WR,.32+r*.46,Math.cos(a)*WR);q4.setFromAxisAngle(V(0,1,0),a+Math.PI);m4.compose(p,q4,s4);im.setMatrixAt(k++,m4);
   if(rnd(c*31+r*7)<.16)dots.push([a,p.y])}}
  S.add(im);
  const dg=new THREE.SphereGeometry(.028,8,6);const dm=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const di=new THREE.InstancedMesh(dg,dm,dots.length);dots.forEach(([a,y],i)=>{const rr=WR-.74;m4.makeTranslation(Math.sin(a+.012)*rr+Math.cos(a)*.36,y-.06,Math.cos(a+.012)*rr-Math.sin(a)*.36);di.setMatrixAt(i,m4);
   di.setColorAt(i,new THREE.Color(rnd(i)<.5?COL.mint:COL.mist).multiplyScalar(.9+rnd(i+9)*.8))});S.add(di);
  const sg=new THREE.BoxGeometry(.035,NROW*.46,.035);
  for(let c=0;c<NCOL;c+=4){const a=(c+.5)/NCOL*Math.PI*2;const m=new THREE.Mesh(sg,seamMat);m.position.set(Math.sin(a)*(WR-.45),NROW*.46/2+.1,Math.cos(a)*(WR-.45));S.add(m)}
  const ceil=new THREE.Mesh(new THREE.RingGeometry(0,WR+1,64),new THREE.MeshStandardMaterial({color:0x08080a,roughness:.9,side:THREE.DoubleSide}));ceil.rotation.x=Math.PI/2;ceil.position.y=NROW*.46+.4;S.add(ceil)}

 /* ---------- floor: base, reflective plaza, overlays (all drawn BEFORE glass) ---------- */
 const PLAZA=5.0;
 const base=new THREE.Mesh(new THREE.CircleGeometry(30,64),new THREE.MeshStandardMaterial({color:0x08080a,roughness:.9}));base.rotation.x=-Math.PI/2;base.position.y=-.08;base.receiveShadow=true;S.add(base);
 const mirror=new Reflector(new THREE.CircleGeometry(PLAZA,96),{textureWidth:W*PR,textureHeight:H*PR,color:0x8a8f96,clipBias:.003});
 mirror.rotation.x=-Math.PI/2;S.add(mirror);
 // things that must not appear mirrored (dark panel backings, text): hidden while the mirror renders.
 // This removes the dark reflected slab that used to sit behind the subtitles.
 const noRefl=new Set();const _mob=mirror.onBeforeRender;
 mirror.onBeforeRender=function(...a){const hid=[];noRefl.forEach(o=>{if(o.visible){o.visible=false;hid.push(o)}});_mob.apply(this,a);hid.forEach(o=>o.visible=true)};
 const opaqueBlend={transparent:false,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor};
 const plC=document.createElement('canvas');plC.width=plC.height=512;{const x=plC.getContext('2d');const g=x.createRadialGradient(256,256,0,256,256,256);
  g.addColorStop(0,'rgba(255,255,255,.55)');g.addColorStop(.75,'rgba(255,255,255,.7)');g.addColorStop(.97,'rgba(255,255,255,.95)');g.addColorStop(1,'rgba(255,255,255,1)');x.fillStyle=g;x.fillRect(0,0,512,512)}
 const plaza=new THREE.Mesh(new THREE.CircleGeometry(PLAZA+.02,96),new THREE.MeshLambertMaterial(Object.assign({color:0x08080a,alphaMap:new THREE.CanvasTexture(plC)},opaqueBlend)));
 plaza.rotation.x=-Math.PI/2;plaza.position.y=.004;plaza.receiveShadow=true;plaza.renderOrder=1;S.add(plaza);
 // subtitle band: the plaza cover goes fully opaque below screen y=880 so no reflected shape can sit behind the subtitles
 plaza.material.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <alphamap_fragment>',
  `#include <alphamap_fragment>
   diffuseColor.a=max(diffuseColor.a,smoothstep(800.,880.,(${H*PR}.-gl_FragCoord.y)/${PR}.));`)};
 const ringLine=new THREE.Mesh(new THREE.RingGeometry(3.9,3.92,128),new THREE.MeshBasicMaterial({color:new THREE.Color(COL.mint).multiplyScalar(.22),toneMapped:false,depthWrite:false}));
 ringLine.rotation.x=-Math.PI/2;ringLine.position.y=.008;ringLine.renderOrder=2;S.add(ringLine);
 // plaza spill: lit phones near the plaza edge glow softly into the black mirror
 const NB=128;const spillData=new Uint8Array(NB*4);const spillTex=new THREE.DataTexture(spillData,NB,1,THREE.RGBAFormat);spillTex.wrapS=THREE.RepeatWrapping;spillTex.magFilter=spillTex.minFilter=THREE.LinearFilter;spillTex.needsUpdate=true;
 const spill=new THREE.Mesh(new THREE.CircleGeometry(PLAZA,128),new THREE.ShaderMaterial({transparent:false,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  uniforms:{tS:{value:spillTex},uK:{value:1}},vertexShader:`varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D tS;uniform float uK;varying vec2 vP;void main(){float r=length(vP);float a=atan(vP.y,vP.x)/6.2831853+.5;vec3 c=texture2D(tS,vec2(a,.5)).rgb;
   float k=pow(smoothstep(1.8,${PLAZA.toFixed(1)},r),2.4);gl_FragColor=vec4(c*k*uK*.9,1.);}`}));
 spill.rotation.x=-Math.PI/2;spill.position.y=.01;spill.renderOrder=3;S.add(spill);

 /* ---------- phone floor (instanced) ---------- */
 const floor=(()=>{
  const PW=.46,PH=.92,DX=.6,DZ=1.06;const ph=[];
  for(let i=-20;i<=20;i++)for(let j=-12;j<=12;j++){const x=i*DX+(j%2?DX/2:0),z=j*DZ;const r=Math.hypot(x,z);if(r>PLAZA+.35&&r<11.4)ph.push({x,z,r,a:Math.atan2(-z,x),y:rnd(ph.length)*.03})}
  const n=ph.length;
  const body=tileGeo(PW,PH,.035,.075,.012,.012);body.rotateX(-Math.PI/2);
  const frameMat=new THREE.MeshStandardMaterial({color:0x5b5f67,metalness:.9,roughness:.28});
  const bodyM=new THREE.InstancedMesh(body,frameMat,n);bodyM.castShadow=bodyM.receiveShadow=true;
  const scrShape=(()=>{const w=PW-.05,h=PH-.06,r=.06,s=new THREE.Shape();s.moveTo(-w/2+r,-h/2);s.lineTo(w/2-r,-h/2);s.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);s.lineTo(w/2,h/2-r);s.quadraticCurveTo(w/2,h/2,w/2-r,h/2);
   s.lineTo(-w/2+r,h/2);s.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);s.lineTo(-w/2,-h/2+r);s.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);return s})();
  const scrG=new THREE.ShapeGeometry(scrShape,6);{const uv=scrG.attributes.uv,pos=scrG.attributes.position;const w=PW-.05,h=PH-.06;for(let i=0;i<uv.count;i++)uv.setXY(i,pos.getX(i)/w+.5,pos.getY(i)/h+.5)}scrG.rotateX(-Math.PI/2);
  // faint diagonal glint on idle glass screens
  const gC=document.createElement('canvas');gC.width=64;gC.height=128;{const x=gC.getContext('2d');const g=x.createLinearGradient(0,0,64,128);g.addColorStop(0,'rgb(10,11,13)');g.addColorStop(.42,'rgb(10,11,13)');g.addColorStop(.5,'rgb(30,33,38)');g.addColorStop(.58,'rgb(10,11,13)');g.addColorStop(1,'rgb(6,7,8)');x.fillStyle=g;x.fillRect(0,0,64,128)}
  const glintTex=new THREE.CanvasTexture(gC);glintTex.colorSpace=THREE.SRGBColorSpace;
  // lit screen: soft gradient (brighter top, dim edges) so it reads as a glowing phone screen, not a flat slab
  const lC=document.createElement('canvas');lC.width=64;lC.height=128;{const x=lC.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,64,128);
   const g=x.createLinearGradient(0,0,0,128);g.addColorStop(0,'rgb(120,120,120)');g.addColorStop(.35,'rgb(205,205,205)');g.addColorStop(1,'rgb(70,70,70)');x.fillStyle=g;x.beginPath();x.roundRect(5,6,54,116,8);x.fill();
   x.globalCompositeOperation='multiply';const r=x.createRadialGradient(32,50,4,32,64,70);r.addColorStop(0,'#fff');r.addColorStop(1,'#555');x.fillStyle=r;x.fillRect(0,0,64,128);
   x.globalCompositeOperation='source-over';x.fillStyle='rgba(0,0,0,.55)';x.fillRect(12,16,40,5);x.fillRect(12,28,28,4);x.fillRect(12,96,40,10)}
  const litTex=new THREE.CanvasTexture(lC);
  const scrMat=new THREE.MeshPhysicalMaterial({color:0x020203,metalness:0,roughness:.1,clearcoat:1,clearcoatRoughness:.04,envMap:ENV,envMapIntensity:.6,emissive:0xffffff,emissiveMap:glintTex,emissiveIntensity:1});
  const scrM=new THREE.InstancedMesh(scrG,scrMat,n);scrM.receiveShadow=true;
  const glowMat=new THREE.MeshBasicMaterial({color:0xffffff,map:litTex,toneMapped:false,transparent:false,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2});
  const glowM=new THREE.InstancedMesh(scrG,glowMat,n);glowM.renderOrder=1;
  const hc=document.createElement('canvas');hc.width=hc.height=128;{const x=hc.getContext('2d');const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,.9)');g.addColorStop(.35,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)}
  const haloG=new THREE.PlaneGeometry(PW*2.6,PH*1.9);haloG.rotateX(-Math.PI/2);
  const haloM=new THREE.InstancedMesh(haloG,new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(hc),toneMapped:false,transparent:false,depthWrite:false,blending:THREE.AdditiveBlending}),n);haloM.renderOrder=2;
  const c0=new THREE.Color(0);
  ph.forEach((p,k)=>{m4.makeTranslation(p.x,p.y,p.z);bodyM.setMatrixAt(k,m4);m4.makeTranslation(p.x,p.y+.049,p.z);scrM.setMatrixAt(k,m4);
   m4.makeTranslation(p.x,p.y+.051,p.z);glowM.setMatrixAt(k,m4);m4.makeTranslation(p.x,p.y+.06,p.z);haloM.setMatrixAt(k,m4);glowM.setColorAt(k,c0);haloM.setColorAt(k,c0)});
  S.add(bodyM,scrM,glowM,haloM);
  if(opt.phones===false)[bodyM,scrM,glowM,haloM].forEach(m=>m.visible=false);   // 不需要手机阵时关掉，只留黑色反光广场
  const tmp=new THREE.Color();const acc=new Float32Array(NB*3);
  const api={phones:ph,count:n,PW,PH,body:bodyM,screen:scrM,
   // fn(i,x,z,phone) -> null | {color, k}  (k: 0..~2 intensity)
   setLight(fn){acc.fill(0);for(let i=0;i<n;i++){const p=ph[i];const o=fn(i,p.x,p.z,p);
     if(!o||!(o.k>0)){glowM.setColorAt(i,c0);haloM.setColorAt(i,c0);continue}
     tmp.set(o.color??COL.mint).multiplyScalar(o.k*.34);glowM.setColorAt(i,tmp);tmp.multiplyScalar(.38);haloM.setColorAt(i,tmp);
     if(p.r<PLAZA+2.2){const w=(1-(p.r-PLAZA)/2.2)*.5;const b=Math.floor(((p.a/6.2831853+.5)%1)*NB);
      for(let d=-3;d<=3;d++){const bb=(b+d+NB)%NB;const ww=w*Math.exp(-d*d/5);acc[bb*3]+=tmp.r*ww;acc[bb*3+1]+=tmp.g*ww;acc[bb*3+2]+=tmp.b*ww}}}
    glowM.instanceColor.needsUpdate=haloM.instanceColor.needsUpdate=true;
    for(let b=0;b<NB;b++){spillData[b*4]=Math.min(255,acc[b*3]*255);spillData[b*4+1]=Math.min(255,acc[b*3+1]*255);spillData[b*4+2]=Math.min(255,acc[b*3+2]*255);spillData[b*4+3]=255}spillTex.needsUpdate=true},
   off(){api.setLight(()=>null)},
   // ring wave from a floor point: lights phones as the front passes, then settles to `hold` level
   wave(f,{center=V(0,0,0),start=0,speed=.25,width=1.2,color=COL.mint,hold=.85,flash=1.8}={}){return (i,x,z)=>{const d=Math.hypot(x-center.x,z-center.z);const front=(f-start)*speed;
     if(front<d)return null;const u=(front-d)/width;return {color,k:hold+(flash-hold)*Math.exp(-u*u*2)}}},
   // nearest phones to a floor point (for "light a few")
   // sparse scatter of n phones around a floor point (deterministic), for verdict lights
   scatter(x,z,n,{radius=2.6,seed=1}={}){const c=ph.map((p,i)=>[i,Math.hypot(p.x-x,p.z-z)]).filter(a=>a[1]<radius).sort((a,b)=>rnd(a[0]*7.3+seed)-rnd(b[0]*7.3+seed));const out=[];for(const a of c){if(out.every(j=>Math.hypot(ph[j].x-ph[a[0]].x,ph[j].z-ph[a[0]].z)>.9))out.push(a[0]);if(out.length>=n)break}return out},
   nearest(x,z,count){return ph.map((p,i)=>[i,Math.hypot(p.x-x,p.z-z)]).sort((a,b)=>a[1]-b[1]).slice(0,count).map(a=>a[0])},
   // grey reject flash envelope for frame f starting at a
   flash(f,a,d=8){const u=P(f,a,d);return u<0||u>1?0:Math.sin(Math.PI*u)}};
  api.off();return api})();

 /* ---------- lights ---------- */
 const spot=new THREE.SpotLight(0xffffff,250,32,.40,.8,1.6);spot.position.set(-.4,13.5,.2);spot.target.position.set(0,0,0);spot.castShadow=true;spot.shadow.mapSize.set(2048,2048);spot.shadow.bias=-.0004;S.add(spot,spot.target);
 const coneMat=new THREE.ShaderMaterial({transparent:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,toneMapped:false,
  uniforms:{uA:{value:.055},uC:{value:new THREE.Color(.85,.9,1)}},vertexShader:`varying float vY;varying vec3 vN;varying vec3 vV;void main(){vY=uv.y;vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`uniform float uA;uniform vec3 uC;varying float vY;varying vec3 vN;varying vec3 vV;void main(){float f=pow(abs(dot(vN,vV)),1.6);float h=smoothstep(0.,.35,vY)*(1.-smoothstep(.85,1.,vY));gl_FragColor=vec4(uC*uA*f*h,1.);}`});
 const cone=new THREE.Mesh(new THREE.CylinderGeometry(.35,4.4,13.3,64,1,true),coneMat);cone.position.set(-.2,6.7,.1);cone.renderOrder=3;S.add(cone);
 const rim=new THREE.DirectionalLight(0xbfd4ff,.8);rim.position.set(2,5,-14);S.add(rim);
 const key=new THREE.DirectionalLight(0xffffff,.55);key.position.set(-7,10,8);S.add(key,key.target);
 const hemi=new THREE.HemisphereLight(0x9aa3b5,0x050506,.05);S.add(hemi);
 const PRESETS={
  default:{spot:[0xffffff,250,.40],cone:[.055,0xd9e6ff],rim:[0xbfd4ff,.8],key:.55,hemi:.05,seam:[0x9fb8d0,.55],wall:0x4a4d54,fog:[0x040405,.034],exp:1.08},
  warm:{spot:[0xffc48e,270,.30],cone:[.075,0xffd2a6],rim:[0xffd8b0,.12],key:.12,hemi:.02,seam:[0xb89a80,.16],wall:0x3a3836,fog:[0x050403,.045],exp:1.02},
  cold:{spot:[0xbcd2ff,150,.36],cone:[.035,0xa9c4ff],rim:[0x9fbaff,.9],key:.28,hemi:.03,seam:[0x7f9cc8,.38],wall:0x3c4250,fog:[0x030407,.042],exp:.92}};
 const pc=(a,b,k)=>new THREE.Color(a).lerp(new THREE.Color(b),k);
 // preset(name) or preset(a,b,k) to blend two presets (for slow light changes)
 function preset(a,b=a,k=0){const A=PRESETS[a],B=PRESETS[b];const L=(x,y)=>lerp(x,y,k);
  spot.color.copy(pc(A.spot[0],B.spot[0],k));spot.intensity=L(A.spot[1],B.spot[1]);spot.angle=L(A.spot[2],B.spot[2]);
  coneMat.uniforms.uA.value=L(A.cone[0],B.cone[0]);coneMat.uniforms.uC.value.copy(pc(A.cone[1],B.cone[1],k));
  rim.color.copy(pc(A.rim[0],B.rim[0],k));rim.intensity=L(A.rim[1],B.rim[1]);key.intensity=L(A.key,B.key);hemi.intensity=L(A.hemi,B.hemi);
  seamMat.color.copy(pc(A.seam[0],B.seam[0],k)).multiplyScalar(L(A.seam[1],B.seam[1]));wallMat.color.copy(pc(A.wall,B.wall,k));
  S.fog.color.copy(pc(A.fog[0],B.fog[0],k));S.background.copy(S.fog.color);S.fog.density=L(A.fog[1],B.fog[1]);R.toneMappingExposure=L(A.exp,B.exp)}
 preset(opt.preset||'default');

 /* ---------- DOF composite (scene depth + glass depth) ---------- */
 const dofMat=new THREE.ShaderMaterial({uniforms:{tC:{value:rt.texture},tD:{value:rt.depthTexture},tG:{value:rtG.depthTexture},uF:{value:8},uR:{value:.5},uK:{value:3.2},uMax:{value:9*PR},uN:{value:.1},uFar:{value:80},uRes:{value:new THREE.Vector2(RW,RH)},uPR:{value:PR}},
  vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`#include <common>
  #include <packing>
  uniform sampler2D tC;uniform sampler2D tD;uniform sampler2D tG;uniform float uF,uR,uK,uMax,uN,uFar,uPR;uniform vec2 uRes;varying vec2 vU;
  float vz(vec2 uv){float d=min(texture2D(tD,uv).x,texture2D(tG,uv).x);return -perspectiveDepthToViewZ(d,uN,uFar);}
  float coc(float z){return clamp(max(abs(z-uF)-uR,0.)/z*uK*10.*uPR,0.,uMax);}
  void main(){float z=vz(vU);float c=coc(z);vec4 acc=vec4(texture2D(tC,vU).rgb,1.);
   if(c>.6*uPR){for(int i=1;i<64;i++){float fi=float(i);float r=sqrt(fi/64.)*c;float a=fi*2.39996;vec2 o=vec2(cos(a),sin(a))*r/uRes;
     float zs=vz(vU+o);float cs=coc(zs);float w=(zs<z-.3)?smoothstep(r-uPR,r+uPR,cs):1.;acc+=vec4(texture2D(tC,vU+o).rgb*w,w);}}
   gl_FragColor=vec4(acc.rgb/acc.a,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,depthTest:false,depthWrite:false});
 const fsS=new THREE.Scene();fsS.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),dofMat));const fsC=new THREE.OrthographicCamera(-1,1,1,-1,0,1);

 /* ---------- contact shadows ---------- */
 const blobC=document.createElement('canvas');blobC.width=blobC.height=128;{const x=blobC.getContext('2d');const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(.6,'rgba(0,0,0,.45)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,128,128)}
 const blobTex=new THREE.CanvasTexture(blobC);
 // contactShadow(): returns fn(obj, width, visible) to call each frame; soft, small, drawn before glass
 function contactShadow(){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial(Object.assign({map:blobTex,opacity:.5,toneMapped:false},opaqueBlend)));m.rotation.x=-Math.PI/2;m.renderOrder=2;S.add(m);
  return (obj,w,vis=true)=>{m.visible=vis&&obj.visible;if(!m.visible)return;const p=obj.getWorldPosition(new THREE.Vector3());const h=Math.max(.05,p.y);m.position.set(p.x,.012,p.z);
   const k=1/(1+h*.55);m.scale.set(w*(1.1-.3*k),.42*(1.2-.4*k),1);
   // only near the floor (floating panels cast none), and never inside the subtitle band (screen y > 840)
   const near=1-Math.min(1,Math.max(0,(h-.35)/.6));_v.copy(m.position).project(cam);const sy=(1-_v.y)/2*H;const band=1-Math.min(1,Math.max(0,(sy-800)/60));
   m.material.opacity=.55*k*near*band;m.visible=m.material.opacity>.003}}

 /* ---------- safe-area tracking: nothing below y=880 ---------- */
 const tracked=[];const _b=new THREE.Box3(),_v=new THREE.Vector3();
 function track(obj,name=obj.name||'obj',{margin=true}={}){tracked.push([obj,name]);if(!margin)obj.userData.margin=false;return obj}
 function safeCheck(limit=880){const bad=[];for(const [o,name] of tracked){if(!o.visible)continue;let vis=true;o.traverseAncestors(a=>{if(!a.visible)vis=false});if(!vis)continue;
   _b.setFromObject(o);if(_b.isEmpty())continue;let maxY=-1e9;
   let x0=1e9,x1=-1e9;for(let i=0;i<8;i++){_v.set(i&1?_b.max.x:_b.min.x,i&2?_b.max.y:_b.min.y,i&4?_b.max.z:_b.min.z).project(cam);if(_v.z<1){maxY=Math.max(maxY,(1-_v.y)/2*H);const x=(_v.x+1)/2*W;x0=Math.min(x0,x);x1=Math.max(x1,x)}}
   if(maxY>limit)bad.push([name,Math.round(maxY)]);
   // side margins (soft rule, >=60px): objects tagged {margin:false} in track() are exempt (e.g. things that deliberately fly out)
   const MG=Number(Q.get("mg")||60);if(o.userData.margin!==false&&(x0<MG||x1>W-MG))_margin.push([name,Math.round(x0),Math.round(x1)])}return bad}
 const _margin=[];

 /* ---------- per-frame render ---------- */
 // focus: Vector3 | Object3D | distance number; range: in-focus half-depth (world units)
 function render({focus=null,range=.5,dof=true}={}){
  cam.updateMatrixWorld(true);rimDirView.copy(RIMW).transformDirection(cam.matrixWorldInverse);
  let fd=8;if(typeof focus==='number')fd=focus;else if(focus&&focus.isVector3)fd=focus.distanceTo(cam.position);else if(focus&&focus.isObject3D)fd=focus.getWorldPosition(new THREE.Vector3()).distanceTo(cam.position);
  dofMat.uniforms.uF.value=fd;dofMat.uniforms.uR.value=range;dofMat.uniforms.uMax.value=(dof&&Q.get('nodof')!=='1')?9*PR:0;
  R.setRenderTarget(rt);R.render(S,cam);
  const bg=S.background,fg=S.fog;S.background=null;S.fog=null;S.overrideMaterial=depthOnly;cam.layers.set(1);R.shadowMap.autoUpdate=false;
  R.setRenderTarget(rtG);R.setClearColor(0,0);R.clear();R.render(S,cam);S.overrideMaterial=null;S.background=bg;S.fog=fg;cam.layers.set(0);R.shadowMap.autoUpdate=true;
  R.setRenderTarget(null);R.render(fsS,fsC);
  _margin.length=0;window.__safe=safeCheck();window.__margin=_margin.slice()}

 // on-screen size check for type: rect of an object in 1920x1080 px ({x0,y0,x1,y1,w,h}); a canvas font of F px in a panel of logical width W
 // that spans rect.w on screen renders at F*rect.w/W px. Targets: table body >=40, chips >=28, quotes >=64.
 function screenRect(obj){_b.setFromObject(obj);let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=0;i<8;i++){_v.set(i&1?_b.max.x:_b.min.x,i&2?_b.max.y:_b.min.y,i&4?_b.max.z:_b.min.z).project(cam);
  const x=(_v.x+1)/2*W,y=(1-_v.y)/2*H;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}return {x0,y0,x1,y1,w:x1-x0,h:y1-y0}}
 HALL={screenRect,THREE,R,S,cam,ENV,PR,rimDirView,floor,spot,cone,coneMat,rim,key,hemi,mirror,plaza,ringLine,spill,wallMat,seamMat,PRESETS,preset,render,track,safeCheck,contactShadow,
  noReflect:o=>{noRefl.add(o);return o},opaqueBlend,PLAZA,WR,
  ready:async()=>{await document.fonts.ready;window.__ready=true}};
 return HALL}
