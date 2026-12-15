// glyphGather：字块聚合成标题（几百个带字的小键帽漂浮在球壳里慢慢自转，其中几块飞出来排成一行标题，其余压暗退后）。
// 学自 threejs.cc「Scattered Letters」（visualrambling.space）：球壳内按体积均匀分布（半径取立方根）、种子随机、旋转按最短角回正。
// 视频版改动：整个字云只用一个 InstancedMesh（圆角块），正面贴 canvas 字图集（用页面的 Title 字体），每个实例带 aCell（图集格号）和 aInk（字色）；
// 漂浮、聚合、压暗全部是帧号的解析式，正反 seek 一致。
// 2.1.0（2026-11-22 按审美规范 r5 重做默认外观；appearance:"pastel-overlay" 分支的颜色、字体、灯光、尺寸原样保留）：
//   · 字云：哑光小键帽，整团按屏幕左右从深雾蓝 → 深青绿连续过渡（同色暗一档），字是同色的浅色；不再有红、蓝等杂色小方块
//   · 标题字块：最亮最实，按槽位从左到右取 雾蓝 → 薄荷，深色字；默认放大到占元素框宽约六成（slot 默认 3.7，旧默认 2.25）
//   · 字体换成统一规范的宋体；暖白主光 + 冷色轮廓光；画布外一圈淡淡的同色光晕；入场和标注缓出、不弹跳
// 参数兼容旧 input：pool、text、count、seed、gather、stagger、size、spin、dist、outer、inner、zTitle、titleY、slot、font、label{text}。
//   colors 只作可选覆盖（给了就按旧方式逐块取色）；label.en、label.color 不再使用。
import { THREE, RoundedBoxGeometry, TEXT, isPastelOverlay, clamp, ease, back, h, stage, chip, toScreen } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const io = p => { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));   // 最短角

