// shatter3d：碎裂（带字玻璃板 / 素材玻璃 / 实体破碎；讲打破认知、旧模式失效、泡沫破裂、反转，也可当转场）。
// 参考 threejs.cc「Shatter」（Lars Berg）/「Shatter Tank」的画面；实现自写：
// 冲击点附近更密的种子点 → 2D Voronoi（垂直平分线半平面裁剪）→ 每格 ExtrudeGeometry 挤出，uv 改写成整板坐标，碎片带着那一小块字 / 画面；
// 运动全是解析弹道 p = c + v·t + ½g·t²、旋转 = 轴 × ω·t；“裂纹 → 爆开 → 淡出”只依赖帧号，倒放就是复原。
// 2.1.0 外观照「shatter3d」样张：浅色半透明玻璃（雾蓝 → 薄荷渐变）、宋体字、薄荷色发亮的断面、细亮边、暖白主光 + 落地柔影、同色地面光；
//       去掉边框、四角方块、英文和冲击圆环。碎片形状沿用 Voronoi（样张的放射环太规则）。
// 三种用法：
//   默认（pane）：一块写着 text 的玻璃板立在画面里，裂开炸碎，后面推出 reveal。
//   写 img（images 的键）：玻璃板带着这张素材铺满元素框（转场用，开头和素材原样一致），碎开后露出下面的画面；text 可留空。
//   mode:'solid'：实体块破碎。
// 参数：text、img、mode、pieces、impact [x, y]（板面比例，中心为 0）、crack、hit、spread、spin、gravity、seed、reveal { text, f, size }、
//       color（字色 / 实体色，可选覆盖）、paneW、paneH、depth、fov、fill、yaw、camY。en 不显示。
import { THREE, clamp, ease, back, esc, h, stage, TEXT } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name（字号内联），不再各写一套
const nameTag = (text, size) => h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px">${esc(text)}</div>`);


