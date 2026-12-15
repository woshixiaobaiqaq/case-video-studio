// toolLink：工具连接（讲“一个 AI 产品把 N 个工具串起来 / 接入 N 个工具”）。
// 动作参考 动效模板库 V299「Lovable｜Google 连接器」开场的“连接器围绕中心品牌”和 V270「Figma node」的“连线落在端口、每条线说明一个关系”；代码自写，不用其配色和英文。
// 画面：斜俯视的一小块地面，没有转盘、没有圆环。
//   · 核心：一块石墨实体（被讲的主角），顶面嵌一块雾蓝→薄荷渐变的磨砂玻璃板，四周一圈细亮边；板上有一颗近白的主芯片，
//     外加每个工具各一格指示灯（哪个工具接通，哪一格亮）；正面用宋体渐变写核心名称；顶面外沿朝向每个工具各有一个接口（接通才亮）
//   · 工具：4–6 块有厚度的方圆图块，颜色按左→右在色阶上取，顶面一枚凸起的近白几何符号（圆片 / 三角 / 四格 / 柱 / 菱形 / 十字，接通后微亮），不用任何品牌 logo；
//     名称 = 一行中文，排在图块外侧（无底板）
//   · 连线：从工具侧面的小接口长出一根发光细管，弧形落到核心顶面的接口；接通后光脉冲沿线流向核心
//   · 被 focus 的工具：图块抬起、色阶全亮、地面一团同色柔光，名称换成大一号渐变字；其余图块、连线、名称暗一档，核心也暗一档
// 动作（相对帧，默认 7 秒 210 帧）：核心先立住 → 工具依次从上方落位（带落地软阴影）→ 每块落稳后长出连线 → 全部接通前，所有线上同时有一道亮光涌向核心 →
//   核心充能一次（顶板、亮边、身后的柔光最亮，再回落到常亮）→ 可选 focus：某一个工具和它的线最亮、略抬起，其余暗一档。
// 每帧状态只由帧号决定，可正反 seek。
// 参数：x, y, w, h；core（核心中文名，字符串或 { text }）；tools（中文名数组，元素可写字符串或 { text, sym }，sym 可选 disc / tri / grid / bars / diamond / plus）；
//       focus（可选，[{ f, idx }] 或 [[f, idx]]，f 为整片帧号，idx = -1 取消聚焦）；
//       land（第一块工具开始落下的整片帧号，默认 f0+12）；stagger（相邻工具间隔帧，默认 9）；charge（充能整片帧号，默认最后一根线接通后 8 帧）；
//       tilt（俯角，度，默认 32）；yaw（水平朝向，弧度，默认 0）；spread（工具离核心的距离倍数，默认 1）。不写颜色字段。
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

