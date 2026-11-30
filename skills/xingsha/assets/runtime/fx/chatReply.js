// chatReply：AI 对话出结果（讲“跟 AI 说一句话，它就把活干完了”：用户一句需求 → AI 想一下 → 结果卡从对话里升起成为主角）。
// 动作参考 动效模板库 模板 V047（Manus 聊天出成果卡）与 Claude Duet（请求 → 结果卡）的节奏和构图；代码、配色、文案全部自写。
// 画面：一块石墨实体对话面板斜浮在空中（细亮边、雾蓝 → 薄荷的暗色渐变、底部一条输入槽），脚下一片柔和落影；
//   1) 面板入场（从下方抬起、转到斜角）；2) 用户气泡从右侧推入，气泡上是宋体渐变的一句中文需求；
//   3) AI 侧（左边一颗发光小球）出现思考气泡，三颗光点依次呼吸（不用转圈图标）；
//   4) 思考气泡在对话里长成一张结果卡，随后离开面板、迎向镜头放大成为画面主角：卡是磨砂玻璃（自写折射：先把身后场景渲到图上，
//      玻璃按法线偏移 + 圆盘模糊去采样）、边缘一圈菲涅尔亮边、背后一层同色柔光；卡上逐行升起结果（第一行宋体渐变大字，
//      开头的数字再放大一档；其余行苹方细体浅灰），若第一行以 2–8 的整数开头，卡底再排一行同数量的竖版小卡（每条短视频一张）。
//   5) 卡离开以后，面板、气泡、文字整体暗一档并略后退；对话里留下一块暗的卡片落脚印。
// 逐帧状态只由帧号决定（不累加、不读时钟），可正反 seek；无随机。
// 参数：x,y,w,h；ask（用户的一句话）；reply（结果卡行数组，2–3 行最好；第一行写结论，如“5 条短视频 · 已生成”）；
//   可选：focus（结果卡开始升起的整片帧号，默认 f0+108）、askAt（用户气泡推入帧，默认 f0+20）、think（思考光点出现帧，默认 f0+50）、
//         thumbs（卡底竖版小卡数量，0 = 不画；默认取 reply[0] 开头的整数，2–8 之间才画）、fill（结果卡宽占元素框宽的比例，默认 0.5）。
// 搭素材：叠加（画布透明，放在素材留白一侧）或垫底（素材压暗虚化，元素居中）。
import { THREE, clamp, ease, back, h, stage, TEXT } from '../three3d.js';

const PX = 300;                        // 贴图里每个场景单位的像素
const PW = 7.0, PH = 4.6, PD = 0.2, PR = 0.36;   // 面板宽、高、厚、圆角
const CW = 5.2;                        // 结果卡宽（场景单位）
const VFOV = 26;

