// 发光管线 + 沿线跑的光点。线是加色、在玻璃之前画（不会盖住玻璃边），淡出靠 fade()。
import {THREE,getHall,V,cl,COL} from './hall.js';
export function tube(pts,{color=COL.mint,r=.013,bright=1.2,segs=120}={}){const S=getHall().S;const c=new THREE.CatmullRomCurve3(pts.map(p=>p.clone()),false,'centripetal');
 const g=new THREE.TubeGeometry(c,segs,r,8,false);const base=new THREE.Color(color).multiplyScalar(bright);
 const mat=new THREE.MeshBasicMaterial({color:base.clone(),toneMapped:false,transparent:false,depthWrite:true,blending:THREE.AdditiveBlending});
 const m=new THREE.Mesh(g,mat);const n=g.index.count;g.setDrawRange(0,0);m.renderOrder=2;S.add(m);
 return {mesh:m,curve:c,grow(k){g.setDrawRange(0,Math.floor(cl(k)*n/6)*6);m.visible=k>0},fade(k){mat.color.copy(base).multiplyScalar(cl(k))},at:u=>c.getPointAt(cl(u)),dispose(){S.remove(m);g.dispose()}}}
export function runner({color=0xe8fff3,r=.045,bright=2.2}={}){const S=getHall().S;const m=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(bright),toneMapped:false}));m.visible=false;S.add(m);
 // put(curveOrTube, u, visible)
 return {mesh:m,put(c,u,vis=true){m.visible=vis&&u>=0&&u<=1;if(m.visible)m.position.copy((c.curve||c).getPointAt(cl(u)))}}}
