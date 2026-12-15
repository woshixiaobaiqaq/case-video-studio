// portal：传送门转场（画面 A 中央亮起一道门，门里已经是画面 B；镜头推进穿过门，B 铺满全屏）。
// 学自 threejs.cc「Gate of Embers」「LOKAS」「Momentum Chamber」的画面，通用做法参考 three.js 官方 webgl_portal 示例。
// 关键改动：B 是平面画面时不需要第二台相机 —— 门里直接按屏幕坐标采样 B（gl_FragCoord / 画布尺寸），
// 门内的 B 始终和最终全屏的 B 对齐，镜头穿过门框后无缝变成全屏 B。门洞用 SDF 在 A 的着色器里挖，不做三角剖分。
// 2.1.0 外观按审美规范 r5：门框 = 哑光实体，颜色从下到上雾蓝 → 薄荷连续过渡（顶点色），暖白主光 + 冷色轮廓光；
// 门洞内沿一条近白细亮边，门外只留一圈很淡的同色柔光（不再是大片辉光）；门框在画面 A 上投一片柔和的落地阴影。两段素材本身不染色。
// 参数：imgA / imgB、shape（arch 默认 | ring | rect）、gateW（门宽 px）、gateRatio（高宽比，默认 1.6）、gateX / gateY（门中心 px）、
//       open（开门帧）、push [开始, 结束]（镜头穿门）、fov、label { text }（门上方一行中文；只复述口播就不要写）。
//       颜色都是可选覆盖：frame（门框颜色，默认规范色阶渐变）、glow（门外柔光颜色）、edge（门洞细亮边颜色）。
//       新增可选：dim（开门后画面 A 压暗到多少，默认 0.55）。停用：label.en、label.color。
import { THREE, clamp, ease, h, stage, toScreen } from '../three3d.js';

const TEX = new Map();
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'portal') for (const k of [e.imgA, e.imgB]) if (k && !TEX.has(k)) {
    const t = await L.loadAsync('assets/' + k + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; TEX.set(k, t);
  }
}
// 封面式铺满：返回 uv 缩放（图片比画框宽 → 横向裁）
const cover = (t, aspect) => { const ia = t.image.width / t.image.height; return ia > aspect ? [aspect / ia, 1] : [1, ia / aspect]; };

