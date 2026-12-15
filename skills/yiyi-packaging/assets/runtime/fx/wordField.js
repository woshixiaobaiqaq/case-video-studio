// wordField：字海浮词（讲“信息过载里找关键”“答案就在眼前”；揭示一个核心概念）。
// 学自 threejs.cc「Plain Sight」（motion-pieces.pages.dev/plain-sight）：满屏字块网格，目标词的字依次升起上色，
// 其余字按到起点的距离像波纹一样下沉、压暗；调度规则同原作（词内按字序 ×0.06s，词外按距离）。
// 改动：原作的弹簧逐帧积分 + 邻居耦合 → 阻尼弹簧解析解 springAt(t)；全场一个 InstancedMesh（方块 + 正面字形图集），
// 网格和填字在 build 里用种子确定，正反 seek 一致。
// 2.1.0（2026-11-22 按审美规范 r5 重做）：旧的“深灰方块 + 灰字，目标词变黄 / 金”作废，换成
//   · 字块：圆角哑光小方块，整片从左到右深雾蓝 → 深青绿连续过渡（同色暗一档），字是同色的浅色；正面一圈细亮边，暖白主光 + 右侧一点冷色轮廓光
//   · 目标词：升起、放大，变成最亮的浅雾蓝 → 薄荷（按所在位置取色）、深色字，并在右下的邻块上落一片柔和的影子；其余下沉、再暗一档
//   · 字体换成统一规范的宋体；左右两侧也渐隐；取景同时按行数和列数算（横版用宽网格，例如 24×12）
// 参数兼容旧 input：cols、rows、seed、fill、reveal、pitch、yaw、fov、fit、push、grow、words[{text,col,row,vertical,f,chip:{text},chipSide}]。
//   face / ink / words[].color 只作可选覆盖；chip.en、chip.color 不再使用。
import { THREE, RoundedBoxGeometry, TEXT, clamp, ease, h, stage, toScreen, chip } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 阻尼弹簧解析解：t 秒，0 → 1，带一次过冲（代替原作的逐帧积分）
const springAt = (t, w = 13, z = 0.5) => { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); };
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const FILL = '流量曝光点赞转发涨粉直播投流选品爆款私域内容复盘算法标签人设变现粉丝渠道成本利润用户品牌增长转化留存';

