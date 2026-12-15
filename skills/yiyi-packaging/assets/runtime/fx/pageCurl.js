// pageCurl：翻页转场（当前画面像纸页一样从一角卷起翻走，露出下一页；讲“下一个案例”“复盘笔记”）。
// 视觉参考 threejs.cc「Fold」「My Interactive Photo Album」「Paperlab」「Lights Left On」（案例代码未读到）；
// 实现自写：页面网格在顶点着色器里做圆柱卷曲 —— 越过卷曲线的部分绕半径 R 的圆柱弯起，超过 πR 的部分翻到背面压平。
// 进度 uProg 只由帧号决定；卷起页在下层页 B 上的软阴影按“到卷曲线的距离”算，不用 shadowMap。
// 2.1.0 外观按审美规范 r5：纸背 = 哑光的雾蓝 → 薄荷渐变（沿纸面对角连续过渡），卷起处一道近白的柔光，纸边一条细亮线；
// 下一页上的阴影偏深雾蓝，不是纯黑；两页素材本身不染色。
// 参数：imgA / imgB、start（开始帧）、dur（翻页帧数）、angle（卷曲推进方向，度）、radius（卷曲半径占页宽比例）、
//       card（true = 画面中间一张卡片；默认整屏）、cardW / cardH / cardY / cardR。
//       paper：纸背颜色覆盖（默认规范色阶渐变）；新增可选 paper2（写了就从 paper 渐变到 paper2）。
import { THREE, clamp, ease, h, stage } from '../three3d.js';

const TEX = new Map();
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'pageCurl') for (const k of [e.imgA, e.imgB]) if (k && !TEX.has(k)) {
    const t = await L.loadAsync('assets/' + k + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; TEX.set(k, t);
  }
}
const cover = (t, aspect) => { const ia = t.image.width / t.image.height; return ia > aspect ? [aspect / ia, 1] : [1, ia / aspect]; };

