// 一亿包装版 3D 元素扩展 1.2.0（效果库加载器 + 首批 4 个元素）：explode3d（拆解 + 虚化聚焦）、bars3d（3D 数据柱）、globe3d（点阵地球 + 连线）、callout（引线标注 + 虚化聚焦）。
// 来源：2026-11-19 threejs.cc 高审美案例学习。
// 只有 plan 用到这些类型时，engine.js 才会动态加载本模块；旧工程不受影响。
// 每帧状态只由帧号决定：不用 Math.random、不用时钟；软件渲染（SwiftShader）下正反 seek 结果一致。
import * as THREE from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const D = document, NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = p => 1 - Math.pow(1 - clamp(p), 3);
const back = p => { p = clamp(p); const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const h = (tag, cls, html) => { const e = D.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const svgEl = (tag, attrs) => { const e = D.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const rad = d => d * Math.PI / 180;
const YELLOW = '#d4ead0', RED = '#c4e8bc';
const PASTEL_TYPES = new Set(['glassCard', 'glyphGather', 'ribbon3d', 'bars3d']);
export const PASTEL_TRAY = { color: 0xcbdedc, roughness: 0.59, metalness: 0.10, clearcoat: 0.4 };
export const isPastelOverlay = e => e.appearance === 'pastel-overlay' && PASTEL_TYPES.has(e.type);

// 统一文字规范的取值（唯一出处）：下面的 .tx-* 和旧公共类 .x3chip / .x3lab / .x3val 都从这里取字体、颜色、字重；
// 画在 canvas / 贴图里的字也用它（DOM 文字直接用 .tx-name / .tx-num / .tx-unit / .tx-note）
export const TEXT = { serif: "'Songti SC','Songti TC',Sans,serif", sans: "'PingFang SC',Sans,sans-serif", sansWeight: 300,
  grad: ['#ffffff', '#a9cdef', '#b7e1d1'], dim: '#aebccb', unit: '#eef4f2', note: '#d2d7de', line: '#d4ead0', lineW: 1.5 };
const TX_GRAD = `linear-gradient(100deg,${TEXT.grad[0]} 0%,${TEXT.grad[1]} 55%,${TEXT.grad[2]} 100%)`;
const TX_SERIF = `font-family:${TEXT.serif};font-weight:400;background:${TX_GRAD};-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent`;
const TX_SANS = c => `font-family:${TEXT.sans};font-weight:${TEXT.sansWeight};color:${c}`;

D.head.append(h('style', '', `
.x3{z-index:19;overflow:visible}
.x3 canvas{position:absolute;left:0;top:0}
.x3 svg.ln{position:absolute;left:0;top:0;overflow:visible}
/* ── 统一文字规范（2026-11-22 审片反馈：“文字规范要统一为现在的”，以 readout 的样子为准）──
   名称 = 宋体渐变；数字 = 宋体渐变、收紧字距；单位和小字 = 苹方细体浅灰；一律没有底板、框、描边。字号按画面定，这里给的是横版 1920×1080 的常用值。 */
.tx-name{${TX_SERIF};font-size:64px;line-height:1.15;letter-spacing:.02em;padding-right:.06em;white-space:nowrap;filter:drop-shadow(0 3px 10px rgba(0,0,0,.6))}
.tx-name.dim{font-size:50px;background:none;color:${TEXT.dim};-webkit-text-fill-color:${TEXT.dim};opacity:.62}
.tx-num{${TX_SERIF};font-size:120px;line-height:1.02;letter-spacing:-.04em;padding-right:.06em;white-space:nowrap;filter:drop-shadow(0 4px 14px rgba(0,0,0,.6))}
.tx-unit{${TX_SANS(TEXT.unit)};font-size:32px;letter-spacing:.12em;white-space:nowrap;text-shadow:0 2px 10px rgba(0,0,0,.75)}
.tx-note{${TX_SANS(TEXT.note)};font-size:24px;letter-spacing:.16em;white-space:nowrap;text-shadow:0 2px 10px rgba(0,0,0,.75)}
/* 单位、小字嵌在渐变数字 / 名称里面时，按自己的颜色填充（父级是 background-clip:text） */
:is(.tx-num,.tx-name) :is(.tx-unit,.tx-note){-webkit-text-fill-color:currentColor}
/* 旧公共类（几十个模块在用，类名和结构不变）：字体、颜色、字重对齐到上面同一套 —— .zh / .v = 名称 / 数字（宋体渐变），.x3lab / .t = 小字说明（苹方细体浅灰） */
.x3chip{position:absolute;display:flex;flex-direction:column;justify-content:center;padding:4px 10px;white-space:nowrap;transform-origin:left center}
.x3chip.r{transform-origin:right center}
.x3chip .zh{${TX_SERIF};font-size:52px;line-height:1.15;letter-spacing:.02em;padding-right:.06em;filter:drop-shadow(0 2px 6px rgba(0,0,0,.55))}
/* 2.1.0（2026-11-22）：英文小标签、译名一律不显示；标注 = 一根细线 + 一行中文，不要底板、厚框、阴影 */
.x3 .en{display:none!important}
.x3chip .en{${TX_SANS(TEXT.note)};font-size:17px;letter-spacing:.28em;margin-top:5px}
.x3chip.sm .zh{font-size:40px}
.x3lab{position:absolute;${TX_SANS(TEXT.note)};font-size:28px;letter-spacing:.08em;white-space:nowrap;transform:translateX(-50%);text-shadow:0 2px 10px rgba(0,0,0,.75)}
.x3val{position:absolute;padding:6px 10px;text-align:center;transform-origin:center bottom}
.x3val .t{white-space:nowrap;${TX_SANS(TEXT.note)};font-size:28px;letter-spacing:.12em;line-height:1.1;text-shadow:0 2px 10px rgba(0,0,0,.75)}
.x3val .en{${TX_SANS(TEXT.note)};font-size:13px;letter-spacing:.3em;margin:3px 0 8px}
.x3val .panel{background:transparent!important;border:0!important;padding:2px 8px;display:flex;align-items:center;justify-content:center}
.x3val .v{white-space:nowrap;${TX_SERIF};font-size:84px;letter-spacing:-.04em;line-height:1.1;padding-right:.06em;filter:drop-shadow(0 2px 8px rgba(0,0,0,.5))}
.x3pin{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#f2fbf7;box-shadow:0 0 14px rgba(169,216,222,.8)}
.x3spot{position:absolute;backdrop-filter:blur(12px) brightness(.45) saturate(.5);-webkit-backdrop-filter:blur(12px) brightness(.45) saturate(.5);background:rgba(0,0,0,.18)}
.x3ring{position:absolute;border:1.5px solid rgba(242,251,247,.9);border-radius:18px;box-shadow:0 0 0 1px rgba(0,0,0,.4),0 0 30px rgba(255,255,255,.18)}
`));

let landPts = null;
// 效果库：fx/registry.json 登记 { types: { 类型: { module, required, ... } } }；只加载 plan 用到的模块。
const EXT = {};
export let TYPES = ['explode3d', 'bars3d', 'globe3d', 'callout'];
let CW = 1080, CH = 1920;   // 2.0.0：画布尺寸，取 plan.canvas
export async function init(plan) {
  if (Array.isArray(plan.canvas)) [CW, CH] = plan.canvas;
  const reg = await (await fetch(new URL('./fx/registry.json', import.meta.url))).json();
  TYPES = [...new Set([...TYPES, ...Object.keys(reg.types)])];
  const used = new Set(plan.elements.map(e => e.type));
  if (FINISHES[FINISH] && FINISHES[FINISH].sky) { const t = await new THREE.TextureLoader().loadAsync(new URL('./vendor/sky.jpg', import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; /* 不用 mipmap：多画布下直接 seek 会取到 1×1 级（整片均匀灰） */ XLG.uSky.value = t; }
  if (used.has('globe3d')) landPts = (await (await fetch(new URL('./vendor/land-dots.json', import.meta.url))).json()).points;
  for (const [t, d] of Object.entries(reg.types)) if (used.has(t) && d.module) {
    const m = await import(new URL('./' + d.module, import.meta.url)); EXT[t] = m; if (m.init) await m.init(plan);
  }
}
// 给 fx 模块复用的工具（TEXT 在文件开头导出）
export { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, svgEl, rad, stage, toScreen, chip, leader, setLeader, stateAt, YELLOW, RED };

// ===== 材质质感（2026-11-25 审片反馈：“3D 效果就很没有质感，就像是个建模”）=====
// FINISH：clay＝旧版（灰房间环境、无纹理）；chrome 渐变镀铬；satin 拉丝缎面金属；pearl 珍珠镭射清漆。
// 全局生效：stage() 的环境换成雾蓝/薄荷柔光箱摄影棚，渲染前给所有 Standard/Physical 材质补微观纹理（法线 + 粗糙度变化）与金属/清漆参数。
const FINISH = 'skyglass';   // 2.5.0 默认（2026-11-25 定）：苹果玻璃拟态白亮边 + 字身内动态真实银河（ESO/S. Brunier，CC BY 4.0，出片需署名）。可选 'glass' 'starglass' 'clay'(旧版无质感)
const FINISHES = {
  chrome: { metal: 0.95, rough: 0.12, coat: 1.0, coatR: 0.06, env: 1.5, nScale: 0.07, tex: 'grain', irid: 0 },
  satin:  { metal: 0.85, rough: 0.26, coat: 0.7, coatR: 0.18, env: 1.35, nScale: 0.45, tex: 'brush', irid: 0 },
  pearl:  { metal: 0.30, rough: 0.22, coat: 1.0, coatR: 0.10, env: 1.05, nScale: 0.16, tex: 'grain', irid: 1.0 },
  // 2026-11-25 审片反馈：“加一些花的纹理吧”——镀铬底 + 明显花纹（法线 + 粗糙度同纹）
  guilloche: { metal: 0.95, rough: 0.14, coat: 1.0, coatR: 0.06, env: 1.5, nScale: 0.55, tex: 'guilloche', irid: 0, rep: 1.2 },
  marble:    { metal: 0.85, rough: 0.18, coat: 1.0, coatR: 0.05, env: 1.4, nScale: 0.40, tex: 'marble', irid: 0, rep: 1.0 },
  holo:      { metal: 0.80, rough: 0.16, coat: 1.0, coatR: 0.06, env: 1.4, nScale: 0.45, tex: 'holo', irid: 1.0, rep: 1.0 },
  silk:      { metal: 0.92, rough: 0.15, coat: 1.0, coatR: 0.06, env: 1.5, nScale: 0.50, tex: 'silk', irid: 0, rep: 1.0 },
  // 2026-11-25 第三轮（审片反馈“还是很丑”）：回到审美规范 r5——磨砂玻璃/半透明亚克力/细腻哑光金属，低金属度、不做高光塑料感；只用细磨砂颗粒
  acrylic:  { metal: 0.0,  rough: 0.42, coat: 0.6, coatR: 0.30, env: 1.0, nScale: 0.06, tex: 'fine', irid: 0, rep: 6, trans: 0.75, rim: 0.9 },
  anodized: { metal: 0.55, rough: 0.48, coat: 0.3, coatR: 0.40, env: 1.0, nScale: 0.08, tex: 'fine', irid: 0, rep: 6, rim: 0.8 },
  ceramic:  { metal: 0.05, rough: 0.58, coat: 0.8, coatR: 0.16, env: 0.9, nScale: 0.05, tex: 'fine', irid: 0, rep: 6, rim: 0.7 },
  // 2026-11-25 审片反馈：“算了不加纹理了，刚才的玻璃态做出来看看”——字和主角件做成透明玻璃（参考 glassIcon：先渲无玻璃场景，再按法线偏移采样折射），无纹理
  glass:    { glass: true },
  starglass:{ glass: true, stars: true },
  skyglass: { glass: true, stars: true, sky: true },   // 2026-11-25 审片反馈：“增加真实的星空质感颜色不对”→ 玻璃字里是真实银河照片
};
let _envCache = null, _texCache = {};
function studioEnv(r) {
  if (_envCache) return _envCache;
  const sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x06090d, side: THREE.BackSide })));
  const box = (w, h, c, k, pos, look) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(...look); sc.add(m); };
  box(26, 3.2, 0xdfeef6, 7.0, [0, 14, 4], [0, 0, 0]);        // 顶部长条主光（冷白）
  box(3.0, 18, 0xa9cdef, 4.5, [-16, 3, 6], [0, 0, 0]);       // 左侧雾蓝竖条
  box(3.0, 18, 0xb7e1d1, 4.0, [16, 2, 4], [0, 0, 0]);        // 右侧薄荷竖条
  // 镜头背后一面斜条纹柔光墙：平的字面靠透视的细微角度差扫过亮暗条，映出镀铬式光带（不是一整块平光）
  const wall = new THREE.Group(); wall.position.set(0, 2, 18); wall.lookAt(0, 0, 0); wall.rotateZ(0.32); sc.add(wall);
  [[-7.5, 1.1, 0xf2fbf7, 9], [-4.6, 0.5, 0xa9cdef, 3.5], [-2.2, 2.0, 0xdfeef6, 6], [0.6, 0.35, 0xb7e1d1, 2.5], [2.6, 1.4, 0xf2fbf7, 8], [5.4, 0.6, 0xa9d8de, 3], [8.0, 2.4, 0xd4ead0, 4.5]]
    .forEach(([y, hgt, c, k]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(60, hgt), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.y = y; wall.add(m); });
  box(30, 2, 0x7fa8dc, 1.6, [0, -6, -14], [0, 0, 0]);        // 背后低位雾蓝勾边
  box(40, 40, 0x1b4a44, 0.35, [0, -12, 0], [0, 0, 0]);       // 地面反弹（暗青）
  box(60, 60, 0x9fbfd8, 1.5, [0, 30, 0], [0, 0, 0]);         // 头顶大片柔光：朝上的面（台面、层板）也有东西可映，不会变成黑板
  const pm = new THREE.PMREMGenerator(r); _envCache = pm.fromScene(sc, 0.02).texture; pm.dispose(); return _envCache;
}
function _rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function _maps(kind, _rep = 3) {
  if (_texCache[kind]) return _texCache[kind];
  const N = 512, R = _rng(kind === 'brush' ? 7 : 11), H = new Float32Array(N * N);
  const fbm = (() => { const g = 16, G = []; for (let i = 0; i < (g + 1) * (g + 1); i++) G.push(R()); const sm = t => t * t * (3 - 2 * t);
    const vn = (x, y) => { x = ((x % g) + g) % g; y = ((y % g) + g) % g; const ix = Math.floor(x), iy = Math.floor(y), tx = sm(x - ix), ty = sm(y - iy), i0 = iy * (g + 1) + ix; return (G[i0] * (1 - tx) + G[i0 + 1] * tx) * (1 - ty) + (G[i0 + g + 1] * (1 - tx) + G[i0 + g + 2] * tx) * ty; };
    return (x, y) => vn(x, y) * 0.5 + vn(x * 2, y * 2) * 0.3 + vn(x * 4, y * 4) * 0.2; })();
  if (['guilloche', 'marble', 'holo', 'silk'].includes(kind)) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, X = u * 16, Y = v * 16; let hgt;
      if (kind === 'guilloche') { const cx = u - 0.5, cy = v - 0.5, r = Math.hypot(cx, cy), a = Math.atan2(cy, cx);
        hgt = 0.5 + 0.25 * Math.sin(r * 140 + 3.2 * Math.sin(a * 12)) + 0.25 * Math.sin(r * 140 - 3.2 * Math.sin(a * 12 + 1.3)); }
      else if (kind === 'marble') { const w = fbm(X * 0.5, Y * 0.5) * 6; hgt = Math.pow(Math.abs(Math.sin(X * 0.6 + Y * 0.25 + w)), 0.25) * 0.8 + fbm(X * 2, Y * 2) * 0.2; }
      else if (kind === 'holo') { const w = fbm(X * 0.4, Y * 0.4) * 5; hgt = 0.5 + 0.5 * Math.sin((X + Y) * 1.6 + w * 2.2); }
      else { const w = fbm(X * 0.3, Y * 0.6) * 4; hgt = 0.5 + 0.5 * Math.sin(Y * 2.4 + w * 1.8 + Math.sin(X * 0.8) * 0.8); }
      H[y * N + x] = hgt;
    }
  } else if (kind === 'brush') { for (let y = 0; y < N; y++) { let v = R(); for (let x = 0; x < N; x++) { v = v * 0.985 + R() * 0.015; H[y * N + x] = v * 0.7 + R() * 0.3; } } }
  else { const oct = kind === 'fine' ? [[64, 0.4], [256, 0.6]] : [[8, 0.5], [32, 0.3], [128, 0.2]]; for (const [g, a] of oct) { const G = []; for (let i = 0; i < (g + 1) * (g + 1); i++) G.push(R()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fx = x / N * g, fy = y / N * g, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, i0 = iy * (g + 1) + ix, sm = t => t * t * (3 - 2 * t); const v = (G[i0] * (1 - sm(tx)) + G[i0 + 1] * sm(tx)) * (1 - sm(ty)) + (G[i0 + g + 1] * (1 - sm(tx)) + G[i0 + g + 2] * sm(tx)) * sm(ty); H[y * N + x] += v * a; } } for (let i = 0; i < N * N; i++) H[i] += (R() - 0.5) * 0.12; }
  const nd = new Uint8Array(N * N * 4), rd = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hx = H[y * N + (x + 1) % N] - H[y * N + (x - 1 + N) % N], hy = H[((y + 1) % N) * N + x] - H[((y - 1 + N) % N) * N + x];
    const nx = -hx * 4, ny = -hy * 4, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
    nd[i] = (nx / l * 0.5 + 0.5) * 255; nd[i + 1] = (ny / l * 0.5 + 0.5) * 255; nd[i + 2] = (nz / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    const g = Math.min(255, Math.max(0, 150 + (H[y * N + x] - 0.5) * (['guilloche', 'marble', 'holo', 'silk'].includes(kind) ? 220 : 160))); rd[i] = rd[i + 1] = rd[i + 2] = g; rd[i + 3] = 255;
  }
  const mk = d => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(_rep, _rep); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
  return (_texCache[kind] = { n: mk(nd), r: mk(rd) });
}
const XLG = { uScene: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uSky: { value: null }, uTime: { value: 0 } };
function toGlass(m) {
  m._xlGlass = true; m.toneMapped = false; m.transparent = true; m.depthWrite = true; m.side = THREE.FrontSide;
  m.metalness = 0; m.roughness = 0.08; m.envMapIntensity = 1.3; if (m.isMeshPhysicalMaterial) { m.clearcoat = 1; m.clearcoatRoughness = 0.04; m.sheen = 0; m.iridescence = 0; }
  if (m.emissiveIntensity !== undefined) m.emissiveIntensity *= 0.25;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); sh.uniforms.uXLScene = XLG.uScene; sh.uniforms.uXLRes = XLG.uRes; sh.uniforms.uXLSky = XLG.uSky; sh.uniforms.uXLTime = XLG.uTime;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uXLScene; uniform sampler2D uXLSky; uniform vec2 uXLRes; uniform float uXLTime;\n#define XL_STARS ' + (FINISHES[FINISH].stars ? '1.0' : '0.0') + '\n#define XL_SKY ' + (FINISHES[FINISH].sky ? '1.0' : '0.0'))
      .replace('#include <opaque_fragment>', `{
        float gF = pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.2);
        vec2 suv = gl_FragCoord.xy / uXLRes; vec2 off = normal.xy * 0.035;
        // 苹果风格玻璃拟态（2026-11-25 审片反馈：“看不清晰，看着黑黑的，应该用苹果风格的玻璃拟态”）：后景虚化提亮 + 乳白磨砂 + 白色细高光边
        vec3 bl = (textureLod(uXLScene, suv + off, 3.0).rgb + textureLod(uXLScene, suv + off * 1.4, 4.5).rgb) * 0.5;
        float ba = textureLod(uXLScene, suv + off, 3.0).a;
        vec3 tint = diffuseColor.rgb;
        vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
        vec3 baseL = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + spec + totalEmissiveRadiance;
        float vis = clamp(dot(outgoingLight, vec3(0.3, 0.59, 0.11)) / max(dot(baseL, vec3(0.3, 0.59, 0.11)), 1e-3), 0.0, 1.6);
        vec3 frost = vec3(0.90, 0.95, 0.97);
        float up = saturate(normal.y * 0.5 + 0.5);                                   // 朝上的面更亮，朝下略暗（玻璃厚度感）
        vec3 hue = tint / max(max(tint.r, tint.g), max(tint.b, 1e-3));   // 只借雾蓝→薄荷的色相，不借明度
        // 实拍在 DOM 里、不在画布里：字身做成偏白的磨砂玻璃，靠画布半透明把下面的实拍透出来；有 3D 后景时再混入折射的虚化后景
        vec3 frostC = mix(frost, frost * hue, 0.30);
        vec3 body = mix(frostC, bl * 1.4 + 0.10, ba * 0.55) * (0.86 + 0.26 * up);
        vec3 edge = vec3(1.0) * pow(gF, 0.8) * 1.35 + mix(vec3(0.66, 0.80, 0.94), vec3(0.83, 0.93, 0.85), saturate(vWorldPosXL.x * 0.08 + 0.5)) * gF * 0.35;
        if (XL_STARS > 0.5) {   // 星空玻璃（2026-11-25 审片反馈：“增加一些星空的质感呢？”）：字身内部是深空 + 星云微光 + 两层星点，边缘保留苹果玻璃白边
          vec2 sc = gl_FragCoord.xy / uXLRes.y; float st = 0.0;
          for (int L = 0; L < 3; L++) { float fl = float(L); vec2 q = (sc + normal.xy * (0.010 + fl * 0.012)) * (70.0 + fl * 55.0) + fl * 17.3;
            vec2 c = floor(q), f = fract(q) - 0.5; float hs = fract(sin(dot(c, vec2(127.1, 311.7)) + fl * 3.1) * 43758.5453);
            vec2 jo = vec2(fract(hs * 13.7), fract(hs * 29.3)) - 0.5; float d = length(f - jo * 0.6);
            float on = step(0.975 - fl * 0.01, hs), br = 0.45 + 0.55 * fract(hs * 51.0);
            st += on * (smoothstep(0.07 + 0.05 * fract(hs * 7.0), 0.0, d) * br + step(0.992, hs) * exp(-d * d * 40.0) * 0.6) * (1.0 - fl * 0.25); }
          vec2 nq = sc * 2.2; float neb = 0.5 + 0.5 * sin(nq.x * 3.1 + sin(nq.y * 2.3) * 1.8) * sin(nq.y * 2.7 + sin(nq.x * 1.7) * 1.4);
          vec3 deep = mix(vec3(0.035, 0.07, 0.13), vec3(0.03, 0.10, 0.10), saturate(sc.x * 0.6));
          vec3 nebC = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), neb);
          vec3 space = deep + nebC * pow(neb, 3.0) * 0.20 + vec3(0.92, 0.97, 1.0) * st * 2.0;
          if (XL_SKY > 0.5) {   // 真实银河照片（ESO/S. Brunier，CC BY 4.0）：银河带略斜穿过字，字面朝向带一点视差
            vec2 su = gl_FragCoord.xy / uXLRes; su.x *= uXLRes.x / uXLRes.y; su -= vec2(0.889, 0.66);
            float ca = cos(-0.18), sa = sin(-0.18); su = vec2(ca * su.x - sa * su.y, sa * su.x + ca * su.y);
            float T = uXLTime;
            vec2 tuv = su * vec2(0.62, 1.10) + vec2(0.5, 0.52) + normal.xy * 0.018 + vec2(T * 0.010, T * 0.0025);   // 银河缓慢流过字面
            vec2 wv = vec2(sin(tuv.y * 9.0 + T * 0.55), cos(tuv.x * 7.0 - T * 0.45)) * 0.0035;                      // 星云轻微翻涌
            vec3 sk = texture2D(uXLSky, tuv + wv).rgb * 0.7 + texture2D(uXLSky, tuv * 1.03 + vec2(-T * 0.006, 0.0)).rgb * 0.3;   // 两层不同速度，有纵深
            float lum = dot(sk, vec3(0.3, 0.59, 0.11));
            vec2 cid = floor(tuv * vec2(900.0, 520.0)); float ph = fract(sin(dot(cid, vec2(12.9898, 78.233))) * 43758.5453);
            sk *= 1.0 + smoothstep(0.35, 0.8, lum) * 0.55 * sin(T * (2.0 + ph * 4.0) + ph * 6.2831);              // 亮星闪烁
            space = pow(sk, vec3(0.92)) * 1.75 + vec3(0.004, 0.008, 0.016);
          }
          float rimW = smoothstep(0.25, 0.85, gF);
          body = mix(space * (0.9 + 0.2 * up), body, rimW);
          ba = max(ba, 0.0);
          diffuseColor.a = max(diffuseColor.a, 0.0);
          gF = max(gF, 0.0);
          spec = spec * spec * 1.2;   // 只留尖锐高光，整片环境反光会把星空洗白
          edge *= 1.1;
          // 内部更实一点，星点才看得清
          outgoingLight = vec3(0.0);
        }
        float v1 = clamp(vis, 0.0, 1.0);
        outgoingLight = (body + spec * 0.5 + edge) * mix(0.78, 1.0, v1);
        diffuseColor.a = clamp((XL_STARS > 0.5 ? 0.86 : 0.40) + gF * 0.58 + length(spec) * 0.35 + ba * 0.2, 0.0, 1.0) * clamp(vis * 1.4, 0.10, 1.0) * diffuseColor.a;
      }
      #include <opaque_fragment>`);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosXL;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWorldPosXL = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('uniform vec2 uXLRes;', 'uniform vec2 uXLRes; varying vec3 vWorldPosXL;'); };
  m.customProgramCacheKey = () => key + '|xlglass'; m.needsUpdate = true;
}
function applyFinish(sc) {
  const P = FINISHES[FINISH]; if (!P) return;
  if (P.glass) { sc.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { if (!m || m._xlFinish || !m.isMeshStandardMaterial) continue; m._xlFinish = true;
      // 只按不随动画变化的属性分类（透明度、发光强度、颜色会被各效果逐帧改，按它们判断会依赖渲染顺序）
      if (m.transparent && m.depthWrite === false) continue;            // 倒影、薄雾层
      const dark = !m.vertexColors && !m.map && m.color && (m.color.r + m.color.g + m.color.b) < 0.45 && !(m.emissive && m.emissive.getHex());
      const hero = m.vertexColors || !!(m.emissive && m.emissive.getHex());
      if (hero && !dark && !m.map) toGlass(m); } }); return; }
  const T = _maps(P.tex, P.rep || 3);
  sc.traverse(o => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (!m || m._xlFinish || !(m.isMeshStandardMaterial)) continue;
      m._xlFinish = true;
      if (m.transparent && m.opacity < 0.5) continue;               // 倒影、薄雾层不动
      const dark = m.color && (m.color.r + m.color.g + m.color.b) < 0.45 && !m.vertexColors && !m.map;   // 深色底座/石墨：哑光金属，不镀铬
      const hero = m.vertexColors || (m.emissiveIntensity > 0.05);   // 字、主角件（顶点色渐变或自发光）＝全量花纹镀铬
      m.metalness = dark ? Math.max(m.metalness, 0.55) : hero ? Math.max(m.metalness, P.metal) : Math.max(m.metalness, Math.min(0.45, P.metal));
      m.roughness = dark ? Math.max(0.38, m.roughness) : hero ? P.rough : Math.min(m.roughness, 0.35);
      if (!m.normalMap) { const k = hero ? P.nScale : P.nScale * 0.4; m.normalMap = T.n; m.normalScale = new THREE.Vector2(k, k); }
      if (!m.roughnessMap) m.roughnessMap = T.r;
      m.envMapIntensity = P.env;
      if (P.metal < 0.6 && !dark) { m.metalness = hero ? P.metal : Math.min(m.metalness, 0.3); m.roughness = hero ? P.rough : Math.max(m.roughness, 0.45); }
      if (m.isMeshPhysicalMaterial) { m.clearcoat = Math.max(m.clearcoat || 0, P.coat); m.clearcoatRoughness = P.coatR; if (P.irid && !dark) { m.iridescence = P.irid; m.iridescenceIOR = 1.45; m.iridescenceThicknessRange = [180, 520]; }
        if (P.trans && hero) { m.transmission = P.trans; m.thickness = 0.8; m.ior = 1.42; m.attenuationColor = new THREE.Color(0x7fbcc4); m.attenuationDistance = 2.5; m.specularIntensity = 0.6; } }
      if (P.rim && hero && !m._xlRim) { m._xlRim = true; const prev = m.onBeforeCompile; const key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r);
          sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{ float xlF = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0); outgoingLight += vec3(0.80, 0.93, 0.92) * xlF * ${P.rim.toFixed(2)}; }\n#include <opaque_fragment>`); };
        m.customProgramCacheKey = () => key + '|xlrim' + FINISH; }
      m.needsUpdate = true;
    }
  });
}