function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const RAMP = [0x6f95c4, 0x7fa6cf, 0x7fb6c4, 0x86c2b4, 0x9fd0b0].map(c => new THREE.Color(c));   // 规范色阶的中等明度版本
const ramp = t => { t = clamp(t, 0, 0.999) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const TEX = new Map();
export async function init(plan) {
  const L = new THREE.TextureLoader();
  for (const e of plan.elements) if (e.type === 'shatter3d' && e.img && !TEX.has(e.img)) TEX.set(e.img, await L.loadAsync('assets/' + e.img + '.jpg'));
}
function clip(poly, nx, ny, c) {                       // 保留 n·p <= c 的一侧
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function voronoi(W, H, seeds) {
  return seeds.map((s, i) => seeds.reduce((poly, o, j) => {
    if (i === j || poly.length < 3) return poly;
    const nx = o[0] - s[0], ny = o[1] - s[1];
    return clip(poly, nx, ny, (nx * (o[0] + s[0]) + ny * (o[1] + s[1])) / 2);
  }, [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]));
}
// 玻璃板贴图。有素材：素材按 cover 铺满（原色）；没有：很浅的半透明玻璃色，雾蓝 → 薄荷，加一道斜向的淡高光。字用宋体。
function paneTex(e, W, H, img) {
  const cw = img ? 1920 : 1600, ch = Math.round(cw * H / W), c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  if (img) {
    const im = img.image, s = Math.max(cw / im.width, ch / im.height), dw = im.width * s, dh = im.height * s;
    g.drawImage(im, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  } else {
    const lg = g.createLinearGradient(0, 0, cw, ch);
    lg.addColorStop(0, 'rgba(92,148,236,0.46)'); lg.addColorStop(0.5, 'rgba(92,200,226,0.38)'); lg.addColorStop(1, 'rgba(100,230,176,0.46)');
    g.fillStyle = lg; g.fillRect(0, 0, cw, ch);
    const sh = g.createLinearGradient(cw * 0.1, 0, cw * 0.62, ch); sh.addColorStop(0.3, 'rgba(255,255,255,0)'); sh.addColorStop(0.47, 'rgba(255,255,255,0.10)'); sh.addColorStop(0.56, 'rgba(255,255,255,0.03)'); sh.addColorStop(0.7, 'rgba(255,255,255,0)');
    g.fillStyle = sh; g.fillRect(0, 0, cw, ch);
  }
  if (e.text) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = Math.round(ch * 0.3); g.font = `400 ${fs}px ${TEXT.serif}`;
    const tw = g.measureText(e.text).width; if (tw > cw * 0.8) { fs = Math.floor(fs * cw * 0.8 / tw); g.font = `400 ${fs}px ${TEXT.serif}`; }
    if (img) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 24; g.shadowOffsetY = 6; }
    g.fillStyle = e.color || 'rgba(255,255,255,0.97)'; g.fillText(e.text, cw / 2, ch * 0.5);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const solid = e.mode === 'solid', img = !solid && e.img ? TEX.get(e.img) : null, cover = !!img;
  const W = e.paneW || 6, H = e.paneH || (cover ? W * e.h / e.w : solid ? 3.2 : 3.5), T = e.depth || (solid ? 1.1 : cover ? 0.05 : 0.09);
  r.toneMappingExposure = 1.05;
  if (!cover) { r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; }
  const R = rng(e.seed ?? 11), np = Math.min(e.pieces || 40, 80), [ix, iy] = e.impact || [0.22, 0.18], ip = [ix * W, iy * H];
  // 种子：六成聚在冲击点附近（r ∝ rnd^1.8），其余铺满板面
  const seeds = []; for (let i = 0; i < np; i++) {
    if (i < np * 0.6) { const rr = Math.max(W, H) * 0.55 * Math.pow(R(), 1.8), a = R() * Math.PI * 2; seeds.push([clamp(ip[0] + Math.cos(a) * rr, -W / 2 + 0.05, W / 2 - 0.05), clamp(ip[1] + Math.sin(a) * rr, -H / 2 + 0.05, H / 2 - 0.05)]); }
    else seeds.push([(R() - 0.5) * W, (R() - 0.5) * H]);
  }
  const tex = solid ? null : paneTex(e, W, H, img);
  const own = solid && e.color ? new THREE.Color(e.color) : null;
  const capM0 = solid ? new THREE.MeshPhysicalMaterial({ roughness: 0.58, metalness: 0.08, clearcoat: 0.3, clearcoatRoughness: 0.45, envMapIntensity: 0.5, transparent: true })
    : cover ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true })
    : new THREE.MeshPhysicalMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.14, roughness: 0.16, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false, transparent: true });
  // 断面：薄荷色、自己发一点光（玻璃断口的亮边）
  const sideM0 = new THREE.MeshPhysicalMaterial({ color: 0xbfe9e4, emissive: 0x8fd0dc, emissiveIntensity: 0.5, roughness: 0.25, metalness: 0, side: THREE.DoubleSide, depthWrite: solid, transparent: true });
  const grp = new THREE.Group(); scene.add(grp);
  const pieces = voronoi(W, H, seeds).filter(p => p.length >= 3).map(poly => {
    let cx = 0, cy = 0; for (const p of poly) { cx += p[0]; cy += p[1]; } cx /= poly.length; cy /= poly.length;
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1]))), { depth: T, bevelEnabled: false });
    const P = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / W + 0.5, P.getY(i) / H + 0.5);   // 碎片带着整板那一块字 / 画面
    geo.translate(-cx, -cy, -T / 2);
    const capM = capM0.clone(), sideM = sideM0.clone();
    if (solid) { const c = own || ramp(cx / W + 0.5 + 0.15 * (cy / H)); capM.color.copy(c); sideM.color.copy(c).multiplyScalar(0.6); sideM.emissive.copy(c); sideM.emissiveIntensity = 0.08; }
    const mesh = new THREE.Mesh(geo, [capM, sideM]); mesh.position.set(cx, cy, 0); mesh.castShadow = !cover; grp.add(mesh);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0, toneMapped: false })); mesh.add(edge);
    const dx = cx - ip[0], dy = cy - ip[1], d = Math.hypot(dx, dy) || 0.01, sp = (e.spread ?? 1) * (1.1 + 2.4 / (d + 0.5)) * (0.75 + 0.5 * R());
    const ax = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    return { mesh, edge, capM, sideM, c: [cx, cy], d, v: [dx / d * sp, dy / d * sp + 0.6, (solid ? 0.8 : 1.6) + 2.2 * R() / (d + 0.6)], ax, w: (1.5 + 3.5 * R()) * (e.spin ?? 1), tilt: solid ? 0 : 0.03 + 0.06 * R() };
  });
  const dMax = Math.max(...pieces.map(p => p.d));
  // 素材玻璃：裂开之前先垫一整张原图，保证和素材一模一样、没有接缝
  let backing = null, rim0 = null, ground = null, pool = null;
  if (cover) { backing = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); backing.position.z = T / 2 + 0.001; grp.add(backing); }
  else {
    if (!solid) {                                        // 玻璃板外沿一圈细亮边
      const pts = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]].map(p => new THREE.Vector3(p[0], p[1], T / 2));
      rim0 = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf2fbf7, transparent: true, opacity: 0, toneMapped: false })); grp.add(rim0);
    }
    // 地面：一小片同色的光 + 玻璃落在上面的柔影
    const gv = document.createElement('canvas'); gv.width = gv.height = 256; const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(70,140,215,0.28)'); gr.addColorStop(0.5, 'rgba(60,180,172,0.10)'); gr.addColorStop(1, 'rgba(60,180,172,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
    const GY = -H / 2 - 0.03, pt = new THREE.CanvasTexture(gv); pt.colorSpace = THREE.SRGBColorSpace;
    pool = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, W * 1.6), new THREE.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false, toneMapped: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(W * 0.12, GY - 0.002, -W * 0.15); pool.renderOrder = -3; scene.add(pool);
    ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.7 })); ground.rotation.x = -Math.PI / 2; ground.position.y = GY; ground.receiveShadow = true; ground.renderOrder = -2; scene.add(ground);
  }
  // 揭示的新说法：一行宋体渐变字（放在画布下面，碎片从它前面飞过），不带底板
  let rv = null;
  if (e.reveal) {
    rv = nameTag(e.reveal.text, e.reveal.size || 120);
    Object.assign(rv.style, { left: '50%', top: '50%', transformOrigin: 'center center' }); n.prepend(rv);
  }
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-5.5, 7.5, 6);
  if (!cover) { key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 }); key.shadow.radius = 6; key.shadow.bias = -0.0006; }
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6, 2.5, -6); scene.add(rim);
  const fov = e.fov || 32, cam = new THREE.PerspectiveCamera(fov, e.w / e.h, 0.1, 200), tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const dist = cover ? (H / 2) / tan + T / 2 : (W * 0.5 / (e.fill || 0.72)) / tan / (e.w / e.h);   // 素材玻璃：正面刚好铺满元素框
  return { n, st: { noCenter: true, r, scene, cam, grp, pieces, dMax, rv, dist, ip, solid, cover, backing, rim0, ground, pool, LD: key.position.clone().normalize() } };
}

