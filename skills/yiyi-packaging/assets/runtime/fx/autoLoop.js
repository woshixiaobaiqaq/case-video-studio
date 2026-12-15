// autoLoop：自动化闭环（讲“一个自动化流程自己转起来：触发 → 执行 → 回流，跑完一圈接着下一圈”）。
// 动作参考 动效模板库「Introducing Loops」（motion-b852576e）的“闭合轨道 + 光点经过才激活节点”和「Loops 新能力」（motion-27b3a44f）的“触发与动作沿一条环路成对说明”；代码自写，不用其配色和英文。
// 和 gears3d（齿轮咬合）/ orbit3d（转盘卫星）区分：这里是一条有厚度的跑道环 + 沿环跑动的光点，环节是跨在跑道上的实体站（光点从站体里穿过）。
// 画面：斜俯视的一条石墨跑道环（体育场形，倒角有明暗），跑道中线嵌一条雾蓝→薄荷渐变的发光玻璃槽；3–5 个环节站跨在跑道上，
//   站体是按所在位置在色阶上取色的磨砂实体块，顶面嵌一块更亮的玻璃板和一枚近白凸起的几何符号；环节名字 = 一行宋体渐变字，排在环外侧，无底板；环内是一块深色磨砂玻璃地台。
// 动作（相对帧，默认 7 秒 210 帧）：第 0 帧跑道就在 → 环节站依次立起 → 光点从第一座环节站出发，沿环跑动（经过环节站时稍慢），
//   身后的槽被点亮、经过的环节站亮起（刚经过的最亮，已过的常亮，没到的暗一档）→ 跑满一圈回到起点：整环充能（一道亮光绕环一周、
//   全部环节站闪一次、环下柔光变亮），环中央浮出一个结果数字（可选）→ 光点加速跑第二圈，经过的环节站各脉冲一次。
// 每帧状态只由帧号决定，可正反 seek。
// 参数：x, y, w, h；steps（环节中文名数组，3–5 个，元素可写字符串或 { text, sym }，sym 可选 disc / tri / grid / bars / diamond / plus）；
//       center（可选，环中央的结果：{ num, unit }，num 是数字字符串时从 0 数到它，结尾精确等于原文；只放字幕里没有的新信息）；
//       focus（可选，[{ f, idx }] 或 [[f, idx]]，f 为整片帧号，idx = -1 取消）；
//       start（光点出发的整片帧号，默认 f0+16）；lap（第一圈用多少帧，默认 114）；lap2（第二圈起每圈帧数，默认 66）；
//       tilt（俯角，度，默认 40）。不写颜色字段。
import { THREE, RoundedBoxGeometry, clamp, ease, back, esc, h, stage, toScreen, TEXT } from '../three3d.js';

const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const D0 = new THREE.Color(0x1c3a5c), D1 = new THREE.Color(0x1b4a44);
const ramp = (t, k = 1, out = new THREE.Color()) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)); const L = STOPS[i].clone().lerp(STOPS[i + 1], t - i); return out.copy(D0).lerp(D1, t / 4).lerp(L, k); };
const GL_STOPS = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'].map(c => new THREE.Color(c));
const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.58, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.45, envMapIntensity: 0.6, ...o });
const rb = (w, hh, d, r = 0.04, seg = 3) => new RoundedBoxGeometry(w, hh, d, seg, Math.min(r, hh / 2.2, w / 2.2, d / 2.2));
const mesh = (g, geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
const mixv = (a, b, t) => a + (b - a) * t;
const fract = v => v - Math.floor(v);
const hex3 = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const TXG = TEXT.grad.map(hex3), TXD = hex3(TEXT.dim);
const mixc = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',');

