// trace3d：轨迹描线 / 混沌分叉（讲“小差别导致大结果”的蝴蝶效应：两条起点只差一点的线先重合、后彻底分开）。
// 学自 threejs.cc「Strange Attractors — A Collection of Orbits」：洛伦兹系统（σ=10, ρ=28, β=8/3）RK4 积分、先预热丢掉瞬态。
// 这里积分在 build 里一次算完（固定初值，确定性）；每条线预建成一整根管子，顶点带“序号”属性，
// 顶点着色器按 uHead（当前画到第几个点）决定可见、粗细和亮度：头部最粗最亮，旧轨迹变细、暗一档。update 只改 uniform。
// 2.1.0（2026-11-22 按审美规范 r5 重做）：旧的“加色发光细线 + 黄线 + 白色圆环标记”作废，换成
//   · 实心哑光圆管（不透明、有前后遮挡），暖白主光 + 冷色轮廓光；默认第一条薄荷、第二条雾蓝，lines[].color 只作可选覆盖
//   · 正在画的那一段最亮（近白，略粗，头上一小团同色柔光）；画过去的旧轨迹是同色暗一档
//   · 分叉点不再画圆环：一个小实心点 + 一根细线 + 一行中文；图例放在画面左右两侧中部（一小段本色线 + 名称），不放四角
//   · 默认镜头拉近并转到两翼展开的角度（dist 8.6、yaw -0.95）；画布外一圈淡淡的同色光晕
// 参数兼容旧 input：system、points、dt、scale、warmup、lines[{x0,color,text}]、draw、tail、tube（默认 0.017）、old、split、splitDist、splitText、
//   splitDx、splitDy、fov、yaw、spin、tilt、dist、lookY、legendY（横版默认元素高的一半，竖版 70）。lines[].en / splitEn 不显示。
import { THREE, TEXT, clamp, ease, h, svgEl, stage, toScreen, chip, leader, setLeader } from '../three3d.js';

const SYS = {
  lorenz: { p: [10, 28, 8 / 3], f: (x, y, z, p, o) => { o[0] = p[0] * (y - x); o[1] = x * (p[1] - z) - y; o[2] = x * y - p[2] * z; }, dt: 0.005, map: (x, y, z) => [x, z - 25, y], s: 0.1 },
  aizawa: { p: [0.95, 0.7, 0.6, 3.5, 0.25, 0.1], f: (x, y, z, p, o) => { o[0] = (z - p[1]) * x - p[3] * y; o[1] = p[3] * x + (z - p[1]) * y; o[2] = p[2] + p[0] * z - z * z * z / 3 - (x * x + y * y) * (1 + p[4] * z) + p[5] * z * x * x * x; }, dt: 0.01, map: (x, y, z) => [x, z - 0.6, y], s: 1.6 },
};
const k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0];
function rk4(S, s, hh) {
  const [x, y, z] = s, h2 = hh / 2, f = S.f, p = S.p;
  f(x, y, z, p, k1); f(x + h2 * k1[0], y + h2 * k1[1], z + h2 * k1[2], p, k2); f(x + h2 * k2[0], y + h2 * k2[1], z + h2 * k2[2], p, k3); f(x + hh * k3[0], y + hh * k3[1], z + hh * k3[2], p, k4);
  const c = hh / 6; s[0] = x + c * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); s[1] = y + c * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); s[2] = z + c * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
}

const VS = `
attribute vec3 aC, aN; attribute float aI;
uniform float uHead, uR0, uR1, uTail;
varying float vK, vOn; varying vec3 vNv, vVv;
void main(){
  float age = uHead - aI;
  vOn = step(0.0, age);
  float k = exp(-max(age, 0.0) / uTail);            // 越靠近头部越接近 1
  float r = (uR0 + uR1 * k) * vOn * smoothstep(-1.0, 6.0, age);
  vK = k;
  vNv = normalize(normalMatrix * aN);
  vec4 mv = modelViewMatrix * vec4(aC + aN * r, 1.0);
  vVv = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform vec3 uCol; uniform float uOld;
varying float vK, vOn; varying vec3 vNv, vVv;
void main(){
  if (vOn < 0.5) discard;
  vec3 n = normalize(vNv);
  float dif = max(dot(n, normalize(vec3(-0.45, 0.75, 0.5))), 0.0);
  float rim = pow(1.0 - abs(dot(n, normalize(vVv))), 2.0);
  vec3 deep = uCol * vec3(.30, .40, .50);                               // 同色暗一档（偏深雾蓝）
  vec3 base = mix(deep, uCol, clamp(uOld + (1.0 - uOld) * smoothstep(0.0, 0.55, vK), 0.0, 1.0));
  base = mix(base, vec3(.95, .985, .97), smoothstep(0.45, 1.0, vK) * 0.8);   // 正在画的一段：近白
  vec3 c = base * (0.5 + 0.5 * dif) * vec3(1.0, 0.985, 0.95) + vec3(.62, .79, 1.0) * rim * (0.10 + 0.14 * vK);
  gl_FragColor = vec4(c, 1.0);
}`;
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
const LINE_COLS = ['#b7e1d1', '#93c4ee', '#a9d8de', '#7fa8dc'];
document.head.append(h('style', '', `.x3 canvas.tr3d{filter:drop-shadow(0 0 18px rgba(169,216,222,.26))}`));