const COMMON = `
uniform vec2 uDir, uSize; uniform float uLine, uR, uRad;
float sdRound(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }`;
const VS_A = `${COMMON}
varying vec2 vUv; varying vec2 vP0; varying float vAng;
void main(){
  vec3 p = position; vP0 = p.xy; vAng = 0.;
  vec2 d = uDir;                                   // 卷曲推进方向（指向翻走的方向）
  float s = dot(p.xy, -d) - uLine;                 // 越过卷曲线的距离（>0 表示被卷起）
  if (s > 0.) {
    float t = 3.14159265 * uR;
    vec2 base = p.xy + d * s;                      // 投影回卷曲线
    if (s < t) { float a = s / uR; p.xy = base - d * uR * sin(a); p.z = uR * (1. - cos(a)); vAng = a; }
    else { p.xy = base + d * (s - t); p.z = 2. * uR; vAng = 3.14159265; }
  }
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const FS_A = `${COMMON}
uniform sampler2D tA; uniform vec2 uCov; uniform vec3 uPaper, uPaper2;
varying vec2 vUv; varying vec2 vP0; varying float vAng;
void main(){
  if (uRad > 0. && sdRound(vP0, uSize * .5, uRad) > 0.) discard;   // 卡片模式：圆角
  vec3 c;
  if (gl_FrontFacing) {
    c = texture2D(tA, (vUv - .5) * uCov + .5).rgb * (1. - .5 * smoothstep(0., 1.5708, vAng));
  } else {
    // 纸背：哑光，雾蓝 → 薄荷沿对角过渡；卷曲处一道近白的柔光；纸边一条细亮线
    float hl = exp(-pow(vAng - 2.1, 2.) * 6.) * .2;
    vec3 pc = mix(uPaper, uPaper2, clamp(vAng / 3.1416 * .55 + (vUv.x + 1. - vUv.y) * .25 - .05, 0., 1.));
    c = pc * (.6 + .34 * sin(min(vAng, 3.1416) * .5 + .6)) + vec3(.9, 1., .96) * hl;
    c *= mix(.86, 1., smoothstep(3.0, 3.14, vAng));
    vec2 ed = uSize * .5 - abs(vP0); float e1 = min(ed.x, ed.y);
    c = mix(c, vec3(.9, .97, .94), .7 * (1. - smoothstep(.015, .04, e1)));
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`;
const VS_B = `varying vec2 vUv; varying vec2 vP0; void main(){ vUv = uv; vP0 = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FS_B = `${COMMON}
uniform sampler2D tB; uniform vec2 uCov;
varying vec2 vUv; varying vec2 vP0;
void main(){
  if (uRad > 0. && sdRound(vP0, uSize * .5, uRad) > 0.) discard;
  vec3 c = texture2D(tB, (vUv - .5) * uCov + .5).rgb;
  float s = dot(vP0, -uDir) - uLine;                                        // 已露出的部分 s>0
  float sh = s > 0. ? .5 * (1. - smoothstep(0., uR * 3.2, s)) : .55;       // 紧挨卷曲线最暗
  gl_FragColor = vec4(mix(c, vec3(.012, .035, .06), sh), 1.);
  #include <colorspace_fragment>
}`;
const FS_SH = `${COMMON}
varying vec2 vUv; varying vec2 vP0;
void main(){ float d = sdRound(vP0 - vec2(0., -.25), uSize * .5, uRad); float a = .55 * (1. - smoothstep(-.1, .9, d)); gl_FragColor = vec4(0., 0., 0., a); }`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const U = 100, vw = e.w / U, vh = e.h / U, fov = 20, D = vh / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const card = !!e.card, pw = card ? (e.cardW || 900) / U : vw, ph = card ? (e.cardH || 1400) / U : vh, rad = card ? (e.cardR ?? 28) / U : 0;
  const cy = card ? (e.h / 2 - (e.cardY ?? e.h / 2)) / U : 0;
  const ang = THREE.MathUtils.degToRad(e.angle ?? 125), dir = new THREE.Vector2(Math.cos(ang), Math.sin(ang));
  const R = (e.radius ?? 0.1) * pw, Lc = Math.abs(pw * dir.x) + Math.abs(ph * dir.y), S = Math.abs(vw * dir.x) + Math.abs(vh * dir.y) + 2 * Math.abs(cy * dir.y);
  const tA = TEX.get(e.imgA), tB = TEX.get(e.imgB);
  const shared = { uDir: { value: dir }, uSize: { value: new THREE.Vector2(pw, ph) }, uLine: { value: Lc / 2 + 0.01 }, uR: { value: R }, uRad: { value: rad } };
  const grp = new THREE.Group(); grp.position.y = cy; scene.add(grp);
  if (card) {   // 卡片底下一层柔和投影
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(pw + 2, ph + 2), new THREE.ShaderMaterial({ vertexShader: VS_B, fragmentShader: FS_SH, uniforms: shared, transparent: true, depthWrite: false }));
    sh.position.z = -0.04; grp.add(sh);
  }
  const bMat = new THREE.ShaderMaterial({ vertexShader: VS_B, fragmentShader: FS_B, uniforms: { ...shared, tB: { value: tB }, uCov: { value: new THREE.Vector2(...cover(tB, pw / ph)) } } });
  const bMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), bMat); bMesh.position.z = -0.02; grp.add(bMesh);
  const aMat = new THREE.ShaderMaterial({ vertexShader: VS_A, fragmentShader: FS_A, side: THREE.DoubleSide,
    uniforms: { ...shared, tA: { value: tA }, uCov: { value: new THREE.Vector2(...cover(tA, pw / ph)) }, uPaper: { value: new THREE.Color(e.paper || '#7fa8dc') }, uPaper2: { value: new THREE.Color(e.paper2 || e.paper || '#b7e1d1') } } });
  const aMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph, 60, 100), aMat); aMesh.frustumCulled = false; grp.add(aMesh);
  const cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 500); cam.position.set(0, 0, D); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // 卷曲线从页角（Lc/2）一路推到画面之外，保证翻走的那一页最后完全出画
  const lineEnd = -((S + Lc) / 4) - Math.PI * R - 0.2;
  return { n, st: { noCenter: true, r, scene, cam, shared, Lc, lineEnd, grp, card, cy } };
}

const easeInOut = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
export function update(e, st, f, l) {
  const { r, scene, cam, shared, Lc, lineEnd, grp, card } = st;   // 只读，不在 update 里累加状态
  const t0 = e.start ?? e.f0 + 20, dur = e.dur ?? 26, p = easeInOut((f - t0) / dur);
  shared.uLine.value = (Lc / 2 + 0.01) + (lineEnd - (Lc / 2 + 0.01)) * p;
  if (card) { const iq = ease(l / 12); r.domElement.style.opacity = String(iq); grp.position.y = st.cy - 0.6 * (1 - iq); }
  r.render(scene, cam);
}
