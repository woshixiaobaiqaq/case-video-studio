// scheduleCal：日历定时任务（讲“AI 每天 / 每周按时自己把活干完”：一张实体月历上，排了任务的日子一格格自动点亮打勾，
//   镜头推近其中一天，这一格抬起长成一张磨砂玻璃卡，卡上列出当天自动完成的 2–3 件事）。
// 动作参考 动效模板库 V049（Manus Scheduled Tasks：日历先给全局分布，再推近单个任务看执行结果，motion-4c3e677d）；代码、配色、文案全部自写。
// 画面：一块石墨实体月历斜放在空中（顶边菲涅尔渐隐亮边、面上一层上亮下暗的磨砂光），上面 7 列小方块是一天一格，左上角宋体日期；
//   1) 月历从下方抬起转到斜角，第一秒格子就在；2) 排了任务的日子按日期先后一格格亮起（雾蓝 → 薄荷的中明度实色 + 一圈柔光脉冲），
//      右下角画出一笔打勾；“今天”之后排了任务的日子只留一颗暗的小点（已排期、还没到）；
//   3) 镜头推近被讲的那一天（day），其余格子暗一档；这一格亮到最亮、抬起；4) 一张磨砂玻璃卡从这一格里长出来，迎向镜头停在格子旁边，
//      卡上：日期大字（数字大一档）+ 运行时刻，下面逐行升起当天完成的事，每行前面一笔打勾；卡升起后月历整体再暗一档。
// 逐帧状态只由帧号决定（不累加、不读时钟），可正反 seek；无随机。
// 参数：x,y,w,h；days（排了任务的日期数组，如 [1,2,3,4,7,…]；不写 = 每天）；day（被推近展开的那一天，也是“今天”，之后的排期只留小点）；
//   tasks（当天自动完成的事，2–3 行中文，最多 4 行）；
//   可选：month（月历左上角的月份，如“十二月”，不写不画）、start（1 号是周几，0 = 周一 … 6 = 周日，默认 0）、ndays（本月天数，默认 31）、
//         time（卡上日期右边的运行时刻，如“07:00”）、focus（开始推近的整片帧号，默认 f0+104）、fill（卡宽占元素框宽的比例，默认 0.58）。
// 搭素材：叠加（画布透明，放在素材留白一侧）或垫底（素材压暗虚化，元素居中）。
import { THREE, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const PX = 300;                                   // 贴图里每个场景单位的像素
const TW = 1.0, TH = 0.78, TG = 0.12, TD = 0.09, TR = 0.12;   // 日格宽、高、间距、厚、圆角
const CW = 5.4;                                   // 结果卡宽（场景单位，卡整体再按镜头缩放）
const VFOV = 26;
const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

function rrect(w, hh, r, P = new THREE.Shape(), cx = 0, cy = 0) {
  const x = w / 2, y = hh / 2;
  P.moveTo(cx - x + r, cy - y); P.lineTo(cx + x - r, cy - y); P.absarc(cx + x - r, cy - y + r, r, -Math.PI / 2, 0);
  P.lineTo(cx + x, cy + y - r); P.absarc(cx + x - r, cy + y - r, r, 0, Math.PI / 2);
  P.lineTo(cx - x + r, cy + y); P.absarc(cx - x + r, cy + y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(cx - x, cy - y + r); P.absarc(cx - x + r, cy - y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 亮边：外圆角矩形挖掉内圆角矩形；颜色沿 x 雾蓝 → 薄荷，亮度从左上到右下渐隐（叠加混合，暗处就是透明），不是一圈匀色白框
function ringGeo(w, hh, r, t, lo = 0.08) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 24), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) {
    const u = clamp(P.getX(i) / w + 0.5), v = clamp(P.getY(i) / hh + 0.5);
    const k = lo + (1 - lo) * Math.pow(clamp(0.62 * v + 0.38 * (1 - u) + 0.05), 2.2);
    const c = a.clone().lerp(b, u).multiplyScalar(k); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 圆角板（圆角矩形挤出 + 倒角），顶点色沿 x 渐变
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.05, r * 0.6), g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -(d - bv * 2) / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(c0), b = new THREE.Color(c1);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w + 0.5 + P.getY(i) / hh * 0.15)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
const phys = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.4, transparent: true, ...o });
const basic = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });

