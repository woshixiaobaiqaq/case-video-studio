// iso3d：等距微缩场景 + 掀屋顶 / 水平剖切（讲一个人的工作室、一家小店怎么运转、前台 / 后厨 / 仓库、一个系统里有哪些模块）。
// 参考 threejs.cc「The Comet Diner, 3 A.M.」「Belfry — Cutaway Scene」「Silo 18」的画面（Comet Diner 仓库无许可证、其余为打包站点，均未搬代码）。
// 走 WebGL 路线（有真实光照和遮挡）：正交等距相机；屋顶是独立 Group，按帧抬起淡出；墙体用 clippingPlanes 水平剖切，
// 墙材质双面渲染、背面直接输出一条亮色，被切开的墙看起来就是实心截面。所有状态只由帧号决定。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“灰墙 + 琥珀色截面 + 黑柜子 + 黄 / 红 / 绿小物件 + 带底板的房间名”作废，换成
//   · 颜色：地板、墙、屋顶、物件全部按所在位置在“浅雾蓝 → 薄荷绿”色阶上取（画面左侧偏雾蓝、右侧偏薄荷）；地板和墙暗一档，
//     物件亮一档，带标注的（被讲的）物件最亮、微微自发光；墙被切开的截面是一条浅薄荷细亮边
//   · 物件有含义：剪辑台的屏幕上是一条条时间线片段，素材架上是一格格长短不一的素材盒，机柜正面是一排排运行灯，前台是台面 + 一台小屏
//   · 光：暖白主光带柔和阴影（墙和物件在地板上有落影）+ 冷色轮廓光；底座是深色托盘加一圈细亮边
//   · 文字：房间名是无底板的宋体浅色字；物件标注 = 细线 + 一行中文
// 参数：grid [宽, 深]、rooms [{ x, y, w, d, h, label, lx?, ly? }]（lx/ly：房间名位置，格子坐标，缺省房间中心）、
//       props [{ x, y, w, d, h, kind, f, text, side?, rot? }]、roof { f, lift }、cut { from, to, f: [起, 止] }（可选）、yaw、elev、zoom、lookY、seed。
//       kind：desk / shelf / rack / counter / pawn / plant / box。
//       颜色字段都是可选覆盖：rooms[].floor、props[].color（不给就按位置取规范色阶）。en、props[].chipColor 不再使用。
import { THREE, RoundedBoxGeometry, clamp, ease, esc, h, stage, toScreen, chip, leader, setLeader } from '../three3d.js';