const VS = `
attribute float aGlyph; attribute vec3 aFace; attribute vec3 aInk; attribute float aA;
uniform float uSize;
varying vec2 vUv; varying vec3 vN; varying vec3 vFace; varying vec3 vInk; varying vec2 vCell; varying float vA; varying float vFront;
void main(){
  // 图集格号在顶点里取整（片元里对插值后的 float 取 floor/mod 会在整数边界抖动，出现噪点）
  float gi = floor(aGlyph + .5);
  vUv = position.xy / uSize + .5; vN = normal; vFace = aFace; vInk = aInk; vCell = vec2(mod(gi, 8.), floor(gi / 8.) ) + .5; vA = aA; vFront = step(.6, normal.z);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
}`;
const FS = `
uniform sampler2D uAtlas; uniform vec2 uRes;
varying vec2 vUv; varying vec3 vN; varying vec3 vFace; varying vec3 vInk; varying vec2 vCell; varying float vA; varying float vFront;
void main(){
  vec2 cell = floor(vCell);
  vec2 uv = clamp(vUv, 0., 1.);
  float g = texture2D(uAtlas, vec2((cell.x + uv.x) / 8., 1. - (cell.y + 1. - uv.y) / 8.)).r * vFront;
  vec3 n = normalize(vN);
  float sh = .36 + .64 * max(dot(n, normalize(vec3(-.45, .55, .75))), 0.);          // 暖白主光
  vec3 face = vFace * sh * vec3(1., .985, .95);
  vec2 q = abs(vUv - .5);
  float edge = smoothstep(.405, .455, max(q.x, q.y)) * vFront;                       // 正面一圈细亮边
  face = mix(face, face * 1.45 + vec3(.012, .02, .022), edge * .7);
  face += vec3(.62, .79, 1.) * max(n.x, 0.) * (1. - vFront) * (dot(vFace, vec3(.333)) * .5 + .012);   // 右侧面：冷色轮廓光
  vec3 c = mix(face, vInk, g);
  vec2 fq = gl_FragCoord.xy / uRes;                                                  // 四边渐隐进点阵底（不露出元素框的硬边）
  float a = vA * smoothstep(0., .09, fq.x) * smoothstep(0., .09, 1. - fq.x) * smoothstep(0., .15, fq.y) * smoothstep(0., .13, 1. - fq.y);
  gl_FragColor = vec4(c * a, a);
  #include <colorspace_fragment>
}`;
// 色阶：t = 0..1 从左（雾蓝）到右（薄荷）
const lerpStops = (stops, t) => { t = clamp(t) * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(t)); return stops[i].clone().lerp(stops[i + 1], t - i); };
const S = a => a.map(c => new THREE.Color(c));
const R_MID = S(['#7fa8dc', '#93c4ee', '#7fbcc4', '#86c2b4', '#c4e8bc']), R_LIGHT = S(['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0']), R_DEEP = S(['#1c3a5c', '#1b4a44']);
document.head.append(h('style', '', `.x3 canvas.wf3d{filter:drop-shadow(0 0 22px rgba(169,216,222,.14))}`));

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h); r.domElement.classList.add('wf3d');
  const cols = e.cols || 12, rows = e.rows || 18, R = rng(e.seed ?? 7);
  // 1. 放目标词（col,row 为首字格），记录每格属于哪个词、第几个字
  const grid = new Array(cols * rows).fill(null), word = new Array(cols * rows).fill(null);
  const words = (e.words || []).map((w, wi) => {
    const chars = [...w.text], cells = chars.map((ch, k) => { const c = w.col + (w.vertical ? 0 : k), rr = w.row + (w.vertical ? k : 0); return rr * cols + c; });
    cells.forEach((id, k) => { grid[id] = chars[k]; word[id] = { wi, k }; });
    return { ...w, chars, cells };
  });
  // 2. 其余格用填充字随机填（夹带目标词的字做干扰），再把意外拼出的目标词打散
  const pool = [...(e.fill || FILL)], decoy = words.flatMap(w => w.chars);
  for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = R() < 0.12 && decoy.length ? decoy[Math.floor(R() * decoy.length)] : pool[Math.floor(R() * pool.length)];
  for (let pass = 0; pass < 20; pass++) {
    let bad = 0;
    for (const w of words) for (let i = 0; i < grid.length; i++) for (const [dc, dr] of [[1, 0], [0, 1]]) {
      const c = i % cols, rr = Math.floor(i / cols); let ok = true;
      for (let k = 0; k < w.chars.length && ok; k++) { const cc = c + dc * k, r2 = rr + dr * k; if (cc >= cols || r2 >= rows || grid[r2 * cols + cc] !== w.chars[k]) ok = false; }
      if (ok && !w.cells.includes(i)) { const j = (rr + dr) * cols + c + dc; if (!word[j]) { grid[j] = pool[Math.floor(R() * pool.length)]; bad++; } }
    }
    if (!bad) break;
  }
  // 3. 字形图集：8×8 格，每格 128px，统一规范的宋体
  const uniq = [...new Set(grid)].slice(0, 64), cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 96px ${TEXT.serif}`;
  uniq.forEach((ch, i) => g.fillText(ch, (i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 68));
  const atlas = new THREE.CanvasTexture(cv); atlas.anisotropy = 4;
  const size = 0.88, N = cols * rows;
  const geo = new RoundedBoxGeometry(size, size, 0.55, 2, 0.07);
  const A = (k) => new THREE.InstancedBufferAttribute(new Float32Array(N * k), k);
  geo.setAttribute('aGlyph', A(1)); geo.setAttribute('aFace', A(3)); geo.setAttribute('aInk', A(3)); geo.setAttribute('aA', A(1));
  for (let i = 0; i < N; i++) geo.attributes.aGlyph.setX(i, Math.max(0, uniq.indexOf(grid[i])));
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uAtlas: { value: atlas }, uSize: { value: size }, uRes: { value: new THREE.Vector2(e.w, e.h) } }, transparent: true, premultipliedAlpha: true });
  const inst = new THREE.InstancedMesh(geo, mat, N); inst.frustumCulled = false; scene.add(inst);
  const cells = grid.map((ch, i) => ({ c: i % cols, r: Math.floor(i / cols), x: (i % cols) - (cols - 1) / 2, y: (rows - 1) / 2 - Math.floor(i / cols), w: word[i] }));
  // 每格的揭示起点：词内按字序，词外按到第一个词首字的距离
  const w0 = words[0], rev = e.reveal ?? e.f0 + 40;
  words.forEach((w, wi) => { w.f = w.f ?? rev + wi * 40; const c0 = cells[w.cells[0]]; w.cx = c0.x + (w.vertical ? 0 : (w.chars.length - 1) / 2); w.cy = c0.y - (w.vertical ? (w.chars.length - 1) / 2 : 0); });
  for (const C of cells) {
    if (C.w) C.fs = words[C.w.wi].f + Math.round(C.w.k * 0.07 * 30);
    else { const c0 = w0 ? cells[w0.cells[0]] : { x: 0, y: 0 }; C.fs = (w0 ? w0.f : rev) + Math.round(Math.hypot(C.x - c0.x, C.y - c0.y) * 0.05 * 30); }
    C.d0 = Math.hypot(C.x, C.y);
    C.t = cols > 1 ? C.c / (cols - 1) : 0.5;
    C.edge = smoothstep(-0.6, 1.6, Math.min(C.c, cols - 1 - C.c));                      // 左右两侧渐隐
    const deep = lerpStops(R_DEEP, C.t), mid = lerpStops(R_MID, C.t), light = lerpStops(R_LIGHT, C.t);
    C.face0 = e.face ? new THREE.Color(e.face) : deep.clone().lerp(mid, 0.3);         // 同色暗一档
    C.ink0 = e.ink ? new THREE.Color(e.ink) : light.clone().multiplyScalar(0.78);
    C.sunkF = C.face0.clone().multiplyScalar(0.22); C.sunkI = C.ink0.clone().multiplyScalar(0.3);
    if (C.w) { const w = words[C.w.wi]; C.hot = w.color ? new THREE.Color(w.color) : light.clone().lerp(new THREE.Color('#f2fbf7'), 0.35); C.hotInk = deep.clone().multiplyScalar(0.55); }
  }
  // 目标词升起后，在右下方的邻块上落一片柔和的影子（主光在左上）
  const wcells = cells.filter(C => C.w);
  for (const C of cells) { C.sh = 0; C.shFs = 0; if (C.w) continue;
    for (const Wc of wcells) { const dx = C.x - Wc.x - 0.55, dy = C.y - Wc.y + 0.55, v = Math.exp(-(dx * dx + dy * dy) / 0.8); if (v > C.sh) { C.sh = v; C.shFs = Wc.fs; } } }
  for (const w of words) if (w.chip) { w.chipEl = chip(w.chip.text, null, TEXT.line); n.append(w.chipEl); }
  const cam = new THREE.PerspectiveCamera(e.fov || 28, e.w / e.h, 0.1, 200);
  const tanF = Math.tan(THREE.MathUtils.degToRad((e.fov || 28) / 2)), fit = e.fit ?? 0.86;
  const dist = Math.max(rows * 0.5 * fit / tanF, cols * 0.5 * fit / (tanF * e.w / e.h) * 0.9);   // 行、列都要放得下
  const C = (hex) => new THREE.Color(hex);
  return { n, st: { noCenter: true, r, scene, cam, inst, geo, cells, words, dist, m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(),
    tmp: C('#000'), tmp2: C('#000') } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, inst, geo, cells, words, dist, m, q, v, s, tmp, tmp2 } = st, W = e.w, H = e.h;
  const aF = geo.attributes.aFace, aI = geo.attributes.aInk, aA = geo.attributes.aA, w0 = words[0];
  cells.forEach((C, i) => {
    // 入场：从中心向外一圈圈浮上来
    const iq = ease((l - 2 - C.d0 * 1.1) / 14);
    let z = -1.4 * (1 - iq), sc = 1;
    const idle = 0.07 * Math.sin(l * 0.09 + C.c * 0.7 + C.r * 0.45);
    const sp = springAt((f - C.fs) / 30);
    if (C.w) { const k = clamp(sp); z += 1.6 * sp + idle * (1 - k); sc = 1 + (e.grow ?? 0.32) * k;
      tmp.copy(C.face0).lerp(C.hot, k); tmp2.copy(C.ink0).lerp(C.hotInk, k); }
    else { z += -0.75 * sp + idle * (1 - clamp(sp)); const sink = smoothstep(0.08, 0.75, 0.75 * sp);
      tmp.copy(C.face0).lerp(C.sunkF, 0.85 * sink); tmp2.copy(C.ink0).lerp(C.sunkI, 0.8 * sink);
      if (C.sh > 0.01) { const d = 1 - 0.72 * C.sh * clamp(springAt((f - C.shFs) / 30)); tmp.multiplyScalar(d); tmp2.multiplyScalar(d); } }
    m.compose(v.set(C.x, C.y, z), q, s.set(sc, sc, sc)); inst.setMatrixAt(i, m);
    aF.setXYZ(i, tmp.r, tmp.g, tmp.b); aI.setXYZ(i, tmp2.r, tmp2.g, tmp2.b); aA.setX(i, iq * C.edge);
  });
  inst.instanceMatrix.needsUpdate = aF.needsUpdate = aI.needsUpdate = aA.needsUpdate = true;
  // 镜头：揭示后慢慢推向目标词
  const pq = w0 ? ease((f - w0.f) / 50) : 0, tx = w0 ? w0.cx * pq * 0.8 : 0, ty = w0 ? w0.cy * pq * 0.8 : 0;
  const yaw = (e.yaw ?? 8) * Math.PI / 180, pitch = (e.pitch ?? 18) * Math.PI / 180, d = dist * (1 - (e.push ?? 0.3) * pq) * (1.06 - 0.06 * ease(l / 30));
  cam.position.set(tx + Math.sin(yaw) * d, ty - Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(tx, ty, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  for (const w of words) if (w.chipEl) {
    const t0 = w.f + 22, last = cells[w.cells[w.cells.length - 1]], first = cells[w.cells[0]];
    const a = w.vertical ? toScreen(new THREE.Vector3(first.x + 0.6, (first.y + last.y) / 2, 1.2), cam, W, H) : toScreen(new THREE.Vector3((first.x + last.x) / 2, last.y - 0.7, 1.2), cam, W, H);
    const right = w.vertical && (w.chipSide ?? 'right') === 'right';
    w.chipEl.style.display = f >= t0 ? '' : 'none'; w.chipEl.className = 'x3chip';
    Object.assign(w.chipEl.style, w.vertical ? { left: (a[0] + 16) + 'px', top: a[1] + 'px', transformOrigin: 'left center', transform: `translateY(-50%) translateX(${((1 - ease((f - t0) / 10)) * -10).toFixed(2)}px)` }
      : { left: a[0] + 'px', top: (a[1] + 16) + 'px', transformOrigin: 'center top', transform: `translateX(-50%) translateY(${((1 - ease((f - t0) / 10)) * 10).toFixed(2)}px)` });
    w.chipEl.style.opacity = ease((f - t0) / 10).toFixed(4);
  }
}
