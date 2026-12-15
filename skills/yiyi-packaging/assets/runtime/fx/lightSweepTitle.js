// lightSweepTitle：扫光揭开产品名（讲新产品名字揭晓、上线时间公布）。
// 动作参考：动效模板库 motion-491b2d70（光带扫过揭开产品名，暗场错位玻璃板）、motion-dbb8ef9c（横向高光越过标题），代码自写。
// 画面：暗场里几片错位的磨砂玻璃板（同色系深色、细亮边带明暗变化），产品名是宋体挤出的实体字，一开始只剩暗色剪影；
//   一道竖向光条（近白芯 + 薄荷 / 雾蓝外晕）从左往右横扫，光条经过的地方字被照亮显形（顶点色沿左 → 右走“浅雾蓝 → 薄荷绿”色阶），
//   光条在字上留一道亮边，扫过以后字的轮廓保留一圈淡淡的余光，身后柔光亮起，光条出画后右侧还留一点余晖；后面可再来一道弱的掠光。
// 和 studioHero（转台产品）/ glassIcon（玻璃图标）/ title3d（台阶标题）区分：主角是一行字，动作是“光扫过才显形”。
// 参数：x, y, w, h；name（产品名，一行，建议 2–6 个字，可带版本号数字）；
//       date（可选，上方一行小字：上线时间）；sub（可选，揭开后下方一行：一句带数字的新信息）；
//       sweep [开始, 结束]（相对 f0 的帧号，主扫光，默认 [18, 58]）；glint（相对帧号，后面一道弱掠光的开始帧，默认 118，写 false 关闭）；
//       img（可选，images 键：产品截图，压暗贴在正中那片玻璃板上，扫光经过时亮一下）。
// 全部状态只由帧号决定，可正反 seek。
import { THREE, clamp, ease, esc, h, stage, toScreen, TEXT } from '../three3d.js';

const FONT_W = 700;
export async function init(plan) {
  for (const e of plan.elements) if (e.type === 'lightSweepTitle') {
    await document.fonts.load(`${FONT_W} 200px ${TEXT.serif}`, e.name || '').catch(() => {});
    if (e.img) e._tex = await new THREE.TextureLoader().loadAsync('assets/' + e.img + '.jpg').catch(() => null);
  }
}

