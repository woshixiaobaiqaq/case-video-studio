// cloth3d：布料揭幕 / 布料覆盖（讲悬念到揭晓：“这个产品是……”“他月入多少？”）。
// 学自 threejs.cc「Under Cover」（dasprinzip.com/tinker/day45）：Verlet 积分 + 结构/剪切/弯曲三类弹簧迭代，碰撞把粒子推出物体。
// 原版是 WebGPU compute 实时跑；这里改成 CPU 小网格，在 build 里按固定步长（1/120 s，每帧 4 子步）把每一帧都算好存起来，
// update 只查表 → 任意帧可正反 seek，倒放也成立。随机只用种子。
// 2.1.0（2026-11-22 审美规范 r5 重做）：旧的“灰绿布 + 深色面板 + 黄框黄数字 + 英文 + 黄光晕 + 橙色轮廓光”作废，换成
//   · 布：哑光缎面，顶点色沿布面一个方向在“浅雾蓝 → 薄荷绿”色阶上连续过渡，掠射角一点同色绒光，在物体和台面上有落影
//   · 被盖的东西：一块有厚度的圆角实体（同色阶暗一档，左右渐变，圆角上一条细亮边），正面直接印字——小字是苹方细体，数字是宋体浅色渐变、单位小号
//   · 展台：同色系深色两级圆台 + 台沿细亮边；暖白主光带柔和阴影 + 冷色轮廓光；揭开后物体身后亮起一团很淡的同色柔光
// 参数：mode（reveal | cover）、grid、size、pull { f:[起,止], corner, to }、drop、preroll、dropY、seed、pedestal、
//       target { box:[宽,高,深], title, value }（value 开头的数字按数字排，后面的字当单位）、chip { text, dx, dy }、
//       yaw、dist（默认 8.3）、camY（默认 3.3）、lookY、fov；
//       color / sheen：布面渐变两端的可选覆盖（sheen → color），不给就用规范色阶。target.en、chip.en / color 不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, toScreen, chip, leader, setLeader, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
const STOPS = [0x6f97c6, 0x7fb0dc, 0x7fbcc4, 0x86c2b4, 0xa9d2a6].map(c => new THREE.Color(c));
const ramp = (t, k = 1) => { t = Math.min(0.9999, Math.max(0, t)) * 4; const i = Math.floor(t); return STOPS[i].clone().lerp(STOPS[i + 1], t - i).multiplyScalar(k); };

