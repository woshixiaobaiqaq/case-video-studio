// stylize：风格化滤镜（静态截图版）。把一张截图转成 dither 抖动 / crt 老电视 / halftone 网点 / hanzi 汉字 ASCII 四种之一，
// 模式切换时一道近白薄荷的细扫描线从上往下扫过（扫描线以上是新模式）。
// 学自 threejs.cc「/fm — F/MEMORY」「Isometric LCD」「OP ART」，着色器依据 Maxime Heckel《The Art of Dithering and Retro Shading for the Web》
// （Bayer 抖动、调色板、CRT 子像素荫罩）整理；网点与汉字 ASCII 为自写单 pass 版本。
// 只做静态图模式：实拍逐帧版需要引擎在 settle() 后加钩子，本模块未实现。
// 2.1.0 外观按审美规范 r5：承载截图的卡片 = 细亮边 + 柔和落地阴影（不再是厚灰框）；扫描线 = 近白薄荷细线；左上角的模式名 = 统一文字样式的一行中文，没有底板和英文；
// 抖动的四色调色板默认走深雾蓝 → 雾蓝 → 青 → 浅薄荷，网点的纸和墨默认浅雾色 / 深雾蓝。滤镜本身就是这个效果的内容，没开滤镜的部分保持截图原色。
// 参数：img、mode（字符串，或 [[帧, 模式], …]；模式 = dither | crt | halftone | hanzi | none）、at、wipe（扫描帧数）、px（像素格大小）、cols（汉字列数）、
//       glyphs / font（汉字成像用的字和字体）、label（false = 不显示模式名）、radius。颜色都是可选覆盖：palette（4 色）、paper、ink、scan。
import { THREE, clamp, ease, h, stage } from '../three3d.js';

