// taskTree：任务树分叉（讲“一个大任务被 AI 拆成几个子任务，再各自拆细，并行做完后结果汇回来”）。
// 动作参考 动效模板库 V075（motion-8197b521 Cursor｜递归任务编排）的“根节点先长出第一层分工、同一规则递归分叉、做完回到上层”；代码自写，不用其配色和英文。
// 和 explode3d（一个物体拆成零件）、prismSplit（一束光散成几路）区分：这里是“树状递归”，节点一层层往右长出去，做完再一层层汇回根。
// 画面：斜俯视的一块暗地面，树从左往右长：
//   · 根：一块石墨实体，顶面嵌雾蓝→薄荷渐变的磨砂玻璃板，板上每个末端子任务各有一格指示灯（做完一个亮一格）
//   · 子任务：同款更薄的石墨板 + 玻璃顶，层级越深越小；末端子任务顶面有一条进度槽（并行推进，各自快慢不同），做完弹出一枚近白的对勾
//   · 连线：正交折线的发光细管（父 → 中间竖线 → 子），先长出去；子任务做完后，一道亮光沿线逆流回父节点，父节点的指示格随之点亮
//   · 亮边：只在玻璃板的前沿和左沿各一条，从前左角最亮向两端渐隐，不是一圈匀色白框
//   · 主次：正在长出 / 正在做的最亮；全部汇回根后，根最亮（身后一团同色柔光），其余同色暗一档
//   · 名字：一行中文宋体渐变，无底板；根和中间层写在节点上方，末端写在节点右侧
// 动作（相对帧，按元素时长自动排，150–240 帧都行，默认 210）：根立住（第 0 帧就在画面里）→ 第一层沿折线长出 → 第二层递归长出（镜头同时拉开）→
//   末端并行推进、先后做完 → 结果逐层逆流汇回 → 根充能一次，可选的结果数字浮现在根下方 → 收尾轻推近。
// 每帧状态只由帧号决定，可正反 seek；随机用种子。
// 参数：x, y, w, h；root（根任务中文名）；kids（子任务数组，元素写字符串或 { text, kids }，可再嵌一层；建议第一层 2–3 个、每个 1–3 个末端，最多 3 层）；
//       result（可选，汇回根后浮现的数字：字符串或 { num, unit }，只写字幕里没有的新信息，例如用时）；
//       focus（可选，[{ f, node }] 或 [[f, node]]：f 为整片帧号，node 为节点中文名，空串取消；被点名的节点和它到根的那条路径最亮，其余暗一档）；
//       tilt（俯角，度，默认 40）；yaw（水平朝向，弧度，默认 -0.16）。不写颜色字段。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, stage, toScreen, TEXT } from '../three3d.js';

const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const D0 = new THREE.Color(0x1c3a5c), D1 = new THREE.Color(0x1b4a44);
const ramp = (t, k = 1, out = new THREE.Color()) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); const L = STOPS[i].clone().lerp(STOPS[i + 1], t - i); return out.copy(D0).lerp(D1, t / 4).lerp(L, k); };
const LINE_C = ['#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'].map(c => new THREE.Color(c));
const lineCol = t => { t = clamp(t) * 3; const i = Math.min(2, Math.floor(t)); return LINE_C[i].clone().lerp(LINE_C[i + 1], t - i); };
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.58, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.45, envMapIntensity: 0.6, ...o });
const rb = (w, hh, d, r = 0.04, seg = 3) => new RoundedBoxGeometry(w, hh, d, seg, Math.min(r, hh / 2.2, w / 2.2, d / 2.2));
const mesh = (g, geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
const mixv = (a, b, t) => a + (b - a) * t;
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',');
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function paint(geo, fn) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), tmp); c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
let SHEEN = null;
// 玻璃板上的一道斜向反光（加色叠加，透明底）
function sheenTex() {
  if (SHEEN) return SHEEN;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.18, 'rgba(235,250,246,.34)'); g.addColorStop(0.34, 'rgba(235,250,246,.05)'); g.addColorStop(0.62, 'rgba(235,250,246,0)'); g.addColorStop(0.8, 'rgba(235,250,246,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); return (SHEEN = new THREE.CanvasTexture(cv));
}
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(214,246,236,1)'); g.addColorStop(0.3, 'rgba(150,214,220,.42)'); g.addColorStop(1, 'rgba(150,214,220,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  return (GLOW = new THREE.CanvasTexture(cv));
}

