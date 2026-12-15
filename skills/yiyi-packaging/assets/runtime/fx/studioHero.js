// studioHero：产品棚拍转台 + 扫光（产品 / 品牌正式亮相、“重点来了”的停顿）。
// 学自 threejs.cc「Cabinet of Impossible Minerals」（柔光箱 softbox() 解析环境，函数原样摘自其单文件 HTML）、
//   「ORBITAL CORE / 01」（暗场舞台）、「Sigils — Chrome Shape Creator」（MIT，平面图形 → 带倒角厚体的套路）。
// 做法：环境用几块发光长条搭柔光箱，PMREM 生成一次；扫光用 onBeforeCompile 往材质里注入 softbox()，方向随帧号绕 y 转；
//   主体是 SVG 路径挤出的带倒角厚体或简单几何体；转台慢转、氛围光呼吸，全部是帧号的解析函数。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“镀铬 / 金 / 黑主体 + 暗金属地台 + 细光环 + 雾”作废，换成
//   · 主体：缎面磨砂质感的实体，顶点色沿左下 → 右上在“浅雾蓝 → 薄荷绿”色阶上连续过渡，倒角边吃到一条细亮边，微微自发光
//   · 转台：同色系深色的两级圆台（暗一档），台沿一圈细亮边；主体在台面上有柔和落影，地面再接一层软阴影
//   · 光：暖白主光带柔和阴影 + 冷色轮廓光 + 身后一团同色柔光；扫光改成近白
//   · 标注：细线 + 一行中文，放在主体右侧
// 参数：subject {kind:'svg'|'box'|'torus'|'sphere', d:'路径'|svg:'<svg…>', size, depth, bevel}、yaw、spin、intro [fa,fb]、sweep [[fa,fb],…]、
//       dist（镜头距离，默认 9.0）、label {text, f, x?, y?}（x / y：标注位置，元素内像素，可选）、
//       finish：'chrome'（默认，规范色阶）| 'black'（同色阶暗一档）| 'glass'（半透明磨砂）| 'gold'（不再出金色，按 chrome 处理）、
//       color [起, 止]（主体渐变的可选覆盖）、accent（氛围光色，可选覆盖）。
//       不再使用：rings（光环不画）；label.en / label.color 不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, chip, leader, setLeader, toScreen } from '../three3d.js';
import { SVGLoader } from '../vendor/SVGLoader.js';

const SOFTBOX = `float softbox(vec3 d,vec3 a,vec2 s,float b){
  float k=dot(d,a);if(k<.08)return 0.;
  vec3 u=normalize(cross(a,vec3(0.,1.,0.))),v=cross(u,a);
  vec2 q=abs(vec2(dot(d,u),dot(d,v))/k);
  vec2 e=smoothstep(s+b,s-b,q);
  return e.x*e.y;}`;