function stage(n, w, h) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(window.devicePixelRatio || 1); r.setSize(w, h, false);
  Object.assign(r.domElement.style, { width: w + 'px', height: h + 'px' });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  n.append(r.domElement);
  const scene = new THREE.Scene();
  scene.environment = FINISH === 'clay' ? new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture : studioEnv(r);
  if (FINISH !== 'clay') { const rr = r.render.bind(r); let pre = false, rt = null;
    r.render = (sc, cam) => { applyFinish(sc); XLG.uTime.value = (window.__xlFrame || 0) / 30;
      if (XLG.uSky.value && !r._xlSky) { r.initTexture(XLG.uSky.value); r._xlSky = true; }   // 每个画布各自上传银河贴图
      if (FINISHES[FINISH].glass && !pre) {   // 不管渲到屏幕还是效果自己的中间图，都先给新玻璃现做一张当前帧的折射底图（不能用上一帧留下的）
        const gs = []; sc.traverse(o => { if (o.visible && o.material && o.material._xlGlass) gs.push(o); });
        if (gs.length) { const tgt = r.getRenderTarget(), sz = tgt ? new THREE.Vector2(tgt.width, tgt.height) : r.getDrawingBufferSize(new THREE.Vector2());
          rt = r._xlRT; if (!rt || rt.width !== sz.x || rt.height !== sz.y) { rt = r._xlRT = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
          pre = true; gs.forEach(o => o.visible = false); const cc = r.getClearAlpha(), cl = r.getClearColor(new THREE.Color()); r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); rr(sc, cam); r.setRenderTarget(tgt); r.setClearColor(cl, cc); gs.forEach(o => o.visible = true); pre = false;
          XLG.uScene.value = rt.texture; XLG.uRes.value.set(sz.x, sz.y); }
        else { const tgt = r.getRenderTarget(); if (tgt) XLG.uRes.value.set(tgt.width, tgt.height); else { const bs = r.getDrawingBufferSize(new THREE.Vector2()); XLG.uRes.value.set(bs.x, bs.y); } } }
      rr(sc, cam); }; }
  const svg = svgEl('svg', { class: 'ln', width: w, height: h }); n.append(svg);
  return { r, scene, svg };
}
const toScreen = (v, cam, w, h) => { const p = v.clone().project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h, p.z]; };
function chip(text, en, color, cls = '') {
  const c = h('div', 'x3chip ' + cls, `<div class="zh">${esc(text)}</div>${en ? `<div class="en">${esc(en)}</div>` : ''}`);
  c.style.setProperty('--c', color); return c;   // 2.1.0：不再画彩色底板
}
function leader(svg) { const pl = svgEl('polyline', { fill: 'none', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); const dot = svgEl('circle', { r: 4 }); svg.append(pl, dot); return { pl, dot }; }
function setLeader(L, pts, color, draw, op) {
  color = '#d4ead0';   // 2.1.0：引线统一亮薄荷细线
  L.pl.setAttribute('points', pts.map(p => p.join(',')).join(' ')); L.pl.setAttribute('stroke', color);
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  L.pl.setAttribute('stroke-dasharray', `${len} ${len}`); L.pl.setAttribute('stroke-dashoffset', String(len * (1 - draw)));
  L.pl.setAttribute('opacity', String(op)); L.dot.setAttribute('cx', pts[0][0]); L.dot.setAttribute('cy', pts[0][1]);
  L.dot.setAttribute('fill', color); L.dot.setAttribute('opacity', String(draw > 0 ? op : 0));
}
function stateAt(list, f, dflt) { let v = dflt, at = -1; for (const [sf, sv] of (list || [])) if (f >= sf) { v = sv; at = sf; } return [v, at]; }

// ───────────── 2.1.0 审美基座移植（explode3d / bars3d / callout 共用，仅本文件内使用） ─────────────
// 来源：样张/审美基座/审美规范.md r5 + 三张样张源码。浅雾蓝→薄荷绿色阶、哑光材质、暖白主光 + 落地软阴影、细线 + 一行中文。
D.head.append(h('style', '', `
.x3halo{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 46% 52% at 44% 50%,rgba(150,200,215,.10),transparent 70%)}
/* 下面几个类只管定位和行高；字体、颜色、字重全部来自 .tx-name / .tx-num / .tx-unit / .tx-note */
.x3tag{position:absolute;line-height:1.1}
.x3bl{position:absolute;transform:translateX(-50%)}
.x3bn{position:absolute;white-space:nowrap}
.x3bn .t{position:absolute;left:.08em;bottom:100%}
.x3bn .v{line-height:1}
.x3bn .v .tx-unit{font-size:.24em;margin:0 .12em;text-shadow:none}
.x3cdim{position:absolute;left:0;top:0;backdrop-filter:blur(4px) brightness(.5) saturate(.72);-webkit-backdrop-filter:blur(4px) brightness(.5) saturate(.72);background:linear-gradient(100deg,rgba(28,58,92,.26),rgba(27,74,68,.26))}
.x3cring{position:absolute;border-radius:12px;border:1.5px solid rgba(242,251,247,.85);box-shadow:0 0 0 1px rgba(7,12,18,.35),0 0 46px rgba(169,216,222,.4),0 26px 60px rgba(0,0,0,.5);backdrop-filter:brightness(1.08) saturate(1.05);-webkit-backdrop-filter:brightness(1.08) saturate(1.05)}
`));
const mulb = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hexes = a => a.map(c => new THREE.Color(c));
const RAMP_SOFT = hexes([0x86aee0, 0x93c4ee, 0x8fd0d8, 0xa2dcc4, 0xc4e8bc]);   // 零件用（拆解样张）
const RAMP_MID = hexes([0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6]);    // 实体柱用（数据柱样张，防 ACES 冲白）
const DEEP0 = new THREE.Color(0x1c3a5c), DEEP1 = new THREE.Color(0x1b4a44);
// t：色阶位置 0..1（蓝→绿）；k：1 = 规范浅色，越小越靠同色系深色
const rampCol = (stops, t, k = 1) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); const L = stops[i].clone().lerp(stops[i + 1], t - i); return k >= 1 ? L : DEEP0.clone().lerp(DEEP1, t / 4).lerp(L, k); };
const matte = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.62, metalness: 0.12, clearcoat: 0.25, clearcoatRoughness: 0.5, transparent: true, ...o });
const rbCache = new Map();
const rbox = (w, hh, d, rad = 0.02, seg = 1) => { const k = [w, hh, d, rad, seg].map(v => Math.round(v * 1000)).join('_'); if (!rbCache.has(k)) rbCache.set(k, new RoundedBoxGeometry(w, hh, d, seg, Math.min(rad, hh / 2.2, w / 2.2, d / 2.2))); return rbCache.get(k); };
// 把很多小零件并成一个几何（位置 + 法线 + 顶点色），软件渲染下省 draw call
function mergeBoxes(list) {
  let nv = 0; const gs = list.map(o => { const g = o.g.index ? o.g.toNonIndexed() : o.g; nv += g.attributes.position.count; return g; });
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), C = new Float32Array(nv * 3); let vo = 0;
  list.forEach((o, q) => { const p = gs[q].attributes.position, nm = gs[q].attributes.normal, c = o.c;
    for (let i = 0; i < p.count; i++, vo++) { P[vo * 3] = p.getX(i) + o.x; P[vo * 3 + 1] = p.getY(i) + o.y; P[vo * 3 + 2] = p.getZ(i) + o.z; Nn[vo * 3] = nm.getX(i); Nn[vo * 3 + 1] = nm.getY(i); Nn[vo * 3 + 2] = nm.getZ(i); C[vo * 3] = c ? c.r : 1; C[vo * 3 + 1] = c ? c.g : 1; C[vo * 3 + 2] = c ? c.b : 1; } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 正交相机取景：把一组世界点的包围盒放进画布里的 rect=[x0,y0,x1,y1]（像素）；返回每像素世界单位和包围盒像素范围
function fitOrtho(cam, pts, W, H, rect, unitsPerPx) {
  cam.updateMatrixWorld(); const R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  for (const p of pts) { const q = p.clone().sub(cam.position), a = q.dot(R), b = q.dot(U); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const [x0, y0, x1, y1] = rect, s = unitsPerPx || Math.max((a1 - a0) / (x1 - x0), (b1 - b0) / (y1 - y0)), cx = (a0 + a1) / 2, cy = (b0 + b1) / 2, px = (x0 + x1) / 2, py = (y0 + y1) / 2;
  cam.left = cx - px * s; cam.right = cx + (W - px) * s; cam.top = cy + py * s; cam.bottom = cy - (H - py) * s; cam.updateProjectionMatrix();
  return { s, l: px - (a1 - a0) / 2 / s, r: px + (a1 - a0) / 2 / s, t: py - (b1 - b0) / 2 / s, b: py + (b1 - b0) / 2 / s };
}
const softLights = (scene, r, ext, keyCol = 0xfff4e2, keyI = 2.8, rimI = 1.2) => {
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(keyCol, keyI); key.position.set(-5, 9, 6.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 34 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, rimI); rim.position.set(6, 2.5, -6); scene.add(rim);
};
// 细线标注：被讲的 = 亮薄荷实线 + 实心点 + 大一号渐变白字；其余 = 灰蓝虚线 + 空心点 + 小一号、62% 透明
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function ln2(svg) { const pl = svgEl('polyline', { fill: 'none', 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }); const dot = svgEl('circle', {}); svg.append(pl, dot); return { pl, dot }; }
function setLn2(L, pts, draw, on, op = 1) {
  draw = clamp(draw); let len = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); len += d; }
  let left = len * draw; const out = [pts[0]];
  for (let i = 1; i < pts.length && left > 0; i++) { const d = seg[i - 1]; if (d <= left || d === 0) { out.push(pts[i]); left -= d; } else { const k = left / d; out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]); left = 0; } }
  const col = `rgb(${mixc([169, 205, 239], [212, 234, 208], on).join(',')})`, a = (0.5 + 0.5 * on) * op, vis = draw > 0 ? 1 : 0;
  const A = (el, o) => { for (const k in o) el.setAttribute(k, String(o[k])); };
  A(L.pl, { points: out.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' '), stroke: col, 'stroke-width': (1.2 + 0.6 * on).toFixed(3), 'stroke-dasharray': `4 ${(6 * (1 - on)).toFixed(3)}`, opacity: (a * vis).toFixed(4) });
  A(L.dot, { cx: pts[0][0].toFixed(2), cy: pts[0][1].toFixed(2), r: (3.5 + 2 * on).toFixed(3), fill: '#eafff6', 'fill-opacity': on.toFixed(4), stroke: col, 'stroke-width': 1.2, opacity: (Math.min(1, a + 0.2) * vis).toFixed(4) });
}
// 标注文字 = .tx-name；on 在 0..1 之间时，从 .tx-name.dim（TEXT.dim 单色、62% 透明、小一号）连续过渡到 .tx-name（TEXT.grad 渐变）
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const tag = text => h('div', 'x3tag tx-name', esc(text));
function setTag(c, on, fsOff, fsOn, glow) {
  const [a, m, b] = TXG.map(g => mixc(TXD, g, on).join(','));
  c.style.fontSize = (fsOff + (fsOn - fsOff) * on).toFixed(2) + 'px';
  c.style.backgroundImage = `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`;
  c.style.filter = `drop-shadow(0 3px 10px rgba(0,0,0,.6))` + (glow ? ` drop-shadow(0 0 22px rgba(169,216,222,${(0.42 * on).toFixed(3)}))` : '');
  return 0.62 + 0.38 * on;   // 建议透明度
}