// 发光细管：u = 0 在父端、1 在子端。uDraw 控制长到哪；uFlow 为做完后常驻的回流光点（朝父端走）；uR 为最多 3 道逆流亮光的位置（-1 = 无）
const VS = 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform vec3 uC; uniform float uDraw, uI, uFlow, uPh, uGlow; uniform vec3 uR; varying vec2 vUv; varying vec3 vN;
void main(){
  float u = vUv.x; if (u > uDraw) discard;
  float sh = abs(vN.z);
  float head = exp(-pow((uDraw - u) / .05, 2.)) * (1. - step(.999, uDraw));
  float p = 0.; for (int k = 0; k < 2; k++){ float c = 1. - fract(uPh + float(k) * .5); p += exp(-pow((u - c) / .06, 2.)) * smoothstep(0., .1, c) * smoothstep(1., .9, c); }
  float r = 0.;
  if (uR.x >= 0.) r += exp(-pow((u - uR.x) / .08, 2.));
  if (uR.y >= 0.) r += exp(-pow((u - uR.y) / .08, 2.));
  if (uR.z >= 0.) r += exp(-pow((u - uR.z) / .08, 2.));
  float hot = head * .9 + p * uFlow + r * 1.5;
  if (uGlow > .5){
    float a = (uI * .14 + hot * .55) * pow(sh, 1.6);
    gl_FragColor = vec4(mix(uC, vec3(1.), .35 * hot), clamp(a, 0., 1.));
  } else {
    vec3 c = uC * uI * (.55 + .45 * sh) + vec3(.92, 1., .97) * hot;
    gl_FragColor = vec4(c, 1.);
  }
  #include <colorspace_fragment>
}`;
function mkTube(scene, curve, rad, glow, col) {
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, rad, 10, false), new THREE.ShaderMaterial({
    uniforms: { uC: { value: col.clone() }, uDraw: { value: 0 }, uI: { value: 1 }, uFlow: { value: 0 }, uPh: { value: 0 }, uR: { value: new THREE.Vector3(-1, -1, -1) }, uGlow: { value: glow ? 1 : 0 } },
    vertexShader: VS, fragmentShader: FS, transparent: glow, depthWrite: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.frustumCulled = false; m.renderOrder = glow ? 5 : 0; m.castShadow = false; scene.add(m); return m;
}
// 正交折线（转角圆滑）：pts 为 Vector3 拐点
function orthoPath(pts, rr = 0.32) {
  const P = new THREE.CurvePath();
  let cur = pts[0].clone();
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1 = b.clone().sub(a), d2 = c.clone().sub(b), l1 = d1.length(), l2 = d2.length();
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const r = Math.min(rr, l1 / 2, l2 / 2), p1 = b.clone().addScaledVector(d1.normalize(), -r), p2 = b.clone().addScaledVector(d2.normalize(), r);
    if (cur.distanceTo(p1) > 1e-4) P.add(new THREE.LineCurve3(cur, p1));
    P.add(new THREE.QuadraticBezierCurve3(p1, b.clone(), p2)); cur = p2;
  }
  const last = pts[pts.length - 1]; if (cur.distanceTo(last) > 1e-4) P.add(new THREE.LineCurve3(cur, last));
  return P;
}
// 对勾（平放，近白凸起）
function checkGeo(s) {
  const sh = new THREE.Shape(), w = 0.07 * s;
  const A = [-0.22 * s, 0.0], B = [-0.06 * s, -0.15 * s], C = [0.24 * s, 0.16 * s];
  const n1 = [0.15 / 0.22, 0.16 / 0.22], n2 = [-0.31 / 0.43, 0.30 / 0.43];   // 两段的左法线（近似）
  sh.moveTo(A[0] + n1[0] * w * 0.6, A[1] + n1[1] * w * 0.6); sh.lineTo(B[0], B[1] + w * 1.1); sh.lineTo(C[0] + n2[0] * w * 0.6, C[1] + n2[1] * w * 0.6);
  sh.lineTo(C[0] - n2[0] * w * 0.6, C[1] - n2[1] * w * 0.6); sh.lineTo(B[0], B[1] - w * 1.1); sh.lineTo(A[0] - n1[0] * w * 0.6, A[1] - n1[1] * w * 0.6); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); return g;
}

// ── 树：解析、布局、时间表 ──
function parseTree(e) {
  const mk = (d, depth) => { const o = typeof d === 'string' ? { text: d } : (d || {}); const kids = depth < 3 ? (o.kids || []).map(k => mk(k, depth + 1)) : []; return { text: o.text || '', kids, depth }; };
  return { text: (typeof e.root === 'string' ? e.root : e.root?.text) || '', depth: 0, kids: (e.kids || []).map(k => mk(k, 1)) };
}
const SIZE = [[3.4, 0.86, 2.3], [2.6, 0.38, 1.3], [2.2, 0.26, 0.98], [1.8, 0.22, 0.84]];   // 各层宽、高、深

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene } = stage(n, e.w, e.h), W = e.w, H = e.h;
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const rnd = mulb(e.seed ?? 18);

  // 布局：末端按顺序排 z，父节点取子节点 z 的中点；x 按层级
  const root = parseTree(e), all = [], leaves = [];
  const walk = (nd, par) => { nd.par = par; nd.i = all.length; all.push(nd); nd.kids.forEach(k => walk(k, nd)); if (!nd.kids.length && nd !== root) leaves.push(nd); };
  walk(root, null);
  const maxDepth = Math.max(...all.map(a => a.depth)), DX = maxDepth >= 3 ? 4.0 : 4.6, DZ = 1.5;
  let zi = 0; const place = nd => { if (nd.kids.length) { nd.kids.forEach(place); nd.z = (nd.kids[0].z + nd.kids[nd.kids.length - 1].z) / 2; } else { nd.z = zi * DZ; zi++; } };
  if (root.kids.length) place(root); else root.z = 0;
  // 单个末端挂在第一层（没有第二层）时也要占一格；组与组之间多留一点空
  { let off = 0, prev = null; for (const lf of leaves) { const g = lf.depth > 1 ? lf.par : lf; if (prev && g !== prev) off += 0.35; lf.z += off; prev = g; }
    const re = nd => { if (nd.kids.length) { nd.kids.forEach(re); nd.z = (nd.kids[0].z + nd.kids[nd.kids.length - 1].z) / 2; } }; re(root);
    // 第一层相邻节点至少隔 2.5（中间要放名字），不够就把后面的子树整体往后挪
    const shift = (nd, d) => { nd.z += d; nd.kids.forEach(k => shift(k, d)); };
    for (let j = 1; j < root.kids.length; j++) { const gap = root.kids[j].z - root.kids[j - 1].z; if (gap < 2.5) for (let q = j; q < root.kids.length; q++) shift(root.kids[q], 2.5 - gap); }
    re(root); }
  const z0 = root.z; for (const a of all) { a.z -= z0; a.x = a.depth * DX; [a.w, a.hh, a.d] = SIZE[Math.min(3, a.depth)]; }
  const maxX = Math.max(1, ...all.map(a => a.x));

  // 时间表（相对帧，先按名义帧排，再整体缩放到元素时长）
  const dur = Math.max(150, (e.f1 ?? e.f0 + 210) - e.f0);
  root.tPop = 0;
  const TRUNK = 7, BR = 10, STG = 4;
  const sched = nd => {
    const t0 = nd === root ? 12 : nd.tPop + 13;
    nd.tTrunk0 = t0; nd.tTrunk1 = t0 + TRUNK;
    nd.kids.forEach((k, j) => { k.tGrow0 = nd.tTrunk1 + j * STG; k.tGrow1 = k.tGrow0 + BR; k.tPop = k.tGrow1 - 2; sched(k); });
  };
  sched(root);
  for (const lf of leaves) { lf.tWork0 = lf.tPop + 6; lf.tDone = lf.tWork0 + 28 + Math.round(rnd() * 34); }
  const RET = 12;
  const done = nd => { if (!nd.kids.length) return nd.tDone; nd.kids.forEach(k => { done(k); k.tArr = k.tDone + RET; }); nd.tDone = Math.max(...nd.kids.map(k => k.tArr)) + 2; return nd.tDone; };
  done(root);
  if (!root.kids.length) root.tDone = 20;
  const target = dur * 0.66, sc = root.tDone > target ? target / root.tDone : Math.min(1.25, target / root.tDone);
  for (const a of all) for (const k of ['tPop', 'tTrunk0', 'tTrunk1', 'tGrow0', 'tGrow1', 'tWork0', 'tDone', 'tArr']) if (a[k] !== undefined) a[k] *= sc;

  // ── 节点
  const graphite = () => M(0x1d242d, { roughness: 0.4, metalness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.28, transparent: true });
  for (const a of all) {
    const g = new THREE.Group(); g.position.set(a.x, 0, a.z); scene.add(g); a.g = g;
    const inner = new THREE.Group(); g.add(inner); a.inner = inner;
    a.baseM = graphite();
    mesh(inner, rb(a.w, a.hh, a.d, a.depth ? 0.09 : 0.14, 4), a.baseM, 0, a.hh / 2, 0);
    const tt = 0.06 + 0.72 * a.x / maxX;
    a.tt = tt;
    const pw = a.w - 0.2, pd = a.d - 0.2;
    a.plateM = M(0xffffff, { vertexColors: true, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.2, emissive: ramp(tt).getHex(), emissiveIntensity: 0.05, envMapIntensity: 0.32, transparent: true });
    mesh(inner, paint(rb(pw, 0.05, pd, 0.05), (x, y, z, c) => ramp(clamp(tt + 0.22 * (x / pw) - 0.14 * (z / pd)), 0.9, c)), a.plateM, 0, a.hh + 0.005, 0);
    // 亮边：前沿 + 左沿，前左角最亮，向两端渐隐（顶点色）
    a.edgeM = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const ef = paint(rb(pw + 0.06, 0.018, 0.022, 0.006, 1), (x, y, z, c) => c.setRGB(0.83, 0.92, 0.88).multiplyScalar(Math.pow(clamp(1 - (x / (pw + 0.06) + 0.5)), 1.6) * 0.95 + 0.05));
    mesh(inner, ef, a.edgeM, 0, a.hh + 0.03, pd / 2 + 0.03, false);
    const el = paint(rb(0.022, 0.018, pd + 0.06, 0.006, 1), (x, y, z, c) => c.setRGB(0.66, 0.8, 0.94).multiplyScalar(Math.pow(clamp(z / (pd + 0.06) + 0.5), 1.8) * 0.8 + 0.04));
    mesh(inner, el, a.edgeM, -pw / 2 - 0.03, a.hh + 0.03, 0, false);
    a.sheenM = new THREE.MeshBasicMaterial({ map: sheenTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.04, pd - 0.04), a.sheenM); sh.rotation.x = -Math.PI / 2; sh.position.y = a.hh + 0.034; sh.renderOrder = 3; inner.add(sh);
    // 柔光（地面）
    a.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    a.glow.rotation.x = -Math.PI / 2; a.glow.position.set(a.x, 0.006, a.z); a.glow.scale.set(a.w * 2.1, a.d * 2.6, 1); a.glow.renderOrder = 2; scene.add(a.glow);
    // 顶面内容
    const top = a.hh + 0.035;
    if (a.kids.length) {
      // 指示格：根 = 每个末端一格；中间层 = 每个子节点一格
      const src = a === root ? leaves : a.kids, N = src.length, cs = a === root ? Math.min(0.32, (pw - 0.5) / N - 0.06) : Math.min(0.26, (pw - 0.5) / N - 0.06);
      a.cells = src.map((s, j) => { const m = M(ramp(clamp(0.3 + 0.6 * j / Math.max(1, N - 1)), 0.35).getHex(), { roughness: 0.35, clearcoat: 0.8, emissive: 0xd4ead0, emissiveIntensity: 0, transparent: true });
        mesh(inner, rb(cs, 0.05, cs, 0.04), m, (j - (N - 1) / 2) * (cs + 0.07), top + 0.01, a === root ? pd * 0.2 : 0, false); return { m, s }; });
      if (a === root) {
        // 根顶面再加一枚主芯片：被讲的主角最亮的那一点
        a.chipM = M(0xe6f7f1, { roughness: 0.3, clearcoat: 0.9, emissive: 0xa9d8de, emissiveIntensity: 0.08, transparent: true });
        mesh(inner, rb(0.62, 0.09, 0.42, 0.07), a.chipM, 0, top + 0.03, -pd * 0.2);
      }
    } else {
      // 末端：进度槽 + 填充 + 对勾
      const bw = pw * 0.62, bx = -pw / 2 + 0.12 + bw / 2;
      mesh(inner, rb(bw + 0.05, 0.03, 0.13, 0.03, 2), M(0x0d1218, { roughness: 0.6, transparent: true }), bx, top, pd * 0.12, false);
      a.fillM = M(0xe9fbf4, { roughness: 0.3, emissive: 0xb7e1d1, emissiveIntensity: 0.45, transparent: true });
      const fg = rb(bw, 0.04, 0.08, 0.03, 2); fg.translate(bw / 2, 0, 0);
      a.fill = mesh(inner, fg, a.fillM, bx - bw / 2, top + 0.012, pd * 0.12, false); a.fill.scale.x = 0.001;
      a.checkM = M(0xf2fbf7, { roughness: 0.28, clearcoat: 0.9, emissive: 0xd4ead0, emissiveIntensity: 0.2, transparent: true });
      a.check = mesh(inner, checkGeo(1.05), a.checkM, pw / 2 - 0.3, top, -pd * 0.02); a.check.scale.setScalar(0.001);
    }
    // 名字
    const lab = h('div', 'x3tag tx-name', esc(a.text)); Object.assign(lab.style, { position: 'absolute', left: '0', top: '0', lineHeight: '1.1' }); n.append(lab); a.lab = lab;
  }

  // ── 连线：父右沿 → 中间竖线 → 子左沿（父节点一根主干，每个子节点一根支线）
  const Y = 0.1;
  for (const a of all) if (a.kids.length) {
    const xm = a.x + a.w / 2 + (DX - a.w / 2 - SIZE[Math.min(3, a.depth + 1)][0] / 2) * 0.5;
    a.xm = xm;
    const trunk = new THREE.LineCurve3(new THREE.Vector3(a.x + a.w / 2 - 0.02, Y, a.z), new THREE.Vector3(xm, Y, a.z));
    const lc = lineCol(a.tt + 0.1);
    a.trunk = [mkTube(scene, trunk, 0.03, false, lc), mkTube(scene, trunk, 0.12, true, lc)];
    for (const k of a.kids) {
      const pts = [new THREE.Vector3(xm, Y, a.z), new THREE.Vector3(xm, Y, k.z), new THREE.Vector3(k.x - k.w / 2 + 0.02, Y, k.z)];
      const curve = Math.abs(k.z - a.z) < 1e-3 ? new THREE.LineCurve3(pts[0], pts[2]) : orthoPath(pts, 0.36);
      const c2 = lineCol(k.tt);
      k.tube = [mkTube(scene, curve, 0.026, false, c2), mkTube(scene, curve, 0.11, true, c2)];
    }
  }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ opacity: 0.45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.set(root.x, root.hh * 0.6, root.z - 0.3); halo.scale.set(5.2, 3.4, 1); halo.renderOrder = 1; scene.add(halo);

  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const zs = all.map(a => a.z), cxw = maxX / 2, ext = Math.max(maxX, Math.max(...zs) - Math.min(...zs)) / 2 + 4;
  const key = new THREE.DirectionalLight(0xfff4e2, 2.9); key.position.set(cxw - 5, 10, 6.5); key.target.position.set(cxw, 0, 0); scene.add(key.target); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 50 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(cxw + 6, 3, -6); scene.add(rim);

  // 相机：正交斜俯视；开场框住根 + 第一层，第二层长出时拉开到整棵树
  const EL = (e.tilt ?? 40) * Math.PI / 180, yaw = e.yaw ?? -0.16;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  cam.position.set(cxw + Math.sin(yaw) * Math.cos(EL) * 80, Math.sin(EL) * 80, Math.cos(yaw) * Math.cos(EL) * 80); cam.lookAt(cxw, 0, 0); cam.updateMatrixWorld();
  const Rv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), Uv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const frame = (nodes, mL, mR, mT, mB) => {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const a of nodes) for (const [dx, dy, dz] of [[-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1]]) {
      const q = new THREE.Vector3(a.x + dx * a.w / 2, dy * a.hh, a.z + dz * a.d / 2).sub(cam.position), u = q.dot(Rv), v = q.dot(Uv);
      a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    const s = Math.max((a1 - a0) / (W - mL - mR), (b1 - b0) / (H - mT - mB));
    const cx = (a0 + a1) / 2 + (mR - mL) / 2 * s, cy = (b0 + b1) / 2 + (mT - mB) / 2 * s;
    return { cx, cy, hw: W / 2 * s, hh: H / 2 * s };
  };
  const frFull = frame(all, Math.max(70, W * 0.11), Math.max(200, W * 0.12), 110, 70);   // 左边留出根的柔光，右边留给末端名字
  const frA0 = frame([root], W * 0.3, W * 0.42, H * 0.34, H * 0.3);
  // 开场取景不能比整树更“远”
  const frA = frA0.hw < frFull.hw ? frA0 : frFull;
  const lastPop = Math.max(...all.map(a => a.tPop));
  let res = null;
  if (e.result) { const rr = typeof e.result === 'string' ? { num: e.result } : e.result;
    res = h('div', 'x3bn', `<div class="v tx-num" style="font-size:96px">${esc(rr.num ?? '')}${rr.unit ? `<span class="tx-unit" style="font-size:36px">${esc(rr.unit)}</span>` : ''}</div>`); res.style.position = 'absolute'; n.append(res); }
  return { n, st: { noCenter: true, r, scene, cam, all, leaves, root, halo, frA, frFull, lastPop, dur, res, RET: RET * sc, v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, all, leaves, root, halo, frA, frFull, lastPop, dur, RET, v } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 5));
  const tR = root.tDone, flash = l >= tR ? Math.exp(-(l - tR) / 10) : 0, merged = ease((l - tR) / 8);

  // focus：被点名的节点和它到根的路径最亮
  const fl = (e.focus || []).map(q => Array.isArray(q) ? q : [q.f, q.node]);
  let cur = '', at = -1e9, prev = ''; for (const [sf, nm] of fl) if (f >= sf) { prev = cur; cur = nm || ''; at = sf; }
  const fk = clamp((f - at) / 9);
  const onPath = (a, name) => { if (!name) return false; let p = all.find(b => b.text === name); while (p) { if (p === a) return true; p = p.par; } return false; };
  const focusOn = cur ? fk : (prev ? 1 - fk : 0), fName = cur || prev;

  for (const a of all) {
    const isRoot = a === root;
    const pop = isRoot ? clamp(l / 8) : clamp((l - a.tPop) / 9);
    a.g.visible = isRoot || l >= a.tPop - 0.01;
    const s = isRoot ? 0.86 + 0.14 * ease(pop) : Math.max(0.001, back(pop));
    a.inner.scale.setScalar(s); a.inner.position.y = isRoot ? 0.2 * (1 - ease(pop)) : 0;
    const op = isRoot ? 0.35 + 0.65 * ease(pop) : clamp(pop * 2);
    // 亮度：刚长出 / 正在做 = 亮；做完 = 亮一下再常亮；汇回根后非根暗一档；focus 覆盖
    let k;
    if (!a.kids.length && !isRoot) {
      const work = clamp((l - a.tWork0) / Math.max(1, a.tDone - a.tWork0)), dn = l >= a.tDone ? Math.exp(-(l - a.tDone) / 10) : 0;
      k = l < a.tWork0 ? 0.72 : (l < a.tDone ? 0.9 : 0.8 + 0.35 * dn);
      // 进度：带一点快慢起伏，单调递增
      const p = clamp(work + 0.06 * Math.sin(work * Math.PI * 3) * (1 - work) * work * 4);
      a.fill.scale.x = Math.max(0.001, l < a.tWork0 ? 0 : p); a.fillM.emissiveIntensity = 0.35 + 0.4 * dn;
      const cp = clamp((l - a.tDone) / 8); a.check.scale.setScalar(Math.max(0.001, back(cp))); a.check.position.y = a.hh + 0.035 + 0.12 * (1 - ease(cp));
      a.checkM.emissiveIntensity = 0.15 + 0.8 * dn; a.checkM.opacity = op;
      a.fillM.opacity = op;
    } else {
      const dn = l >= a.tDone ? Math.exp(-(l - a.tDone) / 10) : 0;
      k = isRoot ? 0.84 + 0.2 * merged + 0.25 * flash : (l < a.tDone ? 0.8 : 0.9 + 0.3 * dn);
      for (const c of a.cells) {
        const t = c.s.kids.length || !isRoot ? (isRoot ? c.s.tDone : c.s.tArr ?? c.s.tDone) : c.s.tDone;
        const arr = isRoot ? clamp((l - (c.s.tDone + RET * 0.5)) / 5) : clamp((l - (c.s.tArr ?? c.s.tDone)) / 5);
        c.m.emissiveIntensity = arr * (0.3 + 0.5 * (isRoot ? merged : 0) + 0.9 * flash); c.m.color.setScalar(0.35 + 0.75 * arr); c.m.opacity = op;
      }
      if (a.chipM) { a.chipM.emissiveIntensity = 0.08 + 0.4 * merged + 1.1 * flash; a.chipM.opacity = op; }
    }
    if (!isRoot) k = mixv(k, 0.55 * k, merged);   // 汇回根后，其余暗一档
    if (focusOn > 0) { const onp = onPath(a, fName); k = mixv(k, onp ? 1.08 : 0.5 * k, focusOn); }
    a.k = k;
    if (a.checkM) { const kd = mixv(0.25, 1, clamp(k)); a.checkM.color.setScalar(kd); a.fillM.color.setScalar(kd); a.checkM.emissiveIntensity *= kd; a.fillM.emissiveIntensity *= kd; }
    if (a.cells && !isRoot) for (const c of a.cells) { c.m.color.multiplyScalar(mixv(0.5, 1, clamp(k))); c.m.emissiveIntensity *= mixv(0.4, 1, clamp(k)); }
    a.baseM.opacity = op; a.plateM.opacity = op;
    a.plateM.color.setScalar(mixv(0.1, 0.9, clamp(k))); a.plateM.clearcoat = mixv(0.25, 1, clamp(k)); a.plateM.envMapIntensity = mixv(0.1, 0.32, clamp(k)); a.plateM.emissiveIntensity = 0.03 + 0.16 * clamp((k - 0.8) * 3) + (isRoot ? 0.06 * merged + 0.45 * flash : 0);
    a.edgeM.opacity = op * clamp(0.15 + 0.55 * k);
    a.sheenM.opacity = op * clamp(1.1 * k * k) * (isRoot ? 1 + 0.6 * flash : 1);
    a.glow.material.opacity = op * (isRoot ? 0.14 + 0.22 * merged + 0.45 * flash : 0.22 * clamp((k - 0.85) * 4));
  }
  halo.material.opacity = 0.05 + 0.2 * merged + 0.45 * flash; halo.scale.set(5.2 + 1.4 * flash, 3.4 + 0.9 * flash, 1);

  // 连线
  for (const a of all) if (a.kids.length) {
    const draw = clamp((l - a.tTrunk0) / (a.tTrunk1 - a.tTrunk0));
    // 主干逆流：每个子节点到达时一道光（主干只占回程最后 35%）
    const rs = a.kids.map(k => { const t0 = k.tDone + RET * 0.62, p = (l - t0) / (RET * 0.38); return p >= 0 && p <= 1 ? 1 - p : -1; });
    const allArr = l >= a.tDone ? clamp((l - a.tDone) / 8) : 0;
    const kk = a === root ? 1 : a.k;
    for (const m of a.trunk) { const U = m.material.uniforms; U.uDraw.value = l < a.tTrunk0 ? 0 : ease(draw) * 1.001; U.uI.value = mixv(0.6, 1.1, clamp(kk)); U.uFlow.value = allArr * 0.7; U.uPh.value = Math.max(0, l - a.tDone) / 40; U.uR.value.set(rs[0] ?? -1, rs[1] ?? -1, rs[2] ?? -1); m.visible = l >= a.tTrunk0; }
    for (const k of a.kids) {
      const dk = clamp((l - k.tGrow0) / (k.tGrow1 - k.tGrow0)), p = (l - k.tDone) / (RET * 0.62);
      const back_ = p >= 0 && p <= 1 ? 1 - p : -1, fin = l >= k.tDone + RET * 0.62 ? clamp((l - k.tDone - RET * 0.62) / 8) : 0;
      for (const m of k.tube) { const U = m.material.uniforms; U.uDraw.value = l < k.tGrow0 ? 0 : ease(dk) * 1.001; U.uI.value = mixv(0.55, 1.15, clamp(k.k)); U.uFlow.value = fin * 0.65 * clamp(k.k); U.uPh.value = Math.max(0, l - k.tDone) / 38 + k.i * 0.17; U.uR.value.set(back_, -1, -1); m.visible = l >= k.tGrow0; }
    }
  }

  // 相机：开场框住根 + 第一层，第二层长出时拉开到整树；汇回根后轻推近
  const z = ease(clamp((l - 18) / Math.max(10, lastPop + 10 - 18)));
  const cx = mixv(frA.cx, frFull.cx, z), cy = mixv(frA.cy, frFull.cy, z), hw0 = mixv(frA.hw, frFull.hw, z), hh0 = mixv(frA.hh, frFull.hh, z);
  const pk = 1 - 0.035 * ease((l - root.tDone) / Math.max(10, dur - root.tDone));
  cam.left = cx - hw0 * pk; cam.right = cx + hw0 * pk; cam.top = cy + hh0 * pk; cam.bottom = cy - hh0 * pk; cam.updateProjectionMatrix();
  r.render(scene, cam);

  // 名字
  for (const a of all) {
    const isRoot = a === root, leaf = !a.kids.length && !isRoot;
    const q = isRoot ? clamp((l - 2) / 8) : clamp((l - a.tPop - 4) / 8);
    const kx = clamp((a.k - 0.6) / 0.45);
    const fs = isRoot ? mixv(54, 66, kx) : a.depth === 1 ? mixv(38, 48, kx) : mixv(30, 36, kx);
    let ax, ay, tf;
    if (leaf) { const p = toScreen(v.set(a.x + a.w / 2 + 0.12, a.hh * 0.6, a.z), cam, W, H); ax = p[0] + 10; ay = p[1]; tf = 'translate(0,-50%)'; }
    else { const p = toScreen(v.set(a.x, a.hh, a.z - a.d / 2), cam, W, H); ax = p[0]; ay = p[1] - 12; tf = 'translate(-50%,-100%)'; }
    const [c0, c1, c2] = TXG.map(g => mixc(TXD, g, kx));
    Object.assign(a.lab.style, { display: q > 0 ? '' : 'none', fontSize: fs.toFixed(2) + 'px', backgroundImage: `linear-gradient(100deg,rgb(${c0}) 0%,rgb(${c1}) 55%,rgb(${c2}) 100%)`,
      left: ax.toFixed(2) + 'px', top: ay.toFixed(2) + 'px', transform: `${tf} translateY(${(8 * (1 - ease(q))).toFixed(2)}px)`,
      filter: 'drop-shadow(0 3px 10px rgba(0,0,0,.6))' + (kx > 0.6 ? ` drop-shadow(0 0 22px rgba(169,216,222,${(0.4 * (kx - 0.6) / 0.4).toFixed(3)}))` : ''),
      opacity: (q * (0.6 + 0.4 * kx)).toFixed(4) });
  }
  // 结果数字：汇回根后浮现在根下方
  if (st.res) {
    const p = toScreen(v.set(root.x, 0, root.z + root.d / 2), cam, W, H), q = clamp((l - root.tDone - 4) / 10);
    Object.assign(st.res.style, { left: p[0].toFixed(2) + 'px', top: (p[1] + 22).toFixed(2) + 'px', transform: `translate(-50%,0) translateY(${(14 * (1 - ease(q))).toFixed(2)}px)`, opacity: ease(q).toFixed(4), display: q > 0 ? '' : 'none' });
  }
}
