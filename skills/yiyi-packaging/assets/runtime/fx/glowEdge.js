// glowEdge：细亮边晶体 / 核心（讲“底层模型 / 核心能力 / 引擎 / 护城河”这类抽象核心）。
// 学自 threejs.cc「Glow Crystal」（yufengjie97 three-demo，TSL）：非索引二十面体 + 重心坐标求棱线 + 法线噪声“呼吸”。改写成 GLSL，时间 = l/30。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“深色体 + 黄色发光线框 + 光晕壳 + 轨道环 + 尘点”作废，换成
//   · 晶体：实心切面体，颜色从下到上沿“浅雾蓝 → 薄荷绿”色阶连续过渡，哑光到磨砂之间；每条棱是一根很细的近白亮边，带一点同色淡光
//   · 光：暖白主光（左上）+ 冷色轮廓光（右后），按切面法线逐面着色；晶体身后一团很淡的同色柔光
//   · 落地：晶体浮在一块深色矮圆台上方，台面和地面接住柔和阴影；台沿一圈细亮边
//   · 标注：一根细线 + 一行中文（公共 chip / leader）
// 动作不变：从小弹出、缓慢自转、表面呼吸、charge 脉冲（棱线和整体亮一下）、标注依次出现。全部只由帧号决定。
// 参数：radius、detail（1–3）、wobble、spin、yaw、seed、size（晶体直径占元素高度的比例，默认 0.58）、charge [[帧, 时长]…]、
//       labels [{text, at:[x,y,z], dy, lx?, side?, f?, small?}]、labelsAt、
//       glow { color?, size, power, str }（color 是棱线颜色的可选覆盖；size = 棱线粗细，重心坐标；str = 亮度）、
//       body [低处色, 高处色]（可选覆盖，不给就用规范色阶）、halo（身后柔光颜色，可选覆盖）、base:false（去掉圆台）。
//       不再使用：dust（尘点）、轨道环；labels[].color / en 不显示。
import { THREE, clamp, ease, back, h, stage, toScreen, chip, leader, setLeader } from '../three3d.js';

const VS = `attribute vec3 bary; uniform float uT, uAmp, uScale, uR; varying vec3 vB; varying vec3 vV; varying float vY;
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  float o = (noise(position * uScale - uT * .4) - .5) * 2. * uAmp;      // 沿法线呼吸（共享顶点位移一致，不裂）
  vec3 p = position + normal * o;
  vB = bary; vec4 w = modelMatrix * vec4(p, 1.); vY = w.y / uR * .5 + .5;   // 色阶按世界高度取：转动时渐变方向不跟着转
  vec4 mv = viewMatrix * w; vV = mv.xyz;
  gl_Position = projectionMatrix * mv; }`;
