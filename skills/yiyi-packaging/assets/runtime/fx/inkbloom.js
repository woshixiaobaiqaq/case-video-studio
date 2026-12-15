// inkbloom：墨晕扩散 / 墨揭示（几滴墨洇开，用墨渍当遮罩把图 B 从图 A 或黑点阵底里洇出来，边缘一道湿亮线）。
// 学自 threejs.cc「Suminagashi 墨流し」（吸光度减色：纸色 × exp(-A)、纸纤维噪声）和「Fluid Reveal Mask」
// （three-fluid-fx，MIT：mask = smoothstep、edge = mask(1-mask)*4、UV 扰动 + rim 亮线）。
// 不跑流体：每滴墨是“半径随时间增长的圆 + 域扭曲 fbm”的解析式，纯函数，单 pass，半分辨率渲染后用 CSS 拉伸。
// 模式：reveal（有 imgB 时默认；有 imgA 则 A→B，没有则点阵底→B）、dark（暗场发光墨）、paper（米色宣纸卡）。
// 2.1.0 外观按审美规范 r5：湿亮线 = 近白薄荷（不再偏黄），墨的前沿 = 深雾蓝；有底图时卡片四周一条细亮边 + 柔和落地阴影；
// 暗场墨色走雾蓝 → 薄荷色阶，纸底模式默认浅雾色纸。两张素材本身不染色（gradeA:'gray' 仍可用，但默认不开）。
// 参数：mode、imgA / imgB、drops [{ f, x, y, r, color?, dur? }]（最多 6 滴）或 n（自动撒几滴）、seed、res（渲染分辨率比例）、rim（湿亮线强度）、
//       cover [开始, 结束]（收尾漫开，false 关闭）、dur、radius（圆角）、gradeA（'gray' = 图 A 去色）、labelA / labelB { text }（左上角一行中文，统一文字样式）。
//       颜色都是可选覆盖：rimColor、ink、paper、drops[].color。停用：labelA.en / labelB.en、labelA.color / labelB.color。
import { THREE, clamp, ease, h, stage } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hex3 = c => { const v = parseInt(String(c).replace('#', ''), 16); return new THREE.Vector3((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
const MAXD = 6;
const TEX = {};

// 图片在 init 里加载完，保证第一帧就有图
export async function init(plan) {
  const keys = new Set(plan.elements.filter(e => e.type === 'inkbloom').flatMap(e => [e.imgA, e.imgB]).filter(Boolean));
  const L = new THREE.TextureLoader();
  for (const k of keys) { const t = await L.loadAsync('assets/' + k + '.jpg'); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; TEX[k] = t; }
}

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA, uB; uniform float uHasA, uHasB, uAspA, uAspB, uAsp, uT, uCover, uRim, uGray, uMode, uSoft;
uniform vec2 uDC[${MAXD}]; uniform float uDR[${MAXD}]; uniform vec3 uDK[${MAXD}];
uniform vec3 uRimCol, uInk, uPaper;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
// 图片按 cover 方式铺满元素区域
vec2 cover(vec2 uv, float ai){ return ai > uAsp ? vec2((uv.x-0.5)*uAsp/ai+0.5, uv.y) : vec2(uv.x, (uv.y-0.5)*ai/uAsp+0.5); }
void main(){
  vec2 p = vec2(vUv.x*uAsp, vUv.y);
  // 慢速域扭曲：墨边不规则地洇开
  vec2 w = vec2(fbm(p*2.6 + uT*0.04), fbm(p*2.6 + 9.1 - uT*0.03)) - 0.5;
  float fine = fbm(p*18.0), crk = fbm(p*7.0 + 3.3) - 0.5;   // 细毛边 + 中频皱边
  float amt = 0.0; vec3 Aab = vec3(0.0), E = vec3(0.0);
  for (int i = 0; i < ${MAXD}; i++) {
    float r = uDR[i];
    if (r <= 0.0) continue;
    float d = length(p + w*0.9*r - uDC[i]) + crk*0.14*r;
    float body = smoothstep(r, r*0.82, d) * 0.75;                              // 墨心
    float rim  = exp(-pow((d - r*0.96)/(0.012 + 0.03*r), 2.0)) * 0.55;          // 墨边更深
    float fin  = smoothstep(r*1.12, r, d + 0.06*fine*(0.5 + r)) * 0.25;         // 毛边
    float a = body + rim + fin;
    amt += a;
    Aab += a * -log(max(uDK[i], vec3(0.012))) * 1.1;                           // 墨色 → 吸光度（减色混合）
    E += a * uDK[i];
  }
  // 收尾“漫开”：整片按噪声阈值不规则地被墨淹没，保证转场走完
  float cov = fbm(p*1.7 + 4.0) + 0.25*w.x;
  amt += 6.0 * smoothstep(0.0, 0.16, uCover*1.5 - 0.25 - cov);
  // 边缘渐隐（暗场 / 无底图时不让墨在元素边界被硬切）
  vec2 q = min(vUv, 1.0 - vUv);
  float fade = uSoft > 0.5 ? smoothstep(0.0, 0.08, min(q.x*uAsp, q.y)) : 1.0;
  vec4 o;
  if (uMode < 0.5) {
    // 墨揭示：mask 来自墨量；边界带扰动 UV + 湿亮线；A 图上墨的前沿压一道暗墨边
    float m = smoothstep(0.26, 0.5, amt);
    float edge = m*(1.0-m)*4.0;
    vec3 B = texture2D(uB, clamp(cover(vUv + w*0.05*edge, uAspB), 0.0, 1.0)).rgb;
    vec3 A = vec3(0.0);
    if (uHasA > 0.5) {
      A = texture2D(uA, clamp(cover(vUv - w*0.015*edge, uAspA), 0.0, 1.0)).rgb;
      A = mix(A, vec3(dot(A, vec3(0.299, 0.587, 0.114)))*0.72, uGray);
    }
    float alpha = mix(uHasA, 1.0, m);
    vec3 pre = mix(A*uHasA, B, m);
    // 墨的前沿：还没揭开、但墨已经渗到的一圈（毛边区），A 图被压暗成墨色
    float front = smoothstep(0.015, 0.2, amt) * (1.0 - m);
    pre = mix(pre, uInk*uHasA, front*0.72*uHasA);
    if (uHasA < 0.5) { pre += uRimCol*front*0.18; alpha = max(alpha, front*0.18); }
    pre += uRimCol * edge * uRim;
    alpha *= fade;
    o = vec4(pre*fade, alpha);
  } else if (uMode < 1.5) {
    // 暗场：发光墨叠在点阵底上
    vec3 c = (1.0 - exp(-E*1.4)) * fade;
    o = vec4(c, max(c.r, max(c.g, c.b)));
  } else {
    // 纸底：纸色 × exp(-吸光度) + 纸纤维 + 暗角
    float fiber = noise(vUv*vec2(uAsp, 1.0)*420.0)*0.028 + noise(vUv*180.0)*0.022 + noise(vUv*60.0)*0.018;
    vec3 c = uPaper*exp(-Aab) + fiber - 0.03;
    vec2 v2 = vUv*(1.0 - vUv.yx);
    c *= 0.92 + 0.08*pow(v2.x*v2.y*15.0, 0.18);
    o = vec4(c, 1.0);
  }
  gl_FragColor = o;
}`;

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r } = stage(n, e.w, e.h);
  const res = clamp(e.res ?? 0.5, 0.25, 1);
  r.setSize(Math.round(e.w * res), Math.round(e.h * res), false); r.toneMapping = THREE.NoToneMapping;
  const mode = e.mode || (e.imgB ? 'reveal' : 'dark'), M = { reveal: 0, dark: 1, paper: 2 }[mode] ?? 0;
  if (M !== 1) r.domElement.style.borderRadius = (e.radius ?? 22) + 'px';
  if (M === 2 || (M === 0 && e.imgA)) r.domElement.style.boxShadow = '0 0 0 1px rgba(242,251,247,.32), 0 26px 60px rgba(0,0,0,.5), 0 0 46px rgba(169,216,222,.18)';   // 不透明卡片：细亮边 + 落地阴影
  const asp = e.w / e.h, R = rng(e.seed ?? 3);
  const pal = M === 2 ? ['#1c3a5c', '#1b4a44', '#3f6f9c', '#3f8f86'] : ['#d4ead0', '#86c2b4', '#7fa8dc', '#7fbcc4'];
  const drops = (Array.isArray(e.drops) ? e.drops : Array.from({ length: e.n ?? 3 }, (_, i) => ({
    f: e.f0 + 6 + i * 18, x: 0.3 + 0.4 * R(), y: 0.28 + 0.44 * R(), r: 0.22 + 0.12 * R(), color: pal[i % pal.length] }))).slice(0, MAXD);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const tA = TEX[e.imgA] || blank, tB = TEX[e.imgB] || blank;
  const ia = t => t.image && t.image.width ? t.image.width / t.image.height : 1;
  const U = {
    uA: { value: tA }, uB: { value: tB }, uHasA: { value: TEX[e.imgA] ? 1 : 0 }, uHasB: { value: TEX[e.imgB] ? 1 : 0 },
    uAspA: { value: ia(tA) }, uAspB: { value: ia(tB) }, uAsp: { value: asp }, uT: { value: 0 }, uCover: { value: 0 },
    uRim: { value: e.rim ?? 0.35 }, uGray: { value: e.gradeA === 'gray' ? 1 : 0 }, uMode: { value: M },
    uSoft: { value: M === 1 ? 1 : 0 },
    uDC: { value: drops.map(d => new THREE.Vector2(d.x * asp, 1 - d.y)).concat(Array.from({ length: MAXD - drops.length }, () => new THREE.Vector2())) },
    uDR: { value: new Array(MAXD).fill(0) },
    uDK: { value: drops.map(d => hex3(d.color || (M === 2 ? '#1c3a5c' : pal[0]))).concat(Array.from({ length: MAXD - drops.length }, () => new THREE.Vector3())) },
    uRimCol: { value: hex3(e.rimColor || '#f2fbf7') }, uInk: { value: hex3(e.ink || '#0b1a2a') }, uPaper: { value: hex3(e.paper || '#e2efec') },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: U, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const last = Math.max(...drops.map(d => d.f));
  const cover = e.cover === false ? null : (e.cover || (M === 0 ? [last + 30, last + 66] : null));
  // 标签：labelA（揭示前）/ labelB（揭示后），放在卡片左上角
  // 字压在素材上，背后垫一团没有硬边的柔和压暗（不是底板），保证看得清
  const mk = (L, dim) => { if (!L || !L.text) return null; const c = h('div', '', ''), t = h('div', dim ? 'tx-name dim' : 'tx-name', ''); t.textContent = L.text; t.style.fontSize = dim ? '46px' : '54px'; t.style.position = 'relative';
    const sh = h('div', '', ''); Object.assign(sh.style, { position: 'absolute', left: '-150px', top: '-70px', right: '-150px', bottom: '-70px', background: 'radial-gradient(closest-side, rgba(4,9,13,.62) 0%, rgba(4,9,13,.4) 45%, rgba(4,9,13,0) 100%)' }); Object.assign(c.style, { position: 'absolute', left: '40px', top: '28px' }); c.append(sh, t); n.append(c); return c; };
  const cA = mk(e.labelA, true), cB = mk(e.labelB, false);
  return { n, st: { noCenter: true, r, scene, cam: new THREE.Camera(), U, drops, cover, cA, cB, M } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, U, drops, cover, cA, cB } = st;
  r.domElement.style.opacity = String(ease(l / 6));
  U.uT.value = l / 30;
  // 每滴半径：r(t) = R·(1 - e^{-k·τ})，先快后慢，像墨在纸上洇
  drops.forEach((d, i) => { const tau = (f - d.f) / (d.dur ?? e.dur ?? 45); U.uDR.value[i] = tau <= 0 ? 0 : d.r * (1 - Math.exp(-3.2 * tau)) * (0.15 + 0.85 * clamp(tau * 6)) + 0.004; });
  U.uCover.value = cover ? clamp((f - cover[0]) / (cover[1] - cover[0])) : 0;
  r.render(scene, cam);
  const first = Math.min(...drops.map(d => d.f));
  if (cA) { const o = clamp((l - 4) / 6) * (1 - clamp((f - first - 6) / 8)); cA.style.display = o > 0 ? '' : 'none'; cA.style.opacity = String(o); }
  if (cB) { const t0 = cover ? cover[1] - 6 : Math.max(...drops.map(d => d.f)) + 30, q = clamp((f - t0) / 9); cB.style.display = q > 0 ? '' : 'none'; Object.assign(cB.style, { opacity: String(ease(q)), transform: `translateY(${(10 * (1 - ease(q))).toFixed(2)}px)` }); }
}