function addSweep(mat, U) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSweepDir, uSweepCol; uniform vec2 uSweepSize;\n' + SOFTBOX)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 Rw = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
        reflectedLight.indirectSpecular += uSweepCol * softbox(Rw, uSweepDir, uSweepSize, .05) * material.specularColor;`);
  };
  mat.customProgramCacheKey = () => 'studioSweep';
}

// 柔光箱环境：暗底 + 顶光大箱 + 左右长条 + 背后轮廓条
function softboxEnv(r) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x141a20, side: THREE.BackSide })));
  const box = (w, hh, pos, inten, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(inten), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  box(9, 4, [0, 8, 2], 4);              // 顶光
  box(2.2, 12, [-7, 1.5, 4], 6);        // 左长条
  box(1.6, 12, [7, 1, 3], 4);           // 右长条
  // 正面渐变柔光：上亮下暗，朝镜头的平面反射出一条由亮到暗的渐变（金属感来自这道渐变，而不是一片灰）
  const gc = document.createElement('canvas'); gc.width = 4; gc.height = 256; const gg = gc.getContext('2d'), lg = gg.createLinearGradient(0, 0, 0, 256);
  lg.addColorStop(0, '#fff'); lg.addColorStop(0.35, '#bbb'); lg.addColorStop(0.55, '#222'); lg.addColorStop(1, '#000'); gg.fillStyle = lg; gg.fillRect(0, 0, 4, 256);
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(8, 9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), color: new THREE.Color(2.4, 2.4, 2.4), side: THREE.DoubleSide }));
  fm.position.set(0, -1, 9); fm.lookAt(0, -1, 0); s.add(fm);   // 相机略俯，正面反射方向偏下，所以渐变板放低
  box(12, 1.2, [0, 2.5, -8], 3, 0xcfe4ff);   // 背后轮廓条（冷色）
  box(8, 2, [0, -4, 6], 0.8);           // 地面反光
  const pm = new THREE.PMREMGenerator(r), t = pm.fromScene(s, 0.02).texture; pm.dispose();
  return t;
}
function radialTex(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); for (const [o, col] of stops) rg.addColorStop(o, col);
  g.fillStyle = rg; g.fillRect(0, 0, size, size); return new THREE.CanvasTexture(c);
}

// 中性示意徽标：四角星芒 + 外环（不是任何真实品牌）
const DEFAULT_D = 'M0-100C9-26 26-9 100 0 26 9 9 26 0 100-9 26-26 9-100 0-26-9-9-26 0-100Z M0-170A170 170 0 1 1 0 170A170 170 0 1 1 0-170Z M0-142A142 142 0 1 0 0 142A142 142 0 1 0 0-142Z';
function subjectGeo(S) {
  const size = S.size ?? 3.0;
  if (S.kind === 'box') return new RoundedBoxGeometry(size * 0.62, size, size * 0.18, 6, size * 0.06);
  if (S.kind === 'torus') return new THREE.TorusGeometry(size * 0.36, size * 0.13, 48, 160);
  if (S.kind === 'sphere') return new THREE.SphereGeometry(size * 0.45, 96, 64);
  const svg = S.svg || `<svg xmlns="http://www.w3.org/2000/svg"><path d="${S.d || DEFAULT_D}"/></svg>`;
  const data = new SVGLoader().parse(svg), shapes = [];
  for (const p of data.paths) shapes.push(...SVGLoader.createShapes(p));
  const bb = new THREE.Box2(); for (const sh of shapes) for (const v of sh.getPoints()) bb.expandByPoint(v);
  const span = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) || 1, k = size / span;
  const g = new THREE.ExtrudeGeometry(shapes, { depth: (S.depth ?? 0.3) / k, bevelEnabled: true, bevelThickness: (S.bevel ?? 0.05) / k, bevelSize: (S.bevel ?? 0.05) * 0.8 / k, bevelSegments: 3, curveSegments: 28 });
  g.rotateX(Math.PI);          // SVG 的 y 朝下：绕 x 转 180°（保持三角形绕序，法线不翻）
  g.center(); g.scale(k, k, k); g.computeVertexNormals();
  return g;
}
const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));   // 中等明度，靠光打亮
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const FINISH = {
  chrome: { k: 0.8, roughness: 0.26, metalness: 0.45, clearcoat: 0.9, clearcoatRoughness: 0.28 },
  black: { k: 0.4, roughness: 0.36, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.3 },
  glass: { k: 1, roughness: 0.14, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true, opacity: 0.74 },
};
FINISH.gold = FINISH.chrome;
// 顶点色：沿物体自身的左下 → 右上取色阶
function paint(geo, k, ov) {
  geo.computeBoundingBox(); const b = geo.boundingBox, p = geo.attributes.position, c = new Float32Array(p.count * 3);
  const sx = (b.max.x - b.min.x) || 1, sy = (b.max.y - b.min.y) || 1, A = ov ? new THREE.Color(ov[0]) : null, B = ov ? new THREE.Color(ov[1] || ov[0]) : null;
  for (let i = 0; i < p.count; i++) { const t = 0.62 * (p.getX(i) - b.min.x) / sx + 0.38 * (p.getY(i) - b.min.y) / sy, col = ov ? A.clone().lerp(B, t).multiplyScalar(k) : ramp(t, k); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.environment = softboxEnv(r);
  const accent = new THREE.Color(e.accent || '#a9d8de');
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6); key.position.set(-4.5, 9, 5.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  const pl = new THREE.PointLight(accent, 6, 12, 2); pl.position.set(-2.8, 1.2, 1.6); scene.add(pl);
  // 身后的同色柔光
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.0), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(169,216,222,.5)'], [0.45, 'rgba(150,181,216,.15)'], [1, 'rgba(150,181,216,0)']]),
    transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.material.map.colorSpace = THREE.SRGBColorSpace; halo.position.set(0, 0.3, -3.2); scene.add(halo);
  // 转台：同色系深色两级圆台 + 台沿细亮边
  const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.45, envMapIntensity: 0.5, ...o });
  const tt = new THREE.Group(); tt.position.y = -1.6; scene.add(tt);
  const d1 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.26, 0.2, 96), M(0x162a40)); d1.position.y = 0.1;
  const d2 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.54, 0.1, 96), M(0x1f4a55)); d2.position.y = 0.25;
  for (const m of [d1, d2]) { m.castShadow = true; m.receiveShadow = true; tt.add(m); }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.008, 6, 180), new THREE.MeshBasicMaterial({ color: 0xa9d8de, transparent: true, opacity: 0.8 })); lip.rotation.x = Math.PI / 2; lip.position.y = 0.202; tt.add(lip);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.62; ground.receiveShadow = true; scene.add(ground);
  // 主体
  const S = e.subject || { kind: 'svg' }, F = FINISH[e.finish] || FINISH.chrome, { k, ...fin } = F;
  const U = { uSweepDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() }, uSweepCol: { value: new THREE.Color(0) }, uSweepSize: { value: new THREE.Vector2(0.13, 0.9) } };
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, envMapIntensity: 1.0, emissive: 0x7fc4c0, emissiveIntensity: 0.06, ...fin });
  addSweep(mat, U);
  const subj = new THREE.Mesh(paint(subjectGeo(S), k, e.color), mat); subj.castShadow = true; subj.receiveShadow = true;
  const holder = new THREE.Group(); holder.add(subj); scene.add(holder);
  const cam = new THREE.PerspectiveCamera(e.fov || 30, e.w / e.h, 0.1, 100);
  let lab = null, ln = null; if (e.label && e.label.text) { lab = chip(e.label.text, null, ''); n.append(lab); ln = leader(svg); }
  return { n, st: { noCenter: true, r, scene, cam, holder, subj, U, pl, tt, halo, lab, ln, half: (S.size ?? 3.0) / 2 } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, holder, U, pl, tt, halo, lab, ln, half } = st, t = l / 30, W = e.w, H = e.h;
  const [ia, ib] = e.intro || [e.f0, e.f0 + 18];
  const iq = ease((f - ia) / Math.max(1, ib - ia));
  r.domElement.style.opacity = String(clamp((f - ia) / 6));
  r.toneMappingExposure = 0.3 + 0.75 * iq;                   // 开灯
  holder.position.y = 0.42 - 0.4 * (1 - iq) + 0.05 * Math.sin(t * 1.3);
  holder.scale.setScalar(0.86 + 0.14 * iq);
  holder.rotation.y = (e.yaw ?? -0.7) + (e.spin ?? 0.008) * l;
  holder.rotation.x = -0.08;
  tt.rotation.y = holder.rotation.y;
  pl.intensity = 5 + 4 * (Math.sin(t * 1.5) + 1) / 2;         // 氛围光呼吸
  halo.material.opacity = (0.55 + 0.08 * Math.sin(t * 1.5)) * iq;
  // 扫光：每段内方向绕 y 扫过 ±60°，以主体正面的镜面反射方向（方位角 = 2×转角）为中心；强度两头淡入淡出
  let on = 0;
  for (const [fa, fb] of (e.sweep || [[e.f0 + 20, e.f0 + 44]])) if (f >= fa && f <= fb) {
    const p = (f - fa) / Math.max(1, fb - fa), sm = p * p * (3 - 2 * p), a = 2 * holder.rotation.y + (-60 + 120 * sm) * Math.PI / 180;
    U.uSweepDir.value.set(Math.sin(a), 0.22, Math.cos(a)).normalize(); on = Math.sin(Math.PI * clamp(p));
  }
  U.uSweepCol.value.setRGB(0.95, 0.985, 0.97).multiplyScalar(1.2 * on);
  const D = e.dist ?? 9.0;
  cam.position.set(0, D * 0.3, D); cam.lookAt(0, -0.22, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (lab) {
    const L = e.label, t0 = L.f ?? ib + 10, q = clamp((f - t0 - 3) / 9), dr = clamp((f - t0) / 7);
    const a = toScreen(new THREE.Vector3(half * 0.62, 0.42 + half * 0.62, 0), cam, W, H);
    const lx = L.x ?? Math.min(W - 16 - lab.offsetWidth, a[0] + 200), ly = L.y ?? Math.max(60, a[1] - 70);
    setLeader(ln, [[a[0], a[1]], [lx - 40, ly], [lx - 6, ly]], '', dr, dr > 0 ? 0.95 : 0);
    lab.style.display = f >= t0 + 3 ? '' : 'none';
    Object.assign(lab.style, { left: lx + 'px', top: ly + 'px', opacity: String(clamp(q * 2)), transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(q)})` });
  }
}