export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'glyphGather') await document.fonts.load(`200px ${e.font || (isPastelOverlay(e) ? 'Title' : TEXT.serif)}`, (e.pool || '') + e.text).catch(() => {});
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const pastel = isPastelOverlay(e);
  const W = e.w, H = e.h, R = rng(e.seed ?? 7), font = e.font || (pastel ? 'Title' : TEXT.serif);
  const title = [...String(e.text)];
  const pool = [...new Set([...String(e.pool || e.text)].filter(c => c.trim() && !'，。、,.!！?？'.includes(c)))];
  const glyphs = [...new Set([...title, ...pool])].slice(0, 64);
  // 1) 字图集：8×8 格，每格 256px，白字透明底
  const G = 8, C = 256, cv = document.createElement('canvas'); cv.width = cv.height = G * C; const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  glyphs.forEach((ch, i) => {
    ctx.font = `${C * 0.6}px ${font}`; const m = ctx.measureText(ch);
    const cx = (i % G + 0.5) * C, cy = (Math.floor(i / G) + 0.5) * C;
    ctx.fillText(ch, cx - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  });
  const atlas = new THREE.CanvasTexture(cv); atlas.anisotropy = 4;
  // 2) 字云：count 块，前 K 块是标题字，其余从口播关键词池里取
  const N = Math.max(e.count || 300, title.length + 1), K = title.length;
  const asp = W / H, fov = 32, dist = e.dist || 34, tanH = Math.tan(fov / 2 * Math.PI / 180);
  const halfH = dist * tanH, halfW = halfH * asp;
  const ry = Math.min(e.outer || 99, halfH * 0.74), rx = halfW * 0.72, inner = e.inner ?? 0.38;
  const blocks = [];
  for (let i = 0; i < N; i++) {
    const s = inner + (1 - inner) * Math.cbrt(R());                 // 体积均匀的半径（相对外壳）
    const th = R() * Math.PI * 2, ph = Math.acos(R() * 2 - 1);      // 球面均匀方向
    let ch = i < K ? title[i] : pool[Math.floor(R() * pool.length)];
    blocks.push({ cell: glyphs.indexOf(ch), p: new THREE.Vector3(s * Math.sin(ph) * Math.cos(th) * rx, s * Math.cos(ph) * ry, s * Math.sin(ph) * Math.sin(th) * rx),
      r0: new THREE.Euler((R() - 0.5) * 2 * Math.PI, (R() - 0.5) * 2 * Math.PI, (R() - 0.5) * 2 * Math.PI),
      w: new THREE.Vector3((R() - 0.5) * 0.02, (R() - 0.5) * 0.02, (R() - 0.5) * 0.012), ph: R() * 6.28, in: R() * 14 });
  }
  // 标题字块尽量取前半球，飞行距离不要太远也不要被挡住
  for (let k = 0; k < K; k++) { const b = blocks[k]; b.p.z = Math.abs(b.p.z) * 0.6 + 1; }
  // 3) 槽位：标题一行（超过 6 字拆两行），放在画面中线偏上；字块放大到 slot 尺寸
  const lines = K > 6 ? [title.slice(0, Math.ceil(K / 2)), title.slice(Math.ceil(K / 2))] : [title];
  const zT = e.zTitle ?? 7, halfWT = (dist - zT) * tanH * asp, step = Math.min(e.slot || (pastel ? 2.25 : 3.7), halfWT * 2 * 0.84 / Math.max(...lines.map(l => l.length)));
  const yT = ((H / 2 - (e.titleY ?? H * 0.42)) / (H / 2)) * (dist - zT) * tanH;   // titleY：标题中心在元素内的像素 y
  const slots = []; lines.forEach((ln, li) => ln.forEach((c, ci) => slots.push(new THREE.Vector3((ci - (ln.length - 1) / 2) * step, yT - (li - (lines.length - 1) / 2) * step * 1.15, zT))));
  // 4) 一个 InstancedMesh：圆角键帽，正面（+z）用图集画字
  const geo = new RoundedBoxGeometry(1, 1, 0.42, 1, 0.12);
  geo.setAttribute('aGuv', geo.attributes.uv.clone());
  const aCell = new THREE.InstancedBufferAttribute(new Float32Array(N), 1), aInk = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  aInk.setUsage(THREE.DynamicDrawUsage); aCell.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', aCell); geo.setAttribute('aInk', aInk);
  const mat = new THREE.MeshStandardMaterial(pastel ? { color: 0xffffff, roughness: 0.42, metalness: 0.15 } : { color: 0xffffff, roughness: 0.58, metalness: 0.12 });
  if (!pastel) r.domElement.style.filter = 'drop-shadow(0 0 20px rgba(169,216,222,.18))';
  if (pastel) mat.defines = { PASTEL_OVERLAY: 1 };
  mat.onBeforeCompile = s => {
    s.uniforms.tAtlas = { value: atlas };
    if (pastel) {
      s.uniforms.uInkBlue = { value: new THREE.Color('#274f82') };
      s.uniforms.uInkGreen = { value: new THREE.Color('#286e59') };
      s.uniforms.uInkWidth = { value: W };
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGuv; attribute float aCell; attribute vec3 aInk; varying vec2 vGuv; varying float vFace, vCell; varying vec3 vInk;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvFace = objectNormal.z; vGuv = aGuv; vCell = aCell; vInk = aInk;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tAtlas; varying vec2 vGuv; varying float vFace, vCell; varying vec3 vInk;\n#ifdef PASTEL_OVERLAY\nuniform vec3 uInkBlue, uInkGreen; uniform float uInkWidth;\n#endif')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 gc = vec2(mod(vCell, 8.), floor(vCell / 8.));
        vec2 guv = vec2((gc.x + vGuv.x) / 8., 1. - (gc.y + 1. - vGuv.y) / 8.);
        float ink = texture2D(tAtlas, guv).a * smoothstep(.8, .95, vFace);
#ifdef PASTEL_OVERLAY
        float inkProgress = smoothstep(.08, .92, gl_FragCoord.x / uInkWidth);
        vec3 finalInk = mix(vInk, mix(uInkBlue, uInkGreen, inkProgress), .88);
#else
        vec3 finalInk = vInk;
#endif
        diffuseColor.rgb = mix(diffuseColor.rgb, finalInk, ink);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += finalInk * ink * .55;');
  };
  mat.customProgramCacheKey = () => pastel ? 'glyphGather-pastel-overlay' : 'glyphGather-v2';
  const inst = new THREE.InstancedMesh(geo, mat, N); inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); inst.frustumCulled = false;
  const base = new THREE.Color(pastel ? 0xaebfc7 : 0x24506e);
  for (let i = 0; i < N; i++) inst.setColorAt(i, base);
  inst.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(inst);
  // 软件渲染下环境贴图（PMREM）采样最贵：本效果关掉环境光照，用半球光 + 主光 + 轮廓光代替（单帧约省一半）
  scene.environment = null;
  scene.fog = new THREE.Fog(pastel ? 0xe8f2f1 : 0x070707, dist - 4, dist + rx * 1.6);
  scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x101114, pastel ? 1.1 : 0.95));
  const key = new THREE.DirectionalLight(pastel ? 0xffffff : 0xfff4e2, pastel ? 2.2 : 2.5); key.position.set(-6, 9, 10); scene.add(key);   // 暖白主光
  const rim = new THREE.DirectionalLight(0x9ec9ff, pastel ? 1.0 : 1.3); rim.position.set(8, 3, -6); scene.add(rim);                       // 冷色轮廓光
  const cam = new THREE.PerspectiveCamera(fov, asp, 0.1, 200);
  const colors = e.colors || (pastel ? ['#b1cfeb', '#a9d9e0', '#b5dfd6', '#cee5c7'] : ['#86aee0', '#93c4ee', '#8fd0d8', '#a2dcc4', '#c4e8bc']);
  const stops = colors.map(c => new THREE.Color(c));
  const sx0 = Math.min(...slots.map(p => p.x)), sx1 = Math.max(...slots.map(p => p.x));
  const cols = !e.colors ? Array.from({length: K}, (_, i) => {
    const t = (pastel ? i / Math.max(1, K - 1) : (sx1 > sx0 ? (slots[i].x - sx0) / (sx1 - sx0) : 0.5)) * (stops.length - 1);
    const j = Math.min(stops.length - 2, Math.floor(t));
    return stops[j].clone().lerp(stops[j + 1], t - j);
  }) : stops;
  let lab = null; if (e.label) { lab = chip(e.label.text, null, TEXT.line, 'sm'); n.append(lab); }
  // 每帧按离镜头由近到远重排实例顺序（软件渲染下先画近处，被挡住的片元直接被深度测试丢掉，省掉大部分重复着色）
  const tmp = { M: new Float32Array(N * 16), Cc: new Float32Array(N * 3), Ik: new Float32Array(N * 3), Z: new Float32Array(N), ord: Array.from({ length: N }, (_, i) => i) };
  // 默认外观的色阶：字云 = 同色暗一档（左深雾蓝 → 右深青绿），字 = 同色浅色；标题字 = 深色
  const C3 = c => new THREE.Color(c), tone = pastel ? null : { m0: C3('#6f97c6'), m1: C3('#86c2b4'), f0: C3('#1e3f63'), f1: C3('#1d5049'), i0: C3('#7b9cc4'), i1: C3('#9cc6b6'), t0: C3('#12283f'), t1: C3('#123630'), rx };
  return { n, st: { noCenter: true, r, scene, cam, inst, aInk, aCell, tmp, blocks, slots, K, N, cols, dist, step, lab, lines, tone, pastel, c2: new THREE.Color(), c3: new THREE.Color(),
    o: new THREE.Object3D(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), c: new THREE.Color(), base, gray: new THREE.Color(pastel ? 0x617a83 : 0x9aa0a8), white: new THREE.Color(pastel ? 0x254f54 : 0xffffff), v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, inst, aInk, aCell, tmp, blocks, slots, K, N, cols, dist, step, lab, lines, o, c, base, gray, white, v, tone, pastel, c2, c3 } = st;
  const [g0, g1] = e.gather || [e.f0 + 24, e.f0 + 60], stg = e.stagger ?? 3, dur = Math.max(14, g1 - g0 - (K - 1) * stg);
  const bs = e.size ?? 1.3, spin = l * (e.spin ?? 0.0035), cs = Math.cos(spin), sn = Math.sin(spin);
  const dim = ease((f - g0 - 4) / 26);                               // 未选中的块：压暗、缩小、退后
  for (let i = 0; i < N; i++) {
    const b = blocks[i], appear = pastel ? back(clamp((l - b.in) / 12)) : ease((l - b.in) / 11);
    // 漂浮：整团绕 y 轴慢转 + 每块上下浮动 + 自转
    const px = b.p.x * cs + b.p.z * sn, pz = -b.p.x * sn + b.p.z * cs, py = b.p.y + 0.18 * Math.sin(l * 0.045 + b.ph);
    const rx = b.r0.x + b.w.x * l, ry = b.r0.y + b.w.y * l, rz = b.r0.z + b.w.z * l;
    if (i < K) {
      const p = clamp((f - g0 - i * stg) / dur), pe = io(p), sl = slots[i];
      const lift = Math.sin(Math.PI * pe) * 2.2;                     // 飞行时向镜头弧起
      o.position.set(px + (sl.x - px) * pe, py + (sl.y - py) * pe, pz + (sl.z - pz) * pe + lift);
      const settle = 1 - pe;
      o.rotation.set(wrap(rx) * settle, wrap(ry) * settle, wrap(rz) * settle);
      const sp = back(clamp((f - g0 - i * stg - dur * 0.55) / (dur * 0.6)));
      o.scale.setScalar(appear * (bs + (step * 0.88 - bs) * pe) * (pe >= 1 ? 1 + 0.06 * (1 - clamp(sp)) : 1));
      if (tone) { const t = clamp(o.position.x / (tone.rx * 2) + 0.5), ts = clamp(sl.x / (tone.rx * 1.3) + 0.5);
        c.copy(tone.m0).lerp(tone.m1, t).lerp(cols[i % cols.length], ease((p - 0.3) / 0.5)); c.toArray(tmp.Cc, i * 3);
        c.copy(tone.t0).lerp(tone.t1, ts); c.toArray(tmp.Ik, i * 3);
      } else {
      c.copy(base).lerp(cols[i % cols.length], ease((p - 0.45) / 0.5)); c.toArray(tmp.Cc, i * 3);
      c.copy(gray).lerp(white, ease(p / 0.6)); c.toArray(tmp.Ik, i * 3); }
    } else {
      o.position.set(px, py, pz - 5 * dim); o.rotation.set(rx, ry, rz); o.scale.setScalar(appear * bs * (1 - 0.25 * dim));
      if (tone) { const t = clamp(px / (tone.rx * 2) + 0.5);
        // 聚合前整团是规范中间色、深色字；标题飞出后其余压到同色暗一档，字变成同色浅色
        c.copy(tone.m0).lerp(tone.m1, t).lerp(c2.copy(tone.f0).lerp(tone.f1, t), 0.9 * dim).multiplyScalar(1 - 0.25 * dim); c.toArray(tmp.Cc, i * 3);
        c.copy(tone.t0).lerp(tone.t1, t).lerp(c2.copy(tone.i0).lerp(tone.i1, t), dim).multiplyScalar(1 - 0.3 * dim); c.toArray(tmp.Ik, i * 3);
      } else {
      c.copy(base).multiplyScalar(1 - 0.55 * dim); c.toArray(tmp.Cc, i * 3);
      c.copy(gray).multiplyScalar(1 - 0.6 * dim); c.toArray(tmp.Ik, i * 3); }
    }
    o.updateMatrix(); o.matrix.toArray(tmp.M, i * 16); tmp.Z[i] = o.position.z;
  }
  const ord = tmp.ord; for (let i = 0; i < N; i++) ord[i] = i;
  ord.sort((a, b) => tmp.Z[b] - tmp.Z[a] || a - b);                  // 近 → 远；同深度按序号，保证确定性
  const IM = inst.instanceMatrix.array, IC = inst.instanceColor.array, IK = aInk.array, IA = aCell.array;
  for (let j = 0; j < N; j++) { const i = ord[j];
    for (let k = 0; k < 16; k++) IM[j * 16 + k] = tmp.M[i * 16 + k];
    for (let k = 0; k < 3; k++) { IC[j * 3 + k] = tmp.Cc[i * 3 + k]; IK[j * 3 + k] = tmp.Ik[i * 3 + k]; }
    IA[j] = blocks[i].cell; }
  inst.instanceMatrix.needsUpdate = inst.instanceColor.needsUpdate = aInk.needsUpdate = aCell.needsUpdate = true;
  const d = dist * (1.04 - 0.08 * ease(l / 180));                     // 镜头缓慢推近
  cam.position.set(0, 0, d); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  r.domElement.style.opacity = String(ease(l / 8));
  r.render(scene, cam);
  if (lab) {
    const t0 = g0 + (K - 1) * stg + dur + 4, q = ease((f - t0) / 10);
    const last = slots[slots.length - 1], s = toScreen(v.set(0, last.y - step * 0.62, last.z), cam, e.w, e.h);
    lab.style.display = q > 0 ? '' : 'none';
    Object.assign(lab.style, { left: s[0] + 'px', top: (s[1] + 22) + 'px', transformOrigin: 'center top', transform: `translateX(-50%) translateY(${((1 - q) * 10).toFixed(2)}px)`, opacity: q.toFixed(4) });
  }
}