// 物体正面的字（透明底，贴在实体正面）：小标题 + 宋体渐变大数字 + 小号单位
function faceTex(t) {
  const c = document.createElement('canvas'); c.width = 720; c.height = Math.round(720 * t.box[1] / t.box[0]);
  const g = c.getContext('2d'), W = c.width, H = c.height;
  const m = String(t.value ?? '').match(/^([\d.,+\-¥$%]*)(.*)$/), num = m[1] || '', unit = m[1] ? m[2] : '', word = m[1] ? '' : m[2];
  g.textBaseline = 'alphabetic'; g.shadowColor = 'rgba(4,12,20,.7)'; g.shadowBlur = 18; g.shadowOffsetY = 5;
  if (t.title) { g.font = `${TEXT.sansWeight} 54px ${TEXT.sans}`; g.fillStyle = TEXT.unit; g.textAlign = 'center'; try { g.letterSpacing = '7px'; } catch (_) {} g.fillText(t.title, W / 2 + 3, H * 0.3); try { g.letterSpacing = '0px'; } catch (_) {} }
  const big = num || word; let fs = Math.round(W * (num ? 0.42 : 0.3)); const us = Math.round(fs * 0.36);
  const meas = () => { g.font = `${fs}px ${TEXT.serif}`; const a = g.measureText(big).width; g.font = `${TEXT.sansWeight} ${us}px ${TEXT.sans}`; return [a, unit ? g.measureText(unit).width + 14 : 0]; };
  let [bw, uw] = meas(); if (bw + uw > W * 0.86) { fs = Math.floor(fs * W * 0.86 / (bw + uw)); [bw, uw] = meas(); }
  const x0 = (W - bw - uw) / 2, by = H * 0.3 + fs * 0.98;
  const lg = g.createLinearGradient(x0, 0, x0 + bw + uw, 0); lg.addColorStop(0, TEXT.grad[0]); lg.addColorStop(0.55, TEXT.grad[1]); lg.addColorStop(1, TEXT.grad[2]);
  g.textAlign = 'left'; g.font = `${fs}px ${TEXT.serif}`; g.fillStyle = lg; g.fillText(big, x0, by);
  if (unit) { g.font = `${TEXT.sansWeight} ${us}px ${TEXT.sans}`; g.fillStyle = TEXT.unit; g.fillText(unit, x0 + bw + 14, by - fs * 0.04); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}

// 预计算整段布料：返回每帧一份顶点坐标
function simulate(e, N, S, box, Rp) {
  const R = rng(e.seed ?? 3), n = N * N, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), dx = S / (N - 1);
  const y0 = e.dropY ?? 5.6;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 3; P[k] = -S / 2 + i * dx + 0.12; P[k + 1] = y0 + 0.25 * Math.sin(i * 0.31 + j * 0.17) + 0.06 * (R() - 0.5) + (i - N / 2) * 0.012; P[k + 2] = -S / 2 + j * dx;
  }
  Q.set(P);
  const C = [];   // [i, j, 静长, 权重]
  const add = (a, b, w) => { const ka = a * 3, kb = b * 3; C.push(a, b, Math.hypot(P[ka] - P[kb], P[ka + 2] - P[kb + 2]), w); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * N + i;
    if (i + 1 < N) add(a, a + 1, 1); if (j + 1 < N) add(a, a + N, 1);                         // 结构
    if (i + 1 < N && j + 1 < N) { add(a, a + N + 1, 0.6); add(a + 1, a + N, 0.6); }           // 剪切
    if (i + 2 < N) add(a, a + 2, 0.5); if (j + 2 < N) add(a, a + 2 * N, 0.5);                 // 弯曲
  }
  const CA = Float32Array.from(C), nc = CA.length / 4;
  const [bw, bh, bd] = box, hx = bw / 2 + 0.11, hz = bd / 2 + 0.11, top = bh + 0.1, M = 0.05;   // 碰撞体比实物大一圈，三角面不穿模
  const pull = e.pull, corner = e.pull?.corner || 'fr';
  const ci = corner.includes('r') ? N - 1 : 0, cj = corner.includes('f') ? N - 1 : 0;
  const grab = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1) grab.push(j * N + i);
  const pin = new Uint8Array(n); let G0 = null;
  // reveal 模式：开场时布已经盖好 —— 在 f0 之前先预跑 pre 帧（只算不存）；cover 模式：布在画面里落下
  const pre = e.mode === 'cover' ? 0 : (e.preroll ?? 75);
  const frames = [], total = e.f1 - e.f0 + pre, drop0 = e.mode === 'cover' ? (e.drop?.[0] ?? e.f0) - e.f0 : 0, sub = 4, h2 = (1 / 120) ** 2, g = -9.8;
  const [pf0, pf1] = pull ? [pull.f[0] - e.f0 + pre, pull.f[1] - e.f0 + pre] : [1e9, 1e9], to = pull?.to || [7, 7, 3];
  for (let fr = 0; fr <= total; fr++) {
    if (fr > drop0) for (let s = 0; s < sub; s++) {
      const tt = fr - 1 + (s + 1) / sub;
      // Verlet：v = (p − prev)·阻尼；p += v + g·dt²
      for (let k = 0; k < n * 3; k += 3) {
        if (pin[k / 3]) continue;
        for (let c = 0; c < 3; c++) { const v = (P[k + c] - Q[k + c]) * 0.985; Q[k + c] = P[k + c]; P[k + c] += v + (c === 1 ? g * h2 : 0); }
      }
      // 揭幕：抓住一角，沿解析曲线（缓入缓出 + 上抛弧）拉走
      if (tt >= pf0) {
        if (!G0) { G0 = grab.map(a => [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]); grab.forEach(a => pin[a] = 1); }
        const u = smooth((tt - pf0) / (pf1 - pf0)), c0 = G0[grab.indexOf(cj * N + ci)];
        grab.forEach((a, m) => { const k = a * 3, b = G0[m];
          Q[k] = P[k]; Q[k + 1] = P[k + 1]; Q[k + 2] = P[k + 2];
          P[k] = b[0] + (to[0] - c0[0]) * u; P[k + 1] = b[1] + (to[1] - c0[1]) * u + 1.2 * Math.sin(Math.PI * u); P[k + 2] = b[2] + (to[2] - c0[2]) * u; });
      }
      const iters = tt >= pf0 ? 10 : 6;
      for (let it = 0; it < iters; it++) {
        for (let m = 0; m < nc; m++) {
          const a = CA[m * 4], b = CA[m * 4 + 1], rest = CA[m * 4 + 2], w = CA[m * 4 + 3], ka = a * 3, kb = b * 3;
          const ex = P[kb] - P[ka], ey = P[kb + 1] - P[ka + 1], ez = P[kb + 2] - P[ka + 2], d = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6;
          const pa = pin[a] ? 0 : 1, pb = pin[b] ? 0 : 1, sw = pa + pb; if (!sw) continue;
          const k = (d - rest) / d * w / sw;
          if (pa) { P[ka] += ex * k; P[ka + 1] += ey * k; P[ka + 2] += ez * k; }
          if (pb) { P[kb] -= ex * k; P[kb + 1] -= ey * k; P[kb + 2] -= ez * k; }
        }
        // 碰撞：盒子（推到最近的面，顶面带摩擦）+ 圆形展台
        for (let a = 0; a < n; a++) {
          if (pin[a]) continue; const k = a * 3, x = P[k], y = P[k + 1], z = P[k + 2];
          if (x > -hx && x < hx && z > -hz && z < hz && y < top && y > -0.5) {
            const pen = [hx - x, x + hx, hz - z, z + hz, top - y], mi = pen.indexOf(Math.min(...pen));
            if (mi === 0) P[k] = hx; else if (mi === 1) P[k] = -hx; else if (mi === 2) P[k + 2] = hz; else if (mi === 3) P[k + 2] = -hz;
            else { P[k + 1] = top; Q[k] += (P[k] - Q[k]) * 0.85; Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.85; }
          }
          const rr = Math.hypot(P[k], P[k + 2]);
          if (rr < Rp + M && P[k + 1] < M && P[k + 1] > -0.42) {
            if (P[k + 1] > -0.18) { P[k + 1] = M; Q[k] += (P[k] - Q[k]) * 0.7; Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.7; }
            else { const s2 = (Rp + M) / (rr || 1e-6); P[k] *= s2; P[k + 2] *= s2; }
          }
        }
      }
    }
    if (fr >= pre) frames.push(Float32Array.from(P));
  }
  return frames;
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const glow = h('div'); Object.assign(glow.style, { position: 'absolute', width: '720px', height: '720px', marginLeft: '-360px', marginTop: '-360px', borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(169,216,222,.30) 0%, rgba(150,181,216,.10) 40%, rgba(150,181,216,0) 68%)', opacity: '0' });
  n.append(glow);
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const N = Math.min(e.grid || 32, 40), S = e.size || 4.8, tg = e.target || {}, box = tg.box || [1.6, 1.9, 1.0], Rp = e.pedestal ?? 1.85;
  tg.box = box;
  const frames = simulate(e, N, S, box, Rp);
  const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.45, envMapIntensity: 0.55, ...o });
  // 布：哑光缎面，顶点色沿布面从雾蓝过渡到薄荷
  const geo = new THREE.PlaneGeometry(1, 1, N - 1, N - 1);
  { const cc = new Float32Array(N * N * 3), A = e.color ? new THREE.Color(e.sheen || e.color) : null, B = e.color ? new THREE.Color(e.color) : null;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = (i * 0.75 + j * 0.25) / (N - 1), col = A ? A.clone().lerp(B, t).multiplyScalar(0.72) : ramp(t, 0.9), k = (j * N + i) * 3; cc[k] = col.r; cc[k + 1] = col.g; cc[k + 2] = col.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(cc, 3)); }
  const clothM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.74, metalness: 0.04, sheen: 0.55, sheenColor: new THREE.Color(0xd4ead0), sheenRoughness: 0.3, envMapIntensity: 0.5, side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(geo, clothM); cloth.castShadow = true; cloth.receiveShadow = true; cloth.frustumCulled = false; scene.add(cloth);
  // 被盖的东西：一块圆角实体（暗一档的左右渐变，圆角吃到一条细亮边）+ 正面印字
  const og = new RoundedBoxGeometry(box[0], box[1], box[2], 4, 0.07);
  { const p = og.attributes.position, cc = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const col = ramp(p.getX(i) / box[0] + 0.5, 0.34 + 0.1 * (p.getY(i) / box[1] + 0.5)); cc[i * 3] = col.r; cc[i * 3 + 1] = col.g; cc[i * 3 + 2] = col.b; } og.setAttribute('color', new THREE.BufferAttribute(cc, 3)); }
  const obj = new THREE.Mesh(og, M(0xffffff, { vertexColors: true, roughness: 0.4, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.3, emissive: 0x7fc4c0, emissiveIntensity: 0 }));
  obj.position.y = box[1] / 2; obj.castShadow = true; obj.receiveShadow = true; scene.add(obj);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(box[0], box[1]), new THREE.MeshBasicMaterial({ map: faceTex(tg), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.3 }));
  face.position.set(0, box[1] / 2, box[2] / 2 + 0.004); scene.add(face);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(box[0] - 0.05, box[1] - 0.05, box[2] - 0.05)), new THREE.LineBasicMaterial({ color: 0xbfe6e0, transparent: true, opacity: 0.0 }));
  edge.scale.set((box[0] + 0.004) / (box[0] - 0.05), (box[1] + 0.004) / (box[1] - 0.05), (box[2] + 0.004) / (box[2] - 0.05)); edge.position.y = box[1] / 2; scene.add(edge);
  // 展台：两级圆台 + 台沿细亮边
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(Rp, Rp + 0.06, 0.32, 96), M(0x162a40, { metalness: 0.3 })); ped.position.y = -0.16; ped.castShadow = true; ped.receiveShadow = true; scene.add(ped);
  const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(Rp + 0.3, Rp + 0.36, 0.14, 96), M(0x0f1c2b, { metalness: 0.3 })); ped2.position.y = -0.39; ped2.castShadow = true; ped2.receiveShadow = true; scene.add(ped2);
  const rimPts = []; for (let k = 0; k <= 128; k++) { const a = k / 128 * Math.PI * 2; rimPts.push(new THREE.Vector3(Math.cos(a) * Rp, 0.004, Math.sin(a) * Rp)); }
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), new THREE.LineBasicMaterial({ color: 0xa9d8de, transparent: true, opacity: 0.75 })));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.4 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.46; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-5, 9, 6.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 34 }); key.shadow.radius = 7; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.2); rim.position.set(6, 2.5, -6); scene.add(rim);
  const spot = new THREE.PointLight(0xa9d8de, 0, 7, 1.6); spot.position.set(0.6, box[1] * 0.5, 2.6); scene.add(spot);
  const cam = new THREE.PerspectiveCamera(e.fov || 30, e.w / e.h, 0.1, 200);
  let c = null, L = null; if (e.chip && e.chip.text) { c = chip(e.chip.text, null, ''); n.append(c); L = leader(svg); }
  return { n, st: { noCenter: true, r, scene, cam, geo, frames, N, glow, spot, c, L, box, obj, face, edge } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, geo, frames, glow, spot, c, L, box, obj, face, edge } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 8));
  const F = frames[clamp(f - e.f0, 0, frames.length - 1)], pos = geo.attributes.position;
  pos.array.set(F); pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  const yaw = (e.yaw ?? -0.32) + 0.12 * ease(l / 220), dist = e.dist ?? 8.3, k = 1 - 0.06 * ease(l / 200);
  cam.position.set(Math.sin(yaw) * dist * k, (e.camY ?? 3.3) * k, Math.cos(yaw) * dist * k); cam.lookAt(0, e.lookY ?? 0.62, 0); cam.updateMatrixWorld();
  // 揭开后：物体自己亮起来（字、细亮边、身后柔光）
  const pf = e.pull ? e.pull.f : null, rq = pf ? ease((f - (pf[0] + (pf[1] - pf[0]) * 0.55)) / 14) : 0;
  spot.intensity = 2.2 * rq; obj.material.emissiveIntensity = 0.1 * rq; face.material.opacity = 0.3 + 0.7 * rq; edge.material.opacity = 0;
  r.render(scene, cam);
  const sc = toScreen(new THREE.Vector3(0, box[1] * 0.55, 0), cam, W, H);
  Object.assign(glow.style, { left: sc[0] + 'px', top: sc[1] + 'px', opacity: String(rq), transform: `scale(${0.7 + 0.3 * rq})` });
  if (c) {
    const t0 = (pf ? pf[1] : e.f0 + 40) + 2, right = (e.chip.dx ?? 140) >= 0;
    const a = toScreen(new THREE.Vector3(right ? box[0] / 2 : -box[0] / 2, box[1] * 0.92, box[2] / 2), cam, W, H);
    // 标注不出画
    const lx = right ? Math.min(a[0] + (e.chip.dx ?? 140), W - 300) : Math.max(a[0] + (e.chip.dx ?? -140), 300), ly = Math.max(50, a[1] + (e.chip.dy ?? -120));
    setLeader(L, [[a[0], a[1]], [a[0] + (right ? 24 : -24), ly], [lx, ly]], '', clamp((f - t0) / 6), 0.95);
    c.style.display = f >= t0 + 3 ? '' : 'none'; c.className = 'x3chip' + (right ? '' : ' r');
    Object.assign(c.style, right ? { left: (lx + 4) + 'px', right: '' } : { right: (W - lx + 4) + 'px', left: '' });
    const q = clamp((f - t0 - 3) / 9);
    Object.assign(c.style, { top: ly + 'px', transform: `translateY(-50%) scale(${0.6 + 0.4 * ease(q)})`, opacity: String(clamp((f - t0 - 3) / 4)) });
  }
}
