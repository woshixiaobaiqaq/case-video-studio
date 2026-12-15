// sourceDigest：多来源汇成结论（讲“AI 把各平台的帖子 / 网页 / 评论都翻了一遍，最后汇总成一句结论”）。
// 动作参考 动效模板库 模板（搜帖子 → 多个来源压成摘要，motion-b78b15b0；查网页 → 结构化回答，motion-4bd122ac）的节奏和构图；代码、配色、文案全部自写。
// 画面：中央一颗磨砂玻璃球（自写折射：先把身后场景渲到图上，球面按法线偏移 + 圆盘模糊去采样；菲涅尔亮边左上亮、右下渐隐；背后同色柔光）。
//   1) 第一帧起，十张石墨实体来源小卡从画面四周飞进来，围着球错落排开、略朝球心转（卡面：平台类型小图标 + 苹方一行平台泛称 + 宋体渐变一句原话），互不叠压；
//   2) 卡片一张接一张被吸进球里，越吸越快：字先熄，卡沿螺旋线加速冲向球心，高度先被压扁成一条亮片、再缩没；每吞一张球亮一下，
//      球里多一片压扁的薄片绕着慢转（被吞掉的来源）；空出来的位置有新卡从画外补进来，再被吸走（共 n 张，默认 14）；
//   3) 吞完以后，球里的薄片收拢成一摞，球把一张磨砂玻璃结论卡“吐”出来：卡从球心先横向拉开、再纵向展开，迎向镜头成为唯一主角；
//      卡上逐行升起：宋体渐变大字一句结论 → 1–3 行要点（前面一粒光点）→ 卡底一小摞来源卡缩略 + 一行苹方小字（如“汇总 14 个来源”）。
//      球退后隐进背光里，只剩一团同色柔光。
// 和 glyphGather（零散的字聚成结论）、demandPile（求助帖堆成山、光幕清场）区分：这里素材是带平台和原话的来源卡片，动作是“吸进去 → 吐出来”。
// 逐帧状态只由帧号决定（解析式，不累加、不读时钟），种子随机，可正反 seek。
// 参数：x,y,w,h；sources（来源数组，每项 "平台泛称｜一句原话" 或 [平台, 原话]；原话 ≤ 9 字最好，循环填满全部卡）；result（结论卡大字，一句）；
//   可选：points（结论卡要点，1–3 行，每行 ≤ 14 字）、note（卡底一行小字，写字幕里没有的新信息，如“汇总 14 个来源 · 2,316 条讨论”）、
//         n（来源卡总数，10–14，默认 14；前 10 张先排开，其余从画外补位）、absorb（开始吸的整片帧号，默认 f0+44）、
//         out（结论卡开始吐出的整片帧号，默认最后一张吸完后 4 帧，约 f0+146）、seed（默认 7）、fill（结论卡宽占元素框宽的比例，默认 0.6，带 img 时 0.74）、
//         img（结论卡右侧嵌一张产品截图；input.json images 的键）。
// 平台图标按平台名里的字自动选：视频 / 直播 / 播客 → 播放三角；新闻 / 博客 / 长文 / 文章 / 报道 → 文字行；评价 / 测评 / 商店 / 评分 → 小柱图；其余 → 头像。
// 时长建议 220–240 帧（排开 ~44 帧，吸 ~100 帧，吐出 + 停留 ≥ 80 帧）。
// 搭素材：垫底（素材压暗虚化，元素居中，常用 x 160 y 30 w 1600 h 900；框窄于 1500 时卡片整体往里收）为主；也可整屏单独出现在章节转折处。
import { THREE, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const PX = 200;                                   // 来源卡贴图：每场景单位像素
const CW = 4.6, CHh = 1.24, CD = 0.1, CR = 0.18;  // 来源卡宽、高、厚、圆角
const SR = 1.9;                                   // 玻璃球半径
const RW = 6.6, RPX = 300;                        // 结论卡宽（不含截图）、贴图密度
const VFOV = 28, HALF = 5.6;                      // 元素框高对应 ±5.6 场景单位（z=0 处）
const FLY = 16, SUCK = 16;                        // 飞入、吸入用时（帧）

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rrect(w, hh, r, P = new THREE.Shape()) {
  const x = w / 2, y = hh / 2;
  P.moveTo(-x + r, -y); P.lineTo(x - r, -y); P.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  P.lineTo(x, y - r); P.absarc(x - r, y - r, r, 0, Math.PI / 2);
  P.lineTo(-x + r, y); P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(-x, -y + r); P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 实体板：圆角矩形挤出 + 倒角，顶点色沿对角线从雾蓝暗色过渡到青绿暗色
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.06, r * 0.6), g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w + 0.5 - P.getY(i) / hh * 0.2)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 亮边：细环，叠加混合；顶点色 = 亮度，左上最亮、向右下渐隐（不是一圈匀色白框）
function rimGeo(w, hh, r, t) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 20), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = P.getX(i) / w + 0.5, v = P.getY(i) / hh + 0.5, k = Math.pow(clamp(0.62 * (1 - u) + 0.62 * v - 0.1), 1.6) * 0.9 + 0.06;
    const c = a.clone().lerp(b, u).multiplyScalar(k); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const phys = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.46, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.32, envMapIntensity: 0.5, transparent: true, ...o });
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
const add = (o = {}) => basic({ blending: THREE.AdditiveBlending, ...o });
let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.6)'); g.addColorStop(0.42, 'rgba(150,181,216,.17)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};