// ───────────── explode3d：拆解 + 虚化聚焦 ─────────────
// 2.1.0：外观照样张“审美对照_拆解”——薄玻璃层板 + 层面上有含义的小零件（卡片墙 / 文字行 / 时间线 / 竖屏与数据柱），
// 零件颜色沿左→右在浅雾蓝→薄荷绿色阶上连续过渡；被讲的一层最亮、实色、略抬起，其余降到约三成透明只留细边。
// 参数：x,y,w,h；layers [{ text }]（层号从下往上）；explode [开始帧, 结束帧]（整片帧号，默认 [f0+10, f0+34]，从叠合到拆开）；
//       focus [[帧, 层号], …]（从该帧起被讲的层，-1 = 都不强调）；side（'right' 默认 | 'left'，标注放哪一侧）；gap（拆开后层间距，默认 1.0）；
//       spin（自转速度，默认 0.001，写 0 静止）；yaw（初始朝向）；zoom（可选，手动取景）；color（可选偏色，新案不写）。shift 不再使用；en 不显示。
function explodeParts(kind, SW, SD, rnd) {
  const out = [], y = 0.085, x0 = -SW / 2 + 0.22, z0 = -SD / 2 + 0.22, uw = SW - 0.44, ud = SD - 0.44;
  const B = (m, w, hh, d, x, yy, z, rad = 0.02, tall = false) => out.push({ m, w, hh, d, x, y: yy, z, rad, tall });
  if (kind === 0) {            // 卡片墙：少数几张被挑中（略高、更亮）
    const cx = Math.max(6, Math.round(uw / 0.283)), cz = 8, tw = uw / cx, td = ud / cz;
    for (let a = 0; a < cx; a++) for (let b = 0; b < cz; b++) { const pick = rnd() < 0.09; B(pick ? 'part' : 'part2', tw - 0.06, pick ? 0.09 : 0.035, td - 0.06, x0 + tw * (a + .5), y + (pick ? 0.03 : 0), z0 + td * (b + .5), 0.012); }
  } else if (kind === 1) {     // 文字行：分栏，行长不一，每五行一个小标题
    const nc = uw > 4.7 ? 3 : 2, cw = uw / nc;
    for (let col = 0; col < nc; col++) for (let k = 0; k < 13; k++) { const head = k % 5 === 0, len = (head ? 0.5 : 0.55 + rnd() * 0.42) * (cw - 0.2); B(head ? 'part' : 'part2', len, 0.03, head ? 0.085 : 0.05, x0 + col * (cw + 0.05 / nc) + len / 2, y, z0 + 0.1 + k * (ud - 0.2) / 12.4, 0.01); }
  } else if (kind === 2) {     // 时间线：多条轨道 + 长短不一的片段 + 一根播放头 + 前沿刻度
    const tracks = 7, td = ud / tracks;
    for (let t = 0; t < tracks; t++) {
      let x = x0 + (t > 4 ? 0.3 : 0); const hot = t === 2;
      while (x < x0 + uw - 0.12) { const len = Math.min(0.16 + rnd() * (t < 2 ? 0.75 : 0.42), x0 + uw - x); const isAcc = hot && rnd() < 0.34; if (rnd() > (t > 4 ? 0.35 : 0.1)) B(isAcc ? 'acc' : (t < 4 ? 'part' : 'part2'), len - 0.035, t < 2 ? 0.075 : 0.05, td - 0.09, x + len / 2, y + (t < 2 ? 0.02 : 0), z0 + td * (t + .5), 0.014); x += len; }
    }
    B('acc', 0.022, 0.2, SD - 0.2, x0 + uw * 0.61, y + 0.08, 0, 0.005);
    const nt = Math.round(uw * 11 / 4) * 4; for (let k = 0; k <= nt; k++) B('part2', 0.012, 0.02, k % 4 === 0 ? 0.09 : 0.045, x0 + k * uw / nt, y - 0.01, -SD / 2 + 0.09, 0.003);
  } else {                     // 竖屏 + 旁边的数据小柱
    const ns = Math.max(3, Math.floor((uw - 1.5) / 0.98));
    for (let k = 0; k < ns; k++) { const px = x0 + 0.5 + k * 0.98; B('part2', 0.78, 0.045, 1.9, px, y, 0, 0.06); B('base', 0.68, 0.05, 1.74, px, y + 0.004, 0, 0.04); for (let q = 0; q < 4; q++) B('part2', 0.5 - q * 0.07, 0.02, 0.04, px - 0.09 + (0.5 - q * 0.07) / 2 - 0.16, y + 0.03, 0.45 + q * 0.1, 0.008); }
    for (let k = 0; k < 9; k++) { const hh = 0.06 + (k / 8) ** 1.7 * 0.5 + rnd() * 0.05; B(k === 8 ? 'part' : 'part2', 0.085, hh, 0.36, x0 + uw - 1.08 + k * 0.125, hh / 2, 0.62, 0.012, true); }
  }
  return out;
}
function buildExplode(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.30))';
  const W = e.w, H = e.h, asp = W / H, N = e.layers.length, side = e.side || 'right';
  const SW = clamp(4.3 * asp, 4.4, 6.8), SD = 2.9, GAP = e.gap || (asp > 1.3 ? 0.96 : 1.18), G0 = 0.34;
  const root = new THREE.Group(); scene.add(root);
  const NEU = new THREE.Color(0x16283c), ONC = new THREE.Color(0x1b3550), OFFC = new THREE.Color(0x121f2e);
  const layers = e.layers.map((L, i) => {
    const g = new THREE.Group(); root.add(g);
    const tint = L.color ? new THREE.Color(L.color) : null;   // 旧参数 color：可选，只把本层色阶往它偏一半
    const col = t => { const c = rampCol(RAMP_SOFT, t); return tint ? c.lerp(tint, 0.35) : c; };
    const base = matte(NEU.clone(), { roughness: 0.45, clearcoat: 0.6 });
    const part = matte(0xffffff, { vertexColors: true, roughness: 0.42, clearcoat: 0.7, emissive: tint ? col(0.5) : new THREE.Color(0x8fd0d8) });
    const part2 = matte(0xffffff, { vertexColors: true, roughness: 0.5 });
    const acc = matte(0xf4fff9, { roughness: 0.3, clearcoat: 0, emissive: 0xc8f5e2 });
    const mats = { base, part, part2, acc }, buckets = {};
    const add = (key, o) => (buckets[key] ||= []).push(o);
    add('base', { g: rbox(SW, 0.12, SD, 0.05, 2), x: 0, y: 0, z: 0 });
    for (const p of explodeParts(i % 4, SW, SD, mulb(7 + i * 131))) {
      const t = clamp(p.x / SW + 0.5 + p.z / SD * 0.25), c = p.m === 'part' ? col(t) : p.m === 'part2' ? col(t).multiplyScalar(0.5) : null;
      add(p.m + (p.tall ? '|tall' : ''), { g: rbox(p.w, p.hh, p.d, p.rad), x: p.x, y: p.y, z: p.z, c });
    }
    const meshes = []; let tall = null;
    for (const key in buckets) { const [mk, tl] = key.split('|'); const m = new THREE.Mesh(mergeBoxes(buckets[key]), mats[mk]); m.castShadow = true; m.receiveShadow = true;
      if (tl) { tall ||= new THREE.Group(); tall.position.y = 0.065; tall.add(m); } else g.add(m); meshes.push(m); }
    if (tall) g.add(tall);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SW + 0.02, 0.13, SD + 0.02)), new THREE.LineBasicMaterial({ color: 0x9cc6ea, transparent: true, opacity: 0.6 }));
    g.add(edge);
    const c = tag(L.text); n.append(c);
    return { g, mats, meshes, tall, edge, c, L: ln2(svg) };
  });
  // 四角的垂直导线：把分开的几层连成一个物体（单位高度，按当前层距缩放）
  const gp = []; for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) gp.push(new THREE.Vector3(sx * SW / 2, -0.5, sz * SD / 2), new THREE.Vector3(sx * SW / 2, 0.5, sz * SD / 2));
  const guide = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gp), new THREE.LineDashedMaterial({ color: 0x8d958c, transparent: true, opacity: 0.4, dashSize: 0.06, gapSize: 0.07 })); guide.computeLineDistances(); root.add(guide);
  // 地面只接阴影 + 底层在地面上的投影框
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.34 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);
  const foot = new THREE.Line(new THREE.BufferGeometry().setFromPoints([[1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.Vector3(a * SW / 2, 0.003, b * SD / 2))), new THREE.LineBasicMaterial({ color: 0xeef0ea, transparent: true, opacity: 0.2 })); root.add(foot);
  softLights(scene, r, 7.5, 0xf2f8ff, 2.6, 1.6);
  // 相机：样张的正交斜俯视；按“完全拆开”时的包围盒取景，标签列放在物体对侧
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.set(7.4, 6.0, 8.6); cam.lookAt(0.95, -0.05, -0.55);
  const span = Math.max(1, (e.f1 ?? e.f0 + 180) - e.f0), spin = e.spin ?? 0.001, yaw0 = (e.yaw ?? -0.62) + 0.62 - (e.spin == null ? span * spin / 2 : 0);
  const mid = (N - 1) * GAP / 2, fit = [];
  for (const yw of [yaw0, yaw0 + span * spin]) for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const yy of [mid + 0.4, -mid - 0.42]) fit.push(new THREE.Vector3(sx * SW / 2, yy, sz * SD / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), yw));
  const rect = side === 'right' ? [W * 0.035, H * 0.05, W * 0.75, H * 0.95] : [W * 0.25, H * 0.05, W * 0.965, H * 0.95];
  const box = fitOrtho(cam, fit, W, H, rect, e.zoom ? 2 * e.zoom / H : 0);
  const sc = clamp(Math.min(W / 1080, H / 880), 0.55, 1.5);
  return { n, st: { noCenter: true, r, scene, cam, root, layers, guide, ground, foot, svg, SW, SD, GAP, G0, yaw0, spin, side, lx: side === 'right' ? box.r + 64 * sc : box.l - 64 * sc, sc, NEU, ONC, OFFC } };
}
function updateExplode(e, st, f, l) {
  const { r, scene, cam, root, layers, guide, ground, foot, SW, SD, GAP, G0, side, lx, sc, NEU, ONC, OFFC } = st, N = layers.length, W = e.w, H = e.h;
  const [x0, x1] = e.explode || [e.f0 + 10, e.f0 + 34];
  const p = ease((f - x0) / Math.max(1, x1 - x0));
  const gap = G0 + p * (GAP - G0), mid = (N - 1) * gap / 2;
  // 聚焦：当前被讲的层 fi、上一个 pv，8 帧内交接（只由帧号决定）
  let fi = -1, fAt = -1, pv = -1; for (const [sf, sv] of (e.focus || [])) if (f >= sf) { pv = fi; fi = sv; fAt = sf; }
  const fq = fAt >= 0 ? ease((f - fAt) / 8) : 0, F = fAt < 0 ? 0 : (pv >= 0 ? (fi >= 0 ? 1 : 1 - fq) : (fi >= 0 ? fq : 0));
  const intro = ease(l / 12);
  r.domElement.style.opacity = String(intro);
  root.rotation.y = st.yaw0 + l * st.spin; root.position.y = -0.5 * (1 - intro);
  const ons = layers.map((Y, i) => clamp((i === fi ? fq : 0) + (i === pv ? 1 - fq : 0)));
  layers.forEach((Y, i) => {
    const on = ons[i], gh = F * (1 - on), op = 1 - 0.66 * gh, M = Y.mats;
    Y.g.position.y = i * gap - mid + 0.12 * on;
    if (Y.tall) Y.tall.scale.y = 0.3 + 0.7 * p;
    for (const k in M) { M[k].opacity = op; M[k].depthWrite = op > 0.99; }
    M.base.color.copy(NEU).lerp(ONC, on).lerp(OFFC, gh);
    M.part.emissiveIntensity = 0.09 + 0.07 * on - 0.04 * gh; M.acc.emissiveIntensity = 0.5 + 0.4 * on - 0.25 * gh;
    Y.edge.material.color.setHex(0x9cc6ea).lerp(new THREE.Color(0xeafff6), on); Y.edge.material.opacity = 0.6 + 0.15 * on;
    const cast = gh < 0.5; for (const m of Y.meshes) { m.castShadow = cast; m.receiveShadow = cast; }
  });
  const hgt = Math.max(0.001, (N - 1) * gap); guide.scale.y = hgt; guide.material.dashSize = 0.06 / hgt; guide.material.gapSize = 0.07 / hgt; guide.visible = N > 1;
  ground.position.y = -mid - 0.42; foot.position.y = -mid - 0.42;
  r.render(scene, cam);
  // 标注：对侧一列，按层的屏幕高度排，最小间距防重叠
  const fsOff = 52 * sc, fsOn = 68 * sc, right = side === 'right';
  const anchors = layers.map(Y => {
    let best = null;
    for (const [cx, cz] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) { const s = toScreen(Y.g.localToWorld(new THREE.Vector3(cx * SW / 2, 0, cz * (SD / 2 - 0.5))), cam, W, H); if (!best || (right ? s[0] > best[0] + 0.01 : s[0] < best[0] - 0.01)) best = s; }
    return best;
  });
  const want = anchors.map((a, i) => a[1] - 4 * ons[i]), order = want.map((y, i) => i).sort((a, b) => want[a] - want[b] || a - b), ly = [], minGap = fsOff * 1.22;
  let prev = -1e9, shift = 0; for (const i of order) { const y = Math.max(want[i], prev + minGap); ly[i] = y; shift += y - want[i]; prev = y; }
  shift /= Math.max(1, N);
  layers.forEach((Y, i) => {
    const t0 = x0 + i * 4, on = ons[i], a = anchors[i], y = ly[i] - shift, q = ease((f - t0 - 3) / 9);
    setLn2(Y.L, [[a[0], a[1]], [right ? lx - 16 * sc : lx + 16 * sc, y]], (f - t0) / 7, on);
    const op = setTag(Y.c, on, fsOff, fsOn, true);
    Object.assign(Y.c.style, { display: f >= t0 + 3 ? '' : 'none', left: right ? lx + 'px' : '', right: right ? '' : (W - lx) + 'px', top: y + 'px',
      transform: `translate(${((right ? 1 : -1) * 16 * (1 - q)).toFixed(3)}px,-50%)`, opacity: (clamp((f - t0 - 3) / 6) * op).toFixed(4) });
  });
}

