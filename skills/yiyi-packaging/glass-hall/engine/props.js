// 通用材质包：皮革、拉丝金属、玻璃、陶瓷、纸。各组用它自己搭道具（产品、礼盒、机柜…）。
import {THREE,getHall,rnd} from './hall.js';
import {glassMat} from './glass.js';
function noiseCanvas(size,fn){const c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d');const im=x.createImageData(size,size);
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){const v=fn(i,j);const k=(j*size+i)*4;im.data[k]=im.data[k+1]=im.data[k+2]=v;im.data[k+3]=255}x.putImageData(im,0,0);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t}
let _leather,_brushed,_paper;
const leatherTex=()=>_leather||(_leather=noiseCanvas(256,(i,j)=>{const a=rnd(i*7+j*911),b=rnd(((i>>2)*31+(j>>2)*57));return 150+70*(a*.45+b*.55)-40*(Math.sin(i*.9+b*6)*Math.sin(j*.8)>.6?1:0)}));
const brushedTex=()=>_brushed||(_brushed=noiseCanvas(256,(i,j)=>140+90*rnd(j*13.1+Math.floor(i/64))*.6+40*rnd(j*3.7)));
const paperTex=()=>_paper||(_paper=noiseCanvas(256,(i,j)=>225+25*rnd(i*3+j*1013)-10*rnd((i>>3)+(j>>1)*97)));
export const mat={
 leather:({color=0x5a3a2a,repeat=3}={})=>{const t=leatherTex().clone();t.repeat.set(repeat,repeat);t.needsUpdate=true;
  return new THREE.MeshPhysicalMaterial({color,roughness:.62,roughnessMap:t,bumpMap:t,bumpScale:.6,sheen:.6,sheenRoughness:.5,sheenColor:new THREE.Color(0x8a6a55),clearcoat:.15,clearcoatRoughness:.5,envMap:getHall().ENV,envMapIntensity:.35})},
 brushed:({color=0xb8bcc2,repeat=2}={})=>{const t=brushedTex().clone();t.repeat.set(repeat,repeat*.2);t.needsUpdate=true;
  return new THREE.MeshPhysicalMaterial({color,metalness:1,roughness:.32,roughnessMap:t,anisotropy:.8,envMap:getHall().ENV,envMapIntensity:.9})},
 glass:(o={})=>glassMat(o),
 ceramic:({color=0xf2efe9}={})=>new THREE.MeshPhysicalMaterial({color,roughness:.28,clearcoat:.7,clearcoatRoughness:.12,envMap:getHall().ENV,envMapIntensity:.5}),
 paper:({color=0xeeeae2}={})=>new THREE.MeshStandardMaterial({color,roughness:.95,map:paperTex(),bumpMap:paperTex(),bumpScale:.15}),
 emissive:(color,k=1)=>new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(k),toneMapped:false})};