function fitFont(c, str, fs, maxW, family, weight, min = 0.86) { let s = fs; for (; s > fs * min; s -= 1) { c.font = `${weight} ${s}px ${family}`; if (c.measureText(str).width <= maxW) break; } c.font = `${weight} ${s}px ${family}`; return s; }
const gradFill = (c, x0, x1) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; };
const glyphKind = s => /视频|直播|播客|短片|频道/.test(s) ? 'play' : /新闻|博客|长文|文章|报道|周刊|媒体/.test(s) ? 'lines' : /评价|测评|商店|评分|榜/.test(s) ? 'bars' : 'avatar';

// 来源卡面：平台小图标（暗色圆角方块里一个浅色图形）+ 苹方一行平台泛称 + 宋体渐变一句原话
function sourceTex(r, plat, quote, hue) {
  const W = Math.round(CW * PX), H = Math.round(CHh * PX), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const is = 0.7 * PX, ix = 0.24 * PX, iy = (H - is) / 2;
  let g = c.createLinearGradient(ix, iy, ix + is, iy + is); g.addColorStop(0, 'rgba(44,84,130,.95)'); g.addColorStop(1, 'rgba(36,92,86,.95)');
  c.fillStyle = g; c.beginPath(); c.roundRect(ix, iy, is, is, 0.16 * PX); c.fill();
  g = c.createLinearGradient(ix, iy, ix + is, iy + is); g.addColorStop(0, 'rgba(169,205,239,.55)'); g.addColorStop(1, 'rgba(183,225,209,.08)');
  c.strokeStyle = g; c.lineWidth = 2; c.stroke();
  const ca = new THREE.Color(0xa9cdef).lerp(new THREE.Color(0xb7e1d1), hue), col = `rgba(${ca.r * 255 | 0},${ca.g * 255 | 0},${ca.b * 255 | 0},.92)`;
  c.fillStyle = col; c.strokeStyle = col; const cx = ix + is / 2, cy = iy + is / 2, u = is / 10, k = glyphKind(plat);
  if (k === 'play') { c.beginPath(); c.moveTo(cx - u * 1.6, cy - u * 2.3); c.lineTo(cx + u * 2.5, cy); c.lineTo(cx - u * 1.6, cy + u * 2.3); c.closePath(); c.fill(); }
  else if (k === 'lines') { [[-2.2, 4.6], [-0.4, 4.6], [1.4, 3.0]].forEach(([dy, w]) => { c.beginPath(); c.roundRect(cx - 2.6 * u, cy + dy * u - 0.45 * u, w * u, 0.9 * u, 0.45 * u); c.fill(); }); }
  else if (k === 'bars') { [[-2.4, 2.2], [-0.5, 3.6], [1.4, 4.8]].forEach(([dx, hh]) => { c.beginPath(); c.roundRect(cx + dx * u, cy + 2.4 * u - hh * u, 1.2 * u, hh * u, 0.3 * u); c.fill(); }); }
  else { c.beginPath(); c.arc(cx, cy - 0.9 * u, 1.5 * u, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(cx, cy + 3.1 * u, 2.8 * u, 2.0 * u, 0, Math.PI, 0); c.fill(); }
  const tx = ix + is + 0.24 * PX, maxW = W - tx - 0.24 * PX;
  c.textBaseline = 'alphabetic';
  c.font = `${TEXT.sansWeight} ${0.33 * PX}px ${TEXT.sans}`; c.letterSpacing = `${0.33 * PX * 0.1}px`; c.fillStyle = TEXT.dim;
  c.fillText(plat, tx, H * 0.40);
  c.letterSpacing = '0px';
  const fs = fitFont(c, quote, 0.42 * PX, maxW, TEXT.serif, 400, 0.8);
  c.fillStyle = gradFill(c, tx, tx + Math.min(maxW, c.measureText(quote).width)); c.fillText(quote, tx, H * 0.40 + 0.5 * PX, maxW);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); return t;
}