// ── 字形：canvas 画字 → 等值线（marching squares）求轮廓 → 外轮廓 / 孔 → THREE.Shape ──
function glyph(ch, size) {
  const N = 380, F = 300, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `${FONT_W} ${F}px ${TEXT.serif}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const adv = c.measureText(ch).width / F * size;
  if (!ch.trim()) return { shapes: [], adv };
  c.fillStyle = '#fff'; c.fillText(ch, N / 2, N * 0.5 + F * 0.36);
  const A = c.getImageData(0, 0, N, N).data, v = (x, y) => A[(y * N + x) * 4 + 3] / 255 - 0.5;
  // 每条格边一个键：横边 2k，竖边 2k+1；交点按线性插值
  const pt = new Map(), nb = new Map();
  const P = (key, x, y) => { if (!pt.has(key)) pt.set(key, [x, y]); return key; };
  const link = (a, b) => { (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); };
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
    const a = v(x, y), b = v(x + 1, y), d = v(x, y + 1), e = v(x + 1, y + 1);
    const m = (a > 0) | (b > 0) << 1 | (e > 0) << 2 | (d > 0) << 3; if (m === 0 || m === 15) continue;
    const top = () => P((y * N + x) * 2, x + a / (a - b), y), bot = () => P(((y + 1) * N + x) * 2, x + d / (d - e), y + 1);
    const lef = () => P((y * N + x) * 2 + 1, x, y + a / (a - d)), rig = () => P((y * N + x + 1) * 2 + 1, x + 1, y + b / (b - e));
    switch (m) {
      case 1: case 14: link(top(), lef()); break; case 2: case 13: link(top(), rig()); break;
      case 4: case 11: link(rig(), bot()); break; case 8: case 7: link(lef(), bot()); break;
      case 3: case 12: link(lef(), rig()); break; case 6: case 9: link(top(), bot()); break;
      case 5: link(top(), lef()); link(rig(), bot()); break; case 10: link(top(), rig()); link(lef(), bot()); break;
    }
  }
  const used = new Set(), loops = [];
  for (const start of nb.keys()) {
    if (used.has(start)) continue;
    const ring = [start]; used.add(start); let prev = -1, cur = start;
    for (let g = 0; g < 1e6; g++) { const nx = nb.get(cur).find(k => k !== prev && !used.has(k)); if (nx === undefined) break; used.add(nx); ring.push(nx); prev = cur; cur = nx; }
    if (ring.length < 10) continue;
    const raw = ring.map(k => pt.get(k)), out = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {   // 去掉几乎共线的点
      const p0 = out[out.length - 1], p = raw[i], p1 = raw[i + 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1;
      if (Math.abs((p[0] - p0[0]) * dy - (p[1] - p0[1]) * dx) / L > 0.2 || L > 12) out.push(p);
    }
    loops.push(out);
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(s / 2); };
  const inside = (q, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
  const info = loops.map(p => ({ p, ar: area(p) }));
  for (const L of info) { L.par = info.filter(o => o !== L && o.ar > L.ar && inside(L.p[0], o.p)); }
  const k = size / F, base = N * 0.5 + F * 0.36, V = q => new THREE.Vector2((q[0] - N / 2) * k, (base - q[1]) * k);
  const shapes = [];
  for (const L of info) if (L.par.length % 2 === 0) { const s = new THREE.Shape(L.p.map(V)); s._L = L; shapes.push(s); }
  for (const L of info) if (L.par.length % 2 === 1) { const par = L.par.reduce((m, o) => o.ar < m.ar ? o : m); const s = shapes.find(s => s._L === par); if (s) s.holes.push(new THREE.Path(L.p.map(V))); }
  return { shapes, adv };
}

const STOPS = [0x5f8fc6, 0x6fb0e6, 0x6fc3cc, 0x7fd0b4, 0x93dcc0].map(c => new THREE.Color(c));   // 中等明度，靠光打亮（防 ACES 冲白）
const ramp = t => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i); };

// 字的材质：在标准物理材质上加“扫光显形”——光条左边（已扫过）正常受光，右边只剩暗色剪影；光条处一道亮边；扫过后轮廓留余光
function sweepMat(U, refl, side) {
  const m = new THREE.MeshPhysicalMaterial({ color: side ? 0x6f7f8c : 0xffffff, vertexColors: true, roughness: side ? 0.42 : 0.3, metalness: side ? 0.35 : 0.06, clearcoat: 1, clearcoatRoughness: 0.24,
    emissive: 0x7fc4c0, emissiveIntensity: side ? 0.02 : 0.16, sheen: 0.5, sheenColor: new THREE.Color(0xd4ead0), envMapIntensity: 0.6, transparent: !!refl, depthWrite: !refl });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uRevX, uHotX, uHotI, uRim, uTilt;')
      .replace('#include <opaque_fragment>', `
        float sx = vWP.x + vWP.y * uTilt;
        float rev = smoothstep(0.35, -0.35, sx - uRevX);
        float hot = exp(-pow(sx - uHotX, 2.0) / 0.09) * uHotI;
        float fr = pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.2);
        vec3 mint = vec3(0.83, 0.95, 0.90);
        vec3 darkSil = vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 0.9, 1.0) * 0.012 + fr * vec3(0.05, 0.08, 0.11);
        outgoingLight = mix(darkSil, outgoingLight, rev);
        outgoingLight += mint * hot * (0.55 + 1.2 * fr);
        outgoingLight += vec3(0.66, 0.85, 0.87) * fr * uRim * rev;
        ${refl ? 'diffuseColor.a *= 0.20 * smoothstep(-1.0, -0.02, vWP.y);' : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'lightSweepTitle' + (refl ? 'R' : '') + (side ? 'S' : '');
  return m;
}