// ───────────── bars3d：3D 数据柱 ─────────────
// 旧实现保留给 appearance: "pastel-overlay"（真实素材上的浅色同屏包装），原样不动。
// 参数：x,y,w,h；bars [{ label, v }]（v 是数值，只比大小）；peak（峰值柱序号，默认取最大）；valueText（大数，如 "¥3.8万"，自动拆成数字加前后缀）；
//       title（数字上方的小字，可省）；grow（开始长的整片帧号，默认 f0+4）；stagger（相邻两根间隔帧数）；height（最高柱的刻层数）；dolly（推近幅度）；
//       color（可选，峰值柱偏色，新案不写）。柱子多于 7 根时轴标签只留两端和峰值。fov 不再使用；en 不显示。
//       appearance: "pastel-overlay" 走旧实现（浅色叠加版），参数同上。
const barGeoCache = new Map();
const pastelBarGeoCache = new Map();
function barGeo(hgt, pastel) {
  const k = Math.max(0.06, Math.round(hgt * 200) / 200);
  const cache = pastel ? pastelBarGeoCache : barGeoCache;
  if (!cache.has(k)) {
    const geo = new RoundedBoxGeometry(0.66, k, 0.66, 3, Math.min(0.08, k / 2.2));
    geo.translate(0, k / 2, 0);
    if (pastel) {
      const positions = geo.getAttribute('position');
      const shades = new Float32Array(positions.count * 3);
      for (let i = 0; i < positions.count; i++) {
        const t = clamp(positions.getY(i) / k);
        shades.set([0.78 + 0.22 * t, 0.88 + 0.12 * t, 0.96 + 0.04 * t], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    }
    cache.set(k, geo);
  }
  return cache.get(k);
}
function buildBarsLegacy(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  const N = e.bars.length, step = 0.92, span = (N - 1) * step, Hmax = e.height || 3.8, vmax = Math.max(...e.bars.map(b => b.v));
  const pastel = isPastelOverlay(e);
  const pairedReadouts = pastel && N === 2 && e.bars.every(b => typeof b.label === 'string' && b.label.includes('\n'))
    && e.title == null && e.en == null && e.valueText == null;
  if (pairedReadouts) n.classList.add('fx-bar-readout-pair');
  const peak = e.peak ?? e.bars.reduce((m, b, i, a) => b.v > a[m].v ? i : m, 0);
  const col = new THREE.Color(e.color || (pastel ? '#98cbba' : RED));
  const cam = new THREE.PerspectiveCamera(e.fov || 32, e.w / e.h, 0.1, 100);
  const trayMaterial = pastel ? PASTEL_TRAY : { color: 0x16181c, roughness: 0.35, metalness: 0.4, clearcoat: 1 };
  const plate = new THREE.Mesh(new RoundedBoxGeometry(span + 1.6, 0.22, 2.0, 3, 0.08), new THREE.MeshPhysicalMaterial(trayMaterial));
  plate.position.y = -0.11; scene.add(plate);
  const pe = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(span + 1.6, 0.22, 2.0)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 })); pe.position.y = -0.11; scene.add(pe);
  const bars = e.bars.map((b, i) => {
    const hot = i === peak, k = i / Math.max(1, N - 1);
    const properties = hot
      ? { color: col, roughness: 0.28, metalness: 0.25, clearcoat: 1, emissive: col, emissiveIntensity: pastel ? 0.06 : 0.28 }
      : {
          color: new THREE.Color(pastel ? 0x9eafce : 0x2a2e35).lerp(new THREE.Color(pastel ? 0xb6d8e2 : 0x5a616c), k * 0.8),
          roughness: pastel ? 0.47 : 0.3, metalness: pastel ? 0.15 : 0.55, clearcoat: pastel ? 0.45 : 1
        };
    if (pastel) properties.vertexColors = true;
    const m = new THREE.MeshPhysicalMaterial(properties);
    const mesh = new THREE.Mesh(barGeo(0.06, pastel), m); mesh.position.set(-span / 2 + i * step, 0, 0); scene.add(mesh);
    const lab = h('div', 'x3lab', esc(b.label)); if (hot) lab.style.color = TEXT.unit; n.append(lab);
    return { b, mesh, lab, H: Math.max(0.06, b.v / vmax * Hmax), hot };
  });
  const val = h('div', 'x3val', `${e.title ? `<div class="t">${esc(e.title)}</div>` : ''}${e.en ? `<div class="en">${esc(e.en)}</div>` : ''}<div class="panel" style="background:linear-gradient(180deg,${e.color || RED},#2a0d10);border:2px solid ${e.color || RED}"><div class="v">${esc(e.valueText ?? e.bars[peak].v)}</div></div>`);
  n.append(val);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-6, 10, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.4); rim.position.set(7, 4, -6); scene.add(rim);
  const glow = new THREE.PointLight(col, 6, 5, 1.5); scene.add(glow);
  return { n, st: { noCenter: true, r, scene, cam, bars, val, peak, span, Hmax, pastel, pairedReadouts } };
}
function updateBarsLegacy(e, st, f, l) {
  const { r, scene, cam, bars, val, peak, span, Hmax, pastel, pairedReadouts } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const g0 = e.grow ?? (e.f0 + 8), gs = e.stagger ?? 3, gd = 12;
  bars.forEach((B, i) => { const q = (f - (g0 + i * gs)) / gd; B.cur = B.H * (q <= 0 ? 0.02 : back(q)); B.mesh.geometry = barGeo(B.cur, pastel); });
  const d = e.dolly ?? 1.2, k = 1 - 0.09 * d * ease(l / 120);
  const S = Math.max(span, Hmax * 2.4);   // 柱子少时按高度定镜头距离，避免峰值出画
  cam.position.set(-S * 0.78 * k, (Hmax * 0.8 + 3.4) * k, S * 1.5 * k); cam.lookAt(span * 0.04, Hmax * 0.4, 0); cam.updateMatrixWorld();
  const pk = bars[peak]; scene.children.find(o => o.isPointLight).position.set(pk.mesh.position.x, pk.cur + 0.6, 1.2);
  r.render(scene, cam);
  bars.forEach(B => { const s = toScreen(new THREE.Vector3(B.mesh.position.x, -0.22, 1.0), cam, W, H); Object.assign(B.lab.style, { left: s[0] + 'px', top: (s[1] + 8) + 'px', opacity: String(clamp((B.cur / B.H) * 2)) }); });
  const tv = g0 + peak * gs + gd, s = toScreen(new THREE.Vector3(pk.mesh.position.x, pk.cur + 0.15, 0), cam, W, H);
  val.style.display = !pairedReadouts && f >= tv ? '' : 'none';
  Object.assign(val.style, { left: s[0] + 'px', top: s[1] + 'px', transform: `translate(-50%,-100%) translateY(-18px) scale(${0.35 + 0.65 * back(clamp((f - tv) / 9))})`, opacity: String(clamp((f - tv) / 4)) });
}
// 2.1.0：bars3d 新外观照样张“批次1/bars3d”——石墨底座（卡槽 + 前沿刻度）+ 渐变玻璃背板（读高度的刻线）+ 一格一格叠起来的刻层柱；
// 柱色沿左→右走浅雾蓝→薄荷绿，峰值柱最亮（自发光 + 细亮边 + 同色柔光），其余暗一档；大数落在背板上，一根细线连到峰值柱顶。
// appearance: "pastel-overlay" 仍走上面的旧实现（buildBarsLegacy），不受影响。
function buildBars(e) {
  if (isPastelOverlay(e)) { const o = buildBarsLegacy(e); o.st.legacy = true; return o; }
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, asp = W / H, N = e.bars.length, vmax = Math.max(1e-9, ...e.bars.map(b => b.v));
  const peak = e.peak ?? e.bars.reduce((m, b, i, a) => b.v > a[m].v ? i : m, 0);
  const NS = clamp(Math.round(38 * (e.height || 3.8) / 3.8), 12, 48), SL = 0.094, SLH = 0.078;   // 最高柱的刻层数；一格高度
  const PITCH = clamp((clamp(asp * 5.0, 6.1, 9.5) - 0.5) / N, 0.3, 1.7), BW = Math.min(PITCH * 0.72, 1.0), BD = clamp(BW * 1.2, 0.56, 0.8);   // 柱子少时加宽，不让物体缩在中间
  const PW = N * PITCH + 0.5, PD = 1.5, ZB = -0.62, BH = NS * SL + 0.68;
  const X = i => (i - (N - 1) / 2) * PITCH;
  const tint = e.color ? new THREE.Color(e.color) : null;   // 旧参数 color：可选，只把峰值柱往它偏一些
  const g = new THREE.Group(); scene.add(g);
  // 底座
  const base = new THREE.Mesh(rbox(PW, 0.16, PD, 0.05, 2), matte(0x0e1216)); base.position.y = -0.08; base.castShadow = base.receiveShadow = true; g.add(base);
  const edges = (w, hh, d, x, y, z, col, op) => { const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, hh, d)), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op })); m.position.set(x, y, z); g.add(m); return m; };
  edges(PW + 0.01, 0.165, PD + 0.01, 0, -0.08, 0, 0xeef0ea, 0.28);
  const deco = [], C1 = new THREE.Color(0xdfeee9), C2 = new THREE.Color(0x4a7f92);
  for (let i = 0; i < N; i++) deco.push({ g: rbox(BW + 0.09, 0.03, BD + 0.09, 0.012), x: X(i), y: 0.008, z: 0, c: rampCol(RAMP_MID, N > 1 ? i / (N - 1) : 0.5, 0.3) });
  for (let k = 0; k <= N * 4; k++) { const major = k % 4 === 2; deco.push({ g: rbox(0.014, 0.022, major ? 0.13 : 0.06, 0.003), x: -N * PITCH / 2 + k * PITCH / 4, y: 0.006, z: PD / 2 - 0.1 - (major ? 0.035 : 0), c: major ? C1 : C2 }); }
  // 背板左侧刻线：每格一短线，逢五中线，逢十长线
  for (let k = 1; k <= NS + 2; k++) { const w = k % 10 === 0 ? 0.26 : k % 5 === 0 ? 0.14 : 0.07; deco.push({ g: rbox(w, k % 10 === 0 ? 0.012 : 0.008, 0.02, 0.003), x: -PW / 2 + 0.2 + w / 2, y: k * SL, z: ZB - 0.058, c: C2 }); }
  const dm = new THREE.Mesh(mergeBoxes(deco), matte(0xffffff, { vertexColors: true })); dm.receiveShadow = true; g.add(dm);   // 材质都走透明队列，柔光片（renderOrder -1）才能垫在柱子后面
  // 背板：渐变玻璃
  { const geo = new RoundedBoxGeometry(PW, BH, 0.07, 2, 0.03), p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const q = rampCol(RAMP_MID, (p.getX(i) + PW / 2) / PW, 0.03 + 0.09 * (p.getY(i) + BH / 2) / BH); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const pm = new THREE.Mesh(geo, matte(0xffffff, { vertexColors: true, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.25, opacity: 0.8 })); pm.position.set(0, BH / 2 - 0.16, ZB - 0.1); pm.castShadow = pm.receiveShadow = true; g.add(pm); }
  edges(PW + 0.01, BH, 0.075, 0, BH / 2 - 0.16, ZB - 0.1, 0xa9d8de, 0.5);
  // 柱子：刻层用两个实例网格（普通 / 峰值），颜色写在实例色里
  const sg = rbox(BW, SLH, BD, 0.012), bars = [], cnt = [0, 0];
  e.bars.forEach((b, i) => { const on = i === peak, nn = Math.max(1, Math.round(b.v / vmax * NS)); bars.push({ on, n: nn, o: cnt[on ? 1 : 0], hh: nn * SL }); cnt[on ? 1 : 0] += nn; });
  const mk = (count, mat) => { const m = new THREE.InstancedMesh(sg, mat, Math.max(1, count)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
  const im = [mk(cnt[0], matte(0xffffff, { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 })), mk(cnt[1], matte(0xffffff, { roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: 0x86c2b4, emissiveIntensity: 0.3 }))];
  const capC = new THREE.Color(0xe6f7f1);
  bars.forEach((B, i) => { for (let k = 0; k < B.n; k++) {
    let c; if (B.on) { c = k === B.n - 1 ? capC.clone() : rampCol(RAMP_MID, 0.45 + 0.55 * k / B.n); if (tint && k < B.n - 1) c.lerp(tint, 0.3); }
    else c = rampCol(RAMP_MID, (N > 1 ? i / (N - 1) : 0.5) * 0.8 + k / 38 * 0.2, k % 10 === 9 ? 0.62 : 0.4);
    im[B.on ? 1 : 0].setColorAt(B.o + k, c); } });
  const pk = bars[peak];
  const fe = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BW + 0.012, 1, BD + 0.012)), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0.55 })); fe.position.x = X(peak); g.add(fe);
  const gcv = D.createElement('canvas'); gcv.width = gcv.height = 256; { const c = gcv.getContext('2d'), gr = c.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(120,214,214,1)'); gr.addColorStop(0.35, 'rgba(96,190,214,.4)'); gr.addColorStop(1, 'rgba(96,190,214,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256); }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gcv), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); glow.renderOrder = -1; glow.position.x = X(peak); scene.add(glow);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.165; ground.receiveShadow = true; scene.add(ground);
  softLights(scene, r, PW / 2 + 3.6, 0xfff4e2, 3.0, 1.1);
  // 相机：样张的正交斜侧视，按底座 + 背板的包围盒取景
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100); cam.position.set(5.6, 4.6, 9.6); cam.lookAt(0.05, 1.62, 0);
  const fit = []; for (const sx of [-1, 1]) { for (const sz of [-1, 1]) fit.push(new THREE.Vector3(sx * PW / 2, -0.16, sz * PD / 2)); fit.push(new THREE.Vector3(sx * PW / 2, BH - 0.16, ZB - 0.1)); }
  fitOrtho(cam, fit, W, H, [W * 0.035, H * 0.04, W * 0.965, H * 0.87]);
  // 轴标签：柱子多时只留两端 + 峰值
  const labs = e.bars.map((b, i) => { if (b.label == null || !(N <= 7 || i === 0 || i === N - 1 || i === peak)) return null; const d = h('div', 'x3bl tx-note', esc(b.label)); d.style.fontSize = clamp(H * 0.03, 20, 30) + 'px'; n.append(d); return { d, i }; }).filter(Boolean);
  // 大数：数字大、前后缀小号灰字；小字说明挂在数字上方
  const txt = String(e.valueText ?? e.bars[peak].v), m = txt.match(/^([^\d+\-.]*)([\d.,+\-]+)(.*)$/), pre = m ? m[1] : '', big = m ? m[2] : txt, suf = m ? m[3] : '';
  const numLeft = peak >= (N - 1) / 2;   // 数字放在峰值柱的另一侧；两侧都放不下时落到柱顶正上方
  cam.updateMatrixWorld();
  const pL = toScreen(new THREE.Vector3(-PW / 2, 0, ZB), cam, W, H)[0], pR = toScreen(new THREE.Vector3(PW / 2, 0, ZB), cam, W, H)[0], aX = toScreen(new THREE.Vector3(X(peak) + (numLeft ? -1 : 1) * BW / 2, 0, BD / 2), cam, W, H)[0];
  const em = [...big].reduce((s, ch) => s + (/[\d+\-]/.test(ch) ? 0.5 : /[.,]/.test(ch) ? 0.24 : 0.95), 0) + [...pre + suf].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 0.27 : 0.17), 0) + (pre ? 0.06 : 0) + (suf ? 0.06 : 0);
  const room = (numLeft ? aX - pL : pR - aX) - 70 - 110;   // 留出背板内边距和至少一小段引线
  const onTop = room / em < H * 0.09, fs = Math.round(onTop ? clamp(H * 0.12, 44, 130) : clamp(Math.min(H * 0.2, room / em), 44, 200)), estW = em * fs;
  const val = h('div', 'x3bn', `${e.title ? `<div class="t tx-note" style="font-size:${Math.max(18, Math.round(fs * 0.15))}px">${esc(e.title)}</div>` : ''}<div class="v tx-num" style="font-size:${fs}px">${pre ? `<span class="tx-unit">${esc(pre)}</span>` : ''}${esc(big)}${suf ? `<span class="tx-unit">${esc(suf)}</span>` : ''}</div>`);
  n.append(val);
  return { n, st: { noCenter: true, r, scene, cam, g, bars, im, pk, fe, glow, labs, val, L: ln2(svg), peak, N, X, SL, SLH, BW, BD, PW, PD, ZB, numLeft, estW, fs, onTop } };
}
const barM4 = new THREE.Matrix4(), barV = new THREE.Vector3(), barS = new THREE.Vector3(), barQ = new THREE.Quaternion();
function updateBars(e, st, f, l) {
  if (st.legacy) return updateBarsLegacy(e, st, f, l);
  const { r, scene, cam, bars, im, pk, fe, glow, labs, val, peak, N, X, SL, SLH, BW, BD, PW, PD, ZB, numLeft, estW, onTop } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const g0 = e.grow ?? (e.f0 + 8), gs = e.stagger ?? 3, gd = 12;
  bars.forEach((B, i) => {
    const q = (f - (g0 + i * gs)) / (gd + B.n * 0.2), vis = q <= 0 ? 0 : ease(q) * B.n; B.cur = Math.min(B.n, vis) * SL; B.gp = B.cur / B.hh;
    for (let k = 0; k < B.n; k++) { const s = clamp(vis - k), big = k % 10 === 9 || B.on, sx = (big ? 1 : (BW - 0.012) / BW) * (0.55 + 0.45 * s), sz = (big ? 1 : (BD - 0.012) / BD) * (0.55 + 0.45 * s);
      barM4.compose(barV.set(X(i), k * SL + SLH / 2 * s + 0.024, 0), barQ, barS.set(s > 0 ? sx : 0, s, s > 0 ? sz : 0)); im[B.on ? 1 : 0].setMatrixAt(B.o + k, barM4); }
  });
  im[0].instanceMatrix.needsUpdate = true; im[1].instanceMatrix.needsUpdate = true;
  const hh = Math.max(0.001, pk.cur); fe.scale.y = hh; fe.position.y = hh / 2 + 0.02; fe.visible = pk.cur > 0.02;
  glow.position.y = hh / 2; glow.scale.set(2.2 + BW, Math.max(1, pk.hh * 1.5), 1); glow.material.opacity = 0.42 * pk.gp;
  cam.zoom = 1 + 0.03 * (e.dolly ?? 1.2) * ease(l / 120); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.render(scene, cam);
  const P = (x, y, z) => toScreen(barV.set(x, y, z), cam, W, H);
  for (const B of labs) { const s = P(X(B.i), -0.16, PD / 2); Object.assign(B.d.style, { left: s[0].toFixed(2) + 'px', top: (s[1] + 14).toFixed(2) + 'px', opacity: (ease((l - 4) / 10) * (B.i === peak ? 1 : 0.62)).toFixed(4) }); }
  // 大数 + 细线：峰值柱长完后出现
  const tv = g0 + peak * gs + gd + pk.n * 0.2, dir = numLeft ? -1 : 1;
  const a = P(X(peak) + dir * BW / 2, pk.hh + 0.024 - SLH / 2, BD / 2), edge = P(dir * PW / 2, 0, ZB)[0];
  const ex = numLeft ? Math.min(a[0] - 84, edge + 50 + estW + 26) : Math.max(a[0] + 84, edge - 50 - estW - 26);
  const q = ease((f - tv - 3) / 10);
  if (onTop) { const t = P(X(peak), pk.hh + 0.024, 0); setLn2(st.L, [[t[0], t[1]], [t[0], t[1]]], 0, 1);
    Object.assign(val.style, { display: f >= tv ? '' : 'none', left: t[0].toFixed(2) + 'px', right: '', top: (t[1] - 26).toFixed(2) + 'px', transform: `translate(-50%,-100%) translateY(${(18 * (1 - q)).toFixed(3)}px)`, opacity: clamp((f - tv) / 7).toFixed(4) }); return; }
  setLn2(st.L, [[a[0], a[1]], [ex, a[1]]], (f - tv) / 8, 1);
  Object.assign(val.style, { display: f >= tv + 3 ? '' : 'none', left: numLeft ? '' : (ex + 26).toFixed(2) + 'px', right: numLeft ? (W - ex + 26).toFixed(2) + 'px' : '', top: a[1].toFixed(2) + 'px', transform: `translateY(-56%) translateY(${(18 * (1 - q)).toFixed(3)}px)`, opacity: clamp((f - tv - 3) / 7).toFixed(4) });
}