// 一行字 → 贴图平面（结论卡用；dot = 行首一粒薄荷光点）
function textPlane(r, str, { size, serif = true, color, maxW = 99, dot = false }) {
  const fs = size * RPX, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const fam = serif ? TEXT.serif : TEXT.sans, wt = serif ? 400 : TEXT.sansWeight, ls = serif ? 0 : fs * 0.08;
  c.font = `${wt} ${fs}px ${fam}`; c.letterSpacing = `${ls}px`;
  const dw = dot ? fs * 0.95 : 0, padX = fs * 0.2, tw = c.measureText(str).width;
  const Wp = Math.min(maxW * RPX, Math.ceil(dw + tw + padX * 2)), Hp = Math.ceil(fs * 1.45);
  cv.width = Wp; cv.height = Hp; c.font = `${wt} ${fs}px ${fam}`; c.letterSpacing = `${ls}px`; c.textBaseline = 'alphabetic';
  const base = Hp * 0.74;
  if (dot) { const g = c.createRadialGradient(padX + fs * 0.28, base - fs * 0.34, 0, padX + fs * 0.28, base - fs * 0.34, fs * 0.2); g.addColorStop(0, '#f2fbf7'); g.addColorStop(0.5, '#b7e1d1'); g.addColorStop(1, 'rgba(183,225,209,0)'); c.fillStyle = g; c.fillRect(padX, base - fs * 0.6, fs * 0.6, fs * 0.6); }
  c.fillStyle = serif && !color ? gradFill(c, padX + dw, Wp - padX) : (color || TEXT.note);
  c.fillText(str, padX + dw, base, Wp - padX * 2 - dw);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const w = Wp / RPX, hh = Hp / RPX;
  return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, hh), basic({ map: t, opacity: 0 })), w, h: hh, pad: padX / RPX };
}

// 磨砂玻璃（球和结论卡共用）：第一遍把身后的场景渲到图上，按法线偏移、圆盘模糊去采样；菲涅尔亮边带方向（左上亮、右下暗），颜色沿 x 雾蓝 → 薄荷
const GVS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec2 uSize; uniform vec3 lightV; uniform float uOff, uLift, uOp, uBlur, uFres, uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec4 tap(vec2 uv){ vec4 acc = vec4(0.0);
  for (int i = 0; i < 20; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 20.0); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * uBlur * vec2(res.y / res.x, 1.0)); }
  return acc / 20.0; }
void main(){
  vec3 n = normalize(vN), v = normalize(vV); vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - n.xy * uOff);
  float ndv = max(dot(n, v), 0.0), fres = pow(1.0 - ndv, 2.4);
  float dirK = 0.3 + 0.7 * clamp(dot(normalize(n.xy + vec2(1e-4)), normalize(vec2(-0.55, 0.83))) * 0.5 + 0.5, 0.0, 1.0);
  float spec = pow(max(dot(n, normalize(lightV + v)), 0.0), 80.0);
  float gx = clamp(vP.x / uSize.x + 0.5, 0.0, 1.0), gy = clamp(vP.y / uSize.y + 0.5, 0.0, 1.0);
  vec3 tint = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), gx);
  vec3 deep = mix(vec3(0.075, 0.16, 0.25), vec3(0.07, 0.2, 0.18), gx);
  vec3 col = acc.rgb * tint * 0.5 + deep * (0.3 + 0.22 * gy) + tint * 0.025 * gy * (0.5 + uLift) + fres * dirK * uFres * tint * (0.5 + 0.5 * uLift) + spec * vec3(0.9, 1.0, 1.0) + tint * 0.07 * pow(gy, 5.0) * uLift;
  gl_FragColor = vec4(col, uOp * clamp(uA + fres * dirK + spec, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const glassMat = (size, off, blur, fres = 1, a = 0.8) => new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true, depthWrite: false,
  uniforms: { tScene: { value: null }, res: { value: new THREE.Vector2(1, 1) }, uSize: { value: size }, lightV: { value: new THREE.Vector3(0, 0, 1) }, uOff: { value: off }, uLift: { value: 0 }, uOp: { value: 0 }, uBlur: { value: blur }, uFres: { value: fres }, uA: { value: a } } });

