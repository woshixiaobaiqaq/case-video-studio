// chladni：克拉尼共振（讲“混乱到秩序”“找到底层规律”“同一套方法换个参数，结果完全不同”）。
// 学自 threejs.cc「Chladni Cymatics」（ekimroyrp/260610_ChladniCymatics，MIT）：场 F = cos(mπx)cos(nπy) - cos(nπx)cos(mπy)，
// 沙点沿 -F·∇F 往节线（F = 0）滑，速度带阻尼。原作按实时时钟积分；这里在 build 里按固定步长把每一帧的位置全部预计算好（Int16 存储），
// update 只把对应帧整块拷进 position，正反 seek 一致。切换模式时给所有点一次“拍击”，花纹先崩散再重组。
// 2.1.0（2026-11-22 按审美规范 r5 重做）：旧的“暗灰板 + 加色白点 + 成形闪黄”作废，换成
//   · 板子：有厚度的哑光磨砂板，深雾蓝 → 深青绿从左到右连续过渡，上沿一圈细亮边，下面一根同色立柱，落在地面上有柔和阴影
//   · 沙粒：普通混合的实心小圆点，大小四档，从左到右浅雾蓝 → 薄荷；新花纹成形时整体提亮到近白再褪回（不再闪黄）
//   · 灯光：暖白主光出阴影 + 冷色轮廓光；板子放大到占元素框宽约 65%，略偏左，名称放在板子右侧（细线 + 一行中文）
// 参数兼容旧 input：count、seed、substeps、modes[{f,m,n,text}]、attract、kick、jitter、plateSize、fov、dotSize、view、tilt（默认 48）、yaw、orbit、
//   dist（默认 13.5，窄画面自动退远；旧默认 20 时物体太小）、lookY。dot / plate / edge / flash 颜色只作可选覆盖；modes[].en、modes[].color 不再使用。
//   新增可选：shiftX（板子往左偏多少世界单位，横版默认 0.55，竖版 0；0 = 居中）；竖版名称放板子上方、label:false（不显示名称）。
import { THREE, RoundedBoxGeometry, TEXT, clamp, ease, h, stage, toScreen, chip, leader, setLeader } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PI = Math.PI;
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
document.head.append(h('style', '', `.x3 canvas.chl{filter:drop-shadow(0 0 22px rgba(169,216,222,.16))}`));

