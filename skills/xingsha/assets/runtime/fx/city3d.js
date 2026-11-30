// city3d：程序化城市生长 + 窗户亮灯（讲规模和增长：从一家店铺开成一座城、一个生态长起来、章节开场）。
// 学自 threejs.cc「City Generator · Three.js WebGPU」（three.js examples/jsm/generators/CityGenerator.js，MIT：mulberry32、街区地块、楼高分布）
// 与「Three Fenestra」（codedgar/three-fenestra，MIT：每扇窗一个哈希决定亮不亮）。不参考 sael.net。
// 2.1.0 外观（2026-11-22 审美样张 批次1 / city3d）：一块托盘上的积木城。每栋楼由楼层、层线、窗格、退台、女儿墙、屋顶设备拼成
// （全部是实例化小方块，按材质分组，十来次 draw call）；颜色按位置在“雾蓝→薄荷”色阶上取：低处、画面左侧偏雾蓝，高处、右侧偏薄荷；
// 被讲的那栋最高、近白、带一团柔光和塔尖，其余暗一档；窗灯是浅薄荷（不用黄 / 琥珀）；正交相机斜俯视；暖白主光 + 柔和阴影。
// 动作沿用旧版：楼从主角楼向外一圈圈长出来（回弹），窗灯按哈希陆续点亮，hero.f 时主角楼变亮并出标注，镜头慢推微转。全部只由帧号决定。
// 参数：blocks [列, 行]、lots [每街区列, 行]、seed、grow [起, 止]、lit [起, 止]、litMax、hero { text, color?, f, i?, dx?, dy? }、
//       stat { title, from, to, f, x, y, prefix?, suffix? }、dolly、yaw、elev（弧度）、dist。旧的 fov 不再使用；en 不显示。
import { THREE, clamp, ease, back, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';
// 统一文字规范：名称用公共样式 .tx-name（字号内联），不再各写一套
const nameTag = (text, size) => { const c = h('div', 'x3chip', `<div class="tx-name" style="font-size:${size}px">${esc(text)}</div>`); c.style.padding = '0'; return c; };


function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 色阶：浅雾蓝 → 薄荷绿（给到中等明度，靠光打亮）
const RAMP = [0x5d84b6, 0x72a3d4, 0x72b3bd, 0x84c2ae, 0xa3cba2].map(c => new THREE.Color(c));
const ramp = t => { t = Math.min(0.999, Math.max(0, t)) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const MUL = { g1: 0.5, g2: 0.72, g3: 0.34, band: 1.0, eq: 0.62, win: 1.25, winD: 0.1, dash: 0.3, heroBand: 0.95, heroEq: 1.05 };
const FIX = { plate: 0x0c131c, pad: 0x101c2a, heroWin: 0x1c3a5c, acc: 0xf2fbf7 };
const LW = 0.42, RD = 0.17, MG = 0.12, FL = 0.078;   // 地块宽、路宽、托盘留边、层高

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const rnd = rng(e.seed ?? 94), [BX, BZ] = e.blocks || [4, 4], [LX, LZ] = e.lots || [3, 3], NX = BX * LX, NZ = BZ * LZ, NL = Math.max(NX, NZ);
  const SX = MG * 2 + NX * LW + (BX - 1) * RD, SZ = MG * 2 + NZ * LW + (BZ - 1) * RD;
  const lpx = i => -SX / 2 + MG + i * LW + Math.floor(i / LX) * RD + LW / 2, lpz = j => -SZ / 2 + MG + j * LW + Math.floor(j / LZ) * RD + LW / 2;
  const yaw0 = e.yaw ?? 0.71, sxs = Math.sin(yaw0) < 0 ? -1 : 1, hs = clamp(NL / 9, 0.8, 1.25), gs = 9 / NL;
  // 主角楼：默认在中心偏镜头远侧、偏画面右；hero.i 沿用旧版地块序号（街区列 → 街区行 → 块内列 → 块内行）
  let HI = clamp(Math.round(NX * 0.58), 0, NX - 1), HJ = clamp(Math.round(NZ * 0.36), 0, NZ - 1); if (sxs < 0) HI = NX - 1 - HI;
  if (e.hero?.i != null) { let v = e.hero.i; const k = v % LZ; v = Math.floor(v / LZ); const i = v % LX; v = Math.floor(v / LX); HJ = clamp((v % BZ) * LZ + k, 0, NZ - 1); HI = clamp(Math.floor(v / BZ) * LX + i, 0, NX - 1); }
  const F = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.18, clearcoat: 0.55, clearcoatRoughness: 0.35, envMapIntensity: 0.55, ...o });   // 磨砂亚克力感，颜色由每个零件按位置取
  const mats = { plate: F({ roughness: 0.62, metalness: 0.12, clearcoat: 0.25 }), pad: F(), dash: F(), g1: F(), g2: F(), g3: F(), band: F(), eq: F(), winD: F({ roughness: 0.25 }),
    win: F({ emissive: 0xa9d8de, emissiveIntensity: 0.35 }), hero: F({ roughness: 0.38, emissive: 0xbfe6e0, emissiveIntensity: 0 }), heroBand: F(), heroEq: F(), heroWin: F({ roughness: 0.2 }),
    acc: F({ emissive: 0xd4ead0, emissiveIntensity: 0 }) };
  const WHITE = e.hero?.color ? new THREE.Color(e.hero.color).lerp(new THREE.Color(0xf2fbf7), 0.55) : new THREE.Color(0xf2fbf7);
  const cy = Math.cos(yaw0), sy = Math.sin(yaw0);
  function colOf(k, x, y, z) {
    if (FIX[k] !== undefined) return new THREE.Color(FIX[k]);
    const c = ramp(0.18 + Math.max(0, y) / (2.3 * hs) * 0.72 + (x * cy - z * sy) / (SX + SZ) * 0.3);   // 低处、画面左侧偏雾蓝；高处、右侧偏薄荷
    return c.multiplyScalar(MUL[k] ?? 1);
  }
  const bins = {}; let cb = -1;   // cb：当前在盖的楼的序号（-1 = 托盘、路面，不参与生长）
  const add = (k, sx, sy2, sz, x, y, z) => { (bins[k] ??= []).push(sx, sy2, sz, x, y, z, cb); };   // y 为底面高度
  const wins = [];                // 会亮的窗：先都当暗窗放着，另记一份按点亮时间排序的亮窗
  const win = (sx, sy2, sz, x, y, z) => { add('winD', sx, sy2, sz, x, y, z); wins.push([sx, sy2, sz, x, y, z, cb, rnd()]); };
  add('plate', SX, 0.12, SZ, 0, -0.12, 0);
  for (let a = 0; a < BX; a++) for (let b = 0; b < BZ; b++) add('pad', LW * LX - 0.02, 0.018, LW * LZ - 0.02, (lpx(a * LX) + lpx(a * LX + LX - 1)) / 2, 0, (lpz(b * LZ) + lpz(b * LZ + LZ - 1)) / 2);
  // 路面中线
  for (let k = 1; k < BX; k++) { const c = (lpx(k * LX - 1) + lpx(k * LX)) / 2, nq = Math.round(SZ / 0.128); for (let q = 0; q < nq; q++) add('dash', 0.008, 0.004, 0.07, c, 0, -SZ / 2 + 0.1 + q * (SZ - 0.2) / (nq - 1)); }
  for (let k = 1; k < BZ; k++) { const c = (lpz(k * LZ - 1) + lpz(k * LZ)) / 2, nq = Math.round(SX / 0.128); for (let q = 0; q < nq; q++) add('dash', 0.07, 0.004, 0.008, -SX / 2 + 0.1 + q * (SX - 0.2) / (nq - 1), 0, c); }

  function tower(cx, cz, w, d, hh, hero, style) {
    const body = hero ? 'hero' : ['g1', 'g2', 'g3'][style % 3], band = hero ? 'heroBand' : 'band', eq = hero ? 'heroEq' : 'eq';
    const W1 = hero ? (...a) => add('heroWin', ...a) : win;
    let y = 0.018, tw = w, td = d, ox = 0, oz = 0;
    const tiers = hero ? [0.5, 0.3, 0.2] : hh > 1.5 ? [0.62, 0.38] : hh > 0.75 && rnd() < 0.5 ? [0.7, 0.3] : [1];
    if (hh > 0.6) { add(body, w + 0.03, 0.05, d + 0.03, cx, y, cz); add(band, w + 0.045, 0.008, d + 0.045, cx, y + 0.05, cz); y += 0.058; }   // 裙楼
    tiers.forEach((fr, ti) => {
      const th = Math.max(FL, Math.round(hh * fr / FL) * FL), nf = Math.round(th / FL);
      for (let k = 0; k < nf; k++) add(body, tw, FL + 0.001, td, cx + ox, y + k * FL, cz + oz);
      const kind = hero ? 0 : (style + ti) % 4;
      for (let k = 0; k < nf; k++) {
        const fy = y + k * FL;
        if (kind !== 2) add(band, tw + 0.012, 0.007, td + 0.012, cx + ox, fy + FL - 0.007, cz + oz);                 // 层线
        if (kind === 0 || kind === 1) {                                                                            // 窗格（朝镜头的两面）
          const pz = kind === 0 ? 0.052 : 0.085, nz = Math.max(1, Math.floor((td - 0.03) / pz)), nx = Math.max(1, Math.floor((tw - 0.03) / pz));
          for (let q = 0; q < nz; q++) if (hero || rnd() < 0.62) W1(0.006, FL * 0.56, pz * 0.62, cx + ox + sxs * tw / 2, fy + FL * 0.16, cz + oz + (q - (nz - 1) / 2) * pz);
          for (let q = 0; q < nx; q++) if (hero || rnd() < 0.62) W1(pz * 0.62, FL * 0.56, 0.006, cx + ox + (q - (nx - 1) / 2) * pz, fy + FL * 0.16, cz + oz + td / 2);
        }
      }
      if (kind === 2) {                                                                                            // 竖向格栅
        const pz = 0.042, nz = Math.floor(td / pz), nx = Math.floor(tw / pz);
        for (let q = 0; q <= nz; q++) add(band, 0.008, th, 0.008, cx + ox + sxs * tw / 2, y, cz + oz - td / 2 + q * td / nz);
        for (let q = 0; q <= nx; q++) add(band, 0.008, th, 0.008, cx + ox - tw / 2 + q * tw / nx, y, cz + oz + td / 2);
      }
      y += th;
      if (ti < tiers.length - 1) {                                                                                 // 退台：女儿墙 + 收分
        add(band, tw + 0.016, 0.012, td + 0.016, cx + ox, y, cz + oz);
        const s = hero ? 0.74 : 0.66 + rnd() * 0.14, nw = tw * s, nd = td * s;
        if (!hero) { ox += (tw - nw) / 2 * (rnd() < 0.5 ? -sxs : 0); oz += (td - nd) / 2 * (rnd() < 0.5 ? -1 : 0); }
        tw = nw; td = nd; y += 0.012;
      }
    });
    // 屋顶：女儿墙、设备、水箱、天线
    const px = cx + ox, pz = cz + oz, pw = 0.012;
    add(band, tw, 0.022, pw, px, y, pz - td / 2 + pw / 2); add(band, tw, 0.022, pw, px, y, pz + td / 2 - pw / 2);
    add(band, pw, 0.022, td, px - tw / 2 + pw / 2, y, pz); add(band, pw, 0.022, td, px + tw / 2 - pw / 2, y, pz);
    const ne = hero ? 5 : 1 + Math.floor(rnd() * 3.4);
    for (let k = 0; k < ne; k++) { const ew = 0.035 + rnd() * 0.06, ed = 0.035 + rnd() * 0.05; add(eq, ew, 0.018 + rnd() * 0.035, ed, px + (rnd() - 0.5) * (tw - ew - 0.05), y, pz + (rnd() - 0.5) * (td - ed - 0.05)); }
    if (hero) {
      add('heroEq', tw * 0.42, 0.11, td * 0.42, px, y, pz); add('heroBand', tw * 0.46, 0.008, td * 0.46, px, y + 0.11, pz);
      add('acc', 0.014, 0.46, 0.014, px, y + 0.118, pz);                                                            // 塔尖
      add('acc', tw + 0.018, 0.02, td + 0.018, px, y - 0.012 - 0.02, pz);                                           // 顶层的一圈亮线
      return new THREE.Vector3(px, y + 0.578, pz);
    }
    if (hh > 1.1 && rnd() < 0.7) add(eq, 0.009, 0.14 + rnd() * 0.22, 0.009, px + (rnd() - 0.5) * tw * 0.5, y, pz + (rnd() - 0.5) * td * 0.5);
    return null;
  }
  function lowrise(cx, cz, hh) {                             // 小体量：一块地上两三间矮房，带屋檐和小设备
    const nn = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < nn; k++) {
      const w = 0.1 + rnd() * 0.13, d = 0.1 + rnd() * 0.13, h2 = hh * (0.5 + rnd() * 0.8), x = cx + (rnd() - 0.5) * (LW - w - 0.07), z = cz + (rnd() - 0.5) * (LW - d - 0.07), b = ['g1', 'g2', 'g3'][Math.floor(rnd() * 3)];
      add(b, w, h2, d, x, 0.018, z); add('band', w + 0.014, 0.008, d + 0.014, x, 0.018 + h2, z);
      if (rnd() < 0.6) add('eq', w * 0.3, 0.02, d * 0.3, x + w * 0.15, 0.026 + h2, z - d * 0.15);
      for (let f = 0; f * FL + 0.05 < h2; f++) for (let q = 0; q < 2; q++) if (rnd() < 0.7) win(0.006, 0.04, 0.03, x + sxs * w / 2, 0.035 + f * FL, z + (q - 0.5) * d * 0.5);
    }
  }
  let heroTop = null; const B = [];   // B：每栋楼 { dn：离主角楼多远（0–1）, r：随机数 }
  let dmax = 1e-6; for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) dmax = Math.max(dmax, Math.hypot(i - HI, (j - HJ) * 1.05) * gs);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = lpx(i), z = lpz(j), hero = i === HI && j === HJ, dist = Math.hypot(i - HI, (j - HJ) * 1.05) * gs, t = Math.max(0, 1 - dist / 7.2);
    cb = B.length; B.push({ dn: dist / dmax, r: rnd() });
    if (hero) { heroTop = tower(x, z, 0.47, 0.47, 3.3 * hs, true, 0); continue; }
    let hh = 0.07 + 2.05 * Math.pow(t, 2.5) * (0.5 + rnd() * 0.75);
    if (dist <= 1.5) hh = Math.min(hh, 1.9); else if (dist < 3.2) hh *= 1.12;                 // 紧挨着的不抢最高
    if (rnd() < 0.07 && dist > 2) { for (let k = 0; k < 4; k++) add('eq', 0.03, 0.03, 0.03, x + (k % 2 - 0.5) * 0.2, 0.018, z + (Math.floor(k / 2) - 0.5) * 0.2); continue; }   // 小广场：留白 + 几根矮桩
    if (hh < 0.3) { lowrise(x, z, Math.max(0.07, hh * hs)); continue; }
    const w = LW - 0.09 - rnd() * 0.08, d = LW - 0.09 - rnd() * 0.08;
    tower(x + (rnd() - 0.5) * 0.03, z + (rnd() - 0.5) * 0.03, w, d, hh * hs, false, Math.floor(rnd() * 12));
  }
  cb = -1;
  // 亮窗：窗的哈希 hl < 亮灯比例时会亮；点亮时刻由“离主角楼多远 + 楼的随机数 + 窗的哈希”解析求出，按时刻排序后每帧只改实例个数
  const [g0, g1] = e.grow || [e.f0 + 6, e.f0 + 60], [l0, l1] = e.lit || [e.f0 + 40, e.f0 + 100];
  const litMax = clamp((e.litMax ?? 0.62) * 0.45, 0.01, 1);   // 旧版 litMax 0.62 ≈ 现在三成窗亮（样张的密度）；全亮会把非主角楼抬得太亮
  const litW = wins.filter(w => w[7] < litMax).map(w => { const b = B[w[6]]; return [...w.slice(0, 7), l0 + (w[7] / litMax * 0.45 + b.dn * 0.7 + b.r * 0.3) / 1.35 * (l1 - l0)]; }).sort((a, b) => a[7] - b[7]);
  bins.win = []; for (const w of litW) bins.win.push(w[0] + (w[0] < 0.007 ? 0.004 : 0), w[1], w[2] + (w[2] < 0.007 ? 0.004 : 0), w[3], w[4], w[5], w[6]);
  const litT = litW.map(w => w[7]);
  const unit = new THREE.BoxGeometry(1, 1, 1); unit.translate(0, 0.5, 0);
  const IM = {}; let total = 0;
  for (const k in bins) {
    const a = bins[k], cnt = a.length / 7; if (!cnt) continue;
    const im = new THREE.InstancedMesh(unit, mats[k], cnt), base = [];
    for (let q = 0; q < cnt; q++) { const c = colOf(k, a[q * 7 + 3], a[q * 7 + 4] + a[q * 7 + 1] / 2, a[q * 7 + 5]); im.setColorAt(q, c); base.push(c); }
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix.array.fill(0);
    im.castShadow = k !== 'dash'; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
    IM[k] = { im, a, cnt, base }; total += cnt;
  }
  // 托盘边线
  { const ln = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(SX + 0.01, 0.12, SZ + 0.01)), new THREE.LineBasicMaterial({ color: 0xa9cdef, transparent: true, opacity: 0.45 })); ln.position.y = -0.06; scene.add(ln); }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.38 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.5; ground.receiveShadow = true; scene.add(ground);
  // 主角楼身后的一团柔光
  const gv = document.createElement('canvas'); gv.width = gv.height = 256; const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(190,232,226,0.5)'); gr.addColorStop(0.4, 'rgba(169,216,222,0.16)'); gr.addColorStop(1, 'rgba(169,216,222,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gv), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, transparent: true, opacity: 0 }));
  glow.scale.set(2.1 * hs, 4.3 * hs, 1); glow.position.set(heroTop.x, 2.05 * hs, heroTop.z); scene.add(glow);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const ext = Math.hypot(SX, SZ) / 2 + 1.6, ls = ext / 6;
  const key = new THREE.DirectionalLight(0xfff4e2, 3.0); key.position.set(-4.5 * sxs * ls, 9 * ls, 5.5 * ls); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 30 * ls }); key.shadow.radius = 5; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.004; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(6 * sxs, 2.5, -6); scene.add(rim);
  // 取景：按片尾的机位把托盘四角和塔尖投到画面上，取包围盒定中心和大小；推镜 = 从略远推到这个大小
  const asp = e.w / e.h, el = e.elev ?? 0.49, dur = Math.max(1, e.f1 - e.f0), yawE = yaw0 + 0.08;
  const rt = new THREE.Vector3(Math.cos(yawE), 0, -Math.sin(yawE)), up = new THREE.Vector3(-Math.sin(el) * Math.sin(yawE), Math.cos(el), -Math.sin(el) * Math.cos(yawE));
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const p of [[-SX / 2, -0.12, -SZ / 2], [SX / 2, -0.12, -SZ / 2], [-SX / 2, -0.12, SZ / 2], [SX / 2, -0.12, SZ / 2], [heroTop.x, heroTop.y + 0.1, heroTop.z]]) { const v = new THREE.Vector3(...p), u = v.dot(rt), w = v.dot(up); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); }
  const LOOK = rt.clone().multiplyScalar((u0 + u1) / 2).add(up.clone().multiplyScalar((v0 + v1) / 2));
  const fr = Math.max((u1 - u0) / (2 * asp * 0.72), (v1 - v0) / (2 * 0.84)) * (e.dist ? e.dist / 2.05 : 1);
  const cam = new THREE.OrthographicCamera(-fr * asp, fr * asp, fr, -fr, 0.1, 300);
  let hc = null, hl = null, hd = null;
  if (e.hero?.text) { hl = svgEl('line', { 'stroke-linecap': 'round', stroke: TEXT.line, 'stroke-width': TEXT.lineW }); hd = svgEl('circle', { r: 5, fill: TEXT.line }); svg.append(hl, hd); hc = nameTag(e.hero.text, 64); n.append(hc); }
  let val = null;
  if (e.stat) { val = h('div', 'x3val', `<div class="tx-note" style="font-size:28px;line-height:1.1">${esc(e.stat.title || '')}</div><div class="panel"><div class="tx-num" style="font-size:84px;line-height:1.1"></div></div>`); n.append(val); }
  const heroBase = IM.hero.base.map(c => c.clone().multiplyScalar(0.72)), heroOn = IM.hero.base.map(c => c.clone().lerp(WHITE, 0.5).multiplyScalar(1.12));
  return { n, st: { noCenter: true, r, scene, cam, IM, B, G: new Float32Array(B.length), litT, mats, glow, heroTop, heroBase, heroOn, hc, hl, hd, val, fr, asp, el, yaw0, dur, LOOK, g0, g1, col: new THREE.Color(), total } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, IM, B, G, litT, mats, glow, heroTop, heroBase, heroOn, hc, hl, hd, val, fr, asp, el, yaw0, dur, LOOK, g0, g1, col } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 10));
  // 生长：从主角楼向外一圈圈长出来，带一点回弹
  const spread = Math.max(1, g1 - g0 - 14);
  for (let b = 0; b < B.length; b++) { const q = (f - (g0 + B[b].dn * spread + B[b].r * 6)) / 12; G[b] = q <= 0 ? 0 : back(q); }
  for (const k in IM) {
    const { im, a, cnt } = IM[k], m = im.instanceMatrix.array;
    for (let q = 0; q < cnt; q++) {
      const o = q * 7, b = a[o + 6], g = b < 0 ? 1 : G[b], p = q * 16;
      m[p] = a[o]; m[p + 5] = Math.max(1e-5, a[o + 1] * g); m[p + 10] = a[o + 2]; m[p + 12] = a[o + 3]; m[p + 13] = a[o + 4] * g; m[p + 14] = a[o + 5]; m[p + 15] = 1;
    }
    im.instanceMatrix.needsUpdate = true;
  }
  // 亮灯：到点的窗才画（亮窗已按点亮时刻排好序）
  { let lo = 0, hi = litT.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (litT[mid] <= f) lo = mid + 1; else hi = mid; } if (IM.win) { IM.win.im.count = lo; IM.win.im.visible = lo > 0; } }
  // 主角楼：hero.f 起变成近白、微微自发光，身后亮起一团柔光
  const hf = e.hero?.f ?? (g1 + 20), hq = ease((f - hf) / 10);
  for (let q = 0; q < IM.hero.cnt; q++) IM.hero.im.setColorAt(q, col.copy(heroBase[q]).lerp(heroOn[q], hq));
  IM.hero.im.instanceColor.needsUpdate = true;
  mats.hero.emissiveIntensity = 0.16 * hq; mats.acc.emissiveIntensity = 0.9 * hq;
  glow.material.opacity = hq; glow.visible = hq > 0;
  // 镜头：斜俯视，慢慢推近 + 微转
  const k = 1 - (1 - 1 / (e.dolly ?? 1.15)) * ease(l / dur), yaw = yaw0 + 0.12 * (l / dur), z = fr * (e.dolly ?? 1.15) * k;
  cam.left = -z * asp; cam.right = z * asp; cam.top = z; cam.bottom = -z; cam.updateProjectionMatrix();
  cam.position.set(LOOK.x + Math.sin(yaw) * Math.cos(el) * 60, LOOK.y + Math.sin(el) * 60, LOOK.z + Math.cos(yaw) * Math.cos(el) * 60);
  cam.lookAt(LOOK); cam.updateMatrixWorld();
  r.render(scene, cam);
  if (hc) {
    const s = toScreen(heroTop, cam, W, H), q = clamp((f - hf - 6) / 9), dr = clamp((f - hf) / 8);
    hc.style.display = q > 0 ? '' : 'none';
    const cw = hc.offsetWidth, dx = e.hero.dx ?? 230, right = dx >= 0;
    const lx = right ? Math.min(W - 8 - cw, s[0] + dx) : Math.max(8 + cw, s[0] + dx), ly = Math.max(40, s[1] + (e.hero.dy ?? 6)), ex = lx + (right ? -16 : 16);
    for (const [kk, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (ex - s[0]) * dr, y2: s[1] + (ly - s[1]) * dr, opacity: dr > 0 ? 1 : 0 })) hl.setAttribute(kk, String(v));
    hd.setAttribute('cx', String(s[0])); hd.setAttribute('cy', String(s[1])); hd.setAttribute('opacity', dr > 0 ? '1' : '0');
    Object.assign(hc.style, right ? { left: lx + 'px', right: '' } : { right: (W - lx) + 'px', left: '' });
    Object.assign(hc.style, { top: ly + 'px', transformOrigin: right ? 'left center' : 'right center', transform: `translateY(-50%) scale(${0.6 + 0.4 * back(q)})`, opacity: String(clamp(q * 2.2)) });
  }
  if (val) {
    const S = e.stat, [a, b] = S.f || [g0, g1], v = S.from + (S.to - S.from) * ease((f - a) / Math.max(1, b - a));
    val.querySelector('.tx-num').textContent = (S.prefix || '') + Math.round(v).toLocaleString('en-US') + (S.suffix || '');
    Object.assign(val.style, { left: (S.x ?? 70) + 'px', top: (S.y ?? 40) + 'px', transformOrigin: 'left top', transform: `scale(${0.4 + 0.6 * back(clamp((f - a + 4) / 10))})`, opacity: String(clamp((f - a + 4) / 5)) });
  }
}