let GLOW = null;
const glowTex = () => {
  if (GLOW) return GLOW;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(169,216,222,.6)'); g.addColorStop(0.45, 'rgba(150,181,216,.18)'); g.addColorStop(1, 'rgba(150,181,216,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256); GLOW = new THREE.CanvasTexture(cv); GLOW.colorSpace = THREE.SRGBColorSpace; return GLOW;
};
let SHADOW = null;
const shadowTex = () => {
  if (SHADOW) return SHADOW;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d');
  let g = c.createRadialGradient(256, 256, 0, 256, 256, 230); g.addColorStop(0, 'rgba(150,200,215,.16)'); g.addColorStop(0.5, 'rgba(134,194,180,.04)'); g.addColorStop(1, 'rgba(134,194,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  g = c.createRadialGradient(256, 256, 0, 256, 256, 170); g.addColorStop(0, 'rgba(2,6,10,.9)'); g.addColorStop(0.6, 'rgba(2,6,10,.42)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512); SHADOW = new THREE.CanvasTexture(cv); SHADOW.colorSpace = THREE.SRGBColorSpace; return SHADOW;
};

// 一行字 → 贴图平面（宽高按字量自动定）；serif 且不给 color 时用宋体渐变；big ≠ 1 时开头的数字放大
function textPlane(r, str, { size, serif = true, color, big = 1, maxW = 99, track }) {
  const fs = size * PX, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const m = serif ? String(str).match(/^\s*([+\-]?\d[\d.,:]*[%％+]?)(.*)$/) : null;
  const head = m && big !== 1 ? m[1] : '', tail = m && big !== 1 ? m[2] : String(str);
  const fHead = `400 ${fs * big}px ${TEXT.serif}`, fTail = serif ? `400 ${fs}px ${TEXT.serif}` : `${TEXT.sansWeight} ${fs}px ${TEXT.sans}`;
  const ls = track ?? (serif ? 0 : 0.08);
  c.font = fHead; const hw = head ? c.measureText(head).width + fs * 0.14 : 0; c.font = fTail; c.letterSpacing = `${fs * ls}px`;
  const tw = c.measureText(tail).width, padX = fs * 0.2, Wp = Math.min(maxW * PX, Math.ceil(hw + tw + padX * 2)), Hp = Math.ceil(fs * Math.max(big, 1) * 1.42);
  cv.width = Wp; cv.height = Hp;
  const base = Hp * 0.75;
  const paint = () => {
    if (serif && !color) { const g = c.createLinearGradient(padX, 0, Wp - padX, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; }
    return color || TEXT.note;
  };
  c.textBaseline = 'alphabetic';
  if (head) { c.font = fHead; c.letterSpacing = `${-fs * big * 0.04}px`; c.fillStyle = paint(); c.fillText(head, padX, base); }
  c.font = fTail; c.letterSpacing = `${fs * ls}px`; c.fillStyle = paint(); c.fillText(tail, padX + hw, base, Wp - padX * 2 - hw);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const w = Wp / PX, hh = Hp / PX;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), basic({ map: t, opacity: 0 }));
  return { mesh, w, h: hh, pad: padX / PX };
}

// 一笔打勾：两段细圆头条，按 p（0..1）从左往右画出来；返回 Group 和 set(p, opacity, color)
function tick(size, thick) {
  const g = new THREE.Group(), A = [-0.5, 0.02], B = [-0.16, -0.3], C = [0.5, 0.36];
  const seg = (P, Q) => {
    const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]) * size, geo = new THREE.PlaneGeometry(1, thick); geo.translate(0.5, 0, 0);
    const m = basic({ color: 0xd4ead0, opacity: 0 }), me = new THREE.Mesh(geo, m);
    me.position.set(P[0] * size, P[1] * size, 0); me.rotation.z = Math.atan2(Q[1] - P[1], Q[0] - P[0]); me.userData.len = len; g.add(me);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(thick / 2, 12), m); cap.position.copy(me.position); g.add(cap); me.userData.cap = cap;
    const cap2 = new THREE.Mesh(new THREE.CircleGeometry(thick / 2, 12), m); g.add(cap2); me.userData.cap2 = cap2; me.userData.P = P; me.userData.Q = Q;
    return me;
  };
  const s1 = seg(A, B), s2 = seg(B, C), L1 = s1.userData.len, L2 = s2.userData.len;
  const set = (p, op, col) => {
    const d = clamp(p) * (L1 + L2);
    [[s1, clamp(d / L1)], [s2, clamp((d - L1) / L2)]].forEach(([s, q]) => {
      s.scale.x = Math.max(1e-4, s.userData.len * q); s.visible = q > 0;
      const { P, Q } = s.userData; s.userData.cap2.position.set((P[0] + (Q[0] - P[0]) * q) * size, (P[1] + (Q[1] - P[1]) * q) * size, 0); s.userData.cap2.visible = q > 0;
      s.userData.cap.visible = q > 0; s.material.opacity = op; if (col !== undefined) s.material.color.setHex(col);
    });
  };
  return { g, set };
}