// 顶点色：按世界 x（或给定函数）在色阶上取色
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
// 核心正面的名字：宋体渐变（TEXT 常量），透明底
function nameTex(text, aspect) {
  const H = 256, W = Math.round(H * aspect), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  let fs = H * 0.62; g.font = `400 ${fs}px ${TEXT.serif}`; const tw = g.measureText(text).width; if (tw > W * 0.84) { fs *= W * 0.84 / tw; g.font = `400 ${fs}px ${TEXT.serif}`; }
  const w2 = g.measureText(text).width, lg = g.createLinearGradient(W / 2 - w2 / 2, 0, W / 2 + w2 / 2, H * 0.2);
  lg.addColorStop(0, TEXT.grad[0]); lg.addColorStop(0.55, TEXT.grad[1]); lg.addColorStop(1, TEXT.grad[2]);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = lg; g.fillText(text, W / 2, H * 0.53);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// 发光细管：u = 0 在工具一端、1 在核心一端。uDraw 控制长到哪；脉冲 / 涌光都是 u 和帧号的解析函数
const VS = 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FS = `uniform vec3 uC; uniform float uDraw, uI, uP, uPh, uSurge, uGlow; varying vec2 vUv; varying vec3 vN;
void main(){
  float u = vUv.x; if (u > uDraw) discard;
  float sh = abs(vN.z);
  float head = exp(-pow((uDraw - u) / .045, 2.)) * (1. - step(.999, uDraw));
  float p = 0.; for (int k = 0; k < 2; k++){ float c = fract(uPh + float(k) * .5); p += exp(-pow((u - c) / .05, 2.)) * smoothstep(0., .12, c) * smoothstep(1., .9, c); }
  float s = uSurge > 0. ? exp(-pow((u - uSurge) / .07, 2.)) : 0.;
  float hot = head * .9 + p * uP + s * 1.4;
  if (uGlow > .5){
    float a = (uI * .16 + hot * .55) * pow(sh, 1.6);
    gl_FragColor = vec4(mix(uC, vec3(1.), .35 * hot), clamp(a, 0., 1.));
  } else {
    vec3 c = uC * uI * (.55 + .45 * sh) + vec3(.92, 1., .97) * hot;
    gl_FragColor = vec4(c, 1.);
  }
  #include <colorspace_fragment>
}`;
function mkTube(scene, curve, rad, glow, col) {
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, rad, 10, false), new THREE.ShaderMaterial({
    uniforms: { uC: { value: col.clone() }, uDraw: { value: 0 }, uI: { value: 1 }, uP: { value: 0 }, uPh: { value: 0 }, uSurge: { value: -1 }, uGlow: { value: glow ? 1 : 0 } },
    vertexShader: VS, fragmentShader: FS, transparent: glow, depthWrite: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.frustumCulled = false; m.renderOrder = glow ? 5 : 0; m.castShadow = false; scene.add(m); return m;
}

// 工具顶面的几何符号（近白凸起），中心在原点，平放
function symbol(g, kind, mat) {
  const S = (geo, x, z, ry = 0, y = 0) => { const m = mesh(g, geo, mat, x, y, z); m.rotation.y = ry; return m; };
  switch (kind) {
    case 'tri': { const sh = new THREE.Shape([new THREE.Vector2(0, 0.24), new THREE.Vector2(-0.24, -0.16), new THREE.Vector2(0.24, -0.16)]); const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 }); geo.rotateX(-Math.PI / 2); S(geo, 0, 0.02); break; }
    case 'grid': for (const a of [-1, 1]) for (const b of [-1, 1]) S(rb(0.17, 0.05, 0.17, 0.025), a * 0.11, b * 0.11, 0, 0.025); break;
    case 'bars': [0.1, 0.17, 0.25].forEach((hh, i) => { const m = S(rb(0.1, 0.05, hh * 1.3, 0.02), -0.13 + i * 0.13, 0.17 - hh * 0.65, 0, 0.025); }); break;
    case 'diamond': S(rb(0.3, 0.05, 0.3, 0.03), 0, 0, Math.PI / 4, 0.025); break;
    case 'plus': S(rb(0.4, 0.05, 0.11, 0.03), 0, 0, 0, 0.025); S(rb(0.11, 0.05, 0.4, 0.03), 0, 0, 0, 0.025); break;
    default: { const m = mesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 48), mat, 0, 0.025, 0); const m2 = mesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 32), mat, 0, 0.06, 0); }
  }
}
const GUESS = [[/表|数据|文档|库|表格/, 'grid'], [/邮|信|消息|通知|聊/, 'tri'], [/付|钱|收款|订单|账|财/, 'disc'], [/分析|统计|广告|投放|增长|报表/, 'bars'], [/店|商城|货|电商/, 'diamond'], [/日历|预约|会议|日程/, 'plus']];
const CYCLE = ['disc', 'tri', 'grid', 'bars', 'diamond', 'plus'];

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  n.append(h('div', 'x3halo'));
  const { r, scene } = stage(n, e.w, e.h), W = e.w, H = e.h;
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const tools = (e.tools || []).map((t, i) => typeof t === 'string' ? { text: t } : t), N = tools.length;
  const used = new Set();
  tools.forEach(t => { let k = t.sym || (GUESS.find(([re]) => re.test(t.text || '')) || [])[1]; if (!k || used.has(k)) k = CYCLE.find(c => !used.has(c)) || 'disc'; used.add(k); t.k = k; });

  // ── 核心：石墨实体 + 顶面渐变玻璃板 + 细亮边 + 主芯片 + 每个工具一格指示灯 + 正面名字
  const CW = 3.2, CHh = 1.2, CD = 2.1;
  const core = new THREE.Group(); scene.add(core);
  const graphite = M(0x1d242d, { roughness: 0.4, metalness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.28 });
  mesh(core, rb(CW, CHh, CD, 0.14, 4), graphite, 0, CHh / 2, 0);
  mesh(core, rb(CW + 0.08, 0.06, CD + 0.08, 0.03), M(0x0d1116, { roughness: 0.5, metalness: 0.3 }), 0, 0.03, 0);   // 底座一圈收边
  const plate = mesh(core, paint(rb(CW - 0.24, 0.05, CD - 0.24, 0.05), (x, y, z, c) => ramp(0.05 + 0.9 * (x / (CW - 0.24) + 0.5) - 0.08 * z, 0.78, c)),
    M(0xffffff, { vertexColors: true, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.2, emissive: 0x86c2b4, emissiveIntensity: 0.05 }), 0, CHh + 0.005, 0);
  const edgeM = M(0xe9fbf4, { roughness: 0.3, emissive: 0xb7e1d1, emissiveIntensity: 0.35 });
  const ew = CW - 0.1, ed = CD - 0.1, et = 0.012;
  for (const sz of [-1, 1]) mesh(core, rb(ew, 0.02, et, 0.005, 1), edgeM, 0, CHh + 0.006, sz * ed / 2, false);
  for (const sx of [-1, 1]) mesh(core, rb(et, 0.02, ed, 0.005, 1), edgeM, sx * ew / 2, CHh + 0.006, 0, false);
  const chipM = M(0xe6f7f1, { roughness: 0.3, clearcoat: 0.9, emissive: 0xa9d8de, emissiveIntensity: 0.1 });
  mesh(core, rb(0.62, 0.1, 0.62, 0.08), chipM, -0.32, CHh + 0.08, 0);
  mesh(core, rb(0.4, 0.04, 0.4, 0.05), M(0xffffff, { roughness: 0.25, emissive: 0xd4ead0, emissiveIntensity: 0.2 }), -0.32, CHh + 0.145, 0);
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) mesh(core, rb(0.06, 0.03, 0.1, 0.01, 1), M(0x7fbcc4), -0.32 + (k - 1.5) * 0.14, CHh + 0.05, s * 0.38, false);
  const cells = tools.map((t, i) => { const cols = N > 3 ? Math.ceil(N / 2) : N, row = N > 3 ? Math.floor(i / cols) : 0, col = N > 3 ? i % cols : i, nr = N > 3 ? 2 : 1;
    const m = M(ramp(i / Math.max(1, N - 1), 0.4).getHex(), { roughness: 0.35, clearcoat: 0.8, emissive: 0xd4ead0, emissiveIntensity: 0 });
    mesh(core, rb(0.22, 0.05, 0.22, 0.04), m, 0.28 + (col - (cols - 1) / 2) * 0.28, CHh + 0.045, (row - (nr - 1) / 2) * 0.3, false); return m; });
  const nameAsp = (CW - 0.3) / (CHh * 0.62);
  const nameM = new THREE.MeshBasicMaterial({ map: nameTex(typeof e.core === 'string' ? e.core : (e.core?.text || ''), nameAsp), transparent: true, depthWrite: false, toneMapped: false });
  const nameP = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.3, CHh * 0.62), nameM); nameP.position.set(0, CHh * 0.5, CD / 2 + 0.004); core.add(nameP);

  // ── 工具：沿一圈椭圆排开（不放在正前方，正面名字不被挡）；颜色按屏幕左→右取色阶
  const sp = e.spread ?? 1, RX = 5.0 * sp, RZ = 3.7 * sp, T = 1.36, TH = 0.32;
  const base = N % 2 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / N;
  const toolsSt = tools.map((t, i) => {
    const a = base + i * 2 * Math.PI / N, px = Math.cos(a) * RX, pz = Math.sin(a) * RZ, tt = clamp(px / (2 * RX) + 0.5);
    const g = new THREE.Group(); g.position.set(px, 0, pz); scene.add(g);
    const inner = new THREE.Group(); g.add(inner);
    const bodyM = M(0xffffff, { vertexColors: true, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.35, emissive: 0x86c2b4, emissiveIntensity: 0, transparent: true });
    mesh(inner, paint(rb(T, TH, T, 0.16, 4), (x, y, z, c) => ramp(clamp(tt + 0.12 * (x / T) - 0.06 * (z / T)), 1, c)), bodyM, 0, TH / 2, 0);
    const tg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    tg.rotation.x = -Math.PI / 2; tg.position.set(px, 0.006, pz); tg.scale.set(T * 2.3, T * 2.3, 1); tg.renderOrder = 2; scene.add(tg);
    const symM = M(0xeef8f4, { roughness: 0.32, clearcoat: 0.9, emissive: 0xd4ead0, emissiveIntensity: 0.05, transparent: true });
    const sg = new THREE.Group(); sg.position.y = TH; sg.scale.setScalar(1.35); inner.add(sg); symbol(sg, t.k, symM);
    // 朝核心一侧的小接口
    const dir = new THREE.Vector3(-px, 0, -pz).normalize();
    const portM = M(0xdff3ee, { roughness: 0.3, emissive: 0xb7e1d1, emissiveIntensity: 0, transparent: true });
    const port = mesh(inner, new THREE.CylinderGeometry(0.06, 0.06, 0.14, 20), portM, dir.x * (T / 2 + 0.03), 0.13, dir.z * (T / 2 + 0.03)); port.rotation.z = Math.PI / 2; port.rotation.y = Math.atan2(-dir.z, dir.x);
    // 连线：工具接口 → 核心侧面接口（射线和核心外框求交）
    const S0 = new THREE.Vector3(px + dir.x * (T / 2 + 0.08), 0.13, pz + dir.z * (T / 2 + 0.08));
    // 接口在核心顶面外沿（亮边上），所以背后的工具连线也看得见
    const ox = -dir.x, oz = -dir.z, k = Math.min(Math.abs(ox) > 1e-6 ? (CW / 2 - 0.2) / Math.abs(ox) : 1e9, Math.abs(oz) > 1e-6 ? (CD / 2 - 0.2) / Math.abs(oz) : 1e9);
    const E0 = new THREE.Vector3(ox * k, CHh + 0.1, oz * k);
    const mid = S0.clone().lerp(E0, 0.45); mid.y = CHh + 0.75;
    const curve = new THREE.QuadraticBezierCurve3(S0, mid, E0), lc = lineCol(tt);
    const tube = mkTube(scene, curve, 0.026, false, lc), glow = mkTube(scene, curve, 0.11, true, lc);
    const sockM = M(0xdff3ee, { roughness: 0.3, emissive: 0xd4ead0, emissiveIntensity: 0 });
    const sock = mesh(core, rb(0.2, 0.1, 0.2, 0.05), sockM, ox * k, CHh + 0.06, oz * k, false); sock.rotation.y = Math.atan2(-oz, ox);
    const lab = h('div', 'x3tag tx-name', esc(t.text)); Object.assign(lab.style, { position: 'absolute', left: '0', top: '0', lineHeight: '1.1' }); n.append(lab);
    return { t, i, a, px, pz, tt, g, inner, bodyM, symM, portM, sockM, tube, glow, lab, lc, tg };
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // 核心底下一片同色淡光（贴地）+ 身后一团柔光（被核心挡住下半）
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = 0.004; floorGlow.scale.set(7.5, 5.2, 1); floorGlow.renderOrder = 2; scene.add(floorGlow);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.set(0, CHh * 0.6, 0); halo.scale.set(4.6, 3.0, 1); halo.renderOrder = 1; scene.add(halo);

  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = RX + 2, key = new THREE.DirectionalLight(0xfff4e2, 2.9); key.position.set(-5, 10, 6.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 40 }); key.shadow.radius = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(6, 3, -6); scene.add(rim);

  // 相机：正交斜俯视；按核心 + 全部工具的包围盒取景，四周给名字留边
  const EL = (e.tilt ?? 34) * Math.PI / 180, yaw = e.yaw ?? 0;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  cam.position.set(Math.sin(yaw) * Math.cos(EL) * 60, 0.4 + Math.sin(EL) * 60, Math.cos(yaw) * Math.cos(EL) * 60); cam.lookAt(0, 0.4, 0); cam.updateMatrixWorld();
  const Rv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), Uv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  const pts = [[CW / 2, 0, CD / 2], [-CW / 2, 0, CD / 2], [CW / 2, CHh + 0.3, -CD / 2], [-CW / 2, CHh + 0.3, -CD / 2]].map(p => new THREE.Vector3(...p));
  for (const o of toolsSt) for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push(new THREE.Vector3(o.px + dx * T / 2, dz < 0 ? TH + 0.1 : 0, o.pz + dz * T / 2));
  for (const p of pts) { const q = p.clone().sub(cam.position), a = q.dot(Rv), b = q.dot(Uv); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const mx = 120, my = 60, s = Math.max((a1 - a0) / (W - 2 * mx), (b1 - b0) / (H - 2 * my)), cx = (a0 + a1) / 2, cy = (b0 + b1) / 2;
  const fr = { cx, cy, hw: W / 2 * s, hh: H / 2 * s };
  return { n, st: { noCenter: true, r, scene, cam, core, plate, edgeM, chipM, cells, nameM, toolsSt, floorGlow, halo, fr, T, TH, CHh, v: new THREE.Vector3(), tmp: new THREE.Color() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, core, plate, edgeM, chipM, cells, nameM, toolsSt, floorGlow, halo, fr, T, TH, CHh, v, tmp } = st, W = e.w, H = e.h, N = toolsSt.length;
  r.domElement.style.opacity = String(ease(l / 6));
  // 时间轴（相对帧）
  const land0 = (e.land ?? e.f0 + 12) - e.f0, stg = e.stagger ?? 9;
  const landAt = i => land0 + i * stg, growAt = i => landAt(i) + 11, doneAt = i => growAt(i) + 16;
  const lastDone = N ? doneAt(N - 1) : 20, tc = (e.charge ?? e.f0 + lastDone + 8) - e.f0;
  const flash = l >= tc ? Math.exp(-(l - tc) / 9) : 0, charged = ease((l - tc) / 5);
  // focus
  const fl = (e.focus || []).map(q => Array.isArray(q) ? q : [q.f, q.idx]);
  let cur = -1, at = -1e9, prev = -1; for (const [sf, ix] of fl) if (f >= sf) { prev = cur; cur = ix; at = sf; }
  const fk = clamp((f - at) / 9), dimK = cur >= 0 ? fk : (prev >= 0 ? 1 - fk : 0);

  // 核心入场 + 充能
  const cin = back(clamp(l / 14)); core.scale.setScalar(Math.max(0.001, 0.82 + 0.18 * cin)); core.position.y = 0.25 * (1 - ease(l / 14));
  const coreOn = mixv(1, 0.62, dimK);   // 聚焦某个工具时，核心暗一档
  plate.material.emissiveIntensity = (0.05 + 0.2 * charged + 0.6 * flash) * coreOn;
  edgeM.emissiveIntensity = (0.12 + 0.3 * charged + 1.0 * flash) * coreOn;
  chipM.emissiveIntensity = (0.1 + 0.35 * charged + 1.2 * flash) * coreOn;
  nameM.opacity = clamp((l - 6) / 10) * mixv(1, 0.7, dimK);
  halo.material.opacity = (0.05 + 0.12 * charged + 0.5 * flash) * coreOn * clamp(l / 12); halo.scale.set(4.6 + 1.4 * flash, 3.0 + 0.9 * flash, 1);
  floorGlow.material.opacity = (0.12 + 0.2 * charged + 0.45 * flash) * coreOn * clamp(l / 12);

  // 涌光：充能前 14 帧，所有线上同时有一道亮光从工具端涌到核心
  const surge = l >= tc - 14 && l < tc + 2 ? clamp((l - (tc - 14)) / 14) : -1;
  for (const o of toolsSt) {
    const i = o.i, la = landAt(i), drop = clamp((l - la) / 13), em = i === cur ? fk : (i === prev ? 1 - fk : 0), dim = dimK * (1 - em);
    // 落位：从上方落下，落地时轻微压扁回弹
    const y = 2.4 * Math.pow(1 - ease(drop), 2) + 0.12 * em, sq = drop >= 1 ? 0 : Math.max(0, Math.sin(clamp((drop - 0.72) / 0.28) * Math.PI)) * 0.1;
    o.g.position.y = y; o.inner.scale.set(1 + sq * 0.5, Math.max(0.001, 1 - sq), 1 + sq * 0.5); o.g.visible = l >= la;
    const op = clamp(drop * 2.2);
    for (const m of [o.bodyM, o.symM, o.portM]) m.opacity = op;
    // 主次：被讲的工具 = 色阶全亮 + 轻微自发光；没讲时中等；其余暗一档
    const kb = mixv(mixv(0.8, 0.42, dim), 1.1, em);
    o.bodyM.color.setScalar(kb); o.bodyM.emissiveIntensity = 0.3 * em;
    o.symM.color.setScalar(mixv(mixv(0.95, 0.6, dim), 1, em)); o.symM.emissiveIntensity = 0.04 + clamp((l - doneAt(i) + 2) / 6) * mixv(mixv(0.28, 0.08, dim), 0.6, em);
    // 连线
    const ga = growAt(i), done = doneAt(i), draw = ease((l - ga) / (done - ga));
    const lit = clamp((l - done) / 8);
    const I = mixv(mixv(0.8, 0.24, dim), 1.5, em) * (1 + 0.35 * flash);
    for (const m of [o.tube, o.glow]) { const U = m.material.uniforms; U.uDraw.value = l < ga ? 0 : draw * 1.001; U.uI.value = I; U.uP.value = lit * mixv(mixv(0.8, 0.18, dim), 1.3, em); U.uPh.value = Math.max(0, l - done) / 46 + i * 0.13; U.uSurge.value = surge; m.visible = l >= ga; }
    o.portM.emissiveIntensity = 0.5 * clamp((l - ga) / 6) * mixv(1, 0.4, dim);
    o.tg.material.opacity = 0.55 * em + 0.18 * flash * clamp((l - done) / 4);
    const arrive = clamp((l - done + 2) / 6);
    o.sockM.emissiveIntensity = arrive * (0.35 + 0.6 * em + 0.8 * flash) * mixv(1, 0.5, dim); o.sockM.color.setScalar(0.2 + 0.8 * arrive);
    cells[i].emissiveIntensity = arrive * (0.25 + 0.55 * charged + 0.9 * flash + 0.6 * em) * mixv(1, 0.45, dim);
    o.em = em; o.dim = dim; o.drop = drop;
  }

  // 相机：轻微推近
  const kz = 1 - 0.05 * ease(l / 210);
  cam.left = fr.cx - fr.hw * kz; cam.right = fr.cx + fr.hw * kz; cam.top = fr.cy + fr.hh * kz; cam.bottom = fr.cy - fr.hh * kz; cam.updateProjectionMatrix();
  r.render(scene, cam);

  // 名称：排在图块外侧（沿“核心 → 工具”的屏幕方向），一行中文，无底板
  const c0 = toScreen(v.set(0, 0.2, 0), cam, W, H);
  for (const o of toolsSt) {
    const s0 = toScreen(v.set(o.px, TH * 0.5, o.pz), cam, W, H);
    let dx = (s0[0] - c0[0]) / W, dy = (s0[1] - c0[1]) / H; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    // 图块在屏幕上的半宽 / 半高
    const sx = toScreen(v.set(o.px + T / 2, TH * 0.5, o.pz), cam, W, H)[0] - s0[0], syT = s0[1] - toScreen(v.set(o.px, TH, o.pz - T / 2), cam, W, H)[1], syB = toScreen(v.set(o.px, 0, o.pz + T / 2), cam, W, H)[1] - s0[1];
    const on = o.em > 0 ? o.em : 0, base = dimK > 0 ? 0 : 0.42, k = Math.max(on, base * (1 - dimK));
    const fs = mixv(40, 56, k);
    // 上下方向为主的放在图块正上 / 正下（居中），左右方向为主的放在正左 / 正右（垂直居中）
    const gap = 16, vert = Math.abs(dy) > 0.55; if (vert) { dx = 0; dy = Math.sign(dy); } else { dx = Math.sign(dx); dy = 0; }
    const ax = s0[0] + dx * (sx + gap), ay = s0[1] + (dy < 0 ? -(syT + gap) : dy > 0 ? syB + gap : 0);
    const [a, m, b] = TXG.map(g => mixc(TXD, g, k));
    const q = clamp((l - landAt(o.i) - 8) / 9);
    Object.assign(o.lab.style, { display: q > 0 ? '' : 'none', fontSize: fs.toFixed(2) + 'px', backgroundImage: `linear-gradient(100deg,rgb(${a}) 0%,rgb(${m}) 55%,rgb(${b}) 100%)`,
      left: ax.toFixed(2) + 'px', top: ay.toFixed(2) + 'px', zIndex: String(on > 0.5 ? 3 : 1),
      transform: `translate(${(-50 + 50 * dx).toFixed(2)}%,${(-50 + 50 * dy).toFixed(2)}%) scale(${(0.7 + 0.3 * ease(q)).toFixed(4)})`,
      filter: `drop-shadow(0 3px 10px rgba(0,0,0,.6))` + (on > 0 ? ` drop-shadow(0 0 22px rgba(169,216,222,${(0.42 * on).toFixed(3)}))` : ''),
      opacity: String((q * (0.62 + 0.38 * k)).toFixed(4)) });
  }
}