function tubeGeo(pts, N, RAD) {
  // 平行移动标架：沿折线逐点传递法向，避免扭转
  const V = N * RAD, aC = new Float32Array(V * 3), aN = new Float32Array(V * 3), aI = new Float32Array(V), idx = new Uint32Array((N - 1) * RAD * 6);
  const T = new THREE.Vector3(), Nn = new THREE.Vector3(1, 0, 0), B = new THREE.Vector3(), tmp = new THREE.Vector3(), P = (i, v) => v.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    P(Math.min(N - 1, i + 1), a); P(Math.max(0, i - 1), b); T.subVectors(a, b).normalize();
    tmp.copy(Nn).sub(T.clone().multiplyScalar(Nn.dot(T))); if (tmp.lengthSq() < 1e-8) tmp.set(0, 1, 0).cross(T); Nn.copy(tmp.normalize()); B.crossVectors(T, Nn);
    for (let k = 0; k < RAD; k++) {
      const th = k / RAD * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), v = i * RAD + k;
      aC[v * 3] = pts[i * 3]; aC[v * 3 + 1] = pts[i * 3 + 1]; aC[v * 3 + 2] = pts[i * 3 + 2];
      aN[v * 3] = Nn.x * c + B.x * s; aN[v * 3 + 1] = Nn.y * c + B.y * s; aN[v * 3 + 2] = Nn.z * c + B.z * s; aI[v] = i;
    }
  }
  let q = 0; for (let i = 0; i < N - 1; i++) for (let k = 0; k < RAD; k++) { const a0 = i * RAD + k, a1 = i * RAD + (k + 1) % RAD, b0 = a0 + RAD, b1 = a1 + RAD; idx[q++] = a0; idx[q++] = b0; idx[q++] = a1; idx[q++] = a1; idx[q++] = b0; idx[q++] = b1; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(aC, 3)); g.setAttribute('aC', new THREE.BufferAttribute(aC, 3)); g.setAttribute('aN', new THREE.BufferAttribute(aN, 3)); g.setAttribute('aI', new THREE.BufferAttribute(aI, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
}

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h); r.domElement.classList.add('tr3d');
  r.toneMapping = THREE.NoToneMapping;
  const S = SYS[e.system || 'lorenz'], N = Math.min(e.points || 6500, 16000), RAD = 6, dt = (e.dt ?? S.dt) * (e.points ? 1 : 9000 / 6500), sc = (e.scale ?? 1) * S.s;
  const lines = e.lines || [{ x0: [0.1, 0, 0] }];
  // 第一条线的初值先预热（丢掉瞬态），其余线 = 预热后的点 + 各自与第一条线 x0 的差，这样“只差一点”是真的只差一点
  const warm = [...lines[0].x0]; for (let i = 0; i < (e.warmup ?? 1500); i++) rk4(S, warm, dt);
  const tex = glowTex(), tube = (e.tube ?? 0.017) * (e.scale ?? 1);
  const L = lines.map((ln, li) => {
    const s = warm.map((v, k) => v + (ln.x0[k] - lines[0].x0[k])), pts = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const m = S.map(s[0], s[1], s[2]); pts[i * 3] = m[0] * sc; pts[i * 3 + 1] = m[1] * sc; pts[i * 3 + 2] = m[2] * sc; rk4(S, s, dt); }
    const hex = ln.color || LINE_COLS[li % LINE_COLS.length];
    const mat = new THREE.ShaderMaterial({
      uniforms: { uHead: { value: 0 }, uR0: { value: tube }, uR1: { value: tube * 1.5 }, uTail: { value: (e.tail ?? 300) / 3 }, uCol: { value: hex3(hex) }, uOld: { value: clamp((e.old ?? 0.26) + 0.26) } },
      vertexShader: VS, fragmentShader: FS,
    });
    const mesh = new THREE.Mesh(tubeGeo(pts, N, RAD), mat); mesh.frustumCulled = false; scene.add(mesh);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(hex), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity: 0.8 })); head.renderOrder = 2; scene.add(head);
    let c = null, sw = null; if (ln.text) { c = chip(ln.text, null, hex, 'sm'); n.append(c); sw = svgEl('line', { stroke: hex, 'stroke-width': 3, 'stroke-linecap': 'round' }); svg.append(sw); }
    return { ln, pts, mat, mesh, head, c, sw, RAD };
  });
  // 分叉点：前两条线距离第一次超过阈值的位置
  let split = -1; if (L.length > 1 && e.split !== false) { const a = L[0].pts, b = L[1].pts, thr = (e.splitDist ?? 2.5) * sc; for (let i = 0; i < N; i++) if (Math.hypot(a[i * 3] - b[i * 3], a[i * 3 + 1] - b[i * 3 + 1], a[i * 3 + 2] - b[i * 3 + 2]) > thr) { split = i; break; } }
  let mark = null, mChip = null, mL = null;
  if (split >= 0) {
    mark = new THREE.Mesh(new THREE.SphereGeometry(tube * 3.2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    mark.position.set(L[0].pts[split * 3], L[0].pts[split * 3 + 1], L[0].pts[split * 3 + 2]); mark.renderOrder = 3; scene.add(mark);
    if (e.splitText) { mChip = chip(e.splitText, null, TEXT.line, 'sm'); n.append(mChip); mL = leader(svg); }
  }
  const cam = new THREE.PerspectiveCamera(e.fov || 32, e.w / e.h, 0.1, 200);
  return { n, st: { noCenter: true, r, scene, cam, L, N, split, mark, mChip, mL, P: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, L, N, split, mark, mChip, mL, P } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const dr = e.draw || [e.f0 + 10, e.f1 - 20], p = clamp((f - dr[0]) / (dr[1] - dr[0])), q = 0.4 * p + 0.6 * p * p * (3 - 2 * p);   // 开头慢、看得清两线重合
  const head = Math.max(1, q * (N - 1));
  const yaw = (e.yaw ?? -0.95) + l * (e.spin ?? 0.0018), el = (e.tilt ?? 12) * Math.PI / 180, dist = e.dist ?? Math.max(8.6, 10.8 * H / W);   // 窄画面自动退远
  cam.position.set(Math.sin(yaw) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(yaw) * Math.cos(el) * dist); cam.lookAt(0, e.lookY ?? 0, 0); cam.updateMatrixWorld();
  for (const o of L) {
    o.mat.uniforms.uHead.value = head;
    const hi = Math.floor(head), fr = head - hi, a = o.pts, j = Math.min(N - 1, hi + 1);
    P.set(a[hi * 3] + (a[j * 3] - a[hi * 3]) * fr, a[hi * 3 + 1] + (a[j * 3 + 1] - a[hi * 3 + 1]) * fr, a[hi * 3 + 2] + (a[j * 3 + 2] - a[hi * 3 + 2]) * fr);
    o.head.position.copy(P); o.head.scale.setScalar(0.42 * ease(l / 10)); o.mesh.geometry.setDrawRange(0, Math.min(N - 1, hi + 1) * o.RAD * 6);
  }
  if (mark) { const t = clamp((head - split) / 120); mark.material.opacity = ease(t * 3) * 0.95; }
  r.render(scene, cam);
  // 图例：左右两侧中部，一小段本色线 + 名称
  const gy = e.legendY ?? (W >= H * 1.3 ? H * 0.5 : 70);   // 横版放两侧中部；竖版两侧没有空，放回上方
  L.forEach((o, i) => { if (!o.c) return; const t0 = e.f0 + 8 + i * 6, pp = ease((f - t0) / 10), right = i % 2 === 1, y = gy + Math.floor(i / 2) * 74;
    o.c.style.display = f >= t0 ? '' : 'none'; o.c.className = 'x3chip sm' + (right ? ' r' : '');
    Object.assign(o.c.style, right ? { right: '0px', left: '' } : { left: '0px', right: '' });
    Object.assign(o.c.style, { top: y + 'px', transform: `translateY(-50%) translateX(${((1 - pp) * (right ? 10 : -10)).toFixed(2)}px)`, opacity: pp.toFixed(4) });
    const x0 = right ? W - 12 : 12, x1 = x0 + (right ? -54 : 54) * pp;
    for (const [k, v] of [['x1', x0], ['x2', x1.toFixed(2)], ['y1', y - 38], ['y2', y - 38], ['opacity', (f >= t0 ? pp : 0).toFixed(4)]]) o.sw.setAttribute(k, String(v)); });
  if (mChip) {
    const t = head - split, s = toScreen(mark.position, cam, W, H), ly = s[1] + (e.splitDy ?? 0), lx = s[0] + (s[0] > W / 2 ? -1 : 1) * (e.splitDx ?? 200), d = clamp(t / 40);
    setLeader(mL, [[s[0], s[1]], [lx, ly]], TEXT.line, d, 0.9);
    const pp = ease((t - 20) / 30);
    mChip.style.display = t > 20 ? '' : 'none'; mChip.className = 'x3chip sm' + (lx < s[0] ? ' r' : '');
    Object.assign(mChip.style, lx < s[0] ? { right: (W - lx + 6) + 'px', left: '' } : { left: (lx + 6) + 'px', right: '' });
    Object.assign(mChip.style, { top: ly + 'px', transform: 'translateY(-50%)', opacity: pp.toFixed(4) });
  }
}