// 磨砂玻璃：第一遍把身后的场景渲到图上，玻璃按法线偏移、圆盘模糊去采样；菲涅尔亮边 + 一点主光高光；颜色沿 x 雾蓝 → 薄荷
const GVS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec2 uSize; uniform vec3 lightV; uniform float uOff, uLift, uOp; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec4 tap(vec2 uv){ vec4 acc = vec4(0.0);
  for (int i = 0; i < 20; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 20.0); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * 0.03 * vec2(res.y / res.x, 1.0)); }
  return acc / 20.0; }
void main(){
  vec3 n = normalize(vN), v = normalize(vV); vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - n.xy * uOff);
  float ndv = max(dot(n, v), 0.0), fres = pow(1.0 - ndv, 2.4);
  float spec = pow(max(dot(n, normalize(lightV + v)), 0.0), 80.0);
  float gx = clamp(vP.x / uSize.x + 0.5, 0.0, 1.0), gy = clamp(vP.y / uSize.y + 0.5, 0.0, 1.0);
  vec3 tint = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), gx);
  vec3 deep = mix(vec3(0.075, 0.16, 0.25), vec3(0.07, 0.2, 0.18), gx);
  vec3 col = acc.rgb * tint * 0.3 + deep * (0.36 + 0.24 * gy) + tint * 0.025 * gy * (0.5 + uLift) + fres * tint * (0.5 + 0.5 * uLift) + spec * vec3(0.9, 1.0, 1.0) + tint * 0.07 * pow(gy, 5.0) * uLift;
  gl_FragColor = vec4(col, uOp * clamp(0.9 + fres + spec, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 日格颜色：亮起 = 中明度实色（按日期在雾蓝 → 薄荷上走），被讲的那天 = 规范浅色
const LIT0 = new THREE.Color(0x2c5680), LIT1 = new THREE.Color(0x2c695f);
const TOP0 = new THREE.Color(0x93c4ee), TOP1 = new THREE.Color(0xc4e8bc);
const BASE = new THREE.Color(0x111b27), BASE_WE = new THREE.Color(0x0d151e);

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  // 推近时月历会超出元素框：四边羽化，避免硬边裁切
  n.style.webkitMaskImage = n.style.maskImage = 'linear-gradient(to right,transparent,#000 8%,#000 92%,transparent),linear-gradient(to bottom,transparent,#000 7%,#000 93%,transparent)';
  n.style.webkitMaskComposite = 'source-in'; n.style.maskComposite = 'intersect';
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 44% 50% at 50% 50%, rgba(150,200,215,.11), rgba(134,194,180,.04) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;

  const ND = Math.round(clamp(e.ndays ?? 31, 28, 31)), ST = Math.round(clamp(e.start ?? 0, 0, 6));
  const days = new Set((Array.isArray(e.days) && e.days.length ? e.days : Array.from({ length: ND }, (_, i) => i + 1)).map(Number).filter(d => d >= 1 && d <= ND));
  const DAY = Math.round(clamp(e.day ?? Math.min(ND, 18), 1, ND)); days.add(DAY);
  const tasks = (Array.isArray(e.tasks) && e.tasks.length ? e.tasks : ['抓取三个平台的新评论 412 条', '整理成今日选题清单', '推送到运营群']).map(String).slice(0, 4);
  const ROWS = Math.ceil((ST + ND) / 7);

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.3); key.position.set(-5, 8, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.0); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 0.9); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 月历板（石墨实体） ----------
  const HEADH = e.month ? 1.25 : 0.72;            // 顶部留给月份 + 星期
  const GW = 7 * TW + 6 * TG, GH = ROWS * TH + (ROWS - 1) * TG;
  const SW = GW + 0.7, SH = GH + HEADH + 0.4, SD = 0.24, SR = 0.34;
  const cal = new THREE.Group(); scene.add(cal);
  const bodyM = phys({ roughness: 0.55, metalness: 0.35, clearcoat: 0.25, clearcoatRoughness: 0.3, envMapIntensity: 0.15 });
  cal.add(new THREE.Mesh(slabGeo(SW, SH, SD, SR, 0x0b1520, 0x0a1b18), bodyM));
  const face = SD / 2;
  const rimM = basic({ vertexColors: true, opacity: 0, blending: THREE.AdditiveBlending });
  const rimMesh = new THREE.Mesh(ringGeo(SW - 0.02, SH - 0.02, SR - 0.01, 0.02), rimM); rimMesh.position.z = face + 0.003; rimMesh.renderOrder = 3; cal.add(rimMesh);
  const sheenCv = document.createElement('canvas'); sheenCv.width = 64; sheenCv.height = 256; { const c = sheenCv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(169,205,239,.08)'); g.addColorStop(0.5, 'rgba(169,216,222,.025)'); g.addColorStop(1, 'rgba(183,225,209,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 256); }
  const sheenT = new THREE.CanvasTexture(sheenCv); sheenT.colorSpace = THREE.SRGBColorSpace;
  const sheen = new THREE.Mesh(new THREE.ShapeGeometry(rrect(SW - 0.06, SH - 0.06, SR - 0.03), 16), basic({ map: sheenT, opacity: 1 }));
  { const uv = sheen.geometry.attributes.uv, P = sheen.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / SW + 0.5, P.getY(i) / SH + 0.5); }
  sheen.position.z = face + 0.002; sheen.renderOrder = 1; cal.add(sheen);
  const gx0 = -GW / 2 + TW / 2, gyTop = SH / 2 - 0.2 - HEADH;          // 第一格中心 x；网格顶边 y
  // 月份 + 星期（贴在板面上，暗一档的灰蓝字；月份宋体）
  const heads = [];
  if (e.month) { const M = textPlane(r, String(e.month), { size: 0.36, color: '#aebccb' }); M.mesh.position.set(-GW / 2 - M.pad + M.w / 2, SH / 2 - 0.2 - 0.3, face + 0.006); M.mesh.renderOrder = 3; cal.add(M.mesh); heads.push([M, 0.8]); }
  WEEK.forEach((s, i) => { const T = textPlane(r, s, { size: 0.2, serif: false, color: i >= 5 ? '#8a99a8' : '#b9c6d2', track: 0 }); T.mesh.position.set(gx0 + i * (TW + TG), gyTop + 0.3, face + 0.006); T.mesh.renderOrder = 3; cal.add(T.mesh); heads.push([T, 0.85]); });

  // ---------- 日格 ----------
  const tileGeo = slabGeo(TW, TH, TD, TR, 0xffffff, 0xffffff), tileRimGeo = ringGeo(TW, TH, TR, 0.012, 0.0);
  const order = [...days].sort((a, b) => a - b), doneList = order.filter(d => d <= DAY), planList = order.filter(d => d > DAY);
  const tiles = [];
  for (let k = 0; k < ROWS * 7; k++) {
    const col = k % 7, row = Math.floor(k / 7), d = k - ST + 1, inMonth = d >= 1 && d <= ND;
    const g = new THREE.Group(); g.position.set(gx0 + col * (TW + TG), gyTop - TH / 2 - row * (TH + TG), face + TD / 2); cal.add(g);
    const m = new THREE.MeshPhysicalMaterial({ color: (col >= 5 ? BASE_WE : BASE).clone(), roughness: 0.5, metalness: 0.25, clearcoat: 0.45, clearcoatRoughness: 0.3, envMapIntensity: 0.18, emissive: 0x000000, transparent: true });
    const tm0 = new THREE.Mesh(tileGeo, m); tm0.renderOrder = 2; g.add(tm0);
    const T = { g, m, col, row, d, inMonth, z0: face + TD / 2, base: (col >= 5 ? BASE_WE : BASE), t: (k % 7) / 6 * 0.5 + (row / Math.max(1, ROWS - 1)) * 0.5 };
    if (inMonth) {
      const num = textPlane(r, String(d), { size: 0.27, color: '#ffffff' });
      num.mesh.position.set(-TW / 2 + 0.07 - num.pad + num.w / 2, TH / 2 - 0.06 - num.h / 2 + 0.03, TD / 2 + 0.004); num.mesh.renderOrder = 4; g.add(num.mesh); T.num = num;
      const tr = new THREE.Mesh(tileRimGeo, basic({ vertexColors: true, opacity: 0, blending: THREE.AdditiveBlending })); tr.position.z = TD / 2 + 0.002; tr.renderOrder = 4; g.add(tr); T.tr = tr;
      T.di = doneList.indexOf(d); T.pi = planList.indexOf(d);
      if (T.di >= 0) {
        const tk = tick(0.36, 0.045); tk.g.position.set(TW / 2 - 0.27, -TH / 2 + 0.24, TD / 2 + 0.008); tk.g.traverse(o => { o.renderOrder = 4; }); g.add(tk.g); T.tk = tk;
        const pg = new THREE.Mesh(new THREE.PlaneGeometry(TW * 2.2, TW * 2.2), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); pg.position.z = TD / 2 + 0.01; pg.renderOrder = 5; g.add(pg); T.pg = pg;
      }
      if (T.pi >= 0) {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), basic({ color: 0x7fbcc4, opacity: 0 })); dot.position.set(TW / 2 - 0.2, -TH / 2 + 0.18, TD / 2 + 0.006); dot.renderOrder = 4; g.add(dot); T.dot = dot;
      }
    }
    tiles.push(T);
  }
  const FT = tiles.find(T => T.d === DAY);

  // ---------- 结果卡（磨砂玻璃 + 日期 + 完成的事） ----------
  const PAD = 0.46, TICKW = 0.5;
  const hd = textPlane(r, `${DAY}日`, { size: 0.42, big: 1.75 });
  const tm = e.time ? textPlane(r, String(e.time), { size: 0.24, serif: false, color: 'rgba(214,222,226,.92)', track: 0.06 }) : null;
  const lines = tasks.map(s => textPlane(r, s, { size: 0.24, serif: false, color: 'rgba(222,230,234,.95)', maxW: CW - PAD * 2 - TICKW + 0.2 }));
  let CH = PAD; const hdY = CH + hd.h / 2 - 0.08; CH += hd.h - 0.02;
  const lineY = lines.map(L => { const y = CH + L.h / 2; CH += L.h * 1.02; return y; });
  CH += PAD - 0.08;
  const CT = 0.2, CR = 0.24;
  const card = new THREE.Group(); scene.add(card);
  const cardGlow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.5, CH * 1.6), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); cardGlow.position.z = -0.4; card.add(cardGlow);
  const glassMat = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
    uniforms: { tScene: { value: null }, res: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(CW, CH) }, lightV: { value: new THREE.Vector3(0, 0, 1) }, uOff: { value: 0.06 }, uLift: { value: 0 }, uOp: { value: 0 } } });
  const glass = new THREE.Mesh(slabGeo(CW, CH, CT, CR, 0xffffff, 0xffffff), glassMat); card.add(glass);
  const cardRim = new THREE.Mesh(ringGeo(CW - 0.01, CH - 0.01, CR - 0.005, 0.016, 0.12), basic({ vertexColors: true, opacity: 0, blending: THREE.AdditiveBlending })); cardRim.position.z = CT / 2 + 0.004; cardRim.renderOrder = 5; card.add(cardRim);
  hd.mesh.position.set(-CW / 2 + PAD - hd.pad + hd.w / 2, CH / 2 - hdY, CT / 2 + 0.01); hd.mesh.renderOrder = 6; hd.y0 = hd.mesh.position.y; card.add(hd.mesh);
  if (tm) { tm.mesh.position.set(CW / 2 - PAD + tm.pad - tm.w / 2, CH / 2 - hdY + 0.02, CT / 2 + 0.01); tm.mesh.renderOrder = 6; tm.y0 = tm.mesh.position.y; card.add(tm.mesh); }
  // 日期下面一根细线（雾蓝 → 薄荷，右端渐隐）
  const sepCv = document.createElement('canvas'); sepCv.width = 512; sepCv.height = 4; { const c = sepCv.getContext('2d'), g = c.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, 'rgba(169,205,239,.55)'); g.addColorStop(0.6, 'rgba(183,225,209,.3)'); g.addColorStop(1, 'rgba(183,225,209,0)'); c.fillStyle = g; c.fillRect(0, 0, 512, 4); }
  const sepT = new THREE.CanvasTexture(sepCv); sepT.colorSpace = THREE.SRGBColorSpace;
  const sepGeo = new THREE.PlaneGeometry(CW - PAD * 2, 0.012); sepGeo.translate((CW - PAD * 2) / 2, 0, 0);
  const sep = new THREE.Mesh(sepGeo, basic({ map: sepT, opacity: 0 })); sep.position.set(-CW / 2 + PAD, CH / 2 - (hdY + hd.h / 2 - 0.12), CT / 2 + 0.008); sep.renderOrder = 6; card.add(sep);
  lines.forEach((L, i) => {
    L.mesh.position.set(-CW / 2 + PAD + TICKW - L.pad + L.w / 2, CH / 2 - lineY[i], CT / 2 + 0.01); L.mesh.renderOrder = 6; L.y0 = L.mesh.position.y; card.add(L.mesh);
    const tk = tick(0.3, 0.04); tk.g.position.set(-CW / 2 + PAD + 0.16, CH / 2 - lineY[i] - 0.03, CT / 2 + 0.012); tk.g.traverse(o => { o.renderOrder = 6; }); card.add(tk.g); L.tk = tk;
  });

  // ---------- 落影 ----------
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(SW * 1.3, SW * 0.32), basic({ map: shadowTex(), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -2; scene.add(shadow);

  // ---------- 镜头：开场整张月历（投影约占框高 80%、宽 70%）；推近后被讲的一格在一侧，卡停在另一侧 ----------
  const asp = W / H, tn = Math.tan(VFOV / 2 * Math.PI / 180);
  const cam = new THREE.PerspectiveCamera(VFOV, asp, 0.1, 300);
  const dist0 = Math.max(SH / (2 * tn * 0.8), SW / (2 * tn * asp * 0.74));
  const camDir = new THREE.Vector3(0.0, 0.08, 1).normalize();
  // 月历静止姿态（推近时用来算终点）
  const restRot = new THREE.Euler(-0.34, 0.2, 0.02, 'YXZ');
  cal.rotation.copy(restRot); cal.position.set(0, 0, 0); cal.updateMatrixWorld(true);
  const ftW = new THREE.Vector3(); FT.g.getWorldPosition(ftW);
  const side = FT.col <= 3 ? 1 : -1;                              // 卡放在格子的哪一侧
  const dist1 = Math.min(dist0 * 0.72, 5.0 / (2 * tn));
  const visW1 = 2 * dist1 * tn * asp;
  const camQ = new THREE.Quaternion(); { const m = new THREE.Matrix4().lookAt(camDir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); camQ.setFromRotationMatrix(m); }
  const camR = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ), camU = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ);
  const tgt1 = ftW.clone().addScaledVector(camR, side * 0.46 * visW1 / 2).addScaledVector(camU, -0.02 * dist1 * tn);
  const cam1 = tgt1.clone().addScaledVector(camDir, dist1);
  // 卡终点：在推近后的镜头前 dc 处，卡宽占框宽 fill，中心在另一侧
  const fill = clamp(e.fill ?? 0.58, 0.3, 0.7), dc = dist1 * 0.5, visWc = 2 * dc * tn * asp, visHc = 2 * dc * tn;
  let sc1 = fill * visWc / CW; sc1 = Math.min(sc1, 0.8 * visHc / CH);
  const endP = cam1.clone().addScaledVector(camDir, -dc).addScaledVector(camR, side * 0.36 * visWc / 2).addScaledVector(camU, 0.02 * visHc);
  const endQ = camQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.03, -side * 0.16, 0, 'YXZ')));

  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, cal, bodyM, rimM, sheen, heads, tiles, FT, doneList, planList, card, cardGlow, glass, glassMat, cardRim, hd, tm, sep, lines,
    shadow, key, rt, dist0, camDir, tgt1, cam1, endP, endQ, sc1, restRot, SH, SW, side,
    v: new THREE.Vector3(), q0: new THREE.Quaternion(), bs: new THREE.Vector2(), c: new THREE.Color() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, cal, bodyM, rimM, sheen, heads, tiles, FT, doneList, card, cardGlow, glass, glassMat, cardRim, hd, tm, sep, lines,
    shadow, key, rt, dist0, camDir, tgt1, cam1, endP, endQ, sc1, restRot, SH, v, q0, bs, c } = st;
  const f0 = e.f0 ?? 0, foc = (e.focus ?? f0 + 104) - f0;
  r.domElement.style.opacity = String(ease(l / 6));

  // 时间轴（相对帧）：点亮 [14, foc-8]；推近 [foc, foc+34]；卡长出 [foc+20, foc+34]；卡迎向镜头 [foc+30, foc+58]
  const nD = Math.max(1, doneList.length), lit0 = 14, step = Math.min(7, Math.max(2.5, (foc - 10 - lit0) / nD));
  const push = 0.5 - 0.5 * Math.cos(Math.PI * clamp((l - foc) / 34));
  const g0 = foc + 20, lift0 = foc + 30, lift1 = foc + 58;
  const gA = clamp((l - g0) / 14), gq = ease(gA), L1 = clamp((l - lift0) / (lift1 - lift0)), lq = 0.5 - 0.5 * Math.cos(Math.PI * L1);
  const dimA = ease((l - foc) / 20), dimB = ease((l - lift0) / 24);          // 推近时其余暗一档；卡起来后整体再暗一档

  // ---------- 月历：入场 + 慢浮 ----------
  const a = ease(l / 22), bob = 0.04 * Math.sin(l / 36) * (1 - push);
  cal.position.set(0, -1.1 * (1 - a) + bob, 0);
  cal.rotation.set(restRot.x - 0.3 * (1 - a), restRot.y + 0.28 * (1 - a), restRot.z, 'YXZ');
  cal.scale.setScalar(0.92 + 0.08 * back(clamp(l / 24)));
  const calK = 1 - 0.35 * dimA - 0.25 * dimB;
  bodyM.color.setScalar(0.5 + 0.5 * calK); bodyM.opacity = a; bodyM.envMapIntensity = 0.5 * calK;
  rimM.opacity = 0.8 * ease((l - 4) / 14) * (0.4 + 0.6 * calK);
  sheen.material.opacity = a * calK;
  heads.forEach(([T, op], i) => { T.mesh.material.opacity = op * ease((l - 4 - i) / 10) * (0.45 + 0.55 * calK); });

  // ---------- 日格 ----------
  tiles.forEach(T => {
    const appear = ease((l - 2 - T.row * 2 - T.col * 0.8) / 10);
    T.g.visible = appear > 0.001;
    const isF = T === FT, hideF = isF ? 1 - gq * (1 - lq) : 1;   // 卡从这一格里长出来时，格子上的字和勾先让开
    let lit = 0, pulse = 0;
    if (T.di >= 0) { const tl = lit0 + T.di * step; lit = ease((l - tl) / 8); pulse = l >= tl ? Math.exp(-Math.pow((l - tl - 5) / 7, 2)) : 0; }
    const focK = isF ? ease((l - foc - 4) / 18) * (1 - 0.5 * dimB) : 0;   // 被讲的那天：推近时亮到最亮，卡起来后让位给卡
    const otherK = isF ? 1 - 0.2 * dimB : 1 - 0.55 * dimA - 0.15 * dimB;   // 其余暗一档
    const lc = LIT0.clone().lerp(LIT1, T.t), tc = TOP0.clone().lerp(TOP1, T.t);
    c.copy(T.base).lerp(lc, lit).lerp(tc, focK).multiplyScalar(isF ? otherK : (lit > 0 ? otherK : 1 - 0.3 * dimA - 0.15 * dimB));
    T.m.color.copy(c);
    T.m.emissive.copy(lc).lerp(tc, focK).multiplyScalar((0.16 * lit + 0.22 * focK + 0.3 * pulse) * otherK);
    T.m.opacity = appear;
    if (!T.inMonth) T.m.color.multiplyScalar(0.55);
    T.g.position.z = T.z0 + 0.07 * pulse + (isF ? 0.25 * focK * (1 - gq * 0.6) : 0);
    T.g.scale.setScalar(1 + 0.05 * pulse + (isF ? 0.06 * focK : 0));
    if (T.num) {
      const nb = T.inMonth ? (0.42 + 0.4 * lit + 0.18 * focK) : 0;
      T.num.mesh.material.opacity = hideF * appear * nb * (isF ? 1 : (lit > 0 ? otherK : 1 - 0.4 * dimA - 0.2 * dimB));
      T.num.mesh.material.color.setHex(focK > 0.5 ? 0x0f2233 : 0xffffff);
      T.tr.material.opacity = appear * (0.35 + 0.5 * lit + 0.6 * focK) * (isF ? 1 : otherK * (lit > 0 ? 1 : 0.6));
    }
    if (T.tk) {
      const tl = lit0 + T.di * step;
      T.tk.set(ease((l - tl - 2) / 9), (0.9 * (isF ? 1 : otherK)) * appear * hideF, focK > 0.5 ? 0x14324a : 0xd4ead0);
      T.pg.material.opacity = 0.75 * pulse;
      T.pg.scale.setScalar(0.7 + 0.5 * clamp((l - (lit0 + T.di * step)) / 14));
    }
    if (T.dot) T.dot.material.opacity = appear * 0.55 * ease((l - lit0 - 6) / 12) * (1 - 0.5 * dimA);
  });

  // ---------- 镜头 ----------
  const p0 = new THREE.Vector3().addScaledVector(camDir, dist0);
  cam.position.copy(p0).lerp(cam1, push);
  const tgt = new THREE.Vector3().lerp(tgt1, push);
  cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.updateMatrixWorld();

  // ---------- 卡：从格子里长出来 → 迎向镜头停在格子旁边 ----------
  cal.updateMatrixWorld(true);
  FT.g.getWorldPosition(v); FT.g.getWorldQuaternion(q0);
  const s0 = 0.92 * 1.0 / 5.4;                                     // 起点：卡宽约等于一格
  const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(q0);
  card.position.copy(v).addScaledVector(nrm, 0.2 + 0.15 * gq).lerp(endP, lq);
  card.position.addScaledVector(nrm, 0.8 * Math.sin(Math.PI * lq));
  card.position.y += 0.03 * Math.sin(l / 40) * lq;
  card.quaternion.copy(q0).slerp(endQ, lq);
  const s = s0 + (sc1 - s0) * ease(L1 * 1.05);
  card.visible = gA > 0;
  card.scale.set(s * Math.max(0.001, 0.4 + 0.6 * gq), s * Math.max(0.001, 0.25 + 0.75 * gq), s);
  glassMat.uniforms.uOp.value = ease(gA * 1.3);
  glassMat.uniforms.uLift.value = lq;
  cardRim.material.opacity = (0.55 + 0.45 * lq) * ease(gA * 1.3);
  cardGlow.material.opacity = 0.8 * ease((l - lift0 - 6) / 20);
  const t0 = lift1 - 10;
  hd.mesh.material.opacity = ease((l - t0 + 6) / 10); hd.mesh.position.y = hd.y0 - 0.1 * (1 - hd.mesh.material.opacity);
  if (tm) { const q = ease((l - t0) / 10); tm.mesh.material.opacity = q; tm.mesh.position.y = tm.y0 - 0.1 * (1 - q); }
  sep.material.opacity = ease((l - t0 - 2) / 12); sep.scale.x = Math.max(1e-3, ease((l - t0 - 2) / 14));
  lines.forEach((L, i) => {
    const q = ease((l - t0 - 6 - i * 8) / 12); L.mesh.material.opacity = q; L.mesh.position.y = L.y0 - 0.12 * (1 - q);
    L.tk.set(ease((l - t0 - 10 - i * 8) / 9), q);
  });

  // ---------- 落影 ----------
  shadow.position.set(0.3, -SH / 2 - 0.5, -0.6);
  shadow.material.opacity = a * (0.85 - 0.3 * dimA);

  // ---------- 渲染：第一遍不带玻璃卡，渲到图上给玻璃采样；第二遍正式画面 ----------
  r.getDrawingBufferSize(bs);
  if (rt.width !== bs.x || rt.height !== bs.y) rt.setSize(bs.x, bs.y);
  glassMat.uniforms.res.value.copy(bs); glassMat.uniforms.tScene.value = rt.texture;
  v.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse); glassMat.uniforms.lightV.value.copy(v);
  const cv = card.visible;
  if (cv) { card.visible = false; r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null); card.visible = true; }
  r.render(scene, cam);
}