const Q = new THREE.Quaternion(), NV = new THREE.Vector3();
export function update(e, st, f, l) {
  const { r, scene, cam, grp, pieces, dMax, rv, dist, ip, solid, cover, backing, rim0, ground, pool, LD } = st;
  const crack = e.crack ?? e.f0 + 24, hit = e.hit ?? crack + 12, g = e.gravity ?? -5;
  const intro = cover ? 1 : ease(l / 12), t = Math.max(0, (f - hit) / 30);
  grp.scale.setScalar(cover ? 1.008 : 0.92 + 0.08 * intro);
  // 裂开那一下轻微抖动（指数衰减的解析式）；素材玻璃抖得很小，不露边
  const sk = f >= crack ? Math.exp(-(f - crack) / 5) * (cover ? 0.25 : 1) : 0;
  grp.position.set(0.05 * sk * Math.sin((f - crack) * 2.1), 0.03 * sk * Math.cos((f - crack) * 2.7), 0);
  const fade = ease((t - 0.3) / 0.55), op = intro * (1 - fade);
  for (const p of pieces) {
    // 裂纹：从冲击点向外按距离依次亮起
    const cq = clamp((f - crack - p.d / dMax * 8) / 5);
    p.edge.material.opacity = (solid ? 0.35 : 0.8) * cq * (1 - clamp(t / 0.8)) * intro;
    const pos = [p.c[0] + p.v[0] * t, p.c[1] + p.v[1] * t + 0.5 * g * t * t, p.v[2] * t];
    // 爆开前一刻沿裂纹微微错开、各自翘起一点，制造“已经碎了”的感觉
    const pre = f < hit ? 0.012 * cq : 0;
    p.mesh.position.set(pos[0] + (p.c[0] - ip[0]) * pre, pos[1] + (p.c[1] - ip[1]) * pre, pos[2] + p.tilt * cq * 0.3);
    p.mesh.quaternion.setFromAxisAngle(p.ax, p.w * t + p.tilt * cq);
    p.capM.opacity = op; p.sideM.opacity = op * (solid ? 1 : 0.8 * cq); p.mesh.visible = op > 0.004;
    if (cover) {                                          // 素材面不受灯光影响，按碎片朝向手动给一点明暗，翘起的碎片各自反光不同
      NV.set(0, 0, 1).applyQuaternion(Q.copy(p.mesh.quaternion));
      p.capM.color.setScalar(clamp(1 + 1.7 * (NV.dot(LD) - LD.z), 0.45, 1.5));
    }
  }
  if (backing) backing.visible = f < crack;
  if (rim0) rim0.material.opacity = 0.55 * intro * (1 - clamp((f - hit + 3) / 4));
  if (ground) { ground.material.opacity = 0.7 * op; pool.material.opacity = intro; }
  const yaw = cover ? 0 : (e.yaw ?? 0.22) - 0.05 * ease(l / 180), cy = cover ? 0 : (e.camY ?? 1.3);
  cam.position.set(Math.sin(yaw) * dist, cy, Math.cos(yaw) * dist); cam.lookAt(0, cover ? 0 : -0.15, 0); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (rv) {
    const rf = e.reveal.f ?? hit + 8, q = clamp((f - rf) / 12);
    rv.style.display = f >= rf ? '' : 'none';
    Object.assign(rv.style, { transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * back(q)})`, opacity: String(clamp(q * 2)), filter: `blur(${8 * (1 - ease(q))}px) drop-shadow(0 0 28px rgba(169,216,222,.35))` });
  }
}