function rrect(w, hh, r, P = new THREE.Shape(), cx = 0, cy = 0) {
  const x = w / 2, y = hh / 2;
  P.moveTo(cx - x + r, cy - y); P.lineTo(cx + x - r, cy - y); P.absarc(cx + x - r, cy - y + r, r, -Math.PI / 2, 0);
  P.lineTo(cx + x, cy + y - r); P.absarc(cx + x - r, cy + y - r, r, 0, Math.PI / 2);
  P.lineTo(cx - x + r, cy + y); P.absarc(cx - x + r, cy + y - r, r, Math.PI / 2, Math.PI);
  P.lineTo(cx - x, cy - y + r); P.absarc(cx - x + r, cy - y + r, r, Math.PI, Math.PI * 1.5);
  return P;
}
// 细亮边：外圆角矩形挖掉内圆角矩形；顶点色沿 x 从雾蓝过渡到薄荷
function ringGeo(w, hh, r, t) {
  const s = rrect(w, hh, r); s.holes.push(rrect(w - t * 2, hh - t * 2, Math.max(0.001, r - t), new THREE.Path()));
  const g = new THREE.ShapeGeometry(s, 24), P = g.attributes.position, C = new Float32Array(P.count * 3);
  const a = new THREE.Color(0xa9cdef), b = new THREE.Color(0xd4ead0);
  for (let i = 0; i < P.count; i++) { const c = a.clone().lerp(b, clamp(P.getX(i) / w + 0.5)); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// 圆角板（圆角矩形挤出 + 倒角，2D 圆角和厚度互不牵制），顶点色沿 x 渐变（两端颜色给定）
function slabGeo(w, hh, d, r, c0, c1) {
  const bv = Math.min(d * 0.42, 0.05, r * 0.6), g = new THREE.ExtrudeGeometry(rrect(w - bv * 2, hh - bv * 2, Math.max(0.005, r - bv)), { depth: Math.max(0.001, d - bv * 2), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 16 });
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
  let g = c.createRadialGradient(256, 256, 0, 256, 256, 230); g.addColorStop(0, 'rgba(150,200,215,.2)'); g.addColorStop(0.5, 'rgba(134,194,180,.05)'); g.addColorStop(1, 'rgba(134,194,180,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  g = c.createRadialGradient(256, 256, 0, 256, 256, 170); g.addColorStop(0, 'rgba(2,6,10,.92)'); g.addColorStop(0.6, 'rgba(2,6,10,.45)'); g.addColorStop(1, 'rgba(2,6,10,0)');
  c.fillStyle = g; c.fillRect(0, 0, 512, 512); SHADOW = new THREE.CanvasTexture(cv); SHADOW.colorSpace = THREE.SRGBColorSpace; return SHADOW;
};

// 一行字 → 贴图平面（宽高按字量自动定；返回 mesh 和场景单位宽高）
function textPlane(r, str, { size, serif = true, color, big = 1, maxW = 99 }) {
  const fs = size * PX, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const m = serif ? String(str).match(/^\s*([+\-]?\d[\d.,]*[%％+]?)(.*)$/) : null;
  const head = m && big !== 1 ? m[1] : '', tail = m && big !== 1 ? m[2] : String(str);
  const fHead = `400 ${fs * big}px ${TEXT.serif}`, fTail = serif ? `400 ${fs}px ${TEXT.serif}` : `${TEXT.sansWeight} ${fs}px ${TEXT.sans}`;
  c.font = fHead; const hw = head ? c.measureText(head).width + fs * 0.12 : 0; c.font = fTail; c.letterSpacing = serif ? '0px' : `${fs * 0.1}px`;
  const tw = c.measureText(tail).width, padX = fs * 0.2, Wp = Math.min(maxW * PX, Math.ceil(hw + tw + padX * 2)), Hp = Math.ceil(fs * Math.max(big, 1) * 1.45);
  cv.width = Wp; cv.height = Hp;
  const base = Hp * 0.74;
  const paint = () => {
    if (serif && !color) { const g = c.createLinearGradient(padX, 0, Wp - padX, 0); g.addColorStop(0, TEXT.grad[0]); g.addColorStop(0.55, TEXT.grad[1]); g.addColorStop(1, TEXT.grad[2]); return g; }
    return color || TEXT.note;
  };
  c.textBaseline = 'alphabetic';
  if (head) { c.font = fHead; c.letterSpacing = `${-fs * big * 0.04}px`; c.fillStyle = paint(); c.fillText(head, padX, base); }
  c.font = fTail; c.letterSpacing = serif ? '0px' : `${fs * 0.1}px`; c.fillStyle = paint(); c.fillText(tail, padX + hw, base, Wp - padX * 2 - hw);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  const w = Wp / PX, hh = Hp / PX;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), basic({ map: t, opacity: 0 }));
  return { mesh, w, h: hh, pad: padX / PX };
}

// 磨砂玻璃：第一遍把身后的场景渲到图上，玻璃按法线偏移、圆盘模糊去采样；菲涅尔亮边 + 一点主光高光；颜色沿 x 雾蓝 → 薄荷
const GVS = `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const GFS = `uniform sampler2D tScene; uniform vec2 res; uniform vec2 uSize; uniform vec3 lightV; uniform float uOff, uLift, uOp; varying vec3 vN; varying vec3 vV; varying vec3 vP;
vec4 tap(vec2 uv){ vec4 acc = vec4(0.0);
  for (int i = 0; i < 20; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 20.0); acc += texture2D(tScene, uv + vec2(cos(a), sin(a)) * rr * 0.012 * vec2(res.y / res.x, 1.0)); }
  return acc / 20.0; }
