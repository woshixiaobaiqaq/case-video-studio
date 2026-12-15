// 关键帧镜头：位置 / 目标 / 焦点按口播帧号打点，样条平滑，不停顿；附 orbit / push / crane / 构图辅助。
import {THREE,V,cl,lerp,eio} from './hall.js';
const toV=p=>p.isVector3?p:(p.isObject3D?p.getWorldPosition(new THREE.Vector3()):V(p[0],p[1],p[2]));
// position on a horizontal orbit around target: yaw in degrees (0 = +z side), dist, height (absolute y)
export const orbit=(target,dist,yawDeg=0,height=2.75)=>{const t=toV(target),a=THREE.MathUtils.degToRad(yawDeg);return V(t.x+Math.sin(a)*dist,height,t.z+Math.cos(a)*dist)};
// distance at which an object of width w fills `fill` (0..1) of the frame width
export const fitDist=(w,fill=.6,fov=34,aspect=16/9)=>{const hf=2*Math.atan(Math.tan(THREE.MathUtils.degToRad(fov)/2)*aspect);return (w/2)/(Math.tan(hf/2)*fill)};
// put the camera in front of a panel/object (its +z faces the camera) so its width fills `fill`; returns {pos,target}
export function framePanel(obj,{w,fill=.6,up=.12,fov=34}={}){obj.updateMatrixWorld(true);const c=obj.getWorldPosition(new THREE.Vector3());
 const n=V(0,0,1).applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion())).normalize();const d=fitDist(w,fill,fov);
 return {pos:c.clone().addScaledVector(n,d).add(V(0,up*d,0)),target:c}}
// centripetal Catmull-Rom through key values; segment-local u, optional ease per key ('flow' keeps moving, 'smooth' eases in/out)
function cr(p0,p1,p2,p3,u){const u2=u*u,u3=u2*u;return p1.clone().multiplyScalar(2).add(p2.clone().sub(p0).multiplyScalar(u))
 .add(p0.clone().multiplyScalar(2).sub(p1.clone().multiplyScalar(5)).add(p2.clone().multiplyScalar(4)).sub(p3).multiplyScalar(u2))
 .add(p1.clone().multiplyScalar(3).sub(p0).sub(p2.clone().multiplyScalar(3)).add(p3).multiplyScalar(u3)).multiplyScalar(.5)}
/* rig(keys,{drift}) -> fn(f) -> {pos,target,focus,range,fov}
 keys: [{f, pos, target, focus?, range?, fov?, ease?}] sorted by f. pos/target: Vector3 | [x,y,z] | Object3D (live).
 focus: Vector3|Object3D|number (distance); interpolated as a distance -> rack focus. drift: tiny always-on motion (no dead frames). */
export function rig(keys,{drift=.04}={}){return f=>{const n=keys.length;let i=0;while(i<n-2&&f>=keys[i+1].f)i++;
  const k1=keys[i],k2=keys[Math.min(i+1,n-1)];let u=k2.f>k1.f?cl((f-k1.f)/(k2.f-k1.f)):0;if((k2.ease??k1.ease)==='smooth')u=eio(u);
  const g=(j,prop)=>toV(keys[Math.max(0,Math.min(n-1,j))][prop]);
  const pos=cr(g(i-1,'pos'),g(i,'pos'),g(i+1,'pos'),g(i+2,'pos'),u),target=cr(g(i-1,'target'),g(i,'target'),g(i+1,'target'),g(i+2,'target'),u);
  if(drift){const t=f/30;pos.x+=Math.sin(t*.37)*drift;pos.y+=Math.sin(t*.29+1)*drift*.6;pos.z+=Math.cos(t*.31)*drift}
  const fd=(k)=>k.focus==null?toV(k.target).distanceTo(toV(k.pos)):(typeof k.focus==='number'?k.focus:toV(k.focus).distanceTo(toV(k.pos)));
  return {pos,target,focus:lerp(fd(k1),fd(k2),u),range:lerp(k1.range??.5,k2.range??.5,u),fov:lerp(k1.fov??34,k2.fov??34,u)}}}
// apply a rig sample to the hall camera
export function apply(cam,s){cam.position.copy(s.pos);if(cam.fov!==s.fov){cam.fov=s.fov;cam.updateProjectionMatrix()}cam.lookAt(s.target);cam.updateMatrixWorld(true);return s}
// make an object face the camera (billboard-ish, keeps world up)
export const faceCam=(cam,obj,k=1)=>{const q=new THREE.Quaternion();const m=new THREE.Matrix4().lookAt(cam.position,obj.position,V(0,1,0));q.setFromRotationMatrix(m);obj.quaternion.slerp(q,k)};