const raw = c => { const n = parseInt(String(c).slice(1), 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const MODES = { none: -1, dither: 0, crt: 1, halftone: 2, hanzi: 3 };
const NAMES = { dither: '像素抖动', crt: '老电视', halftone: '报纸网点', hanzi: '汉字成像' };
// 汉字 ASCII 候选字（墨量由少到多；实际顺序在 build 里按渲染后的墨量重新排序；笔画太密的字在 24px 格子里会糊成一团，不放）
const HANZI = '　丶一二十口日目田国圈';
const TEX = new Map();
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'stylize') {
    if (!TEX.has(e.img)) TEX.set(e.img, await L.loadAsync('assets/' + e.img + '.jpg'));
    await document.fonts.load(`64px ${e.font || 'Heavy'}`, e.glyphs || HANZI);
  }
}

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }`;
const FS = `
uniform sampler2D tSrc, tAtlas; uniform vec2 uRes; uniform vec4 uCov; uniform float uZoom, uPx, uCols, uGlyphs, uModeA, uModeB, uWipe, uOp;
uniform vec3 uPal[4]; uniform vec3 uPaper, uInk, uScan;
varying vec2 vUv;
vec3 src(vec2 uv){ uv = .5 + (uv - .5) / uZoom; return texture2D(tSrc, uCov.zw + clamp(uv, 0., 1.) * uCov.xy).rgb; }
float bayer4(vec2 p){ int x = int(mod(p.x, 4.)), y = int(mod(p.y, 4.)); int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return float(m[x + y * 4]) / 16. - .5; }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 styl(float mode, vec2 uv){
  vec2 px = uv * uRes;
  if (mode < -.5) return src(uv);
  if (mode < .5) {                                         // dither：Bayer 4×4 有序抖动 + 点阵 四色调色板
    vec2 cell = floor(px / uPx); vec3 c = src((cell + .5) * uPx / uRes);
    float l = clamp(pow(lum(c), .85) + bayer4(cell) * .35, 0., 1.);
    int i = int(floor(l * 3.999));
    return i == 0 ? uPal[0] : i == 1 ? uPal[1] : i == 2 ? uPal[2] : uPal[3];
  }
  if (mode < 1.5) {                                        // crt：像素化 + RGB 子像素荫罩 + 扫描线 + 轻微桶形弯曲
    vec2 q = uv * 2. - 1.; q += q * (q.yx * q.yx) * .045; vec2 u2 = q * .5 + .5;
    if (u2.x < 0. || u2.x > 1. || u2.y < 0. || u2.y > 1.) return vec3(0.);
    vec2 coord = u2 * uRes / uPx, off = vec2(0., mod(floor(coord.x), 2.) * .5);
    vec2 sub = coord * vec2(3., 1.); float ind = mod(floor(sub.x), 3.);
    vec3 mask = vec3(ind == 0. ? 1. : 0., ind == 1. ? 1. : 0., ind == 2. ? 1. : 0.) * 2.4;
    vec2 cu = fract(coord + off) * 2. - 1.; float shape = (1. - cu.x * cu.x * .55) * (1. - cu.y * cu.y * .8);
    vec3 c = src((floor(coord + off) + .5) * uPx / uRes);
    vec3 o = c * mix(vec3(1.), mask, .7) * shape * 1.12;              // 扫描线由每格上下压暗（shape）给出，避免细正弦条纹出摩尔纹
    float vig = smoothstep(1.25, .55, length(q * vec2(.9, 1.)));
    return o * .9 * vig;
  }
  if (mode < 2.5) {                                        // halftone：45° 单色网点（纸色 + 墨色）
    mat2 R = mat2(.7071, -.7071, .7071, .7071); vec2 p = R * px / uPx;
    vec2 cc = floor(p) + .5; vec3 c = src((transpose(R) * cc * uPx) / uRes);
    float rr = sqrt(1. - lum(c)) * .66, d = length(p - cc);
    return mix(uPaper, uInk, 1. - smoothstep(rr - .07, rr + .07, d));
  }
  // hanzi：每格取样一次，按亮度从墨量少到多选字；亮部带原图色
  vec2 grid = vec2(uCols, floor(uCols * uRes.y / uRes.x)), cell = floor(uv * grid);
  vec3 c = src((cell + .5) / grid); float g = floor(clamp(lum(c), 0., .999) * uGlyphs);
  vec2 f = fract(uv * grid); float ink = texture2D(tAtlas, vec2((g + f.x) / uGlyphs, f.y)).r;
  return mix(vec3(.035), mix(vec3(.58), min(c * 1.25, 1.), .55), ink);
}
void main(){
  float s = 1. - vUv.y, w = uWipe * 1.06 - .03;            // 扫描线位置（从上往下）
  vec3 o;
  if (uWipe <= 0.) o = styl(uModeA, vUv);
  else if (uWipe >= 1.) o = styl(uModeB, vUv);
  else o = s < w ? styl(uModeB, vUv) : styl(uModeA, vUv);
  float line = (uWipe > 0. && uWipe < 1.) ? exp(-pow((s - w) * uRes.y / 5., 2.)) : 0.;
  float glow = (uWipe > 0. && uWipe < 1.) ? exp(-pow((s - w) * uRes.y / 60., 2.)) * step(s, w) : 0.;
  o = mix(o, uScan, clamp(line + glow * .18, 0., 1.));
  gl_FragColor = vec4(o, uOp);
}`;

// 汉字图集：一行 N 格，每格 64px，白字黑底；按实际墨量从少到多排序
function hanziAtlas(chars, font) {
  const C = 64, list = [...chars];
  const ink = list.map(ch => { const c = document.createElement('canvas'); c.width = c.height = C; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.font = `${C * 0.82}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, C / 2, C / 2 + C * 0.04);
    const d = x.getImageData(0, 0, C, C).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s; });
  const order = list.map((ch, i) => i).sort((a, b) => ink[a] - ink[b]).map(i => list[i]);
  const cv = document.createElement('canvas'); cv.width = C * order.length; cv.height = C; const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, C); x.fillStyle = '#fff'; x.font = `${C * 0.82}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  order.forEach((ch, i) => x.fillText(ch, C * (i + 0.5), C / 2 + C * 0.04));
  const t = new THREE.CanvasTexture(cv); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return { t, n: order.length };
}
function cover(tex, W, H) { const ia = tex.image.width / tex.image.height, ba = W / H; return ia > ba ? [ba / ia, 1, (1 - ba / ia) / 2, 0] : [1, ia / ba, 0, (1 - ia / ba) / 2]; }

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const W = e.w, H = e.h, tex = TEX.get(e.img);
  Object.assign(r.domElement.style, { borderRadius: (e.radius ?? 18) + 'px', boxShadow: '0 0 0 1px rgba(242,251,247,.32), 0 26px 60px rgba(0,0,0,.5), 0 0 46px rgba(169,216,222,.18)' });
  const at = hanziAtlas(e.glyphs || HANZI, e.font || 'Heavy');
  const pal = (e.palette || ['#0c1a29', '#4f7fb4', '#7fbcc4', '#d4ead0']).map(raw);
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: tex }, tAtlas: { value: at.t }, uRes: { value: new THREE.Vector2(W, H) }, uCov: { value: new THREE.Vector4(...cover(tex, W, H)) },
      uZoom: { value: 1 }, uPx: { value: e.px || 6 }, uCols: { value: e.cols || 40 }, uGlyphs: { value: at.n }, uModeA: { value: -1 }, uModeB: { value: -1 }, uWipe: { value: 0 }, uOp: { value: 0 },
      uPal: { value: pal }, uPaper: { value: raw(e.paper || '#dcebe6') }, uInk: { value: raw(e.ink || '#1c3a5c') }, uScan: { value: raw(e.scan || '#f2fbf7') } } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); quad.frustumCulled = false; scene.add(quad);
  // 模式时间表：mode 写字符串时 = [[f0 + at, mode]]（先显示原图再扫成该模式）；也可以写 [[帧, 模式], …]
  const sched = Array.isArray(e.mode) ? e.mode.map(([f, m]) => [f, m]) : [[e.f0 + (e.at ?? 20), e.mode || 'dither']];
  // 模式名压在截图上，背后垫一团没有硬边的柔和压暗（不是底板）
  const lab = h('div', '', ''), labT = h('div', 'tx-name', ''); labT.style.fontSize = '50px'; labT.style.position = 'relative';
  const sh = h('div', '', ''); Object.assign(sh.style, { position: 'absolute', left: '-150px', top: '-70px', right: '-150px', bottom: '-70px', background: 'radial-gradient(closest-side, rgba(4,9,13,.62) 0%, rgba(4,9,13,.4) 45%, rgba(4,9,13,0) 100%)' }); Object.assign(lab.style, { position: 'absolute', left: '40px', top: '28px', display: 'none' }); lab.append(sh, labT); n.append(lab);
  return { n, st: { noCenter: true, r, scene, cam: new THREE.OrthographicCamera(), mat, sched, lab, labT } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, mat, sched, lab } = st, U = mat.uniforms, dur = e.wipe ?? 16;
  let prev = 'none', cur = 'none', t0 = -1e9;
  for (const [sf, m] of sched) if (f >= sf) { prev = cur; cur = m; t0 = sf; }
  const p = clamp((f - t0) / dur);
  U.uModeA.value = MODES[prev] ?? -1; U.uModeB.value = MODES[cur] ?? -1; U.uWipe.value = t0 > -1e9 ? ease(p) : 0;
  if (p >= 1) U.uModeA.value = U.uModeB.value;
  U.uZoom.value = 1.08 - 0.08 * ease(l / Math.max(1, e.f1 - e.f0));     // 截图缓慢拉远，避免画面死板
  U.uOp.value = ease(l / 8);
  r.render(scene, cam);
  // 左上角模式名：扫描到一半时换成新模式名
  const show = e.label !== false && cur !== 'none' && p >= 0.5 ? cur : (e.label !== false && prev !== 'none' ? prev : '');
  if (show && NAMES[show]) {
    if (st.labT.textContent !== NAMES[show]) st.labT.textContent = NAMES[show];     // 文字只由当前帧决定
    const q = show === cur ? ease((f - t0 - dur * 0.5) / 10) : 1;
    lab.style.display = '';
    Object.assign(lab.style, { transform: `translateY(${(10 * (1 - q)).toFixed(2)}px)`, opacity: String(q) });
  } else lab.style.display = 'none';
}