const CAP = new THREE.Vector3(0.70, 0.86, 0.84);   // 截面细亮边（输出空间）
const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };
const CSS = ['#96b5d8', '#a9cdef', '#a9d8de', '#b7e1d1', '#d4ead0'];
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// 墙：双面 + 剖切 + 背面封口
function wallMat(color, plane) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.1, envMapIntensity: 0.5, side: THREE.DoubleSide, clippingPlanes: [plane], clipShadows: true });
  m.onBeforeCompile = s => {
    s.uniforms.uCap = { value: CAP };
    s.fragmentShader = 'uniform vec3 uCap;\n' + s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (!gl_FrontFacing) gl_FragColor = vec4(uCap, 1.);');
  };
  return m;
}
const phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0.15, clearcoat: 0.45, clearcoatRoughness: 0.4, envMapIntensity: 0.55, ...o });
const box = (w, hh, d, m, x, y, z, rad = 0.03) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 2, Math.min(rad, w / 2.2, hh / 2.2, d / 2.2)), m); b.position.set(x, y + hh / 2, z); b.castShadow = true; b.receiveShadow = true; return b; };
// 屏幕贴图：一条条时间线片段（剪辑台）/ 几行文字（前台小屏）
function screenTex(kind, R) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 144; const g = c.getContext('2d');
  g.fillStyle = '#12283c'; g.fillRect(0, 0, 256, 144);
  if (kind === 'timeline') {
    for (let t = 0; t < 5; t++) { let x = 8 + (t > 2 ? 22 : 0); while (x < 244) { const len = Math.min(18 + R() * 62, 248 - x); if (R() > 0.14) { g.fillStyle = CSS[Math.min(4, Math.floor((x / 256) * 5 + R() * 0.8))]; g.globalAlpha = t < 2 ? 1 : 0.7; g.fillRect(x, 16 + t * 24, len - 4, 16); } x += len; } }
    g.globalAlpha = 1; g.fillStyle = '#f2fbf7'; g.fillRect(150, 8, 2, 128);
  } else { for (let k = 0; k < 5; k++) { g.fillStyle = CSS[k]; g.globalAlpha = k ? 0.7 : 1; g.fillRect(18, 20 + k * 22, (k ? 110 + R() * 100 : 90), 10); } g.globalAlpha = 1; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 物件：每种 kind 用几个圆角块拼出来（原点在地面中心）。col：按位置取的色阶色；on：带标注的（被讲的）更亮
function makeProp(p, col, on, R) {
  const g = new THREE.Group(), w = p.w || 1, d = p.d || 0.8, hh = p.h || 0.8, K = on ? 1 : 0.74;
  const c = k => col.clone().multiplyScalar(k * K);
  const dark = phys(c(0.34)), mid = phys(c(0.62)), hot = phys(c(1), { emissive: col, emissiveIntensity: on ? 0.16 : 0.04 });
  const lit = (k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd4ead0).lerp(col, 0.35).multiplyScalar(k * (on ? 1 : 0.7)), toneMapped: false });
  switch (p.kind) {
    case 'desk': {
      g.add(box(w, 0.07, d, hot, 0, hh - 0.07, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.06, hh - 0.07, 0.06, dark, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08)));
      g.add(box(w * 0.62, 0.42, 0.05, dark, 0, hh + 0.08, -d * 0.28), box(0.08, 0.1, 0.06, dark, 0, hh, -d * 0.28), box(w * 0.4, 0.025, 0.16, mid, 0, hh, d * 0.16, 0.01));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.57, 0.36), new THREE.MeshBasicMaterial({ map: screenTex('timeline', R), toneMapped: false })); scr.position.set(0, hh + 0.08 + 0.21, -d * 0.28 + 0.028); g.add(scr);
      break;
    }
    case 'shelf': {      // 三层搁板，每层一排长短不一的素材盒
      g.add(box(w, hh, d * 0.2, dark, 0, 0, -d * 0.4, 0.02), box(0.05, hh, d, dark, -w / 2 + 0.025, 0, 0, 0.01), box(0.05, hh, d, dark, w / 2 - 0.025, 0, 0, 0.01));
      for (let k = 0; k < 3; k++) {
        const y = 0.06 + k * hh / 3; g.add(box(w - 0.06, 0.04, d, mid, 0, y - 0.04, 0, 0.01));
        let x = -w / 2 + 0.09; while (x < w / 2 - 0.16) { const bw = 0.09 + R() * 0.13, bh = hh / 3 * (0.5 + R() * 0.32), pick = R() < 0.3; if (R() > 0.12) g.add(box(Math.min(bw, w / 2 - 0.07 - x) - 0.015, bh, d * 0.62, pick ? hot : mid, x + bw / 2, y, 0.04, 0.012)); x += bw; }
      }
      break;
    }
    case 'rack': {       // 机柜：深色柜体 + 正面一排排运行灯（长短不一，像在跑任务）
      g.add(box(w, hh, d, dark, 0, 0, 0, 0.04), box(w + 0.03, 0.04, d + 0.03, mid, 0, hh, 0, 0.012));
      const rows = Math.max(4, Math.round((hh - 0.3) / 0.19));
      for (let k = 0; k < rows; k++) { const len = w * (0.3 + R() * 0.42), led = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.045), lit(k % 3 === 0 ? 1 : 0.62)); led.position.set(-w * 0.38 + len / 2, 0.2 + k * (hh - 0.36) / (rows - 1), d / 2 + 0.006); g.add(led);
        const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.045), lit(1)); dot.position.set(w * 0.38, led.position.y, d / 2 + 0.006); g.add(dot); }
      break;
    }
    case 'counter': {
      g.add(box(w, hh, d, mid, 0, 0, 0), box(w + 0.08, 0.07, d + 0.08, hot, 0, hh, 0, 0.02), box(0.34, 0.26, 0.04, dark, -w * 0.22, hh + 0.09, 0, 0.01));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshBasicMaterial({ map: screenTex('text', R), toneMapped: false })); scr.position.set(-w * 0.22, hh + 0.09 + 0.13, 0.022); g.add(scr);
      break;
    }
    case 'pawn': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, hh * 0.62, 24).translate(0, hh * 0.31, 0), hot); body.castShadow = true; g.add(body);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), phys(0xcfeae2, { emissive: 0xa9d8de, emissiveIntensity: 0.12 })); hd.position.y = hh * 0.62 + 0.18; hd.castShadow = true; g.add(hd);
      break;
    }
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 20).translate(0, 0.15, 0), mid); pot.castShadow = true; g.add(pot);
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), phys(0x86c2b4, { flatShading: true })); leaf.position.y = 0.55; leaf.castShadow = true; g.add(leaf);
      break;
    }
    default: g.add(box(w, hh, d, hot, 0, 0, 0, 0.06), box(w * 0.5, 0.012, d + 0.01, mid, 0, hh, 0, 0.004));   // 箱子：盖上一道封条
  }
  return g;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.localClippingEnabled = true; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const [GW, GD] = e.grid || [8, 6], ox = -GW / 2, oz = -GD / 2, R = rng(e.seed ?? 11);
  const tOf = (x, z) => clamp(0.5 + ((x - GW / 2) - (z - GD / 2)) / (GW + GD) * 0.8);   // 等距视角下的画面左右：左侧偏雾蓝，右侧偏薄荷
  const world = new THREE.Group(); scene.add(world);
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);
  // 底座：深色托盘 + 一圈细亮边
  world.add(box(GW + 0.9, 0.36, GD + 0.9, phys(0x101c2a, { roughness: 0.6, metalness: 0.2, clearcoat: 0.3 }), 0, -0.36, 0, 0.1));
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(GW + 0.9, 0.36, GD + 0.9)), new THREE.LineBasicMaterial({ color: 0xa9cdef, transparent: true, opacity: 0.45 }));
  edge.position.y = -0.18; world.add(edge);
  // 地板：细格纹理
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(8,20,32,.22)'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  const rooms = e.rooms.map((Rm, i) => {
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Rm.w * 2, Rm.d * 2); t.colorSpace = THREE.SRGBColorSpace;
    const tt = tOf(Rm.x + Rm.w / 2, Rm.y + Rm.d / 2);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(Rm.w - 0.02, 0.04, Rm.d - 0.02), phys(Rm.floor ? new THREE.Color(Rm.floor) : ramp(tt, 0.5), { map: t, roughness: 0.62, clearcoat: 0.25 }));
    fl.position.set(ox + Rm.x + Rm.w / 2, 0.02, oz + Rm.y + Rm.d / 2); fl.receiveShadow = true; world.add(fl);
    // 屋顶：独立 Group，transparent 固定为 true，每帧只改 opacity
    const roof = new THREE.Group();
    const rm = [phys(ramp(tt, 0.5), { transparent: true, roughness: 0.55 }), phys(ramp(tt, 0.74), { transparent: true }), phys(ramp(tt, 0.36), { transparent: true })];
    const rb = (...a) => { const b = box(...a); b.castShadow = false; return b; };
    roof.add(rb(Rm.w + 0.28, 0.16, Rm.d + 0.28, rm[0], 0, 0, 0, 0.05));
    roof.add(rb(Rm.w + 0.28, 0.06, 0.12, rm[1], 0, 0.16, -(Rm.d + 0.28) / 2 + 0.06, 0.02), rb(Rm.w + 0.28, 0.06, 0.12, rm[1], 0, 0.16, (Rm.d + 0.28) / 2 - 0.06, 0.02));
    roof.add(rb(0.12, 0.06, Rm.d + 0.28, rm[1], -(Rm.w + 0.28) / 2 + 0.06, 0.16, 0, 0.02), rb(0.12, 0.06, Rm.d + 0.28, rm[1], (Rm.w + 0.28) / 2 - 0.06, 0.16, 0, 0.02));
    roof.add(rb(0.7, 0.3, 0.5, rm[2], Rm.w * 0.22, 0.16, -Rm.d * 0.18, 0.05));   // 屋顶设备箱
    for (let k = 0; k < 4; k++) roof.add(rb(0.42, 0.02, 0.05, rm[1], Rm.w * 0.22, 0.2 + k * 0.06, -Rm.d * 0.18 + 0.255, 0.008));   // 设备箱的散热格栅
    const ry = (Rm.h || 2.4) + 0.001;
    roof.position.set(ox + Rm.x + Rm.w / 2, ry, oz + Rm.y + Rm.d / 2); world.add(roof);
    const lab = Rm.label ? h('div', 'tx-name dim', esc(Rm.label)) : null;
    if (lab) { Object.assign(lab.style, { position: 'absolute', fontSize: '38px', transform: 'translate(-50%,-50%)', color: '#e3edf2', webkitTextFillColor: '#e3edf2' }); n.append(lab); }
    return { R: Rm, roof, rm, ry, lab };
  });
  // 墙：把每个房间的四条边拆成单位段，出现两次的是内墙（中间留门洞），一次的是外墙
  const seg = new Map();
  for (const { R } of rooms) {
    const hh = R.h || 2.4;
    const add = (ax, c, a) => { const k = `${ax}:${c}:${a}`; const s = seg.get(k); if (s) { s.n++; s.h = Math.max(s.h, hh); } else seg.set(k, { ax, c, a, n: 1, h: hh }); };
    for (let a = R.x; a < R.x + R.w; a++) { add('x', R.y, a); add('x', R.y + R.d, a); }
    for (let a = R.y; a < R.y + R.d; a++) { add('z', R.x, a); add('z', R.x + R.w, a); }
  }
  const runs = new Map();
  for (const s of seg.values()) { const k = `${s.ax}:${s.c}:${s.n > 1}`; if (!runs.has(k)) runs.set(k, []); runs.get(k).push(s); }
  const wallM = wallMat(0x3d6288, cut), wallIn = wallMat(0x2f6468, cut), T = 0.14;
  // 玻璃窗带：画布画窗格（深色玻璃 + 斜向反光 + 竖框），按长度重复
  const gc = document.createElement('canvas'); gc.width = 128; gc.height = 128; const gg = gc.getContext('2d');
  const gl = gg.createLinearGradient(0, 128, 128, 0); gl.addColorStop(0, '#2c4a6c'); gl.addColorStop(0.55, '#5f8fc6'); gl.addColorStop(0.62, '#a9d8de'); gl.addColorStop(0.7, '#4f86a6'); gl.addColorStop(1, '#2d5a66');
  gg.fillStyle = gl; gg.fillRect(0, 0, 128, 128); gg.fillStyle = '#9fc4e4'; gg.fillRect(0, 0, 6, 128); gg.fillRect(0, 0, 128, 6); gg.fillRect(0, 122, 128, 6);
  const glassT = new THREE.CanvasTexture(gc); glassT.colorSpace = THREE.SRGBColorSpace; glassT.wrapS = THREE.RepeatWrapping;
  const glassMs = new Map(), glassFor = len => { const k = Math.round(len / 0.75); if (!glassMs.has(k)) { const t = glassT.clone(); t.repeat.set(k, 1); t.needsUpdate = true; glassMs.set(k, new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.2, metalness: 0.2, clearcoat: 1, envMapIntensity: 0.6, clippingPlanes: [cut] })); } return glassMs.get(k); };
  for (const list of runs.values()) {
    list.sort((p, q) => p.a - q.a);
    // 连续段合并
    const groups = []; for (const s of list) { const last = groups[groups.length - 1]; if (last && last[last.length - 1].a + 1 === s.a) last.push(s); else groups.push([s]); }
    for (const gr of groups) {
      const inner = gr[0].n > 1, a0 = gr[0].a, a1 = gr[gr.length - 1].a + 1, hh = Math.max(...gr.map(s => s.h)), { ax, c } = gr[0];
      const spans = inner && a1 - a0 >= 3 ? [[a0, a0 + Math.floor((a1 - a0) / 2) - 0.5], [a0 + Math.floor((a1 - a0) / 2) + 0.5, a1]] : [[a0, a1]];
      for (const [s0, s1] of spans) {
        const len = s1 - s0 + T, mid = (s0 + s1) / 2;
        const geo = ax === 'x' ? new THREE.BoxGeometry(len, hh, T) : new THREE.BoxGeometry(T, hh, len);
        const m = new THREE.Mesh(geo.translate(0, hh / 2, 0), inner ? wallIn : wallM); m.castShadow = true; m.receiveShadow = true;
        if (ax === 'x') m.position.set(ox + mid, 0, oz + c); else m.position.set(ox + c, 0, oz + mid);
        world.add(m);
        // 外墙（在底座边界上）加一条深色玻璃窗带，剖切时一起被切掉
        const out = ax === 'x' ? (c === 0 ? -1 : c === GD ? 1 : 0) : (c === 0 ? -1 : c === GW ? 1 : 0);
        if (!inner && out && s1 - s0 >= 2) {
          const wl = s1 - s0 - 0.7, win = new THREE.Mesh(ax === 'x' ? new THREE.PlaneGeometry(wl, 0.7) : new THREE.PlaneGeometry(wl, 0.7).rotateY(Math.PI / 2), glassFor(wl));
          if (ax === 'x') { win.position.set(ox + mid, 1.45, oz + c + out * (T / 2 + 0.006)); if (out < 0) win.rotation.y = Math.PI; }
          else { win.position.set(ox + c + out * (T / 2 + 0.006), 1.45, oz + mid); if (out < 0) win.rotation.y = Math.PI; }
          world.add(win);
        }
      }
    }
  }
  // 物件 + 标注
  const props = (e.props || []).map(p => {
    const col = p.color ? new THREE.Color(p.color).multiplyScalar(0.8) : ramp(tOf(p.x + (p.w || 1) / 2, p.y + (p.d || 0.8) / 2));
    const g2 = makeProp(p, col, !!p.text || p.kind === 'pawn', R); g2.position.set(ox + p.x + (p.w || 1) / 2, 0.04, oz + p.y + (p.d || 0.8) / 2); g2.rotation.y = p.rot || 0; world.add(g2);
    let c = null, L = null; if (p.text) { c = chip(p.text, null, '', 'sm'); n.append(c); L = leader(svg); }
    return { p, g: g2, c, L };
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.37; ground.receiveShadow = true; world.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.34));
  const ext = (GW + GD) * 0.62, key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-5, 11, 8); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 40 }); key.shadow.radius = 6; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(7, 5, -6); scene.add(rim);
  const fr = (e.zoom || 1) * 0.36 * (GW + GD) * 1.0, asp = e.w / e.h;
  const cam = new THREE.OrthographicCamera(-fr, fr, fr / asp, -fr / asp, 0.1, 200);
  return { n, st: { noCenter: true, r, scene, cam, world, cut, rooms, props, GW, GD } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, world, cut, rooms, props } = st, W = e.w, H = e.h;
  const intro = ease(l / 14);
  r.domElement.style.opacity = String(intro);
  world.position.y = -0.6 * (1 - intro);
  const rf = e.roof || { f: e.f0 + 16, lift: 5 };
  rooms.forEach((Ro, i) => {
    const q = ease((f - rf.f - i * 4) / 16), fade = clamp((f - rf.f - i * 4 - 6) / 12);
    Ro.roof.position.y = Ro.ry + q * (rf.lift ?? 5); Ro.roof.rotation.z = 0.06 * q * (i % 2 ? 1 : -1);
    Ro.roof.visible = fade < 1; for (const m of Ro.rm) m.opacity = 1 - fade;
  });
  const top = Math.max(...rooms.map(Ro => Ro.ry)) + 0.2;
  if (e.cut) { const [a, b] = e.cut.f, k = ease((f - a) / Math.max(1, b - a)); cut.constant = (f < a ? 100 : (e.cut.from ?? top) + ((e.cut.to ?? 0.9) - (e.cut.from ?? top)) * k); }
  props.forEach(P => { const q = (f - (P.p.f ?? rf.f + 20)) / 10; P.g.visible = q > 0; P.g.scale.setScalar(Math.max(1e-3, 0.4 + 0.6 * ease(q))); });
  // 等距相机：绕一点点
  const yaw = (e.yaw ?? Math.PI / 4) + 0.1 * Math.sin(l / Math.max(1, e.f1 - e.f0) * Math.PI - Math.PI / 2), el = e.elev ?? 0.6, D = 40;
  cam.position.set(Math.sin(yaw) * Math.cos(el) * D, Math.sin(el) * D + (e.lookY ?? 0.6), Math.cos(yaw) * Math.cos(el) * D);
  cam.lookAt(0, e.lookY ?? 0.6, 0); cam.updateMatrixWorld();
  world.updateMatrixWorld();
  r.render(scene, cam);
  // 房间名：贴在房间前缘地面上方
  const rq = (i) => clamp((f - rf.f - i * 4 - 10) / 10);
  rooms.forEach((Ro, i) => {
    if (!Ro.lab) return; const R = Ro.R, s = toScreen(world.localToWorld(new THREE.Vector3(-st.GW / 2 + R.x + (R.lx ?? R.w / 2), 0.05, -st.GD / 2 + R.y + (R.ly ?? R.d / 2))), cam, W, H);
    Object.assign(Ro.lab.style, { left: s[0] + 'px', top: (s[1] - 20) + 'px', opacity: String(0.95 * rq(i)) });
  });
  // 道具标签：按屏幕位置分到左右两列，同侧按 y 排开防重叠
  const items = props.filter(P => P.c).map(P => {
    const p = P.p, a = toScreen(P.g.localToWorld(new THREE.Vector3(0, (p.h || 0.8) + 0.1, 0)), cam, W, H), t0 = (p.f ?? rf.f + 20) + 6;
    return { P, a, t0, right: p.side ? p.side === 'right' : a[0] >= W / 2 };
  });
  for (const side of [true, false]) {
    const list = items.filter(it => it.right === side).sort((x, y) => x.a[1] - y.a[1]); let prev = -1e9;
    for (const it of list) { it.ly = Math.max(it.a[1] - 90, prev + 100); prev = it.ly; }
  }
  for (const it of items) {
    const { P, a, t0, right, ly } = it, q = clamp((f - t0) / 9);
    P.c.style.display = f >= t0 ? '' : 'none';
    const cw = P.c.offsetWidth, lx = right ? Math.min(W - 16 - cw, Math.max(a[0] + 80, W * 0.66)) : Math.max(16 + cw, Math.min(a[0] - 80, W * 0.34));
    const dr = clamp((f - t0 + 3) / 8);   // draw=0 时整条隐藏，避免圆头端点留下小点
    setLeader(P.L, [[a[0], a[1]], [right ? lx - 26 : lx + 26, ly], [lx, ly]], '', dr, dr > 0 ? 1 : 0);
    P.c.className = 'x3chip sm' + (right ? '' : ' r');
    Object.assign(P.c.style, right ? { left: lx + 'px', right: '' } : { right: (W - lx) + 'px', left: '' });
    Object.assign(P.c.style, { top: ly + 'px', transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(q)})`, opacity: String(clamp(q * 2.2)) });
  }
}