void main(){
  vec3 n = normalize(vN), v = normalize(vV); vec2 uv = gl_FragCoord.xy / res;
  vec4 acc = tap(uv - n.xy * uOff);
  float ndv = max(dot(n, v), 0.0), fres = pow(1.0 - ndv, 2.4);
  float spec = pow(max(dot(n, normalize(lightV + v)), 0.0), 80.0);
  float gx = clamp(vP.x / uSize.x + 0.5, 0.0, 1.0), gy = clamp(vP.y / uSize.y + 0.5, 0.0, 1.0);
  vec3 tint = mix(vec3(0.59, 0.71, 0.85), vec3(0.72, 0.88, 0.82), gx);
  vec3 deep = mix(vec3(0.075, 0.16, 0.25), vec3(0.07, 0.2, 0.18), gx);
  // 注意：ACES 色调映射会先乘 曝光/0.6，这里的值要按线性暗值给
  vec3 col = acc.rgb * tint * 0.45 + deep * (0.3 + 0.22 * gy) + tint * 0.025 * gy * (0.5 + uLift) + fres * tint * (0.5 + 0.5 * uLift) + spec * vec3(0.9, 1.0, 1.0) + tint * 0.07 * pow(gy, 5.0) * uLift;
  gl_FragColor = vec4(col, uOp * clamp(0.82 + fres + spec, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function build(e) {
  const W = e.w, H = e.h;
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: W + 'px', height: H + 'px' });
  const halo = h('div'); Object.assign(halo.style, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none',
    background: 'radial-gradient(ellipse 42% 50% at 50% 48%, rgba(150,200,215,.12), rgba(134,194,180,.045) 55%, rgba(0,0,0,0) 74%)' });
  const { r, scene } = stage(n, W, H);
  n.insertBefore(halo, r.domElement);
  r.toneMappingExposure = 1.05;
  const ask = String(e.ask ?? '帮我把这条播客剪成 5 条短视频');
  const reply = (Array.isArray(e.reply) && e.reply.length ? e.reply : ['5 条短视频 · 已生成']).map(String).slice(0, 4);
  const lead = parseInt((reply[0].match(/^\s*(\d+)/) || [])[1], 10);
  const NT = Math.round(clamp(e.thumbs ?? (lead >= 2 && lead <= 8 ? lead : 0), 0, 8));

  // ---------- 灯 ----------
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.4); key.position.set(-5, 7, 9); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.2); rim.position.set(7, 3, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xa9e0d2, 1.0); rim2.position.set(-7, -2, -2); scene.add(rim2);

  // ---------- 面板（石墨实体 + 细亮边 + 输入槽） ----------
  const panel = new THREE.Group(); scene.add(panel);
  const bodyM = phys({ roughness: 0.42, metalness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.32, envMapIntensity: 0.5 });
  const body = new THREE.Mesh(slabGeo(PW, PH, PD, PR, 0x1a2c42, 0x183a37), bodyM); panel.add(body);
  const face = PD / 2;
  const rimM = basic({ vertexColors: true, opacity: 0 });
  const rimMesh = new THREE.Mesh(ringGeo(PW - 0.02, PH - 0.02, PR - 0.01, 0.018), rimM); rimMesh.position.z = face + 0.003; panel.add(rimMesh);
  // 面上一层很淡的同色亮面（磨砂感：上亮下暗）
  const sheenCv = document.createElement('canvas'); sheenCv.width = 64; sheenCv.height = 256; { const c = sheenCv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(169,205,239,.13)'); g.addColorStop(0.5, 'rgba(169,216,222,.04)'); g.addColorStop(1, 'rgba(183,225,209,.0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 256); }
  const sheenT = new THREE.CanvasTexture(sheenCv); sheenT.colorSpace = THREE.SRGBColorSpace;
  const sheen = new THREE.Mesh(new THREE.ShapeGeometry(rrect(PW - 0.06, PH - 0.06, PR - 0.03), 20), basic({ map: sheenT, opacity: 1 }));
  { const uv = sheen.geometry.attributes.uv, P = sheen.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / PW + 0.5, P.getY(i) / PH + 0.5); }
  sheen.position.z = face + 0.002; panel.add(sheen);
  // 输入槽：面板底部一条下凹的暗槽，右端一颗发送键
  const slotW = PW - 0.8, slotH = 0.5, slotY = -PH / 2 + 0.5;
  const slot = new THREE.Mesh(slabGeo(slotW, slotH, 0.04, 0.2, 0x0b131c, 0x0b1716), phys({ roughness: 0.6, metalness: 0.2, clearcoat: 0.2 })); slot.position.set(0, slotY, face + 0.005); panel.add(slot);
  const slotRim = new THREE.Mesh(ringGeo(slotW, slotH, 0.2, 0.01), basic({ vertexColors: true, opacity: 0 })); slotRim.position.set(0, slotY, face + 0.028); panel.add(slotRim);
  const sendM = new THREE.MeshPhysicalMaterial({ color: 0x86c2b4, roughness: 0.35, metalness: 0.1, clearcoat: 1, emissive: 0x6fb5a0, emissiveIntensity: 0.25, transparent: true });
  const send = new THREE.Mesh(new THREE.SphereGeometry(0.15, 32, 16), sendM); send.scale.z = 0.4; send.position.set(slotW / 2 - 0.3, slotY, face + 0.06); panel.add(send);

  // ---------- 用户气泡（右侧，雾蓝渐变暗色板 + 宋体渐变一句话） ----------
  const askT = textPlane(r, ask, { size: 0.27, maxW: PW * 0.66 });
  const ubW = askT.w + 0.3, ubH = 0.72, ubX = PW / 2 - 0.42 - ubW / 2, ubY = PH / 2 - 0.42 - ubH / 2;
  const ub = new THREE.Group(); ub.position.set(ubX, ubY, face + 0.05); panel.add(ub);
  const ubM = phys({ roughness: 0.36, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.25, envMapIntensity: 0.6, emissive: 0x0d2238, emissiveIntensity: 0.6 });
  ub.add(new THREE.Mesh(slabGeo(ubW, ubH, 0.08, 0.2, 0x2c5482, 0x2b5f74), ubM));
  const ubRim = new THREE.Mesh(ringGeo(ubW, ubH, 0.2, 0.012), basic({ vertexColors: true, opacity: 0 })); ubRim.position.z = 0.042; ub.add(ubRim);
  askT.mesh.position.z = 0.045; askT.mesh.renderOrder = 4; ub.add(askT.mesh);

  // ---------- AI 侧：发光小球 + 思考气泡（三颗光点） ----------
  const aiY = ubY - ubH / 2 - 0.62, orbX = -PW / 2 + 0.6;
  const orbM = new THREE.MeshPhysicalMaterial({ color: 0x93c4ee, roughness: 0.3, metalness: 0.05, clearcoat: 1, emissive: 0x7fbcc4, emissiveIntensity: 0.35, transparent: true });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 48, 24), orbM); orb.position.set(orbX, aiY, face + 0.2); panel.add(orb);
  const orbGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); orbGlow.position.set(orbX, aiY, face + 0.01); panel.add(orbGlow);
  const tbW = 1.3, tbH = 0.62, tbX = orbX + 0.38 + tbW / 2;
  const tb = new THREE.Group(); tb.position.set(tbX, aiY, face + 0.05); panel.add(tb);
  const tbM = phys({ roughness: 0.4, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.3, envMapIntensity: 0.6, emissive: 0x0b2624, emissiveIntensity: 0.6 });
  tb.add(new THREE.Mesh(slabGeo(tbW, tbH, 0.08, 0.2, 0x234a52, 0x22504a), tbM));
  const tbRim = new THREE.Mesh(ringGeo(tbW, tbH, 0.2, 0.012), basic({ vertexColors: true, opacity: 0 })); tbRim.position.z = 0.042; tb.add(tbRim);
  const dots = [0, 1, 2].map(i => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xa9cdef).lerp(new THREE.Color(0xd4ead0), i / 2), transparent: true, toneMapped: false });
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 12), m); d.position.set((i - 1) * 0.3, 0, 0.07); tb.add(d);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); g.position.set((i - 1) * 0.3, 0, 0.06); tb.add(g);
    return { d, g };
  });
  // 卡片在对话里的落脚处（卡飞走后留下一块暗印）
  const inW = Math.min(PW - 1.6, 3.0), inS = inW / CW, inX = orbX + 0.38 + inW / 2;

  // ---------- 结果卡（磨砂玻璃 + 文字行 + 竖版小卡） ----------
  const PAD = 0.44;
  const lines = reply.map((s, i) => textPlane(r, s, i === 0 ? { size: 0.4, big: 1.9, maxW: CW - PAD * 2 + 0.3 } : { size: 0.2, serif: false, color: 'rgba(214,222,226,.9)', maxW: CW - PAD * 2 + 0.3 }));
  const thW = 0.56, thH = 0.98, thG = 0.16;
  let CH = PAD; const lineY = [];
  lines.forEach((L, i) => { const y = CH + L.h / 2 - (i === 0 ? 0.08 : 0); lineY.push(y); CH += (i === 0 ? L.h - 0.12 : L.h * 0.92); });
  if (NT) { CH += 0.22; var thTop = CH; CH += thH; }
  CH += PAD;
  const CT = 0.2, CR = 0.22;
  const card = new THREE.Group(); scene.add(card);
  const cardGlow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.45, CH * 1.45), basic({ map: glowTex(), opacity: 0, blending: THREE.AdditiveBlending })); cardGlow.position.z = -0.4; card.add(cardGlow);
  const glassMat = new THREE.ShaderMaterial({ vertexShader: GVS, fragmentShader: GFS, transparent: true,
    uniforms: { tScene: { value: null }, res: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(CW, CH) }, lightV: { value: new THREE.Vector3(0, 0, 1) }, uOff: { value: 0.06 }, uLift: { value: 0 }, uOp: { value: 0 } } });
  const glass = new THREE.Mesh(slabGeo(CW, CH, CT, CR, 0xffffff, 0xffffff), glassMat); card.add(glass);
  const cardRim = new THREE.Mesh(ringGeo(CW - 0.01, CH - 0.01, CR - 0.005, 0.014), basic({ vertexColors: true, opacity: 0 })); cardRim.position.z = CT / 2 + 0.004; card.add(cardRim);
  lines.forEach((L, i) => { L.mesh.position.set(-CW / 2 + PAD - L.pad + L.w / 2, CH / 2 - lineY[i], CT / 2 + 0.01); L.mesh.renderOrder = 6; L.y0 = L.mesh.position.y; card.add(L.mesh); });
  const thumbs = [];
  for (let i = 0; i < NT; i++) {
    const t = (i + 0.5) / NT, c1 = new THREE.Color(0x5f8fc6).lerp(new THREE.Color(0x6fb5a0), t), c0 = new THREE.Color(0x1c3a5c).lerp(new THREE.Color(0x1b4a44), t);
    const g = new THREE.Group(); g.position.set(-CW / 2 + PAD + thW / 2 + i * (thW + thG), CH / 2 - thTop - thH / 2, CT / 2 + 0.03); card.add(g);
    const m = phys({ roughness: 0.55, metalness: 0.08, clearcoat: 0.4, envMapIntensity: 0.5, opacity: 0 });
    const geo = slabGeo(thW, thH, 0.05, 0.07, c1.getHex(), c0.getHex()); { const P = geo.attributes.position, C = geo.attributes.color; for (let k = 0; k < P.count; k++) { const yy = clamp(P.getY(k) / thH + 0.5), cc = c0.clone().lerp(c1, yy); C.setXYZ(k, cc.r, cc.g, cc.b); } }
    g.add(new THREE.Mesh(geo, m));
    const tr = new THREE.Mesh(ringGeo(thW, thH, 0.07, 0.008), basic({ vertexColors: true, opacity: 0 })); tr.position.z = 0.027; g.add(tr);
    // 每张小卡下沿一条细字幕条（代表“带字幕的成片”）
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(thW * 0.62, 0.035), basic({ color: 0xf2fbf7, opacity: 0 })); bar.position.set(0, -thH * 0.3, 0.03); g.add(bar);
    thumbs.push({ g, m, bar, tr });
  }

  const inH = CH * inS, footY = aiY + tbH / 2 - inH / 2;
  const foot = new THREE.Mesh(new THREE.ShapeGeometry(rrect(inW, inH, 0.16), 20), basic({ color: 0x9ec4d8, opacity: 0 })); foot.position.set(inX, footY, face + 0.004); panel.add(foot);
  const footRim = new THREE.Mesh(ringGeo(inW, inH, 0.16, 0.01), basic({ vertexColors: true, opacity: 0 })); footRim.position.set(inX, footY, face + 0.005); panel.add(footRim);

  // ---------- 落地阴影 ----------
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(PW * 1.25, PW * 0.28), basic({ map: shadowTex(), opacity: 0 })); shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = -2; scene.add(shadow);

  // ---------- 镜头：面板投影约占元素框高 78%、宽 64% ----------
  const cam = new THREE.PerspectiveCamera(VFOV, W / H, 0.1, 200), tn = Math.tan(VFOV / 2 * Math.PI / 180), asp = W / H;
  const dist = Math.max(PH / (2 * tn * 0.84), PW / (2 * tn * asp * 0.72));
  cam.position.set(0, 0.55, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  // 结果卡的终点：卡宽占元素框宽 fill，且卡高不超过框高 80%
  const fill = clamp(e.fill ?? 0.6, 0.3, 0.75), yawC = 0.14;
  const dc = Math.max(CW * Math.cos(yawC) / (2 * tn * asp * fill), CH / (2 * tn * 0.8));
  const camDir = new THREE.Vector3(0, -0.55, -dist).normalize();
  const endP = cam.position.clone().addScaledVector(camDir, dc); endP.x += 0.1 * dc * tn * asp * 2; endP.y -= 0.02 * dc * tn * 2;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  return { n, st: { noCenter: true, is3d: true, r, scene, cam, dist, panel, bodyM, rimM, sheen, slotRim, sendM, send, ub, ubM, ubRim, askT, orb, orbM, orbGlow, tb, tbM, tbRim, dots, foot, footRim,
    card, cardGlow, glass, glassMat, cardRim, lines, thumbs, shadow, key, rt, endP, CH, inW, inS, inX, aiY, tbX, ubX, face, CT, footY,
    v: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), e3: new THREE.Euler(), bs: new THREE.Vector2() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, panel, bodyM, rimM, sheen, slotRim, sendM, send, ub, ubM, ubRim, askT, orb, orbM, orbGlow, tb, tbM, tbRim, dots, foot, footRim,
    card, cardGlow, glass, glassMat, cardRim, lines, thumbs, shadow, key, rt, endP, CH, inW, inS, inX, aiY, tbX, face, CT, footY, v, q0, q1, e3, bs } = st;
  const f0 = e.f0 ?? 0, askAt = (e.askAt ?? f0 + 20) - f0, think = (e.think ?? f0 + 50) - f0, foc = (e.focus ?? f0 + 108) - f0;
  // 时间轴（相对帧）：grow = 思考气泡在对话里长成卡；lift = 卡离开面板迎向镜头
  const g0 = foc - 16, lift0 = foc, lift1 = foc + 30;
  r.domElement.style.opacity = String(ease(l / 8));

  // ---------- 面板：入场 + 慢浮；卡飞走后暗一档、略后退 ----------
  const a = ease(l / 24), dk = ease((l - lift0) / 22);
  const bob = 0.05 * Math.sin(l / 34);
  panel.position.set(-0.35 - 0.9 * dk, -0.9 * (1 - a) + bob + 0.2 * dk, -1.4 * dk);
  panel.rotation.set(-0.08 - 0.22 * (1 - a), 0.34 + 0.32 * (1 - a) + 0.04 * dk, 0.015, 'YXZ');
  panel.scale.setScalar(0.9 + 0.1 * back(clamp(l / 26)));
  const dimK = 1 - 0.6 * dk;                                    // 其余元素暗一档
  bodyM.color.setScalar(0.55 + 0.45 * dimK); bodyM.opacity = a; bodyM.envMapIntensity = 0.5 * dimK;
  rimM.opacity = 0.62 * ease((l - 6) / 14) * (0.5 + 0.5 * dimK);
  sheen.material.opacity = a * dimK;
  slotRim.material.opacity = 0.32 * ease((l - 10) / 12) * dimK;
  // 发送键：用户气泡推入时亮一下
  const sendFlash = Math.exp(-Math.pow((l - askAt + 2) / 5, 2));
  sendM.color.setHex(0x86c2b4).multiplyScalar(0.35 + 0.65 * dimK); sendM.emissiveIntensity = (0.25 + 1.4 * sendFlash) * dimK; sendM.opacity = a * (0.55 + 0.45 * dimK); send.scale.set(1 + 0.25 * sendFlash, 1 + 0.25 * sendFlash, 0.4);

  // ---------- 用户气泡：从右侧推入 ----------
  const ua = clamp((l - askAt) / 14), uq = ease(ua);
  ub.visible = ua > 0;
  ub.position.x = st.ubX + 2.2 * (1 - uq); ub.scale.setScalar(0.9 + 0.1 * back(ua));
  ubM.opacity = uq * (0.25 + 0.75 * dimK * dimK); ubRim.material.opacity = 0.5 * uq * dimK * dimK;
  askT.mesh.material.opacity = ease((l - askAt - 6) / 10) * (0.2 + 0.8 * dimK * dimK);

  // ---------- AI：小球亮起，思考气泡 + 三颗光点依次呼吸 ----------
  const oa = ease((l - think + 8) / 12);
  orb.visible = oa > 0.001; orb.scale.setScalar(Math.max(0.01, back(clamp((l - think + 8) / 12))));
  const thinking = clamp((l - think) / 6) * (1 - clamp((l - g0) / 8));
  orbM.color.setHex(0x93c4ee).multiplyScalar(0.35 + 0.65 * dimK); orbM.emissiveIntensity = (0.3 + 0.35 * thinking * (0.5 + 0.5 * Math.sin((l - think) / 9))) * dimK; orbM.opacity = oa * (0.6 + 0.4 * dimK);
  orbGlow.material.opacity = oa * (0.25 + 0.3 * thinking) * dimK;
  const ta = clamp((l - think) / 10), tgone = clamp((l - g0) / 6);
  tb.visible = ta > 0 && tgone < 1;
  tb.scale.set(Math.max(0.01, back(ta)) * (1 + 0.3 * tgone), Math.max(0.01, back(ta)), 1);
  tbM.opacity = ease(ta) * (1 - tgone); tbRim.material.opacity = 0.5 * ease(ta) * (1 - tgone);
  dots.forEach((D, i) => {
    const ph = (l - think - 6 - i * 6) / 30 * Math.PI * 2, b = (l - think - 6 - i * 6) >= 0 ? 0.5 - 0.5 * Math.cos(ph) : 0;   // 一颗接一颗呼吸，周期 1 秒
    const on = clamp((l - think - 4) / 6) * (1 - tgone);
    D.d.material.opacity = on * (0.35 + 0.65 * b); D.d.scale.setScalar(0.8 + 0.35 * b);
    D.g.material.opacity = on * 0.8 * b;
  });

  // ---------- 结果卡：在对话里长出来 → 离开面板迎向镜头 ----------
  panel.updateMatrixWorld(true);
  const gA = clamp((l - g0) / 16), gq = ease(gA), L1 = clamp((l - lift0) / (lift1 - lift0)), lq = 0.5 - 0.5 * Math.cos(Math.PI * clamp(L1));
  // 对话里的位置：从思考气泡处（小）长到气泡下方一张卡（inS 倍）
  const sx0 = 0.25 + (inS - 0.25) * gq;
  const lx = tbX + (inX - tbX) * gq, ly = aiY + (footY - aiY) * gq;
  v.set(lx, ly, face + 0.12 + 0.1 * gq); panel.localToWorld(v);
  panel.getWorldQuaternion(q0);
  const startS = sx0;
  e3.set(-0.04 + 0.012 * Math.sin(l / 40), 0.14 + 0.02 * Math.sin(l / 55), 0, 'YXZ'); q1.setFromEuler(e3);
  const endPos = endP.clone(); endPos.y += 0.04 * Math.sin(l / 36);
  card.position.copy(v).lerp(endPos, lq);
  card.quaternion.copy(q0).slerp(q1, lq);
  // 升起时先离开面板（沿面板法线抬起），再走弧线
  const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(q0); card.position.addScaledVector(nrm, 0.9 * Math.sin(Math.PI * lq));
  const s = startS + (1 - startS) * ease(L1 * 1.1);
  card.scale.set(s * (gA > 0 ? 1 : 0.001), s * (0.5 + 0.5 * gq) * (gA > 0 ? 1 : 0.001), s);
  card.visible = gA > 0;
  glassMat.uniforms.uOp.value = ease(gA * 1.4);
  glassMat.uniforms.uLift.value = lq;
  cardRim.material.opacity = (0.45 + 0.55 * lq) * ease(gA * 1.4);
  cardGlow.material.opacity = 0.85 * ease((l - lift0 - 8) / 20);
  // 卡上的结果：卡到位前后逐行升起
  const t0 = lift1 - 8;
  lines.forEach((L, i) => { const q = i === 0 ? ease((l - g0 - 9) / 10) : ease((l - t0 - (i - 1) * 7) / 12); L.mesh.material.opacity = q; L.mesh.position.y = L.y0 - 0.12 * (1 - q); });
  thumbs.forEach((T, i) => { const q = clamp((l - t0 - (lines.length - 1) * 7 - i * 4) / 10); T.g.visible = q > 0; T.g.scale.setScalar(Math.max(0.01, back(q))); T.m.opacity = ease(q); T.tr.material.opacity = 0.6 * ease(q); T.bar.material.opacity = 0.75 * ease((l - t0 - (lines.length - 1) * 7 - i * 4 - 6) / 8); T.g.position.z = CT / 2 + 0.03 + 0.15 * (1 - ease(q)); });
  // 对话里留下的落脚印
  const fa = ease((l - lift0 - 4) / 14);
  foot.visible = footRim.visible = fa > 0;
  foot.material.opacity = 0.05 * fa;
  footRim.material.opacity = 0.22 * fa;

  // ---------- 落影 ----------
  shadow.position.set(panel.position.x + 0.2, -PH / 2 - 0.62, panel.position.z - 0.1);
  shadow.material.opacity = a * (0.9 - 0.3 * dk) * (1 - 2.5 * Math.max(0, bob));

  // ---------- 渲染：第一遍不带玻璃 / 卡上内容，渲到图上；第二遍正式画面 ----------
  r.getDrawingBufferSize(bs);
  if (rt.width !== bs.x || rt.height !== bs.y) rt.setSize(bs.x, bs.y);
  glassMat.uniforms.res.value.copy(bs); glassMat.uniforms.tScene.value = rt.texture;
  v.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse); glassMat.uniforms.lightV.value.copy(v);
  const hide = [glass, cardRim, cardGlow, ...lines.map(L => L.mesh), ...thumbs.map(T => T.g)], vis = hide.map(o => o.visible);
  hide.forEach(o => { o.visible = false; });
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.setRenderTarget(null);
  hide.forEach((o, i) => { o.visible = vis[i]; });
  r.render(scene, cam);
}