// 玻璃板：圆角矩形（可带一个页签），磨砂深色半透明，细亮边沿周长有明暗变化（迎光一侧亮、背光一侧渐隐），扫光经过时边和面亮一下
const PLATE_VS = `varying vec2 vP; varying vec3 vWP; void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const PLATE_FS = `uniform vec2 uB; uniform float uR, uTab, uStripe, uDim, uOp, uSX, uSI, uImg, uTilt; uniform sampler2D uMap; varying vec2 vP; varying vec3 vWP;
float rr(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  float d = rr(vP, uB, uR);
  if (uTab > 0.5) { vec2 tb = vec2(uB.x * 0.22, 0.09); d = min(d, rr(vP - vec2(-uB.x + tb.x + uR * 1.2, uB.y + tb.y - 0.02), tb, 0.07)); }
  float px = fwidth(d);
  float fill = smoothstep(px, -px, d);
  float edge = 1.0 - smoothstep(0.0, 1.4 * px, abs(d + 0.6 * px));
  vec2 n = normalize(vP / uB + 1e-4);
  float lit = 0.10 + 0.9 * pow(max(0.0, dot(n, normalize(vec2(-0.55, 0.84)))), 1.7) + 0.25 * pow(max(0.0, dot(n, normalize(vec2(0.7, -0.7)))), 4.0);
  float sx = vWP.x + vWP.y * uTilt, s = exp(-pow(sx - uSX, 2.0) / 0.5) * uSI;
  vec2 uv = vP / uB * 0.5 + 0.5;
  vec3 deep = mix(vec3(0.075, 0.13, 0.20), vec3(0.07, 0.17, 0.16), uv.x);
  vec3 col = deep * (0.85 + 0.35 * uv.y) + vec3(0.55, 0.85, 0.82) * s * 0.18;
  float a = fill * (0.30 + 0.10 * uv.y + 0.2 * s);
  float inner = fill * exp(d / 0.05) * (0.10 + 0.3 * s);
  col += vec3(0.62, 0.78, 0.86) * inner; a += inner * 0.6;
  if (uStripe > 0.5) {
    vec2 sp = vP - vec2(-uB.x * 0.35, -uB.y * 0.45); float inS = step(abs(sp.x), uB.x * 0.42) * step(abs(sp.y), uB.y * 0.22);
    float ln = 1.0 - smoothstep(0.0, 1.2 * fwidth(vP.x * 18.0), abs(fract(vP.x * 18.0) - 0.5) - 0.38);
    col += vec3(0.6, 0.78, 0.82) * ln * inS * (0.10 + 0.4 * s) * fill; a += ln * inS * 0.10 * fill;
  }
  if (uImg > 0.0) {
    vec2 iu = (vP / (uB * vec2(0.86, 0.80))) * 0.5 + 0.5; float inI = step(0.0, iu.x) * step(iu.x, 1.0) * step(0.0, iu.y) * step(iu.y, 1.0);
    vec3 t = texture2D(uMap, iu).rgb; float l = dot(t, vec3(0.3, 0.59, 0.11));
    vec3 tint = mix(vec3(0.42, 0.58, 0.74), vec3(0.62, 0.82, 0.76), iu.x) * l;
    col = mix(col, tint * (0.38 + 0.5 * s), inI * uImg * fill); a = mix(a, 0.85, inI * uImg * fill);
  }
  vec3 ec = mix(vec3(0.66, 0.80, 0.94), vec3(0.83, 0.92, 0.82), uv.x);
  float e = edge * (lit * 0.62 + s * 1.3);
  col += ec * e; a = max(a, e);
  gl_FragColor = vec4(col * uDim, a * uOp);
}`;
const BAND_FS = `uniform float uI; varying vec2 vU;
void main(){ float x = vU.x - 0.5, y = vU.y - 0.5;
  float core = exp(-x * x / 0.00018), glow = exp(-x * x / 0.006), wide = exp(-x * x / 0.05);
  float vy = exp(-y * y / 0.045);
  vec3 c = vec3(0.96, 1.0, 0.98) * core * 1.1 + vec3(0.72, 0.90, 0.86) * glow * 0.55 + vec3(0.55, 0.70, 0.86) * wide * 0.22;
  c *= vy * uI; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`;
const FLARE_FS = `uniform float uI; varying vec2 vU;
void main(){ vec2 p = vU - 0.5; p.x *= 6.0;
  float streak = exp(-p.y * p.y / 0.0016) * exp(-abs(p.x) / 0.9), blob = exp(-dot(p, p) / 0.02);
  vec3 c = vec3(0.70, 0.88, 0.90) * streak * 0.55 + vec3(0.92, 0.99, 0.96) * blob * 0.5;
  c *= uI; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`;
const UV_VS = `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const addMat = fs => new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 } }, vertexShader: UV_VS, fragmentShader: fs, transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
  // 加色光：rgb 直接相加；alpha 取亮度，透明画布叠在素材上也只是“加一层光”，不会出黑框
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });

function halo() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.5)'); g.addColorStop(0.5, 'rgba(150,181,216,.14)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.0; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const TILT = 0.2;
  const U = { uRevX: { value: -99 }, uHotX: { value: -99 }, uHotI: { value: 0 }, uRim: { value: 0 }, uTilt: { value: TILT } };
  // 1) 字：逐字挤出，按字宽排开，整行居中
  const SIZE = 1.7, DEPTH = 0.42, chars = [...String(e.name || '新产品')];
  const gl = chars.map(ch => glyph(ch, SIZE));
  const GAP = SIZE * 0.06, TW = gl.reduce((s, g) => s + g.adv, 0) + GAP * (gl.length - 1);
  const mat = sweepMat(U, false, false), rmat = sweepMat(U, true, false), word = new THREE.Group(), refl = new THREE.Group(); scene.add(word, refl);
  const geos = []; let cx = -TW / 2, y0 = 1e9, y1 = -1e9;
  for (const g of gl) {
    if (g.shapes.length) {
      const geo = new THREE.ExtrudeGeometry(g.shapes, { depth: DEPTH, bevelEnabled: true, bevelThickness: SIZE * 0.018, bevelSize: SIZE * 0.011, bevelSegments: 2, curveSegments: 1 });
      geo.translate(cx + g.adv / 2, 0, -DEPTH / 2); geo.computeBoundingBox(); y0 = Math.min(y0, geo.boundingBox.min.y); y1 = Math.max(y1, geo.boundingBox.max.y); geos.push(geo);
    }
    cx += g.adv + GAP;
  }
  const TH = y1 - y0;   // 字落在地面上（y = 0）
  for (const geo of geos) {
    geo.translate(0, -y0, 0); geo.computeVertexNormals();
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    // 正面最亮；侧壁从前沿（一条细亮边）往后压暗；背面暗一档
    const [gc, gs] = geo.groups, zf = DEPTH / 2, zb = -DEPTH / 2, bt = SIZE * 0.018;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), isSide = i >= gs.start && i < gs.start + gs.count;
      const kk = isSide ? (z > zf + bt * 0.3 ? 1.05 : z > zf - 0.02 ? 0.8 : 0.3 + 0.3 * (z - zb) / (zf - zb)) : (z > 0 ? 1 : 0.3);
      const c = ramp((p.getX(i) + TW / 2) / TW * 0.92 + p.getY(i) / TH * 0.08).multiplyScalar(kk); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; word.add(m);
    const rm = new THREE.Mesh(geo, rmat); rm.scale.y = -1; rm.position.y = -0.04; refl.add(rm);
  }
  // 2) 背景：几片错位的磨砂玻璃板（非主角：深色、暗一档，只留细亮边）
  const S = TW / 6.5, plates = [];
  const PL = [   // [x, y, z, 半宽, 半高, 页签, 条纹, 放图]
    [-3.6, 1.55, -2.6, 1.9, 1.25, 1, 0, 0], [1.1, 2.15, -4.2, 2.9, 1.7, 0, 0, 1], [4.3, 0.55, -2.0, 1.45, 1.05, 0, 1, 0],
    [-1.2, -0.15, -3.4, 2.1, 0.8, 0, 1, 0], [-5.6, 3.1, -5.4, 1.6, 1.15, 0, 0, 0], [5.9, 3.0, -5.0, 1.7, 1.35, 1, 0, 0]];
  for (const [x, y, z, bw, bh, tab, stripe, img] of PL) {
    const useImg = img && e._tex;
    const u = { uB: { value: new THREE.Vector2(bw * S, bh * S) }, uR: { value: 0.16 * S }, uTab: { value: tab }, uStripe: { value: 0 }, uDim: { value: 1 }, uOp: { value: 0 },
      uSX: { value: -99 }, uSI: { value: 0 }, uImg: { value: useImg ? 1 : 0 }, uMap: { value: useImg ? e._tex : null }, uTilt: { value: TILT } };
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(bw * S * 2 + 0.4, bh * S * 2 + 0.6), new THREE.ShaderMaterial({ uniforms: u, vertexShader: PLATE_VS, fragmentShader: PLATE_FS, transparent: true, depthWrite: false, toneMapped: false }));
    pm.position.set(x * S, TH * 0.5 + (y - 0.9) * S, z * S); pm.renderOrder = -10 + z; scene.add(pm); plates.push({ m: pm, u, z });
  }
  // 3) 光条（竖向，略斜，在字身后）+ 越过字时的横向光斑（在字前面，很克制）+ 字身后的柔光
  const band = new THREE.Mesh(new THREE.PlaneGeometry(TW * 0.9, TH * 9), addMat(BAND_FS)); band.rotation.z = Math.atan(TILT); band.position.z = -0.9; band.renderOrder = 5; scene.add(band);
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(TW * 1.1, TH * 1.1), addMat(FLARE_FS)); flare.position.set(0, TH * 0.5, DEPTH + 0.5); flare.renderOrder = 20; scene.add(flare);
  const glow = halo(); glow.scale.set(TW * 1.7, TH * 2.6, 1); glow.position.set(0, TH * 0.5, -1.2); glow.renderOrder = 4; scene.add(glow);
  const tail = halo(); tail.scale.set(TW * 0.45, TH * 4.5, 1); tail.position.set(TW * 0.66, TH * 0.6, -1.4); tail.rotation.z = Math.atan(TILT); tail.renderOrder = 4; scene.add(tail);
  // 4) 灯：暖白主光带软阴影 + 冷色轮廓光 + 跟着光条走的薄荷点光；地面只接阴影
  scene.add(new THREE.AmbientLight(0xffffff, 0.22));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.5); key.position.set(-4, 7, 7); key.castShadow = true;
  const ext = TW * 0.8; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.3); rim.position.set(5, 3, -6); scene.add(rim);
  const sl = new THREE.PointLight(0xb7e1d1, 0, TW * 0.9, 1.6); scene.add(sl);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.42 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; scene.add(ground);
  const cam = new THREE.PerspectiveCamera(26, e.w / e.h, 0.1, 200);
  const tanH = Math.tan(13 * Math.PI / 180) * e.w / e.h, D0 = (TW / 2) / (0.6 * tanH);
  // 5) 字：上方一行上线时间，下方一行新信息（无底板）
  let date = null, sub = null;
  if (e.date) { date = h('div', 'tx-note', esc(e.date)); Object.assign(date.style, { position: 'absolute', fontSize: '30px', letterSpacing: '.36em', transform: 'translate(-50%,-100%)' }); n.append(date); }
  if (e.sub) { sub = h('div', 'tx-unit', esc(e.sub)); Object.assign(sub.style, { position: 'absolute', fontSize: '36px', letterSpacing: '.16em', transform: 'translate(-50%,0)' }); n.append(sub); }
  return { n, st: { noCenter: true, r, scene, cam, U, plates, band, flare, glow, tail, sl, word, refl, TW, TH, D0, TILT, date, sub, v: new THREE.Vector3() } };
}