// 门形 SDF（平面坐标）：arch = 竖向矩形 + 顶部半圆；ring = 圆；rect = 圆角矩形
const SDF = `
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float gate(vec2 p, vec2 c, float w, float hh, float shape){
  vec2 q = p - c;
  if (shape < .5) { float r = w * .5; float yTop = hh * .5 - r;
    float box = sdBox(q - vec2(0., (yTop - hh * .5) * .5), vec2(r, (yTop + hh * .5) * .5));
    return min(box, length(q - vec2(0., yTop)) - r); }
  if (shape < 1.5) return length(q) - w * .5;
  float rr = w * .12; return sdBox(q, vec2(w * .5, hh * .5) - rr) - rr;
}`;
const VS_A = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FS_A = `
uniform sampler2D tA; uniform vec2 uView, uCovA, uC; uniform float uW, uH, uShape, uDim, uGlow, uDimTo; uniform vec3 uGlowCol, uEdge;
varying vec2 vP;
${SDF}
void main(){
  float d = gate(vP, uC, uW, uH, uShape);
  if (d < 0.) discard;                                    // 门洞：透出后面屏幕空间的 B
  vec2 uv = (clamp(vP / uView + .5, 0., 1.) - .5) * uCovA + .5;
  vec3 a = texture2D(tA, uv).rgb;
  vec2 v = vP / uView; float vig = 1. - .55 * uDim * smoothstep(.25, .85, length(v * vec2(1., .8)));
  vec3 c = a * mix(1., uDimTo, uDim) * vig;
  float k = uW * .06;
  float ds = gate(vP - vec2(uW * .09, -uW * .11), uC, uW * 1.16, uH + uW * .16, uShape);   // 门框的落地阴影（往右下偏）
  c *= 1. - .5 * min(uGlow, 1.) * (1. - smoothstep(-k * .5, k * 3.2, ds));
  c += uGlowCol * uGlow * (exp(-d / (k * 1.6)) * .16 + exp(-d / (k * 6.)) * .07);   // 门外一圈很淡的同色柔光
  c = mix(c, uEdge, min(uGlow, 1.) * smoothstep(k * .16, 0., d));                    // 紧贴门洞的一条细亮边
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
const VS_B = `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`;
const FS_B = `
uniform sampler2D tB; uniform vec2 uRes, uCovB; uniform float uZoom, uBright;
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  uv = ((uv - .5) / uZoom) * uCovB + .5;
  gl_FragColor = vec4(texture2D(tB, uv).rgb * uBright, 1.);
  #include <colorspace_fragment>
}`;

// 门框轮廓（用于挤出立体门框）
function gatePath(path, w, hh, shape, grow) {
  const r = w / 2 + grow, H2 = hh / 2 + grow;
  if (shape === 'ring') { path.absarc(0, 0, r, 0, Math.PI * 2, false); return path; }
  if (shape === 'rect') { const x = w / 2 + grow, y = H2, rr = w * 0.12 + grow;
    path.moveTo(-x + rr, -y); path.lineTo(x - rr, -y); path.quadraticCurveTo(x, -y, x, -y + rr); path.lineTo(x, y - rr); path.quadraticCurveTo(x, y, x - rr, y);
    path.lineTo(-x + rr, y); path.quadraticCurveTo(-x, y, -x, y - rr); path.lineTo(-x, -y + rr); path.quadraticCurveTo(-x, -y, -x + rr, -y); return path; }
  const yTop = hh / 2 - w / 2;
  path.moveTo(-r, -H2); path.lineTo(r, -H2); path.lineTo(r, yTop); path.absarc(0, yTop, r, 0, Math.PI, false); path.lineTo(-r, -H2); return path;
}
function frameGeo(w, hh, shape, t, depth) {
  const s = gatePath(new THREE.Shape(), w, hh, shape, t), hole = gatePath(new THREE.Path(), w, hh, shape, 0);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.25, bevelSize: t * 0.18, bevelSegments: 2, curveSegments: 48 });
  return g;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const asp = e.w / e.h, fov0 = e.fov || 35, Z0 = 10, vh = 2 * Z0 * Math.tan(THREE.MathUtils.degToRad(fov0 / 2)), vw = vh * asp, px = vh / e.h;
  const shape = e.shape || 'arch', shapeId = { arch: 0, ring: 1, rect: 2 }[shape] ?? 0;
  const gw = (e.gateW || 420) * px, gh = shape === 'ring' ? gw : gw * (e.gateRatio || 1.6);
  const gc = new THREE.Vector2(((e.gateX ?? e.w / 2) - e.w / 2) * px, (e.h / 2 - (e.gateY ?? 820)) * px);
  const tA = TEX.get(e.imgA), tB = TEX.get(e.imgB);
  // B：全屏四边形，最先画，不写深度
  const bMat = new THREE.ShaderMaterial({ vertexShader: VS_B, fragmentShader: FS_B, depthTest: false, depthWrite: false,
    uniforms: { tB: { value: tB }, uRes: { value: new THREE.Vector2(e.w, e.h) }, uCovB: { value: new THREE.Vector2(...cover(tB, asp)) }, uZoom: { value: 1 }, uBright: { value: 1 } } });
  const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bMat); bq.frustumCulled = false; bq.renderOrder = -1; scene.add(bq);
  // A：大平面（比画面大 30%，镜头漂移不露边），着色器里挖门洞 + 辉光
  const aMat = new THREE.ShaderMaterial({ vertexShader: VS_A, fragmentShader: FS_A,
    uniforms: { tA: { value: tA }, uView: { value: new THREE.Vector2(vw, vh) }, uCovA: { value: new THREE.Vector2(...cover(tA, asp)) }, uC: { value: gc }, uW: { value: 0 }, uH: { value: 0 },
      uShape: { value: shapeId }, uDim: { value: 0 }, uGlow: { value: 0 }, uDimTo: { value: e.dim ?? 0.55 }, uGlowCol: { value: new THREE.Color(e.glow || '#a9d8de') }, uEdge: { value: new THREE.Color(e.edge || '#f2fbf7') } } });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(vw * 1.3, vh * 1.3), aMat));
  // 立体门框：哑光实体，从下到上 雾蓝 → 青 → 薄荷（顶点色）；写了 frame 就用它整体覆盖
  const t = gw * 0.08, depth = gw * 0.12;
  const fg = frameGeo(gw, gh, shape, t, depth), FP = fg.attributes.position, FC = new Float32Array(FP.count * 3);
  const stops = (e.frame ? [e.frame, e.frame, e.frame] : [0x5a82b8, 0x5fa3b4, 0x66ad9c, 0x9fcf98]).map(c => new THREE.Color(c)), fy0 = -gh / 2 - t, fy1 = gh / 2 + t;
  for (let i = 0; i < FP.count; i++) { const u = clamp((FP.getY(i) - fy0) / (fy1 - fy0), 0, 0.999) * (stops.length - 1), k = Math.floor(u), c = stops[k].clone().lerp(stops[k + 1], u - k); FC[i * 3] = c.r; FC[i * 3 + 1] = c.g; FC[i * 3 + 2] = c.b; }
  fg.setAttribute('color', new THREE.BufferAttribute(FC, 3));
  const fMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.12, roughness: 0.58, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const frame = new THREE.Mesh(fg, fMat); frame.position.set(gc.x, gc.y, 0.002); scene.add(frame);
  r.toneMappingExposure = 0.95;
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.0); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.4); rim.position.set(6, 2.5, 3); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(fov0, asp, 0.01, 100);
  let lab = null; if (e.label && e.label.text) { lab = h('div', 'tx-name', ''); lab.textContent = e.label.text; Object.assign(lab.style, { position: 'absolute', fontSize: '56px' }); n.append(lab); }
  return { n, st: { noCenter: true, r, scene, cam, aMat, bMat, frame, gc, gw, gh, Z0, fov0, lab, shape } };
}

const easeIn3 = p => { p = clamp(p); return p * p * p; };
export function update(e, st, f, l) {
  const { r, scene, cam, aMat, bMat, frame, gc, gw, gh, Z0, fov0, lab, shape } = st, W = e.w, H = e.h;
  const op0 = e.open ?? e.f0 + 6, [p0, p1] = e.push || [e.f0 + 40, e.f0 + 72];
  const oe = ease((f - op0) / 12), oq = oe;   // 开门 12 帧缓出，不弹
  const p = easeIn3((f - p0) / (p1 - p0));
  const U = aMat.uniforms;
  U.uW.value = gw * oq; U.uH.value = (gh - gw) * oe + gw * oq; U.uDim.value = oe * (1 - 0.3 * p) + 0.3 * p; U.uGlow.value = oe * (1 + 0.6 * p);
  frame.scale.setScalar(Math.max(0.001, oq)); frame.visible = oq > 0.01;
  frame.rotation.y = 0.12 * (1 - oe);
  // 门里的 B：先放大 18%、压暗，推进到底时正好 1:1（与之后的全屏 B 一致）
  bMat.uniforms.uZoom.value = 1.18 - 0.18 * p; bMat.uniforms.uBright.value = 0.72 + 0.28 * p;
  // 镜头：门开后先轻轻前移，再加速冲进门洞；FOV 同时拉大，产生“被吸进去”的感觉
  const drift = 0.06 * ease((f - op0) / 40);
  const z = Z0 * (1 - drift) + (-0.04 * Z0 - Z0 * (1 - drift)) * p;
  cam.position.set(gc.x * p, gc.y * p, z); cam.fov = fov0 + 20 * p; cam.updateProjectionMatrix();
  cam.lookAt(gc.x * p, gc.y * p, z - 10); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (lab) {
    const top = toScreen(new THREE.Vector3(gc.x, gc.y + gh / 2 + gw * 0.12, 0), cam, W, H), q = ease((f - op0 - 10) / 10);
    lab.style.display = f >= op0 + 10 && p < 0.35 ? '' : 'none';
    Object.assign(lab.style, { left: top[0] + 'px', top: top[1] + 'px', transform: `translate(-50%,-100%) translateY(${(-18 + 12 * (1 - q)).toFixed(2)}px)`, opacity: String(q * (1 - clamp(p / 0.3))) });
  }
}