function paint(geo, fn) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(p.getX(i), p.getY(i), p.getZ(i), tmp); c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
}
let GLOW = null;
function glowTex() {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(214,246,236,1)'); g.addColorStop(0.3, 'rgba(150,214,220,.42)'); g.addColorStop(1, 'rgba(150,214,220,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  return (GLOW = new THREE.CanvasTexture(cv));
}

// ── 跑道中线：体育场形（两段直道 + 两段半圆），s ∈ [0,1) 按弧长；s = 0 在左端顶点，俯视顺时针（远侧向右、近侧向左）
function track(A, R) {
  const L1 = Math.PI * R / 2, L2 = 2 * A, L3 = Math.PI * R, L = L1 + L2 + L3 + L2 + L1;
  // 返回中线点 (x, z) 和向外法线 (nx, nz)
  return { L, at(s) {
    let d = fract(s) * L;
    if (d < L1) { const p = d / R; return [-A - R * Math.cos(p), -R * Math.sin(p), -Math.cos(p), -Math.sin(p)]; } d -= L1;
    if (d < L2) return [-A + d, -R, 0, -1]; d -= L2;
    if (d < L3) { const p = d / R; return [A + R * Math.sin(p), -R * Math.cos(p), Math.sin(p), -Math.cos(p)]; } d -= L3;
    if (d < L2) return [A - d, R, 0, 1]; d -= L2;
    const p = d / R; return [-A - R * Math.sin(p), R * Math.cos(p), -Math.sin(p), Math.cos(p)];
  } };
}
// 沿中线的一条带子：uv.x = s，uv.y = 横向 0..1
function ribbon(T, width, y, n = 480, cols = 6) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) { const s = i / n, [x, z, nx, nz] = T.at(s);
    for (let j = 0; j <= cols; j++) { const v = j / cols, o = (v - 0.5) * width; pos.push(x + nx * o, y, z + nz * o); uv.push(s, v); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function stadiumShape(A, R) {
  const s = new THREE.Shape(); s.moveTo(-A, -R); s.lineTo(A, -R); s.absarc(A, 0, R, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-A, R); s.absarc(-A, 0, R, Math.PI / 2, Math.PI * 1.5, false); return s;
}

// 发光槽：s 方向取色阶；亮度 = 底亮 + 已走过的路段 + 充能 + 光点彗尾 + 绕环涌光；横向做出玻璃管的明暗
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform vec3 uS[5]; uniform float uRun, uVis, uS0, uLit, uCharge, uFlash, uSurge, uDim, uGlow; varying vec2 vUv;
vec3 rampC(float t){ t = clamp(t, 0., 1.) * 4.; if (t < 1.) return mix(uS[0], uS[1], t); if (t < 2.) return mix(uS[1], uS[2], t - 1.); if (t < 3.) return mix(uS[2], uS[3], t - 2.); return mix(uS[3], uS[4], t - 3.); }
void main(){
  float s = vUv.x, v = vUv.y;
  float behind = fract(uRun - s), ahead = fract(s - uRun);
  float comet = uVis * exp(-behind / .075) * step(behind, .6);
  float head = uVis * (exp(-pow(ahead / .006, 2.)) + exp(-pow(behind / .012, 2.)));
  float lit = smoothstep(.004, 0., fract(s - uS0) - uLit) * step(.0001, uLit);
  float sg = uSurge >= 0. ? exp(-pow(fract(uSurge - s + .5) - .5, 2.) / .0018) : 0.;
  float hot = comet * .9 + head * 1.2 + sg * 1.3;
  float base = (.07 + .36 * lit * (1. - uCharge) + .62 * uCharge + .3 * uFlash) * (1. - .45 * uDim);
  vec3 col = rampC(s * 1.15 - .05);
  float prof = sin(3.14159 * v);
  if (uGlow > .5) {
    float a = (base * .2 + hot * .5) * pow(prof, 2.2);
    gl_FragColor = vec4(mix(col, vec3(1.), .35 * clamp(hot, 0., 1.)), clamp(a, 0., 1.));
  } else {
    vec3 c = col * base * (.4 + .6 * prof) * 1.3 + vec3(.92, 1., .97) * hot * (.35 + .65 * prof);
    gl_FragColor = vec4(c, 1.);
  }
  #include <colorspace_fragment>
}`;

// 闸门顶面的几何符号（近白凸起），中心在原点，平放
function symbol(g, kind, mat) {
  const S = (geo, x, z, ry = 0, y = 0) => { const m = mesh(g, geo, mat, x, y, z); m.rotation.y = ry; return m; };
  switch (kind) {
    case 'tri': { const sh = new THREE.Shape([new THREE.Vector2(0.24, 0), new THREE.Vector2(-0.16, 0.24), new THREE.Vector2(-0.16, -0.24)]); const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 }); geo.rotateX(-Math.PI / 2); S(geo, 0.02, 0); break; }
    case 'grid': for (const a of [-1, 1]) for (const b of [-1, 1]) S(rb(0.17, 0.05, 0.17, 0.025), a * 0.11, b * 0.11, 0, 0.025); break;
    case 'bars': [0.1, 0.17, 0.25].forEach((hh, i) => S(rb(0.1, 0.05, hh * 1.3, 0.02), -0.13 + i * 0.13, 0.17 - hh * 0.65, 0, 0.025)); break;
    case 'diamond': S(rb(0.3, 0.05, 0.3, 0.03), 0, 0, Math.PI / 4, 0.025); break;
    case 'plus': S(rb(0.4, 0.05, 0.11, 0.03), 0, 0, 0, 0.025); S(rb(0.11, 0.05, 0.4, 0.03), 0, 0, 0, 0.025); break;
    default: { mesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 48), mat, 0, 0.025, 0); mesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 32), mat, 0, 0.06, 0); }
  }
}
const GUESS = [[/订单|收到|触发|进来|新/, 'tri'], [/库存|表|数据|查|核对|整理/, 'grid'], [/发货|发送|快递|邮|消息|通知|回复/, 'diamond'], [/付|钱|收款|账/, 'disc'], [/评价|回访|分析|统计|复盘|报表/, 'bars'], [/预约|日程|安排/, 'plus']];
const CYCLE = ['tri', 'grid', 'diamond', 'bars', 'disc', 'plus'];

// 数字从 0 数到原文：保留千分位和小数位，结尾精确等于原文
function counter(src) {
  const m = String(src ?? '').match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
  if (!m) return () => String(src ?? '');
  const raw = m[2], comma = raw.includes(','), dec = (raw.split('.')[1] || '').length, to = parseFloat(raw.replace(/,/g, ''));
  return k => { if (k >= 1) return String(src); let s = (to * k).toFixed(dec); if (comma) { const [a, b] = s.split('.'); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); } return m[1] + s + m[3]; };
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene } = stage(n, e.w, e.h), W = e.w, H = e.h;
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const steps = (e.steps || []).map(t => typeof t === 'string' ? { text: t } : t), N = Math.max(1, steps.length);
  const used = new Set();
  steps.forEach(t => { let k = t.sym || (GUESS.find(([re]) => re.test(t.text || '')) || [])[1]; if (!k || used.has(k)) k = CYCLE.find(c => !used.has(c)) || 'disc'; used.add(k); t.k = k; });

  // ── 跑道：石墨实体环（挤出 + 倒角），中线一条深色槽，槽里嵌发光玻璃带
  const A = 2.7, R = 2.75, HW = 0.56, TH = 0.26, BV = 0.07, TOP = TH + 2 * BV;
  const T = track(A, R);
  const ring = new THREE.Group(); scene.add(ring);
  const outer = stadiumShape(A, R + HW); outer.holes.push(stadiumShape(A, R - HW));
  const ringGeo = new THREE.ExtrudeGeometry(outer, { depth: TH, bevelEnabled: true, bevelThickness: BV, bevelSize: BV, bevelSegments: 4, curveSegments: 72 });
  ringGeo.rotateX(-Math.PI / 2); ringGeo.translate(0, BV, 0);
  const graphite = M(0x1d242d, { roughness: 0.38, metalness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.26 });
  const ringM = mesh(ring, ringGeo, graphite); ringM.castShadow = true;
  // 底座收边（更深一圈，贴地）
  const foot = stadiumShape(A, R + HW + 0.1); foot.holes.push(stadiumShape(A, R - HW - 0.1));
  const footGeo = new THREE.ExtrudeGeometry(foot, { depth: 0.05, bevelEnabled: false, curveSegments: 72 }); footGeo.rotateX(-Math.PI / 2);
  mesh(ring, footGeo, M(0x0d1116, { roughness: 0.5, metalness: 0.3 }), 0, 0, 0, false);
  // 环内一块很薄的深色磨砂玻璃地台（给中央的数字一个台面）
  const fl = new THREE.ExtrudeGeometry(stadiumShape(A, R - HW - 0.12), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 72 }); fl.rotateX(-Math.PI / 2); fl.translate(0, 0.02, 0);
  mesh(ring, paint(fl, (x, y, z, c) => ramp(clamp(x / (2 * A + 2 * R) + 0.5), 0.1, c).multiplyScalar(0.32)), M(0xffffff, { vertexColors: true, roughness: 0.42, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.3, envMapIntensity: 0.25 }), 0, 0, 0, false);
  // 槽：一条哑光深色带（比玻璃带宽一点），再上面是发光玻璃带和一层加色的柔光
  const groove = new THREE.Mesh(ribbon(T, 0.46, TOP + 0.003, 360, 2), M(0x0a0e13, { roughness: 0.7, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -1 }));
  groove.receiveShadow = true; ring.add(groove);
  const uS = GL_STOPS.map(c => c.clone());
  const mkStrip = (width, y, glow) => { const m = new THREE.Mesh(ribbon(T, width, y), new THREE.ShaderMaterial({
    uniforms: { uS: { value: uS }, uRun: { value: 0 }, uVis: { value: 0 }, uS0: { value: 0 }, uLit: { value: 0 }, uCharge: { value: 0 }, uFlash: { value: 0 }, uSurge: { value: -1 }, uDim: { value: 0 }, uGlow: { value: glow ? 1 : 0 } },
    vertexShader: VS, fragmentShader: FS, transparent: glow, depthWrite: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.renderOrder = glow ? 5 : 1; m.frustumCulled = false; scene.add(m); return m; };
  const strip = mkStrip(0.3, TOP + 0.008, false), stripGlow = mkStrip(1.25, TOP + 0.05, true);
  // 流向：槽两侧每隔一段一枚小凹刻（只是材质上的细节，不发光）
  const tickM = M(0x2a3644, { roughness: 0.45, metalness: 0.35 });
  for (let i = 0; i < 64; i++) { const s = (i + 0.5) / 64, [x, z, nx, nz] = T.at(s);
    for (const sd of [-1, 1]) { const m = mesh(ring, rb(0.16, 0.012, 0.035, 0.008, 1), tickM, x + nx * sd * 0.37, TOP + 0.004, z + nz * sd * 0.37, false); m.rotation.y = Math.atan2(nx, nz); } }

  // ── 光点：近白小球 + 一团柔光 + 一盏跟着跑的点光（照亮跑道和闸门）
  const runner = new THREE.Group(); scene.add(runner);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 20), new THREE.MeshBasicMaterial({ color: 0xf2fbf7, toneMapped: false })); ball.position.y = 0.13; runner.add(ball);
  const bglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.9 }));
  bglow.position.y = 0.13; bglow.scale.set(1.25, 1.25, 1); bglow.renderOrder = 6; bglow.material.depthTest = false; runner.add(bglow);
  const plight = new THREE.PointLight(0xcff3ea, 0, 3.6, 2); plight.position.y = 0.35; runner.add(plight);

  // ── 环节站：一块跨在跑道上的磨砂实体（光点从它肚子里穿过），顶面嵌一块更亮的玻璃板 + 近白符号
  const sStart = 0, GH = 0.56;
  const gates = steps.map((t, i) => {
    const s = fract(sStart + i / N), [x, z, nx, nz] = T.at(s), tt = clamp((x / (A + R) + 1) / 2);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(nx, nz); scene.add(g);   // 局部 z = 向外法线，局部 x = 跑道方向
    const inner = new THREE.Group(); g.add(inner);
    const SW = 1.2, SD = 2 * HW + 0.56;
    const slabM = M(0xffffff, { vertexColors: true, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.22, emissive: 0x86c2b4, emissiveIntensity: 0, transparent: true });
    const body = mesh(inner, paint(rb(SW, GH, SD, 0.16, 5), (px, py, pz, c) => ramp(clamp(tt + 0.1 * (pz / SD) + 0.18 * (py / GH)), 0.55 + 0.45 * (py / GH + 0.5), c)), slabM, 0, TOP + GH / 2 - 0.02, 0);
    const pillarM = M(0xffffff, { vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.18, emissive: 0xb7e1d1, emissiveIntensity: 0, transparent: true });
    mesh(inner, paint(rb(SW - 0.22, 0.04, SD - 0.24, 0.1, 3), (px, py, pz, c) => ramp(clamp(tt + 0.25 + 0.2 * (pz / SD)), 1, c).lerp(new THREE.Color(0xf2fbf7), 0.18)), pillarM, 0, TOP + GH - 0.015, 0, false);
    const symM = M(0xeef8f4, { roughness: 0.32, clearcoat: 0.9, emissive: 0xd4ead0, emissiveIntensity: 0.04, transparent: true });
    const sg = new THREE.Group(); sg.position.y = TOP + GH + 0.005; sg.rotation.y = -g.rotation.y; sg.scale.setScalar(1.3); inner.add(sg); symbol(sg, t.k, symM);
    // 闸门脚下的同色柔光（亮起时出现）
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    fg.rotation.x = -Math.PI / 2; fg.position.set(x, TOP + 0.06, z); fg.scale.set(2.6, 2.6, 1); fg.renderOrder = 4; scene.add(fg);
    const lab = h('div', 'x3tag tx-name', esc(t.text)); Object.assign(lab.style, { position: 'absolute', left: '0', top: '0', lineHeight: '1.1' }); n.append(lab);
    return { i, s, x, z, nx, nz, g, inner, slabM, symM, pillarM, fg, lab };
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = 0.004; floorGlow.scale.set(2 * (A + R) + 3, 2 * R + 3, 1); floorGlow.renderOrder = 2; scene.add(floorGlow);

  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = A + R + 2.5, key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-5, 10, 6.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.25); rim.position.set(6, 3, -6); scene.add(rim);

  // 环中央的结果数字（可选）
  let cen = null;
  if (e.center && (e.center.num ?? e.center) !== '') {
    const c = typeof e.center === 'object' ? e.center : { num: String(e.center) };
    const box = h('div', 'x3bn'); Object.assign(box.style, { position: 'absolute', left: '0', top: '0', textAlign: 'center' });
    const num = h('div', 'tx-num'); const unit = h('div', 'tx-unit', esc(c.unit || ''));
    num.style.fontSize = '150px'; Object.assign(unit.style, { marginTop: '2px', textAlign: 'center', fontSize: '34px' });
    box.append(num, unit); n.append(box); cen = { box, num, unit, fmt: counter(c.num) };
  }

  // 相机：正交斜俯视；按跑道 + 闸门的包围盒取景，四周给名字留边
  const EL = (e.tilt ?? 40) * Math.PI / 180;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  cam.position.set(0, 0.4 + Math.sin(EL) * 60, Math.cos(EL) * 60); cam.lookAt(0, 0.4, 0); cam.updateMatrixWorld();
  const Rv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), Uv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  const pts = [];
  for (let i = 0; i < 64; i++) { const [x, z, nx, nz] = T.at(i / 64); pts.push(new THREE.Vector3(x + nx * (HW + 0.1), 0, z + nz * (HW + 0.1))); }
  for (const o of gates) pts.push(new THREE.Vector3(o.x, TOP + GH + 0.3, o.z));
  for (const p of pts) { const q = p.clone().sub(cam.position), a = q.dot(Rv), b = q.dot(Uv); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const mx = 250, my = 90, s = Math.max((a1 - a0) / (W - 2 * mx), (b1 - b0) / (H - 2 * my)), cx = (a0 + a1) / 2, cy = (b0 + b1) / 2;
  const fr = { cx, cy, hw: W / 2 * s, hh: H / 2 * s };
  return { n, st: { noCenter: true, r, scene, cam, ring, graphite, strip, stripGlow, runner, bglow, plight, gates, floorGlow, fr, T, TOP, GH, sStart, cen, v: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, ring, strip, stripGlow, runner, bglow, plight, gates, floorGlow, fr, T, TOP, GH, sStart, cen, v } = st, W = e.w, H = e.h, N = gates.length;
  r.domElement.style.opacity = String(0.3 + 0.7 * ease(l / 5));
  // 时间轴（相对帧）
  const r0 = (e.start ?? e.f0 + 16) - e.f0, hold = 6, LAP = e.lap ?? 114, LAP2 = e.lap2 ?? 66;
  const go = r0 + hold, tc = go + LAP, pause = 10;                     // tc：跑满一圈、充能
  const reachAt = i => i === 0 ? r0 : go + i * LAP / N;
  // 光点位置（累计圈数，s 可以 > 1）
  let run;
  if (l < go) run = sStart;
  else if (l < tc) { const t = (l - go) / LAP * N, i = Math.floor(t), u = t - i, ue = u - 0.6 * Math.sin(2 * Math.PI * u) / (2 * Math.PI); run = sStart + (i + ue) / N; }
  else { const t = Math.max(0, l - tc - pause), acc = 14; run = sStart + 1 + (t < acc ? t * t / (2 * acc) : t - acc / 2) / LAP2; }
  const vis = clamp((l - r0 + 6) / 6);
  const lit = l < go ? 0 : l < tc ? fract(run - sStart) + 0.0001 : 1;
  const flash = l >= tc ? Math.exp(-(l - tc) / 10) : 0, charged = ease((l - tc) / 8);
  const surge = l >= tc && l < tc + 26 ? fract(sStart + ease((l - tc) / 26)) : -1;
  // focus
  const fl = (e.focus || []).map(q => Array.isArray(q) ? q : [q.f, q.idx]);
  let cur = -1, at = -1e9, prev = -1; for (const [sf, ix] of fl) if (f >= sf) { prev = cur; cur = ix; at = sf; }
  const fk = clamp((f - at) / 9), dimK = cur >= 0 ? fk : (prev >= 0 ? 1 - fk : 0);

  // 跑道入场：第 0 帧就在，轻微升起
  const rin = ease(clamp(l / 14)); ring.position.y = -0.18 * (1 - rin); ring.scale.setScalar(0.94 + 0.06 * back(clamp(l / 14)));
  for (const m of [strip, stripGlow]) { const U = m.material.uniforms;
    U.uRun.value = fract(run); U.uVis.value = vis; U.uS0.value = sStart; U.uLit.value = lit; U.uCharge.value = charged; U.uFlash.value = flash; U.uSurge.value = surge; U.uDim.value = dimK * 0.6; }
  for (const m of [strip, stripGlow]) { m.position.y = ring.position.y; m.scale.copy(ring.scale); }
  // 光点
  const [rx, rz] = T.at(run); runner.position.set(rx * ring.scale.x, ring.position.y + TOP, rz * ring.scale.z); runner.visible = vis > 0;
  runner.scale.setScalar(Math.max(0.001, vis * (1 + 0.35 * flash))); bglow.material.opacity = 0.85 * vis * (1 + 0.4 * flash);
  plight.intensity = 5.5 * vis * (1 + flash);
  floorGlow.material.opacity = (0.06 + 0.1 * lit * (l < tc ? 1 : 0) + 0.2 * charged + 0.45 * flash) * (1 - 0.5 * dimK) * clamp(l / 10);

  // 闸门：依次立起；光点经过时亮起，刚经过的最亮，已过的常亮，没到的暗一档；充能时一起闪；第二圈起经过各脉冲一次
  let last = -1; for (let i = 0; i < N; i++) if (l >= reachAt(i) && l < tc) last = i;
  for (const o of gates) {
    const i = o.i, rise = back(clamp((l - 2 - i * 3) / 12));
    o.inner.scale.set(1, Math.max(0.001, rise), 1); o.g.position.y = ring.position.y; o.g.scale.setScalar(ring.scale.x);
    o.g.position.x = o.x * ring.scale.x; o.g.position.z = o.z * ring.scale.z;
    const reached = clamp((l - reachAt(i)) / 5), kick = l >= reachAt(i) ? Math.exp(-(l - reachAt(i)) / 12) : 0;
    const behind = fract(run - o.s), pass = l >= tc + pause ? Math.exp(-behind / 0.05) * vis : 0;
    const isCur = l < tc && i === last ? 1 : 0;
    const em = i === cur ? fk : (i === prev ? 1 - fk : 0), dim = dimK * (1 - em);
    // 亮度：没到 0.42 / 已过 0.78 / 当前 1.08；充能后 0.86
    let k = l >= tc ? mixv(0.7, 0.82, charged) : mixv(0.32, mixv(0.68, 1.08, isCur), reached);
    k = mixv(mixv(k, 0.42, dim), 1.12, em);
    o.slabM.color.setScalar(k); o.pillarM.color.setScalar(Math.min(1, k + 0.06)); o.pillarM.emissiveIntensity = 0.25 * kick + 0.2 * isCur * reached + 0.3 * pass + 0.5 * flash + 0.3 * em;
    o.slabM.emissiveIntensity = 0.32 * kick + 0.22 * isCur * reached + 0.25 * pass + 0.5 * flash + 0.3 * em;
    o.symM.color.setScalar(mixv(0.6, 1, Math.max(reached, em)) * (1 - 0.3 * dim));
    o.symM.emissiveIntensity = 0.04 + 0.5 * kick + 0.3 * isCur + 0.4 * pass + 0.8 * flash + 0.5 * em;
    o.inner.scale.x = o.inner.scale.z = 1 + 0.06 * (isCur * reached * (1 - charged) + em) + 0.05 * kick;
    o.fg.material.opacity = (0.5 * kick + 0.28 * isCur * reached + 0.3 * pass + 0.25 * flash + 0.45 * em) * (1 - 0.6 * dim);
    o.fg.position.y = ring.position.y + TOP + 0.06;
    o.k = l >= tc ? mixv(0.55, 0.7, charged) : (isCur ? reached : 0.55 * reached); o.k = Math.max(o.k * (1 - dim), em);
    o.rise = rise;
  }

  // 相机：轻微推近
  const kz = 1 - 0.045 * ease(l / 210);
  cam.left = fr.cx - fr.hw * kz; cam.right = fr.cx + fr.hw * kz; cam.top = fr.cy + fr.hh * kz; cam.bottom = fr.cy - fr.hh * kz; cam.updateProjectionMatrix();
  r.render(scene, cam);

  // 名字：环外侧（沿“环心 → 闸门”的屏幕方向），一行中文，无底板
  const c0 = toScreen(v.set(0, 0, 0), cam, W, H);
  for (const o of gates) {
    const top = toScreen(v.set(o.x + o.nx * 0.5, TOP + GH + 0.25, o.z + o.nz * 0.5), cam, W, H), bot = toScreen(v.set(o.x + o.nx * 1.0, 0, o.z + o.nz * 1.0), cam, W, H);
    const side = toScreen(v.set(o.x + o.nx * 1.15, TOP + GH * 0.55, o.z + o.nz * 1.15), cam, W, H), sideF = toScreen(v.set(o.x + o.nx * 0.9 + Math.sign(o.nx) * 0.3, TOP + GH * 0.55, o.z + o.nz * 0.9), cam, W, H);
    let dx = (side[0] - c0[0]) / W, dy = (side[1] - c0[1]) / H; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const vert = Math.abs(dy) > 0.6; let ax, ay;
    if (vert && dy < 0) { ax = top[0]; ay = top[1] - 14; dx = 0; dy = -1; }
    else if (vert) { ax = bot[0]; ay = bot[1] + 10; dx = 0; dy = 1; }
    else { dx = Math.sign(dx); dy = 0; ax = (dx > 0 ? Math.max(side[0], sideF[0]) : Math.min(side[0], sideF[0])) + dx * 16; ay = side[1]; }
    const k = o.k, fs = mixv(42, 58, k);
    const [a, m, b] = TXG.map(g => mixc(TXD, g, Math.min(1, 0.25 + k)));
    const q = clamp((l - 8 - o.i * 3) / 9);
    Object.assign(o.lab.style, { display: q > 0 ? '' : 'none', fontSize: fs.toFixed(2) + 'px', backgroundImage: `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`,
      left: ax.toFixed(2) + 'px', top: ay.toFixed(2) + 'px', zIndex: String(k > 0.8 ? 3 : 1),
      transform: `translate(${(-50 + 50 * dx).toFixed(2)}%,${(-50 + 50 * dy).toFixed(2)}%) scale(${(0.8 + 0.2 * ease(q)).toFixed(4)})`,
      filter: `drop-shadow(0 3px 10px rgba(0,0,0,.6))` + (k > 0.6 ? ` drop-shadow(0 0 22px rgba(169,216,222,${(0.45 * (k - 0.6) / 0.4).toFixed(3)}))` : ''),
      opacity: String((q * (0.6 + 0.4 * k)).toFixed(4)) });
  }

  // 环中央的结果数字：充能后浮出，从 0 数到原文
  if (cen) {
    const t0 = tc + 4, q = clamp((l - t0) / 10), cnt = ease(clamp((l - t0) / 30));
    const p = toScreen(v.set(0, TOP, -0.6), cam, W, H);
    cen.num.textContent = cen.fmt(cnt);
    Object.assign(cen.box.style, { display: q > 0 ? '' : 'none', left: p[0].toFixed(2) + 'px', top: p[1].toFixed(2) + 'px',
      transform: `translate(-50%,-50%) translateY(${(14 * (1 - ease(q))).toFixed(2)}px) scale(${(0.9 + 0.1 * ease(q)).toFixed(4)})`, opacity: String(q.toFixed(4)) });
    cen.num.style.filter = `drop-shadow(0 4px 14px rgba(0,0,0,.6)) drop-shadow(0 0 ${(18 + 30 * flash).toFixed(1)}px rgba(169,216,222,${(0.3 + 0.4 * flash).toFixed(3)})) blur(${(6 * (1 - ease(q))).toFixed(2)}px)`;
  }
}