let IMG = {};
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'sourceDigest' && e.img && !IMG[e.img]) { const t = await L.loadAsync('assets/' + e.img + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; IMG[e.img] = t; }
}

const DEF_SRC = ['论坛帖｜上线三个月月入两万刀', '短视频评论｜九块九一个月我也付了', '问答社区｜成本主要是显卡费', '应用商店评价｜出图快就是贵一点', '博客长文｜七成用户来自搜索',
  '新闻报道｜同类产品超过两百个', '社群聊天｜情侣头像卖得最好', '播客｜创始人一个人做的', '测评视频｜比同类便宜一半', '论坛帖｜退款率不到百分之三',
  '问答社区｜别做通用的做细分', '短视频评论｜宠物头像也想要', '博客长文｜投放两周就回本', '社群聊天｜已经有人在抄了'];

export function build(e) {
  const W = e.w, H = e.h, asp = W / H;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 40% 48% at 50% 48%, rgba(150,200,215,.12), rgba(134,194,180,.04) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  const R = rng(e.seed ?? 7);
  const src = (Array.isArray(e.sources) && e.sources.length ? e.sources : DEF_SRC).map(s => Array.isArray(s) ? [String(s[0] ?? ''), String(s[1] ?? '')] : (String(s).includes('｜') || String(s).includes('|')) ? String(s).split(/[｜|]/).map(x => x.trim()) : ['', String(s)]);
  const N = Math.round(clamp(e.n ?? 14, 10, 14)), N1 = 10, NR = N - N1;

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.0); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.9); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 十个落位：左右各三张，上下各两张，围着中间的球，互不叠压 ----------
  const hw = HALF * asp, sx = Math.min(1, (hw - CW / 2 - 0.75) / 6.55);   // 卡片不出元素框（元素框窄时整体往里收）
  const SLOTS = [[-6.2 * sx, 2.55], [-6.55 * sx, 0], [-6.2 * sx, -2.55], [6.2 * sx, 2.55], [6.55 * sx, 0], [6.2 * sx, -2.55],
    [-2.8 * sx, 4.5], [2.8 * sx, 4.5], [-2.8 * sx, -4.4], [2.8 * sx, -4.4]].map(([x, y]) => {
    const p = new THREE.Vector3(x + (R() - 0.5) * (Math.abs(x) > 4 ? 0.4 : 0.2), y + 0.12 + (R() - 0.5) * (Math.abs(y) > 4 ? 0.06 : 0.2), (R() - 0.5) * 1.0);
    return { p, yaw: -Math.sign(x) * (0.2 + R() * 0.08) * (Math.abs(x) > 4 ? 1 : 0.5), pitch: Math.abs(y) > 4 ? Math.sign(y) * 0.16 : (R() - 0.5) * 0.08, roll: (R() - 0.5) * 0.07 };
  });
  // 吸入顺序：先四个（空位由补进来的卡顶上），再其余六个，最后吸补位卡
  const ord = [...Array(N1).keys()]; for (let i = ord.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
  const f0 = e.f0 ?? 0, A = (e.absorb ?? f0 + 44) - f0;
  const sAt = []; { let t = A, g = 9; for (let q = 0; q < N; q++) { sAt.push(t); t += g; g = Math.max(3, g - 0.45); } }
  const cards = [];
  const cardGeo = slabGeo(CW, CHh, CD, CR, 0x1a2f47, 0x183c38), rimG = rimGeo(CW - 0.01, CHh - 0.01, CR - 0.005, 0.016);
  for (let i = 0; i < N; i++) {
    const first = i < N1, slot = first ? i : ord[i - N1];
    const q = first ? ord.indexOf(i) : i;   // 吸入次序：先 ord[0..NR-1]（空位要补卡），再 ord[NR..9]，最后补位卡
    const [plat, quote] = src[i % src.length];
    const g = new THREE.Group(); scene.add(g);
    const bm = phys({ opacity: 0, emissive: 0x5f9fb4, emissiveIntensity: 0 }); const body = new THREE.Mesh(cardGeo, bm); g.add(body);
    const rm = add({ vertexColors: true, opacity: 0 }); const rimM = new THREE.Mesh(rimG, rm); rimM.position.z = CD / 2 + 0.003; g.add(rimM);
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.35, CHh * 2.4), add({ map: glowTex(), opacity: 0 })); streak.position.z = -0.02; g.add(streak);   // 被吸时的柔光拖影
    const face = new THREE.Mesh(new THREE.PlaneGeometry(CW, CHh), basic({ map: sourceTex(r, plat, quote, (i % 7) / 6), opacity: 0 })); face.position.z = CD / 2 + 0.006; face.renderOrder = 3; g.add(face);
    // 从画外飞进来的方向：沿“球心 → 落位”向外
    const S = SLOTS[slot], out = S.p.clone().setZ(0).normalize();
    const from = S.p.clone().addScaledVector(out, 9 + R() * 3); from.z = S.p.z + 2 + R() * 2;
    cards.push({ g, bm, rm, face, streak, slot: S, q, from, arrive: first ? 2 + i * 2.2 : 0, spin: (R() < 0.5 ? -1 : 1), first });
  }
  // 补位卡：顶上第 j 个被吸走的卡的位置，在它被吸走后几帧从画外飞进来
  for (let j = 0; j < NR; j++) cards[N1 + j].arrive = sAt[j] + 7;
  cards.forEach(C => { C.s = sAt[C.q]; });

  // ---------- 玻璃球 + 背光 + 球里被压扁的薄片 ----------
  const core = new THREE.Group(); scene.add(core);
  const sphM = glassMat(new THREE.Vector2(SR * 2, SR * 2), 0.11, 0.016, 1.6, 0.6);
  const sph = new THREE.Mesh(new THREE.SphereGeometry(SR, 96, 64), sphM); sph.renderOrder = 10; sphM.depthTest = false; core.add(sph);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(SR * 5.2, SR * 5.2), add({ map: glowTex(), opacity: 0 })); glow.position.z = -SR * 0.6; core.add(glow);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(SR * 1.25, SR * 1.25), add({ map: glowTex(), opacity: 0 })); inner.position.z = 0; core.add(inner);
  const slices = cards.map((C, i) => {
    const t = (i % 7) / 6, m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0x7fa8dc).lerp(new THREE.Color(0x86c2b4), t), roughness: 0.4, metalness: 0.2, clearcoat: 1, emissive: new THREE.Color(0x5f8fc6).lerp(new THREE.Color(0x6fb5a0), t), emissiveIntensity: 0.35, transparent: true, depthWrite: false, opacity: 0 });
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.17, 0.02), m);   // 压扁的小卡片 s.renderOrder = 2; core.add(s);
    return { s, m, rad: 0.45 + R() * 0.65, tilt: (R() - 0.5) * 1.2, ph: R() * Math.PI * 2, sp: (0.018 + R() * 0.014) * (R() < 0.5 ? -1 : 1), y0: (R() - 0.5) * 0.5, stackY: 0 };
  });
  slices.forEach((S, i) => { S.stackY = (i - (N - 1) / 2) * 0.05; });

  // ---------- 结论卡（磨砂玻璃 + 文字行 + 来源缩略 + 可选截图） ----------
  const result = String(e.result ?? '细分头像赛道，还有空位');
  const points = (Array.isArray(e.points) ? e.points : ['情侣、宠物头像需求最旺', '九块九包月最好卖']).map(String).slice(0, 3);
  const note = e.note != null ? String(e.note) : '';
  const img = e.img ? IMG[e.img] : null;
  const PAD = 0.5;
  const tl = textPlane(r, result, { size: 0.56, maxW: RW - PAD * 2 + 0.3 });
  const pl = points.map(s => textPlane(r, s, { size: 0.27, serif: false, color: 'rgba(218,226,230,.92)', maxW: RW - PAD * 2 + 0.3, dot: true }));
  const nl = note ? textPlane(r, note, { size: 0.235, serif: false, color: 'rgba(196,206,214,.82)', maxW: RW - PAD * 2 - 1.0 }) : null;
  let CH = PAD; const rows = [];
  rows.push(CH + tl.h / 2 - 0.06); CH += tl.h - 0.02;
  pl.forEach(L => { rows.push(CH + L.h / 2); CH += L.h * 0.98; });
  let chipY = 0; if (nl) { CH += 0.28; chipY = CH + 0.25; CH += 0.5; }
  CH += PAD;
  let imgW = 0, imgH = 0; if (img) { imgH = CH - PAD * 1.4; imgW = Math.min(3.2, imgH * img.image.width / img.image.height); }
  const CWt = RW + (img ? imgW + 0.1 : 0), CT = 0.2, CRR = 0.24;
  const card = new THREE.Group(); scene.add(card);
  const cardGlow = new THREE.Mesh(new THREE.PlaneGeometry(CWt * 1.5, CH * 1.6), add({ map: glowTex(), opacity: 0 })); cardGlow.position.z = -0.5; card.add(cardGlow);
  const cgM = glassMat(new THREE.Vector2(CWt, CH), 0.06, 0.012, 1);
  const glass = new THREE.Mesh(slabGeo(CWt, CH, CT, CRR, 0xffffff, 0xffffff), cgM); glass.renderOrder = 20; card.add(glass);
  const cRim = new THREE.Mesh(rimGeo(CWt - 0.01, CH - 0.01, CRR - 0.005, 0.016), add({ vertexColors: true, opacity: 0 })); cRim.position.z = CT / 2 + 0.004; cRim.renderOrder = 21; card.add(cRim);
  const lines = [tl, ...pl];
  lines.forEach((L, i) => { L.mesh.position.set(-CWt / 2 + PAD - L.pad + L.w / 2, CH / 2 - rows[i], CT / 2 + 0.01); L.mesh.renderOrder = 22; L.y0 = L.mesh.position.y; card.add(L.mesh); });
  // 卡底：一小摞来源卡缩略（错开叠放，只露边）+ 一行小字
  const chips = [];
  if (nl) {
    const cw = 0.5, chh = 0.34, gx = 0.13, k = 5, x0 = -CWt / 2 + PAD + cw / 2;
    for (let i = 0; i < k; i++) {
      const t = i / (k - 1), c0 = new THREE.Color(0x2c5482).lerp(new THREE.Color(0x2b6a60), t), c1 = c0.clone().multiplyScalar(0.6);
      const m = phys({ opacity: 0, roughness: 0.5, metalness: 0.15, envMapIntensity: 0.6 }); const g = new THREE.Mesh(slabGeo(cw, chh, 0.04, 0.06, c0.getHex(), c1.getHex()), m);
      g.position.set(x0 + i * gx, CH / 2 - chipY, CT / 2 + 0.03 + i * 0.012); g.renderOrder = 22 + i; card.add(g); g.rotation.z = (k - 1 - i) * 0.07;
      const rr = new THREE.Mesh(rimGeo(cw, chh, 0.06, 0.008), add({ vertexColors: true, opacity: 0 })); rr.position.set(g.position.x, g.position.y, g.position.z + 0.022); rr.renderOrder = 22 + i; rr.rotation.z = g.rotation.z; card.add(rr);
      chips.push({ g, m, rr });
    }
    nl.mesh.position.set(x0 + (k - 1) * gx + cw / 2 + 0.22 - nl.pad + nl.w / 2, CH / 2 - chipY, CT / 2 + 0.01); nl.mesh.renderOrder = 23; nl.y0 = nl.mesh.position.y; card.add(nl.mesh);
  }
  let imgMesh = null;
  if (img) {
    const cv = document.createElement('canvas'); cv.width = Math.round(imgW * RPX); cv.height = Math.round(imgH * RPX); const c = cv.getContext('2d');
    c.beginPath(); c.roundRect(0, 0, cv.width, cv.height, 0.14 * RPX); c.clip(); c.drawImage(img.image, 0, 0, cv.width, cv.height);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    imgMesh = new THREE.Mesh(new THREE.PlaneGeometry(imgW, imgH), basic({ map: t, opacity: 0 })); imgMesh.position.set(CWt / 2 - PAD * 0.7 - imgW / 2, 0, CT / 2 + 0.012); imgMesh.renderOrder = 22; card.add(imgMesh);
  }

  // ---------- 镜头 ----------
  const cam = new THREE.PerspectiveCamera(VFOV, asp, 0.1, 200), tn = Math.tan(VFOV / 2 * Math.PI / 180);
  const dist = HALF / tn;
  cam.position.set(0, 0.3, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const fill = clamp(e.fill ?? (img ? 0.74 : 0.6), 0.35, 0.85), yawC = -0.1;
  const dc = Math.max(CWt * Math.cos(yawC) / (2 * tn * asp * fill), CH / (2 * tn * 0.72));
  const camDir = new THREE.Vector3(0, -0.3, -dist).normalize();
  const endP = cam.position.clone().addScaledVector(camDir, dc); endP.y -= 0.02 * dc * tn * 2;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, dist, cards, core, sph, sphM, glow, inner, slices, card, cardGlow, glass, cgM, cRim, lines, chips, nl, imgMesh, key, rt, endP, sAt,
    v: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), e3: new THREE.Euler(), bs: new THREE.Vector2() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, cards, core, sph, sphM, glow, inner, slices, card, cardGlow, glass, cgM, cRim, lines, chips, nl, imgMesh, key, rt, endP, sAt, v, q1, e3, bs } = st;
  const f0 = e.f0 ?? 0, O = e.out != null ? e.out - f0 : sAt[sAt.length - 1] + SUCK + 4;
  r.domElement.style.opacity = String(ease(l / 6));

  // ---------- 吐出阶段的进度 ----------
  const gather = ease((l - (O - 12)) / 12);           // 薄片收拢成一摞
  const emit = clamp((l - O) / 30), eq = 0.5 - 0.5 * Math.cos(Math.PI * emit);
  const dk = ease((l - O - 4) / 22);                  // 球退后、暗一档

  // ---------- 球：第一帧就在；每吞一张亮一下 ----------
  let pulse = 0, eaten = 0;
  for (const s of sAt) { const t = l - (s + SUCK); if (t >= 0) eaten++; pulse += Math.exp(-Math.pow(t / 4.5, 2)); }
  pulse = Math.min(1.4, pulse);
  const ca = ease(l / 14);
  core.position.set(0.15 * Math.sin(l / 47) * (1 - dk), 0.12 + 0.08 * Math.sin(l / 39) + 0.9 * dk, -3.2 * dk);
  core.scale.setScalar((0.82 + 0.18 * back(clamp(l / 16))) * (1 + 0.035 * pulse - 0.06 * gather * (1 - dk) + 0.12 * Math.exp(-Math.pow((l - O) / 5, 2))));
  sph.rotation.y = l * 0.004;
  sphM.uniforms.uOp.value = ca * (1 - dk);   // 结论卡出来后球隐进背光里，不在卡后面留一块圆斑
  sphM.uniforms.uLift.value = 0.55 + 0.35 * Math.min(1, pulse) + 0.25 * gather - 0.5 * dk;
  const fillK = Math.min(1, eaten / cards.length);
  glow.material.opacity = ca * (0.5 + 0.25 * fillK + 0.35 * Math.min(1, pulse) + 0.4 * gather) * (1 - 0.35 * dk);
  inner.material.opacity = ca * (0.18 + 0.25 * fillK + 0.45 * Math.min(1, pulse) + 0.5 * gather) * (1 - 0.8 * dk);

  // ---------- 来源卡：飞入 → 排开悬浮 → 被吸进球心 ----------
  core.updateMatrixWorld(true);
  const cpos = core.position;
  cards.forEach((C, i) => {
    const S = C.slot, fa = clamp((l - C.arrive) / FLY), fq = ease(fa);
    const sp = clamp((l - C.s) / SUCK);
    C.g.visible = fa > 0 && sp < 1;
    if (!C.g.visible) return;
    const bob = 0.06 * Math.sin((l + i * 13) / 31);
    // 被吸前 8 帧先朝球心微微探一下
    const pre = ease((l - (C.s - 8)) / 8);
    const base = C.from.clone().lerp(S.p, fq); base.y += bob;
    const rel = base.clone().sub(cpos); rel.multiplyScalar(1 - 0.06 * pre);
    if (sp > 0) {
      const k = Math.pow(sp, 2.1);                      // 越来越快
      const r0 = Math.hypot(rel.x, rel.y), th0 = Math.atan2(rel.y, rel.x), th = th0 + C.spin * 1.1 * k, rr = r0 * (1 - k);
      rel.set(rr * Math.cos(th), rr * Math.sin(th), rel.z * (1 - k));
      // 卡转向运动方向（切线），被压成一条亮片
      // 卡转向球心方向（沿运动方向拉成一道亮片），高度先被压扁、长度随后缩没
      let d = th - S.roll; d = ((d + Math.PI / 2) % Math.PI + Math.PI) % Math.PI - Math.PI / 2;   // 卡片转 180° 等价，取最近的方向
      C.g.rotation.set(S.pitch * (1 - sp), S.yaw * (1 - sp), S.roll + d * ease(sp * 2.4), 'XYZ');
      const sxk = Math.max(0.02, (1 - 0.72 * ease(sp * 1.8)) * (1 - Math.pow(sp, 3))), syk = Math.max(0.03, 1 - 0.95 * ease(sp * 2.4));
      C.g.scale.set(sxk, syk, Math.max(0.05, sxk));
    } else {
      C.g.rotation.set(S.pitch, S.yaw + (1 - fq) * 0.5 * Math.sign(S.p.x || 1), S.roll + (1 - fq) * 0.2 * C.spin + 0.05 * pre * C.spin, 'XYZ');
      C.g.scale.setScalar(0.9 + 0.1 * fq);
    }
    C.g.position.copy(cpos).add(rel);
    // 亮度：吸的时候越接近球心越亮（亮片）；字先熄
    const heat = sp > 0 ? Math.sin(Math.PI * Math.min(1, sp * 1.15)) : 0;
    C.bm.opacity = ease(fa * 1.6) * (1 - 0.3 * Math.max(0, sp - 0.7) / 0.3);
    C.bm.emissiveIntensity = 0.9 * heat + 0.12 * pre;
    C.rm.opacity = ease(fa * 1.4) * (0.55 + 0.45 * pre + 1.6 * heat);
    C.streak.material.opacity = 0.75 * heat; C.streak.scale.set(1, sp > 0 ? clamp(0.32 / C.g.scale.y, 1, 7) : 1, 1);
    C.face.material.opacity = ease((fa - 0.15) / 0.55) * 0.94 * (1 - clamp((l - C.s + 2) / 6));
  });

  // ---------- 球里的薄片：被吞的来源压扁后绕着慢转；吐出前收拢成一摞 ----------
  slices.forEach((S, i) => {
    const t = l - (cards[i].s + SUCK), a = ease(t / 8);
    S.s.visible = t > 0 && emit < 0.35;
    if (!S.s.visible) return;
    const ang = S.ph + S.sp * l;
    const px = S.rad * Math.cos(ang), pz = S.rad * Math.sin(ang), py = S.y0 + Math.sin(S.tilt) * px * 0.5;
    S.s.position.set(px * (1 - gather), py * (1 - gather) + S.stackY * gather, pz * (1 - gather));
    S.s.rotation.set(S.tilt * 0.4 * (1 - gather), 0.6 * Math.sin(ang) * (1 - gather), 0.25 * Math.sin(ang * 0.7 + S.ph) * (1 - gather));
    S.s.scale.setScalar(0.4 + 0.6 * back(clamp(t / 10)));
    S.m.opacity = a * (1 - clamp(emit / 0.35)) * 0.92; S.m.emissiveIntensity = 0.3 + 0.5 * gather;
  });

  // ---------- 结论卡：从球心横向拉开、纵向展开，迎向镜头 ----------
  card.visible = emit > 0;
  const startP = cpos.clone(); startP.z += SR * 0.3;
  e3.set(-0.03 + 0.01 * Math.sin(l / 40), -0.1 + 0.015 * Math.sin(l / 55), 0, 'YXZ'); q1.setFromEuler(e3);
  const endPos = endP.clone(); endPos.y += 0.04 * Math.sin(l / 36);
  card.position.copy(startP).lerp(endPos, eq);
  card.quaternion.copy(q1);
  const ux = ease(emit * 1.8), uy = ease((emit - 0.18) / 0.5);
  const sc = 0.35 + 0.65 * eq;
  card.scale.set(sc * Math.max(0.04, ux), sc * Math.max(0.025, uy), sc);
  cgM.uniforms.uOp.value = ease(emit * 3);
  cgM.uniforms.uLift.value = eq;
  cRim.material.opacity = (0.5 + 0.6 * eq) * ease(emit * 3);
  cardGlow.material.opacity = 0.8 * ease((l - O - 10) / 20);
  const t0 = O + 22;
  lines.forEach((L, i) => { const q = ease((l - t0 - i * 7) / 12); L.mesh.material.opacity = q; L.mesh.position.y = L.y0 - 0.12 * (1 - q); });
  const tc = t0 + lines.length * 7 + 2;
  chips.forEach((Cc, i) => { const q = clamp((l - tc - i * 2.5) / 9); Cc.g.visible = Cc.rr.visible = q > 0; Cc.m.opacity = ease(q); Cc.rr.material.opacity = 0.7 * ease(q); Cc.g.scale.setScalar(Math.max(0.01, back(q))); });
  if (nl) { const q = ease((l - tc - 8) / 12); nl.mesh.material.opacity = q * 0.95; nl.mesh.position.y = nl.y0 - 0.08 * (1 - q); }
  if (imgMesh) imgMesh.material.opacity = ease((l - t0 - 4) / 14);

  // ---------- 渲染：第一遍不带玻璃，渲到图上；第二遍正式画面 ----------
  r.getDrawingBufferSize(bs);
  if (rt.width !== bs.x || rt.height !== bs.y) rt.setSize(bs.x, bs.y);
  v.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse);
  for (const M of [sphM, cgM]) { M.uniforms.res.value.copy(bs); M.uniforms.tScene.value = rt.texture; M.uniforms.lightV.value.copy(v); }
  const hide = [sph, glass, cRim, cardGlow, ...lines.map(L => L.mesh), ...chips.flatMap(c => [c.g, c.rr]), ...(nl ? [nl.mesh] : []), ...(imgMesh ? [imgMesh] : [])], vis = hide.map(o => o.visible);
  hide.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  hide.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
