// drop3d：中文卡片依次落下、弹两下、叠成一摞（讲清单 / 工具栈 / 成本叠加 / 工作量越来越多；列举 3–7 项）。
// 学自 threejs.cc「Hell Box — Wood Type You Can Drop」（只学结构：原作是 2D 刚体解算 + 定步长 settle，仓库无许可证，代码未搬）。
// 这里只做 P0 的 stack（整齐叠放）：落体 + 指数衰减弹跳 + 阻尼摆动倾角，全部解析式，任意帧可正反 seek。
// 2.1.0 外观按审美规范 r5：哑光实体卡，颜色沿堆叠方向在雾蓝→薄荷色阶上连续过渡（顶点色）；被讲的那张最亮、带同色柔光，其余暗一档；
//       不画序号、英文、黄色；字用宋体；暖白主光 + 柔和落地阴影。
// 注意：画面可以落下，但配音效时不要用“砸下”音效。
// 参数：items [{ text, color?, hot? }]（自下而上；en 不显示）、hot（被讲的序号，默认最后一张）、start、stagger、card [宽, 厚, 深]、seed、yaw、
//       unit（每单位像素；不写时自动取“整摞宽约占元素框 70%、且高度放得下”的值）、floorY（地面在元素内的像素高度）。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 规范色阶的中等明度版本（ACES 会把浅色冲白，靠光打亮）
const RAMP = [0x6f95c4, 0x7fa6cf, 0x7fb6c4, 0x86c2b4, 0x9fd0b0].map(c => new THREE.Color(c));
const ramp = t => { t = clamp(t, 0, 0.999) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const G = 62, REST = 0.3;                // 重力（单位/秒²）、恢复系数

// 解析落体：t 秒时的高度（底面），落地后 3 次衰减弹跳
function dropY(t, y0, yT) {
  const t1 = Math.sqrt(2 * (y0 - yT) / G);
  if (t < t1) return y0 - 0.5 * G * t * t;
  let v = G * t1 * REST, tt = t - t1;
  for (let k = 0; k < 3; k++) { const tb = 2 * v / G; if (tt < tb) return yT + v * tt - 0.5 * G * tt * tt; tt -= tb; v *= REST; }
  return yT;
}

// 正面贴图：透明底，只有一行宋体中文 + 顶边一条细亮线（不画底板、序号、英文）
function faceTex(it, hot, cw, ch) {
  const S = 240 / ch, W = Math.round(cw * S), H = 240, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), r = 22;
  const rr = (x, y, w, hh, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + hh, rad); g.arcTo(x + w, y + hh, x, y + hh, rad); g.arcTo(x, y + hh, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
  g.lineWidth = 2; g.strokeStyle = hot ? 'rgba(242,251,247,.5)' : 'rgba(242,251,247,.16)'; rr(2, 2, W - 4, H - 4, r); g.stroke();
  const tl = g.createLinearGradient(0, 0, W, 0); tl.addColorStop(0, 'rgba(242,251,247,0)'); tl.addColorStop(0.2, `rgba(242,251,247,${hot ? 0.95 : 0.45})`); tl.addColorStop(0.8, `rgba(242,251,247,${hot ? 0.95 : 0.45})`); tl.addColorStop(1, 'rgba(242,251,247,0)');
  g.fillStyle = tl; g.fillRect(r, 2, W - 2 * r, 3);
  g.textBaseline = 'middle'; g.font = `400 ${hot ? 150 : 136}px ${TEXT.serif}`;
  const tw = g.measureText(it.text).width, x0 = 84;
  if (hot) g.fillStyle = '#0d2a2e';
  else { const lg = g.createLinearGradient(x0, 0, x0 + tw, 0); lg.addColorStop(0, 'rgba(255,255,255,.95)'); lg.addColorStop(0.55, 'rgba(206,228,247,.95)'); lg.addColorStop(1, 'rgba(214,240,228,.95)'); g.fillStyle = lg; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8; g.shadowOffsetY = 3; }
  g.fillText(it.text, x0, H / 2 + 6);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const [CW, CH, CD] = e.card || [9.6, 1.0, 2.2], R = rng(e.seed ?? 7), N = e.items.length;
  const hotI = e.items.findIndex(it => it.hot) >= 0 ? e.items.findIndex(it => it.hot) : (e.hot ?? N - 1);
  const floorY = e.floorY ?? e.h - 150, unit = e.unit || Math.min(e.w * 0.7 / CW, (floorY - 60) / (N * CH + 0.4));   // 顶部留白收到 60px：7 张时整摞也能占到元素框宽 65% 以上
  const faceG = new THREE.PlaneGeometry(CW - 0.14, CH - 0.14);
  const root = new THREE.Group(); scene.add(root);
  const tex = draw => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const cards = e.items.map((it, i) => {
    const g = new THREE.Group(); root.add(g);
    const hot = i === hotI, own = it.color ? new THREE.Color(it.color) : null;
    // 顶点色：沿堆叠方向（下 → 上）连续取色，同一张卡从左到右再偏一点；下一张的底边接上一张的顶边
    const bodyG = new RoundedBoxGeometry(CW, CH, CD, 4, 0.1), P = bodyG.attributes.position, col = new Float32Array(P.count * 3), b = hot ? 1 : 0.5;
    for (let k = 0; k < P.count; k++) { const c = own || ramp((i + 0.5 + P.getY(k) / CH) / N * 0.86 + 0.14 * (P.getX(k) / CW + 0.5)); col.set([c.r * b, c.g * b, c.b * b], k * 3); }
    bodyG.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mid = own || ramp((i + 0.5) / N * 0.86 + 0.07);
    const body = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.08, clearcoat: 0.3, clearcoatRoughness: 0.45, emissive: mid, emissiveIntensity: hot ? 0.3 : 0.03, envMapIntensity: 0.5, transparent: true });
    const m = new THREE.Mesh(bodyG, body); m.castShadow = true; m.receiveShadow = true; g.add(m);
    const face = new THREE.MeshBasicMaterial({ map: faceTex(it, hot, CW - 0.14, CH - 0.14), transparent: true, toneMapped: false, depthWrite: false });
    const fm = new THREE.Mesh(faceG, face); fm.position.z = CD / 2 + 0.004; g.add(fm);
    let halo = null;
    if (hot) {                                                       // 被讲的那张：背后一团同色柔光（加色，先于卡片画，被整摞压在下面）
      const ht = tex(g2 => { const rg = g2.createRadialGradient(128, 128, 0, 128, 128, 128); rg.addColorStop(0, 'rgba(169,216,222,.55)'); rg.addColorStop(0.45, 'rgba(160,214,206,.2)'); rg.addColorStop(1, 'rgba(160,214,206,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 256, 256); });
      halo = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.3, CH * 3.2), new THREE.MeshBasicMaterial({ map: ht, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }));
      halo.renderOrder = -1; g.add(halo);
    }
    return { g, body, face, halo, a0: (R() - 0.5) * 0.24, jx: (R() - 0.5) * 0.22, jy: (R() - 0.5) * 0.09, spin: (R() - 0.5) * 0.5 };
  });
  // 地面：一圈很淡的同色光池托住整摞 + 真实柔和投影 + 卡片形状的接触影（第一张落地后淡入）
  const pool = tex(g2 => { const rg = g2.createRadialGradient(128, 128, 0, 128, 128, 128); rg.addColorStop(0, 'rgba(110,160,200,.20)'); rg.addColorStop(0.55, 'rgba(110,180,180,.07)'); rg.addColorStop(1, 'rgba(110,180,180,0)'); g2.fillStyle = rg; g2.fillRect(0, 0, 256, 256); });
  const shade = tex(g2 => { g2.filter = 'blur(14px)'; g2.fillStyle = 'rgba(0,0,0,.9)'; g2.fillRect(40, 52, 176, 152); });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.35, CW * 0.7), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, toneMapped: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.006; floor.renderOrder = -4; root.add(floor);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CW * 5, CW * 5), new THREE.ShadowMaterial({ opacity: 0.6 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.004; ground.receiveShadow = true; ground.renderOrder = -3; root.add(ground);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.3, CD * 1.7), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
  contact.rotation.x = -Math.PI / 2; contact.position.y = -0.002; contact.renderOrder = -2; root.add(contact);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.5); key.position.set(-6, 14, 9); key.castShadow = true;
  const sb = CW * 0.95; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 1, far: 60 }); key.shadow.radius = 9; key.shadow.bias = -0.0008; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(7, 4, -6); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(e.fov || 28, e.w / e.h, 0.1, 400);
  return { n, st: { noCenter: true, r, scene, cam, root, cards, contact, ground, CH, CD, N, unit, floorY, hotI } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, root, cards, contact, ground, CH, N, unit, floorY, hotI } = st, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const start = e.start ?? e.f0 + 6, stg = e.stagger ?? 9;
  // 镜头：固定像素尺度（unit px / 单位），地面落在 floorY；略俯视，整段慢慢绕一点
  const fov = THREE.MathUtils.degToRad(cam.fov), D = (H / unit) / 2 / Math.tan(fov / 2), el = 0.2;
  const cy = (floorY - H / 2) / unit;                            // 画面中心对应的世界高度（近似）
  cam.position.set(0, cy + Math.sin(el) * D, Math.cos(el) * D); cam.lookAt(0, cy, 0); cam.updateMatrixWorld();
  root.rotation.y = (e.yaw ?? -0.35) + 0.14 * (l / Math.max(1, e.f1 - e.f0));
  const y0 = cy + (H / 2) / unit + 2.5;                          // 起落高度：画面上沿之上
  const land = cards.map((_, i) => { const yT = i * CH; return start + i * stg + Math.sqrt(2 * (y0 - yT) / G) * 30; });   // 落地帧
  cards.forEach((C, i) => {
    const fd = start + i * stg, t = (f - fd) / 30, yT = i * CH;
    if (t < 0) { C.g.visible = false; return; }
    C.g.visible = true;
    const t1 = (land[i] - fd) / 30, ta = t - t1;                 // ta：落地后秒数
    let y = dropY(t, y0, yT);
    // 后面的卡落下时，下面整摞被压一下（阻尼振荡，解析式叠加）
    for (let j = i + 1; j < N; j++) { const dt = (f - land[j]) / 30; if (dt > 0) y -= 0.05 * Math.exp(-10 * dt) * Math.sin(dt * 26) * Math.pow(0.7, j - i - 1); }
    const fall = clamp(t / Math.max(0.01, t1));
    const rz = ta < 0 ? C.a0 : C.a0 * Math.exp(-5 * ta) * Math.cos(16 * ta);
    const sq = ta < 0 ? 0 : 0.1 * Math.exp(-11 * ta) * Math.cos(24 * ta);   // 落地挤压回弹
    C.g.position.set(C.jx * ease(fall), y + CH / 2 * (1 - sq), 0);
    C.g.rotation.set(0, C.jy + C.spin * (1 - ease(fall)), rz);
    C.g.scale.set(1 + sq * 0.4, 1 - sq, 1 + sq * 0.4);
    const op = clamp(t / 0.12); C.body.opacity = op; C.face.opacity = op;
    if (C.halo) { const hq = ease((f - land[i]) / 12); C.halo.material.opacity = 0.85 * hq; C.halo.visible = hq > 0; }
  });
  contact.material.opacity = 0.7 * clamp((f - land[0] + 8) / 10);
  r.render(scene, cam);
}