const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
export function update(e, st, f, l) {
  const { r, scene, cam, U, plates, band, flare, glow, tail, sl, TW, TH, D0, TILT, date, sub, v } = st;
  const dur = Math.max(1, (e.f1 ?? e.f0 + 180) - e.f0), [sa, sb] = e.sweep || [18, 58], glint = e.glint === false ? null : (e.glint ?? 118);
  r.domElement.style.opacity = String(ease(l / 6));
  // 镜头：略俯、缓慢横移 + 轻推
  const q = l / dur, a = -0.11 + 0.17 * smooth(q), D = D0 * (1.07 - 0.07 * ease(q));
  cam.position.set(Math.sin(a) * D, TH * 0.5 + D * 0.13, Math.cos(a) * D); cam.lookAt(0, TH * 0.47, -0.4); cam.updateMatrixWorld();
  // 主扫光：光条中心 x 从画外左侧走到画外右侧（斜向坐标 sx = x + y·tilt）
  const X0 = -TW * 0.85, X1 = TW * 0.85, p = (l - sa) / Math.max(1, sb - sa), sp = smooth(p);
  const on1 = p > -0.15 && p < 1.25 ? Math.sin(Math.PI * clamp((p + 0.15) / 1.4)) : 0;
  let hx = X0 + (X1 - X0) * sp, hi = on1 * 1.0, bandI = 0.15 + 0.95 * on1;
  if (p < 0) hx = X0 + p * 3;
  // 弱掠光：只在字上走一道亮边
  let g2 = 0, gx = -99;
  if (glint !== null) { const gp = (l - glint) / 30; if (gp > 0 && gp < 1) { g2 = Math.sin(Math.PI * gp) * 0.75; gx = -TW * 0.6 + TW * 1.2 * smooth(gp); } }
  U.uRevX.value = p >= 1 ? 99 : hx; U.uHotX.value = g2 > hi ? gx : hx; U.uHotI.value = Math.max(hi, g2);
  U.uRim.value = 0.9 * ease((l - sb + 6) / 18) * (1 - 0.25 * ease((l - sb - 20) / 40));
  // 光条：在 sx = hx 处，跟着斜向摆放；出画后右侧余晖慢慢退
  const bx = hx - TH * 0.5 * TILT;
  band.position.set(bx, TH * 0.5, -0.9); band.material.uniforms.uI.value = bandI * (p > 1.2 ? 0 : 1);
  const across = clamp(1 - Math.abs(hx) / (TW * 0.62));
  flare.position.x = hx - TH * 0.5 * TILT; flare.material.uniforms.uI.value = on1 * smooth(across) * 0.85 + (g2 > 0 ? g2 * 0.25 * smooth(clamp(1 - Math.abs(gx) / (TW * 0.6))) : 0);
  sl.position.set(hx - TH * 0.4 * TILT, TH * 0.9, 0.9); sl.intensity = 30 * on1 * TW / 6;
  glow.material.opacity = 0.75 * ease((l - sa - (sb - sa) * 0.5) / 24);
  tail.material.opacity = 0.55 * clamp((l - sb + 4) / 6) * (1 - ease((l - sb - 4) / 50));
  // 玻璃板：一开始就在画面里（暗），扫光经过时边和面亮一下；随镜头轻微视差
  for (const P of plates) { P.u.uOp.value = ease((l + 2) / 8); P.u.uSX.value = hx; P.u.uSI.value = Math.max(on1, 0.35 * g2); P.u.uDim.value = 0.92; }
  r.render(scene, cam);
  // 上下两行字
  const W = e.w, H = e.h;
  if (date) { const s = toScreen(v.set(0, TH * 1.14, 0), cam, W, H), k = ease((l - 3) / 12); Object.assign(date.style, { left: s[0] + 'px', top: (s[1] - 8 + 10 * (1 - k)) + 'px', opacity: String(k * (1 - 0.35 * ease((l - sb) / 20))) }); }
  if (sub) { const s = toScreen(v.set(0, -TH * 0.36, 0.3), cam, W, H), t0 = sb + 14, k = ease((l - t0) / 14); Object.assign(sub.style, { left: s[0] + 'px', top: (s[1] + 14 * (1 - k)) + 'px', opacity: String(k), display: k > 0 ? '' : 'none' }); }
}