// ───────────── globe3d：点阵地球 + 连线 ─────────────
// 2.2.0：外观按审美规范 r5 重做——实心哑光球体（深雾蓝→深青绿，沿画面左→右连续过渡）+ 陆地是一颗颗有厚度的六棱小钉
// （颜色同方向走浅雾蓝→薄荷绿，离中心城市越近越亮）；中心城市 = 最亮的白薄荷点 + 同色柔光 + 扩散环；
// 连线从中心的亮白渐变到各城市在色阶上的颜色；暖白主光 + 冷轮廓光，球下有落地软阴影。标注 = 细线 + 一行中文（.tx-name），
// 中心城市是亮薄荷实线和大一号渐变字，其余城市是灰蓝虚线和小一号暗字。
// 参数：hub{text,lat,lon,dx,dy}、cities[{lat,lon,f,text?,dx?,dy?,color?}]、dist（相机距离，默认 11.8）、face、spin、
//       dot（陆地小钉大小，默认 3.4，沿用旧字段的量纲）、color（可选覆盖：把所有连线往它偏一些；cities[].color 只偏那一条连线）。en 不显示。
function ll(lat, lon, R) { const ph = rad(90 - lat), th = rad(lon + 180); return new THREE.Vector3(-R * Math.sin(ph) * Math.cos(th), R * Math.cos(ph), R * Math.sin(ph) * Math.sin(th)); }
let glowTexC = null;
const glowTex = () => { if (!glowTexC) { const cv = D.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), gr = c.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(214,246,236,1)'); gr.addColorStop(0.3, 'rgba(150,214,220,.42)'); gr.addColorStop(1, 'rgba(150,214,220,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256); glowTexC = cv; } return new THREE.CanvasTexture(glowTexC); };
function buildGlobe(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene, svg } = stage(n, e.w, e.h), R = 2.4, W = e.w, H = e.h;
  r.domElement.style.filter = 'drop-shadow(0 0 26px rgba(169,216,222,.26))';
  const dist = e.dist || 11.8, cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 100); cam.position.set(0, dist * 0.22, dist * 0.9755); cam.lookAt(0, -0.36, 0);
  const hub = e.hub, hv = ll(hub.lat, hub.lon, 1), span = Math.max(1, (e.f1 ?? e.f0 + 180) - e.f0);
  const rx = rad(hub.lat) * 0.55, ry0 = -Math.atan2(hv.x, hv.z) + (e.face ?? 0.42), spin = e.spin ?? 0.0028;
  const eMid = new THREE.Euler(rx, ry0 - spin * span / 2, 0, 'XYZ');   // 片段中点的朝向：陆地颜色按这一刻的画面左→右取色
  const tAt = (x, y) => clamp((x / R + 1) / 2 * 0.82 + (y / R + 1) / 2 * 0.18);
  // 球体：实心哑光，不随地球转（颜色渐变方向固定在画面上）
  const og = new THREE.SphereGeometry(R, 96, 64), op = og.attributes.position, oc = new Float32Array(op.count * 3);
  for (let i = 0; i < op.count; i++) { const q = rampCol(RAMP_MID, tAt(op.getX(i), op.getY(i)), 0.2); oc[i * 3] = q.r; oc[i * 3 + 1] = q.g; oc[i * 3 + 2] = q.b; }
  og.setAttribute('color', new THREE.BufferAttribute(oc, 3));
  const ocean = new THREE.Mesh(og, matte(0xffffff, { vertexColors: true, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, transparent: false })); scene.add(ocean);
  const g = new THREE.Group(); g.rotation.order = 'XYZ'; scene.add(g);
  // 陆地：六棱小钉（实例网格），立在球面上
  const k0 = (e.dot || 3.4) / 3.4, SH = 0.045, sg = new THREE.CylinderGeometry(0.021 * k0, 0.027 * k0, SH, 6); sg.translate(0, SH / 2 - 0.006, 0);
  const land = new THREE.InstancedMesh(sg, matte(0xffffff, { roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3, transparent: false }), landPts.length); land.frustumCulled = false;
  const UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), HOT = new THREE.Color(0xe6f7f1);
  landPts.forEach(([la, lo], i) => {
    const v = ll(la, lo, R), nv = v.clone().normalize(), w = v.clone().applyEuler(eMid), near = Math.exp(-Math.pow(Math.acos(clamp(nv.dot(hv), -1, 1)) / 0.5, 2));
    m4.compose(v, q4.setFromUnitVectors(UP, nv), ONE); land.setMatrixAt(i, m4);
    land.setColorAt(i, rampCol(RAMP_MID, tAt(w.x, w.y), 0.6 + 0.4 * near).lerp(HOT, 0.18 * near));
  });
  g.add(land);
  // 球体边缘一圈很淡的同色柔光（细亮边）
  const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.08, 96, 64), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 n; void main(){ n = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 n; void main(){ float i = pow(clamp(.7 - dot(n, vec3(0,0,1.)), 0., 1.), 4.); gl_FragColor = vec4(.60,.84,.86,1.)*i*.5; }' }));
  scene.add(atm);
  // 中心城市：最亮
  const hp = ll(hub.lat, hub.lon, R);
  const hubDot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf2fbf7).multiplyScalar(1.8) })); hubDot.position.copy(ll(hub.lat, hub.lon, R * 1.014)); g.add(hubDot);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, depthTest: false })); glow.position.copy(ll(hub.lat, hub.lon, R * 1.03)); glow.scale.set(0.8, 0.8, 1); g.add(glow);
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.114, 64), new THREE.MeshBasicMaterial({ color: 0xd4ead0, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(ll(hub.lat, hub.lon, R * 1.022)); m.lookAt(m.position.clone().multiplyScalar(2)); g.add(m); return m; });
  // 连线：从中心的亮白渐变到各城市在色阶上的颜色
  const nC = e.cities.length, tintAll = e.color ? new THREE.Color(e.color) : null, HUBC = new THREE.Color(0xf2fbf7).multiplyScalar(1.5), RS = 8;
  const cities = e.cities.map((c, i) => {
    const b = ll(c.lat, c.lon, R), mid = hp.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(R * (1 + 0.03 + hp.distanceTo(b) * 0.11));
    const end = rampCol(RAMP_MID, nC > 1 ? i / (nC - 1) : 0.5); if (c.color) end.lerp(new THREE.Color(c.color), 0.5); if (tintAll) end.lerp(tintAll, 0.35);
    const geo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(hp, mid, b), 96, 0.013, RS), uv = geo.attributes.uv, col = new Float32Array(uv.count * 3);
    for (let k = 0; k < uv.count; k++) { const q = HUBC.clone().lerp(end, Math.pow(clamp(uv.getX(k)), 0.5)); col[k * 3] = q.r; col[k * 3 + 1] = q.g; col[k * 3 + 2] = q.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const arc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true })); g.add(arc);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(c.text ? 0.06 : 0.048, 16, 12), new THREE.MeshBasicMaterial({ color: end.clone().multiplyScalar(1.3) })); dot.position.copy(ll(c.lat, c.lon, R * 1.012)); g.add(dot);
    let lab = null, L = null; if (c.text) { lab = tag(c.text); n.append(lab); L = ln2(svg); }
    return { c, arc, dot, lab, L, total: geo.index.count };
  });
  const hubLab = tag(hub.text); n.append(hubLab); const hubL = ln2(svg);
  // 落地软阴影
  const scv = D.createElement('canvas'); scv.width = scv.height = 256; { const c = scv.getContext('2d'), gr = c.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(120,186,196,.34)'); gr.addColorStop(0.6, 'rgba(120,186,196,.13)'); gr.addColorStop(1, 'rgba(120,186,196,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
    const g2 = c.createRadialGradient(136, 124, 0, 136, 124, 72); g2.addColorStop(0, 'rgba(0,0,0,.95)'); g2.addColorStop(0.6, 'rgba(0,0,0,.7)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g2; c.fillRect(0, 0, 256, 256); }   // 地面一小片同色微光 + 中间的落地软阴影（略偏向背光一侧）
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 4.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(scv), transparent: true, depthWrite: false, toneMapped: false })); ground.rotation.x = -Math.PI / 2; ground.position.set(0, -R - 0.2, 0); ground.renderOrder = -2; scene.add(ground);
  softLights(scene, r, 5.2, 0xfff4e2, 2.9, 1.5);
  const sc = clamp(Math.min(W / 1400, H / 900), 0.5, 1.5);
  return { n, st: { noCenter: true, r, scene, cam, g, ocean, atm, ground, rings, glow, cities, hubLab, hubL, rx, ry0, spin, sc, RS } };
}
function updateGlobe(e, st, f, l) {
  const { r, scene, cam, g, ocean, atm, ground, rings, glow, cities, hubLab, hubL, sc, RS } = st, W = e.w, H = e.h, hub = e.hub, R = 2.4;
  const intro = ease(l / 12); r.domElement.style.opacity = String(intro);
  g.rotation.set(st.rx, st.ry0 - st.spin * l, 0);
  const s0 = 0.9 + 0.1 * intro; g.scale.setScalar(s0); ocean.scale.setScalar(s0); atm.scale.setScalar(s0); ground.scale.set(s0, s0 * 0.56, 1);
  rings.forEach((m, i) => { const t = ((l + i * 22) % 44) / 44; m.scale.setScalar(1 + 2.4 * t); m.material.opacity = 0.6 * (1 - t); });
  for (const C of cities) { const q = ease((f - C.c.f) / 14); C.arc.geometry.setDrawRange(0, Math.floor(C.total * q / (RS * 6)) * RS * 6); C.arc.visible = q > 0;
    const pq = clamp((f - C.c.f - 12) / 7); C.dot.visible = pq > 0; C.dot.scale.setScalar(0.3 + 0.7 * ease(pq)); }
  g.updateMatrixWorld();
  const camDir = cam.position.clone().normalize();
  const frontOf = (lat, lon) => { const wv = g.localToWorld(ll(lat, lon, R * 1.012)); return [wv, clamp((wv.clone().normalize().dot(camDir) - 0.18) / 0.2)]; };
  glow.material.opacity = 0.6 * frontOf(hub.lat, hub.lon)[1];
  r.render(scene, cam);
  const place = (lab, L, lat, lon, t0, on, dx, dy) => {
    const [wv, fo] = frontOf(lat, lon), s = toScreen(wv, cam, W, H);
    if (!(f >= t0 && fo > 0)) { lab.style.display = 'none'; setLn2(L, [[s[0], s[1]], [s[0], s[1]]], 0, on, 0); return; }
    const lx = s[0] + dx, ly = s[1] + dy, right = dx >= 0, q = ease((f - t0 - 3) / 9);
    setLn2(L, [[s[0], s[1]], [lx + (right ? -30 : 30), ly], [lx, ly]], (f - t0) / 7, on, fo);
    const op = setTag(lab, on, 50 * sc, 64 * sc, on > 0);
    Object.assign(lab.style, { display: '', left: right ? (lx + 12).toFixed(2) + 'px' : '', right: right ? '' : (W - lx + 12).toFixed(2) + 'px', top: ly.toFixed(2) + 'px',
      transform: `translate(${((right ? 1 : -1) * 14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: (clamp((f - t0 - 3) / 6) * op * fo).toFixed(4) });
  };
  place(hubLab, hubL, hub.lat, hub.lon, e.f0 + 10, 1, hub.dx ?? 150, hub.dy ?? -120);
  for (const C of cities) if (C.lab) place(C.lab, C.L, C.c.lat, C.c.lon, C.c.f + 14, 0, C.c.dx ?? 120, C.c.dy ?? 60);
}

// ───────────── callout：引线标注 + 虚化聚焦（2D，叠在真实素材上） ─────────────
// 2.1.0：外观照样张“批次1/callout”和“素材结合样张/callout_真实素材”——没被讲的区域压暗并染一层深雾蓝→深青绿，
// 被讲的那一块保持清晰、细亮边 + 同色柔光 + 落影（像抬起来的亮片）；标注 = 细线 + 一行中文：
// 被讲的是亮薄荷实线和大一号白字，其余是灰蓝虚线和小一号半透明字。被讲的 = 落在聚焦框里的那条；没有聚焦框时 = 最新出现的那条。
// 参数：items [{ x, y（落点，画布坐标）, lx, ly（文字位置）, text, f（出现帧，整片）, elbow?:'v'（先竖后横）, dir?:'r'|'l'（文字在线的哪侧）, small? }]，一次最多 3 条；
//       spot?: { rect:[x,y,w,h]（画布坐标，保持清晰的区域）, f（开始压暗的帧）}。color / lineColor 不再起作用（统一亮薄荷细线）；en 不显示。
function buildCallout(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: '0px', top: '0px', width: CW + 'px', height: CH + 'px', zIndex: 21 });
  let spot = null;
  if (e.spot) { spot = { dim: h('div', 'x3cdim'), ring: h('div', 'x3cring') }; Object.assign(spot.dim.style, { width: CW + 'px', height: CH + 'px' }); n.append(spot.dim, spot.ring); }
  const svg = svgEl('svg', { class: 'ln', width: CW, height: CH }); svg.style.filter = 'drop-shadow(0 0 2px rgba(0,0,0,.75))'; n.append(svg);   // 细线压在亮素材上也看得见
  const items = e.items.map(it => { const c = tag(it.text); n.append(c); return { it, c, L: ln2(svg), t0: it.f ?? e.f0 }; });
  const sf = e.spot ? (e.spot.f ?? e.f0) : Infinity, rc = e.spot?.rect;
  const inside = it => rc && it.x >= rc[0] && it.x <= rc[0] + rc[2] && it.y >= rc[1] && it.y <= rc[1] + rc[3];
  // 某一帧“被讲的”是哪几条：只由帧号决定
  const onSet = f => { const vis = items.filter(I => f >= I.t0); if (!vis.length) return vis; if (f >= sf) { const ins = vis.filter(I => inside(I.it)); if (ins.length) return ins; } return [vis.reduce((m, I) => I.t0 >= m.t0 ? I : m)]; };
  const events = [...new Set([...items.map(I => I.t0), ...(e.spot ? [sf] : [])])].sort((a, b) => a - b);
  return { n, st: { noCenter: true, spot, items, onSet, events } };
}
function updateCallout(e, st, f) {
  if (st.spot) {
    const [x, y, w, hh] = e.spot.rect, q = ease((f - (e.spot.f ?? e.f0)) / 8), rr = Math.min(12, w / 2, hh / 2);
    const hole = `M${x + rr} ${y}h${w - 2 * rr}a${rr} ${rr} 0 0 1 ${rr} ${rr}v${hh - 2 * rr}a${rr} ${rr} 0 0 1 ${-rr} ${rr}h${-(w - 2 * rr)}a${rr} ${rr} 0 0 1 ${-rr} ${-rr}v${-(hh - 2 * rr)}a${rr} ${rr} 0 0 1 ${rr} ${-rr}z`;
    Object.assign(st.spot.dim.style, { clipPath: `path(evenodd,"M0 0H${CW}V${CH}H0Z ${hole}")`, opacity: q.toFixed(4), display: q > 0 ? '' : 'none' });
    Object.assign(st.spot.ring.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px', boxSizing: 'border-box', opacity: q.toFixed(4), display: q > 0 ? '' : 'none', transform: `scale(${(1.04 - 0.04 * q).toFixed(5)})` });
  }
  let te = -Infinity; for (const t of st.events) if (f >= t) te = t;
  const cur = st.onSet(f), prev = te > -Infinity ? st.onSet(te - 1) : [], k = te > -Infinity ? ease((f - te) / 8) : 1;
  for (const I of st.items) {
    const { it, t0 } = I, right = it.dir ? it.dir === 'r' : it.lx >= it.x, sm = it.small ? 0.8 : 1;
    const on = (prev.includes(I) ? 1 - k : 0) + (cur.includes(I) ? k : 0);
    const pts = it.elbow === 'v' ? [[it.x, it.y], [it.x, it.ly], [it.lx, it.ly]] : [[it.x, it.y], [it.lx + (right ? -40 : 40), it.ly], [it.lx, it.ly]];
    setLn2(I.L, pts, (f - t0) / 9, on, 1.25);
    const cq = clamp((f - t0 - 7) / 8), q = ease((f - t0 - 7) / 10), op = setTag(I.c, on, 50 * sm, 64 * sm, true);
    Object.assign(I.c.style, { display: cq > 0 ? '' : 'none', left: right ? (it.lx + 14) + 'px' : '', right: right ? '' : (CW - it.lx + 14) + 'px', top: it.ly + 'px',
      transform: `translate(${((right ? 1 : -1) * 14 * (1 - q)).toFixed(3)}px,-50%)`, opacity: (cq * Math.min(1, op + 0.12)).toFixed(4) });
  }
}

const B = { explode3d: buildExplode, bars3d: buildBars, globe3d: buildGlobe, callout: buildCallout };
const U = { explode3d: updateExplode, bars3d: updateBars, globe3d: updateGlobe, callout: updateCallout };
export function build(e) {
  const rendered = EXT[e.type] ? EXT[e.type].build(e) : B[e.type](e);
  if (isPastelOverlay(e)) {
    rendered.n.classList.add('fx-pastel-overlay', `fx-${e.type}`);
    rendered.n.style.setProperty('--fx-overlay-scale', String(clamp(Math.min(e.w / 520, e.h / 190), 0.52, 1.8)));
  }
  return rendered;
}
export function update(e, st, f, l) { (EXT[e.type] ? EXT[e.type].update : U[e.type])(e, st, f, l); }