const FS = `uniform vec3 uRamp[5]; uniform vec3 uEdge; uniform float uSize, uPow, uStr, uPulse;
varying vec3 vB; varying vec3 vV; varying float vY;
vec3 ramp(float t){ t = clamp(t, 0., .9999) * 4.; int i = int(floor(t)); float k = t - float(i);
  if (i == 0) return mix(uRamp[0], uRamp[1], k); if (i == 1) return mix(uRamp[1], uRamp[2], k); if (i == 2) return mix(uRamp[2], uRamp[3], k); return mix(uRamp[3], uRamp[4], k); }
void main(){
  vec3 n = normalize(cross(dFdx(vV), dFdy(vV))), v = normalize(-vV);     // 面法线：切面感
  vec3 base = ramp(vY);
  float key = max(dot(n, normalize(vec3(-.52, .72, .46))), 0.), rim = pow(max(dot(n, normalize(vec3(.78, .18, -.2))), 0.), 1.6);
  float fr = pow(1. - abs(dot(n, v)), 2.4);
  float sp = pow(max(dot(reflect(-v, n), normalize(vec3(-.4, .75, .55))), 0.), 28.);
  vec3 col = base * (.16 + .92 * key) * vec3(1., .97, .92) + vec3(.42, .62, 1.) * rim * .30 + base * fr * .35 + vec3(sp * .28);
  col *= 1. + .35 * uPulse;
  float mb = min(vB.x, min(vB.y, vB.z));
  float line = 1. - smoothstep(uSize * .55, uSize, mb);                    // 细亮边
  float soft = pow(clamp(uSize * 2.2 / max(mb, .002), 0., 1.), uPow) * .16; // 棱边上一点同色淡光
  col = mix(col, uEdge, clamp(line * .9 * uStr, 0., 1.)) + base * soft * uStr;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const RAMP = ['#6f97c6', '#7fb0dc', '#7fbcc4', '#86c2b4', '#a9d2a6'];

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const R = e.radius || 2.2, G = e.glow || {};
  const det = Math.max(1, Math.min(3, e.detail ?? 1));
  const geo = new THREE.IcosahedronGeometry(R, det);   // detail≥1：法线=归一化位置，位移不裂
  const cnt = geo.attributes.position.count, bary = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) bary[i * 3 + (i % 3)] = 1;
  geo.setAttribute('bary', new THREE.BufferAttribute(bary, 3));
  const stops = (e.body && e.body.length >= 2 ? [0, 0.25, 0.5, 0.75, 1].map(t => new THREE.Color(e.body[0]).lerp(new THREE.Color(e.body[1]), t)) : RAMP.map(c => new THREE.Color(c)));
  const U = {
    uT: { value: 0 }, uAmp: { value: e.wobble ?? 0.2 }, uScale: { value: 0.9 }, uR: { value: R * 1.15 },
    uRamp: { value: stops }, uEdge: { value: new THREE.Color(G.color || '#f2fbf7') },
    uSize: { value: 0.012 }, uPow: { value: G.power ?? 2.2 }, uStr: { value: 1 }, uPulse: { value: 0 },
  };
  const crystal = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS })); crystal.frustumCulled = false;
  scene.add(crystal);
  // 只负责投影的替身（自写着色器不进阴影贴图）
  const caster = new THREE.Mesh(new THREE.IcosahedronGeometry(R, det), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); caster.castShadow = true; scene.add(caster);
  // 身后的同色柔光
  const gv = document.createElement('canvas'); gv.width = gv.height = 256; const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(169,216,222,.55)'); gr.addColorStop(0.45, 'rgba(150,181,216,.16)'); gr.addColorStop(1, 'rgba(150,181,216,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
  const gt = new THREE.CanvasTexture(gv); gt.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(R * 3.5, R * 3.5), new THREE.MeshBasicMaterial({ map: gt, color: new THREE.Color(e.halo || '#ffffff'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.set(0, -R * 0.3, -R * 1.5); scene.add(halo);
  // 圆台：深色两级矮台 + 台沿一圈细亮边
  const baseY = -R * 1.42, PR = R * 1.12, base = new THREE.Group(); base.position.y = baseY; scene.add(base);
  if (e.base !== false) {
    const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, metalness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.45, envMapIntensity: 0.55, ...o });
    const d1 = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR * 1.02, 0.2, 96), M(0x162a40)); d1.position.y = -0.1;
    const d2 = new THREE.Mesh(new THREE.CylinderGeometry(PR * 0.62, PR * 0.64, 0.09, 96), M(0x1f4a55)); d2.position.y = 0.045;
    for (const m of [d1, d2]) { m.castShadow = true; m.receiveShadow = true; base.add(m); }
    const lip = new THREE.Mesh(new THREE.TorusGeometry(PR, 0.008, 6, 180), new THREE.MeshBasicMaterial({ color: 0xa9d8de, transparent: true, opacity: 0.8 })); lip.rotation.x = Math.PI / 2; lip.position.y = 0.002; base.add(lip);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = baseY - 0.2; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-4.5, 9, 5.5); key.castShadow = true;
  const ext = R * 2.6; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  const labels = (e.labels || []).map(L => { const c = chip(L.text, null, '', L.small ? 'sm' : ''); n.append(c); return { L, c, ln: leader(svg) }; });
  // 取景：晶体直径 = size × 元素高；镜头略俯，看得到台面
  const cam = new THREE.PerspectiveCamera(e.fov || 30, e.w / e.h, 0.1, 100);
  const vis = 2 * R / (e.size ?? 0.58), dist = vis / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
  cam.position.set(0, R * 0.55, dist); cam.lookAt(0, -R * 0.36, 0); cam.updateMatrixWorld();
  return { n, st: { noCenter: true, r, scene, cam, crystal, caster, U, halo, labels, R } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, crystal, caster, U, halo, labels, R } = st, W = e.w, H = e.h, G = e.glow || {};
  const intro = ease(l / 10); r.domElement.style.opacity = String(intro);
  // 充能脉冲：[起始帧, 时长]
  let p = 0; for (const [cf, cd] of (e.charge || [])) { const q = (f - cf) / (cd || 12); if (q > 0 && q < 1) p = Math.max(p, Math.sin(Math.PI * q)); }
  const t = l / 30, str = clamp((G.str ?? 1.6) / 1.6, 0.3, 1.6);
  U.uT.value = t; U.uPulse.value = p;
  U.uStr.value = str * (0.4 + 0.6 * ease((l - 4) / 12)) * (1 + 0.5 * p);
  U.uSize.value = (G.size ?? 0.018) * 0.5 * (1 + 0.5 * p);
  const sc = 0.4 + 0.6 * ease(l / 12);
  crystal.scale.setScalar(sc * (1 + 0.03 * p));
  crystal.position.y = 0.05 * R * Math.sin(t * 1.1);
  crystal.rotation.set(0.38 + 0.06 * Math.sin(t * 0.7), (e.yaw ?? 0.3) + l * (e.spin ?? 0.006), 0.12);
  caster.scale.copy(crystal.scale); caster.position.copy(crystal.position); caster.rotation.copy(crystal.rotation);
  halo.material.opacity = (0.55 + 0.4 * p) * intro;
  r.render(scene, cam);
  // 标注：锚点固定在世界坐标（不随晶体转），左右两列
  const t0 = e.labelsAt ?? (e.f0 + 22);
  labels.forEach((o, i) => {
    const L = o.L, at = new THREE.Vector3(...(L.at || [1, 0, 0.4])).normalize().multiplyScalar(R * 0.98 * sc).add(crystal.position), s = toScreen(at, cam, W, H);
    const right = (L.side || (at.x >= 0 ? 'r' : 'l')) === 'r', ti = L.f ?? (t0 + i * 6);
    const lx = right ? W * (L.lx ?? 0.76) : W * (L.lx ?? 0.24), ly = s[1] + (L.dy ?? 0);
    setLeader(o.ln, [[s[0], s[1]], [lx + (right ? -40 : 40), ly], [lx, ly]], '', clamp((f - ti) / 7), 0.95);
    o.c.style.display = f >= ti + 3 ? '' : 'none'; o.c.className = 'x3chip' + (L.small ? ' sm' : '') + (right ? '' : ' r');
    Object.assign(o.c.style, right ? { left: (lx + 4) + 'px', right: '' } : { right: (W - lx + 4) + 'px', left: '' });
    const q = clamp((f - ti - 3) / 9);
    Object.assign(o.c.style, { top: ly + 'px', transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(q)})`, opacity: String(clamp((f - ti - 3) / 4)) });
  });
}
