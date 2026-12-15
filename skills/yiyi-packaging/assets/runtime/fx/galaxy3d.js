// galaxy3d：星系漩涡 / 数据云（讲海量与规模、平台生态、流量池；consume 让外圈点卷进中心 = 头部吸走流量；share 把一部分点提亮 = “你的那一份”）。
// 合并 A 组「星系漩涡」与 D 组「粒子星系 / 数据云」两份笔记。
// 学自 three.js 官方 webgpu_tsl_galaxy（MIT）：radius = r^1.5 * 5、angle = 臂角 + t * (1 - r) 的差速旋转、pow3 随机偏移；
// 以及 Ten Billion Years（dust.blue）的 consume 内卷思路。这里是 WebGL Points + 自写 ShaderMaterial，位置全在顶点着色器里按 uniform 解析求出。
// 2.1.0（2026-11-22 按审美规范 r5 重做，参照 morph3d）：旧的“加色发光点 + 黄色星核”外观作废，换成
//   · 沙粒：普通混合的实心小圆点，大小四档；旋臂中线最密最亮，往两侧变暗
//   · 颜色：从里到外连续过渡，星核近白薄荷 → 薄荷 → 青 → 雾蓝；inside / mid / teal / outside 只作可选覆盖
//   · share 的那一份：近白、略大；其余同色暗一档（dim 控制压暗多少）。hotColor 只作可选覆盖
//   · 景深：离焦平面越远弥散圆越大；四周散着一层同色暗一档的浮尘（ambient，默认 700 颗，0 = 不要）
//   · 星核柔光换成近白薄荷，画布外一圈淡淡的同色光晕；标注 = 细线 + 一行中文，缓出入场不弹跳
// 参数兼容旧 input：count、seed、arms、twist、spin、phase、tilt、yaw、orbit、dist（默认 14.5，旧默认 19.5 时物体太小）、lookY、fov、size、dim、
//   reveal、share、hotF、hotText、hotAt、consume、coreText、coreF、coreDx、coreDy。hotEn / coreEn 不显示。新增可选：ambient。
import { THREE, clamp, ease, h, stage, toScreen, chip, leader, setLeader } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 关键帧插值：[[f, v], ...]，帧号用整片帧号；单个数字表示常量
function kf(list, f, dflt) {
  if (list === undefined) return dflt; if (typeof list === 'number') return list;
  if (f <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (f < list[i][0]) { const [a, va] = list[i - 1], [b, vb] = list[i]; const p = (f - a) / (b - a), s = p * p * (3 - 2 * p); return va + (vb - va) * s; }
  return list[list.length - 1][1];
}

const VS = `
attribute float aR, aB, aHot, aSz; attribute vec3 aO;
uniform float uT, uArms, uTwist, uReveal, uConsume, uPx, uSize, uHotK, uDim, uFocus, uCoc;
uniform vec3 uIn, uMid, uTeal, uOut, uHotC;
varying vec3 vC; varying float vA, vS;
void main(){
  float amb = step(1.5, aR), rr = min(aR, 1.0);
  float rad = pow(rr, 1.5) * 5.0;
  // 差速：内圈转得快，外圈慢
  float ang = aB * 6.28318 / uArms - rr * uTwist + uT * (1.0 - rr) * 1.6;   // 初始卷曲与差速同向，越转越卷
  // consume：由内向外依次卷进中心
  float c = smoothstep(0.0, 1.0, uConsume * 1.6 - rr * 0.6) * (1.0 - amb);
  rad *= 1.0 - 0.94 * c;
  ang += c * (2.6 + 3.0 * (1.0 - rr));
  vec3 off = aO * (rr * 1.25 + 0.18) * (1.0 - 0.85 * c);
  off.y *= 0.45;
  vec3 p = mix(vec3(cos(ang), 0.0, sin(ang)) * rad + off, aO * vec3(11.0, 4.2, 11.0), amb);
  // 颜色：从里到外连续过渡（近白薄荷 → 薄荷 → 青 → 雾蓝）
  float k = 1.0 - pow(1.0 - rr, 2.0);
  vec3 col = k < 0.22 ? mix(uIn, uMid, k / 0.22) : (k < 0.6 ? mix(uMid, uTeal, (k - 0.22) / 0.38) : mix(uTeal, uOut, (k - 0.6) / 0.4));
  // 明暗：旋臂中线最亮，往两侧暗下去；星核附近整体提亮
  float tone = clamp(1.0 - length(aO) * 1.15, 0.0, 1.0);
  float lum = mix(0.5, 1.08, tone) * mix(1.0, 0.84, k) + 0.5 * (1.0 - smoothstep(0.0, 0.16, rr));
  col = mix(col * min(lum, 1.0), vec3(.95, .99, .97), clamp(lum - 1.0, 0.0, 1.0) * 0.8);
  col = mix(col, uOut * (0.3 + 0.35 * aSz), amb);
  float hot = aHot * uHotK;
  vC = mix(col * (1.0 - uDim * uHotK * (1.0 - aHot)), uHotC, hot);
  float rev = mix(smoothstep(uReveal, uReveal - 0.08, rr), 1.0, amb);   // 从核心往外长出来
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  float big = aSz > .985 ? 2.5 : aSz > .9 ? 1.7 : aSz > .55 ? 1.05 : .72;
  float base = big * (1.0 + hot * 0.55) * uSize * uPx / d * rev;     // 粒子本身的屏幕直径
  float coc = max(0.0, abs(d - uFocus) / d * uCoc - 1.0);            // 离焦越远，弥散圆越大
  float s = max(1.6, base + coc); gl_PointSize = min(s, 48.0) * step(0.001, rev);
  vS = coc / s;
  float a0 = mix(mix(.68, .98, tone), .5, amb) + hot * .3;
  vA = rev * a0 * (1.0 - 0.3 * c) * clamp((base*base + 2.0) / (s*s), 0.1, 1.0) * (1.0 + vS * 1.6);
}`;
const FS = `
uniform vec2 uRes;
varying vec3 vC; varying float vA, vS;
void main(){
  float d = length(gl_PointCoord - .5) * 2.; float a = 1. - smoothstep(mix(.55, .15, vS), 1., d);
  vec2 q = gl_FragCoord.xy / uRes;
  float ef = smoothstep(0., .07, q.x) * smoothstep(0., .07, 1. - q.x) * smoothstep(0., .1, q.y) * smoothstep(0., .08, 1. - q.y);
  gl_FragColor = vec4(vC, a * min(vA, 1.) * ef);
}`;
// 十六进制色 → sRGB 三元组（ShaderMaterial 直接输出，不经色彩管理）
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
document.head.append(h('style', '', `.x3 canvas.gx3d{filter:drop-shadow(0 0 20px rgba(169,216,222,.28))}`));

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h); r.domElement.classList.add('gx3d');
  r.toneMapping = THREE.NoToneMapping;
  const NG = Math.min(e.count || 24000, 40000), NA = Math.min(e.ambient ?? 700, 3000), N = NG + NA, R = rng(e.seed ?? 11), arms = e.arms || 4, share = e.share || 0;
  const aR = new Float32Array(N), aB = new Float32Array(N), aO = new Float32Array(N * 3), aHot = new Float32Array(N), aSz = new Float32Array(N);
  for (let i = 0; i < NG; i++) {
    aR[i] = R(); aB[i] = Math.floor(R() * arms);
    for (let k = 0; k < 3; k++) aO[i * 3 + k] = Math.pow(R() * 2 - 1, 3);
    aHot[i] = R() < share ? 1 : 0; aSz[i] = R();
  }
  for (let i = NG; i < N; i++) { aR[i] = 2; for (let k = 0; k < 3; k++) aO[i * 3 + k] = R() * 2 - 1; aSz[i] = R(); }   // 浮尘：位置固定
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aR', new THREE.BufferAttribute(aR, 1)); g.setAttribute('aB', new THREE.BufferAttribute(aB, 1));
  g.setAttribute('aO', new THREE.BufferAttribute(aO, 3)); g.setAttribute('aHot', new THREE.BufferAttribute(aHot, 1)); g.setAttribute('aSz', new THREE.BufferAttribute(aSz, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
  const fov = e.fov || 34;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      uT: { value: 0 }, uArms: { value: arms }, uTwist: { value: e.twist ?? 3.2 }, uReveal: { value: 1 }, uConsume: { value: 0 },
      uPx: { value: e.h / (2 * Math.tan(fov * Math.PI / 360)) }, uSize: { value: (e.size || 0.085) * 0.4 }, uHotK: { value: 0 }, uDim: { value: (e.dim ?? 0.7) * 0.55 },
      uFocus: { value: 14.5 }, uCoc: { value: 9 * e.h / 900 }, uRes: { value: new THREE.Vector2(e.w, e.h) },
      uIn: { value: hex3(e.inside || '#f2fbf7') }, uMid: { value: hex3(e.mid || '#c2e6d6') }, uTeal: { value: hex3(e.teal || '#a9d8de') }, uOut: { value: hex3(e.outside || '#8fb2dc') }, uHotC: { value: hex3(e.hotColor || '#f2fbf7') },
    },
    vertexShader: VS, fragmentShader: FS,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 1; scene.add(pts);
  // 星核柔光：一张加法混合的径向渐变面片（近白薄荷），始终朝向镜头
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(242,251,247,.9)'); gr.addColorStop(0.22, 'rgba(183,225,209,.34)'); gr.addColorStop(0.55, 'rgba(169,216,222,.1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 1 }));
  glow.renderOrder = 0; scene.add(glow);
  const cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 200);
  let hotChip = null, coreChip = null, coreL = null;
  if (e.hotText) { hotChip = chip(e.hotText, null, '#d4ead0'); n.append(hotChip); }
  if (e.coreText) { coreChip = chip(e.coreText, null, '#d4ead0'); n.append(coreChip); coreL = leader(svg); }
  return { n, st: { noCenter: true, r, scene, cam, mat, glow, hotChip, coreChip, coreL } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, mat, glow, hotChip, coreChip, coreL } = st, U = mat.uniforms, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 10));
  const rv = e.reveal || [e.f0, e.f0 + 40];
  U.uReveal.value = 0.08 + 1.0 * ease((f - rv[0]) / (rv[1] - rv[0]));
  U.uT.value = l / 30 * (e.spin ?? 0.35) + (e.phase ?? 0);
  const cons = kf(e.consume, f, 0); U.uConsume.value = cons;
  const hotF = e.hotF ?? Infinity; U.uHotK.value = clamp((f - hotF) / 12);
  // 镜头：tilt 是相对盘面的仰角（90 = 正俯视），可写关键帧
  const tilt = kf(e.tilt, f, 32) * Math.PI / 180, yaw = (e.yaw ?? 0.4) + l * (e.orbit ?? 0.0015), dist = (e.dist ?? 14.5) * (1 - 0.07 * ease(l / 180)) * (1 - 0.18 * cons);
  cam.position.set(Math.sin(yaw) * Math.cos(tilt) * dist, Math.sin(tilt) * dist, Math.cos(yaw) * Math.cos(tilt) * dist);
  cam.lookAt(0, e.lookY ?? -0.3, 0); cam.updateMatrixWorld();
  U.uFocus.value = dist;
  const gs = (2.6 + 1.5 * cons) * ease((f - rv[0]) / 20); glow.scale.set(gs, gs, 1); glow.material.opacity = 0.55 + 0.25 * cons;
  r.render(scene, cam);
  if (hotChip) {
    const p = ease((f - hotF - 4) / 10);
    hotChip.style.display = f >= hotF + 4 ? '' : 'none';
    const at = e.hotAt || [W * 0.5, H * 0.1];
    Object.assign(hotChip.style, { left: at[0] + 'px', top: at[1] + 'px', transform: `translate(-50%,-50%) translateY(${((1 - p) * 12).toFixed(2)}px)`, opacity: p.toFixed(4) });
  }
  if (coreChip) {
    const t0 = e.coreF ?? (e.consume && e.consume.length ? e.consume[0][0] : e.f0 + 40), s = toScreen(new THREE.Vector3(0, 0, 0), cam, W, H);
    const ly = Math.min(s[1] + (e.coreDy ?? 300), H - 60), lx = s[0] + (e.coreDx ?? 200);
    setLeader(coreL, [[s[0], s[1]], [s[0], ly], [lx, ly]], '#d4ead0', clamp((f - t0) / 8), 0.9);
    const p = ease((f - t0 - 4) / 10);
    coreChip.style.display = f >= t0 + 4 ? '' : 'none';
    Object.assign(coreChip.style, { left: (lx + 6) + 'px', top: ly + 'px', transform: `translateY(-50%) translateX(${((1 - p) * -10).toFixed(2)}px)`, opacity: p.toFixed(4) });
  }
}