const VS = `
attribute float aSeed;
uniform float uScale, uSize, uSpan, uFlash, uOv;
uniform vec3 uCol, uFlashC;
varying vec3 vC; varying float vA;
vec3 rampc(float t){ return t < .5 ? mix(vec3(.59,.71,.85), vec3(.66,.85,.87), t*2.) : mix(vec3(.66,.85,.87), vec3(.83,.92,.82), t*2. - 1.); }   // 从左到右：浅雾蓝 → 薄荷
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float big = aSeed > .985 ? 2.3 : aSeed > .9 ? 1.6 : aSeed > .5 ? 1.05 : .74;
  gl_PointSize = max(1.6, big * uSize * uScale / -mv.z);
  float tone = fract(aSeed * 37.31);
  vec3 c = mix(rampc(clamp(position.x / uSpan * .5 + .5, 0., 1.)), uCol, uOv) * mix(.62, 1.0, tone);
  vC = mix(c, uFlashC, uFlash * .85);
  vA = mix(.74, .98, tone);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
varying vec3 vC; varying float vA;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  float a = 1. - smoothstep(.55, 1., d);
  if (a <= 0.0) discard;
  gl_FragColor = vec4(vC, a * vA);
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const N = Math.min(e.count || 12000, 24000), R = rng(e.seed ?? 2), SUB = e.substeps || 3, dur = e.f1 - e.f0;
  const modes = (e.modes || [{ f: e.f0 + 10, m: 1, n: 2 }]).slice().sort((a, b) => a.f - b.f);
  const att = e.attract ?? 0.085, damp = 0.9, kick = e.kick ?? 0.03, jit = e.jitter ?? 0.0005;
  // 预计算：每帧 N 个点 × 2 个坐标，Int16 定点（±1 → ±32000）
  const tab = new Int16Array((dur + 1) * N * 2);
  const px = new Float32Array(N), py = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { px[i] = R() * 2 - 1; py[i] = R() * 2 - 1; seed[i] = R(); }
  let mi = -1;
  for (let fr = 0; fr <= dur; fr++) {
    const f = e.f0 + fr;
    let nm = mi; while (nm + 1 < modes.length && f >= modes[nm + 1].f) nm++;
    if (nm !== mi) { mi = nm; if (fr > 0) for (let i = 0; i < N; i++) { vx[i] += (R() - 0.5) * kick; vy[i] += (R() - 0.5) * kick; } }
    if (fr > 0) for (let s = 0; s < SUB; s++) {
      const t = (fr + s / SUB) / 30;
      for (let i = 0; i < N; i++) {
        let fx = 0, fy = 0;
        if (mi >= 0) {
          const { m, n: nn } = modes[mi], X = PI * px[i], Y = PI * py[i];
          const cmx = Math.cos(m * X), cny = Math.cos(nn * Y), cnx = Math.cos(nn * X), cmy = Math.cos(m * Y);
          const F = cmx * cny - cnx * cmy;
          const gx = -m * PI * Math.sin(m * X) * cny + nn * PI * Math.sin(nn * X) * cmy;
          const gy = -nn * PI * cmx * Math.sin(nn * Y) + m * PI * cnx * Math.sin(m * Y);
          const pull = -F * att / (PI * PI * (m * m + nn * nn));   // 按频率归一，高低模式收敛速度相近
          fx = gx * pull; fy = gy * pull;
        }
        const pulse = Math.sin(seed[i] * 91.7 + t * 6) * jit;
        vx[i] = (vx[i] + fx + pulse * 0.6) * damp; vy[i] = (vy[i] + fy + Math.cos(seed[i] * 57.3 + t * 5) * jit * 0.6) * damp;
        px[i] += vx[i]; py[i] += vy[i];
        if (px[i] > 1) { px[i] = 2 - px[i]; vx[i] *= -0.5; } else if (px[i] < -1) { px[i] = -2 - px[i]; vx[i] *= -0.5; }
        if (py[i] > 1) { py[i] = 2 - py[i]; vy[i] *= -0.5; } else if (py[i] < -1) { py[i] = -2 - py[i]; vy[i] *= -0.5; }
      }
    }
    const o = fr * N * 2;
    for (let i = 0; i < N; i++) { tab[o + i * 2] = Math.round(px[i] * 32000); tab[o + i * 2 + 1] = Math.round(py[i] * 32000); }
  }
  const P = e.plateSize ?? 3, fov = e.fov || 30;
  r.domElement.classList.add('chl');
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), P * 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: e.h / (2 * Math.tan(fov * PI / 360)) }, uSize: { value: (e.dotSize ?? 0.03) * 0.86 }, uSpan: { value: P }, uFlash: { value: 0 },
      uCol: { value: hex3(e.dot || '#a9d8de') }, uOv: { value: e.dot ? 1 : 0 }, uFlashC: { value: hex3(e.flash || '#f2fbf7') } },
    vertexShader: VS, fragmentShader: FS,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  // 板子：有厚度的哑光磨砂板，顶点色从左（深雾蓝）到右（深青绿）连续过渡
  const TH = 0.26, PW = P * 2 + 0.36, pg = new RoundedBoxGeometry(PW, TH, PW, 4, 0.07);
  { const pp = pg.attributes.position, col = new Float32Array(pp.count * 3), c0 = new THREE.Color(e.plate || '#1b3654'), c1 = new THREE.Color(e.plate || '#19423d'), c = new THREE.Color();
    for (let i = 0; i < pp.count; i++) { c.copy(c0).lerp(c1, clamp(pp.getX(i) / PW + 0.5)); if (pp.getY(i) < 0) c.multiplyScalar(0.7); c.toArray(col, i * 3); }
    pg.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  const plate = new THREE.Mesh(pg, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.1, clearcoat: 0.22, clearcoatRoughness: 0.6, envMapIntensity: 0.6 }));
  plate.position.y = -TH / 2; plate.castShadow = true; scene.add(plate);
  // 上沿细亮边
  const rim = P + 0.13, edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-rim, -rim], [rim, -rim], [rim, rim], [-rim, rim]].map(([x, z]) => new THREE.Vector3(x, 0.004, z))), new THREE.LineBasicMaterial({ color: new THREE.Color(e.edge || '#d4ead0'), transparent: true, opacity: 0.55 }));
  scene.add(edge);
  const FY = -2.0, sm = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.58, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, -FY - TH, 32), sm('#7fa8dc')); stem.position.y = (FY - TH) / 2; stem.castShadow = true; scene.add(stem);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.12, 48), sm('#3d6a8c')); foot.position.y = FY + 0.06; foot.castShadow = true; foot.receiveShadow = true; scene.add(foot);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.5 })); ground.rotation.x = -PI / 2; ground.position.y = FY; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-5, 10, 6); key.castShadow = true;
  const ext = P * 2.4; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0008; scene.add(key);
  const rimL = new THREE.DirectionalLight(0x9ec9ff, 1.2); rimL.position.set(6, 2.5, -6); scene.add(rimL);
  const cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 100);
  const chips = e.label === false ? [] : modes.map(md => { const c = chip(md.text || `模式 ${md.m}·${md.n}`, null, TEXT.line); n.append(c); return c; });
  const L = chips.length ? leader(svg) : null;
  return { n, st: { noCenter: true, r, scene, cam, g, mat, tab, N, P, modes, chips, L } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, g, mat, tab, N, P, modes, chips, L } = st;
  r.domElement.style.opacity = String(ease(l / 10));
  const fr = clamp(l, 0, e.f1 - e.f0), o = fr * N * 2, pos = g.attributes.position.array, k = P / 32000;
  for (let i = 0; i < N; i++) { pos[i * 3] = tab[o + i * 2] * k; pos[i * 3 + 1] = 0.02; pos[i * 3 + 2] = tab[o + i * 2 + 1] * k; }
  g.attributes.position.needsUpdate = true;
  let mi = -1; for (let i = 0; i < modes.length; i++) if (f >= modes[i].f) mi = i;
  // 新花纹成形后整体提亮到近白，再褪回本色
  const sf = mi >= 0 ? modes[mi].f : -1e9, fl = clamp((f - sf - 14) / 6) * (1 - clamp((f - sf - 26) / 14));
  mat.uniforms.uFlash.value = fl;
  const view = e.view || '3q', tilt = (view === 'top' ? 88 : (e.tilt ?? 48)) * PI / 180, yaw = (e.yaw ?? 0.22) + l * (e.orbit ?? 0.0012), asp = e.w / e.h, wide = asp >= 1.3, dist = (e.dist ?? Math.max(13.5, 21 / asp)) * (1 - 0.05 * ease(l / 200));   // 窄画面自动退远，板子不出框
  const sx = e.shiftX ?? (wide ? 0.55 : 0), ly0 = e.lookY ?? -0.6;
  cam.position.set(sx + Math.sin(yaw) * Math.cos(tilt) * dist, ly0 + Math.sin(tilt) * dist, Math.cos(yaw) * Math.cos(tilt) * dist);
  cam.lookAt(sx, ly0, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (!chips.length) return;
  // 名称放在板子右侧：从最靠右的板角引一根细线
  let s = null; for (const [x, z] of [[-P, -P], [P, -P], [P, P], [-P, P]]) { const q = toScreen(new THREE.Vector3(x, 0, z), cam, e.w, e.h); if (!s || q[0] > s[0]) s = q; }
  const t0 = mi >= 0 ? modes[mi].f + 4 : 1e9, lx = s[0] + 64;
  if (!wide) {   // 竖版 / 窄画面：右侧放不下，名称放在板子上方居中，不画线
    let top = 1e9; for (const [x, z] of [[-P, -P], [P, -P], [P, P], [-P, P]]) top = Math.min(top, toScreen(new THREE.Vector3(x, 0, z), cam, e.w, e.h)[1]);
    const c0 = toScreen(new THREE.Vector3(0, 0, 0), cam, e.w, e.h);
    setLeader(L, [[0, 0], [0, 0]], TEXT.line, 0, 0);
    chips.forEach((c, i) => { const p = ease((f - t0 - 2) / 10); c.style.display = i === mi && f >= t0 ? '' : 'none';
      Object.assign(c.style, { left: c0[0] + 'px', top: Math.max(50, top - 60) + 'px', transform: `translate(-50%,-50%) translateY(${((1 - p) * 10).toFixed(2)}px)`, opacity: p.toFixed(4) }); });
    return;
  }
  setLeader(L, [[s[0] - 6, s[1]], [lx, s[1]]], TEXT.line, mi >= 0 ? ease((f - modes[0].f - 4) / 8) : 0, 0.9);
  chips.forEach((c, i) => {
    const on = i === mi, p = ease((f - t0 - 2) / 10);
    c.style.display = on && f >= t0 ? '' : 'none';
    Object.assign(c.style, { left: (lx + 8) + 'px', top: s[1] + 'px', transform: `translateY(-50%) translateX(${((1 - p) * -10).toFixed(2)}px)`, opacity: p.toFixed(4) });
  });
}
