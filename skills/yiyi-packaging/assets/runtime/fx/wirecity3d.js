// wirecity3d：数据城市飞越（开场后的“世界观”镜头、章节转场；讲一个行业全景 / 一座生意城市，楼高编码数据，被讲的楼点亮挂标签）。
// 学自 threejs.cc「Datacity」（re-presentation.jp/tool/datacity.html）：描边的楼群 + 指数雾吞掉远处 + 沿路径飞行的镜头。
// 这里全部改成种子随机（每次构建出同一座城），边线手工合并成一个 LineSegments，实体合并成一个 Mesh；
// 镜头沿 CatmullRom 路径按帧号走，后半段转向数据楼。不用原站的荧光绿、行人和飞机。
// 2.1.0 外观（2026-11-22 审美规范 r5，参照 city3d）：从“黑底线框”改成实体哑光楼群——每栋楼从楼脚的深雾蓝连续过渡到楼顶的雾蓝 / 薄荷（画面左侧偏蓝、右侧偏绿），
// 暖白主光打出落地阴影 + 冷色轮廓光；原来的描边留作一条细亮边（同色、压低亮度）和窗带；地面是深雾蓝实面 + 街道细线，远处收进深色雾里。
// 被讲的那栋楼是最亮的近白薄荷实体、微微自发光、身后一团柔光（不再是黄色高楼）；sm 的楼是暗一档的薄荷。
// 标注 = 一根细线 + 一行中文（统一文字：被讲的 .tx-name 实线，sm 的 .tx-name dim 虚线）。
// 参数：seed、blocks、extent、block、street、avenue、downtown、fog、fov、path、fly、aim、aimAt、lookUp、line / line2（描边色，可选覆盖）、
//       towers [{ at:[x,z], h, w, d, text, f, sm, color?（可选覆盖，只往它偏一半）, dx, dy（文字相对楼顶的像素偏移） }]。停用：towers[].en。
import { THREE, clamp, ease, esc, h, svgEl, stage, toScreen, TEXT } from '../three3d.js';

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
// 色阶：雾蓝 → 薄荷（中等明度，靠光打亮）
const RAMP = [0x5d84b6, 0x72a3d4, 0x72b3bd, 0x84c2ae, 0xa3cba2].map(c => new THREE.Color(c));
const ramp = t => { t = Math.min(0.999, Math.max(0, t)) * 4; const i = Math.floor(t); return RAMP[i].clone().lerp(RAMP[i + 1], t - i); };
const DEEP = new THREE.Color(0x1c3a5c);

// 往数组里压一个长方体：12 条边（L 位置 / C 顶点色，越往上越亮）和 5 个面（S 位置 / SC 顶点色：楼脚深、楼顶亮）
function boxInto(L, C, S, SC, x, y, z, w, hh, d, col, floors, bodyAt) {
  const X = [x - w / 2, x + w / 2], Y = [y, y + hh], Z = [z - d / 2, z + d / 2];
  const v = (i, j, k) => [X[i], Y[j], Z[k]];
  const seg = (a, b) => { L.push(...a, ...b); const ka = 0.35 + 0.65 * (a[1] / (y + hh)), kb = 0.35 + 0.65 * (b[1] / (y + hh)); C.push(col.r * ka, col.g * ka, col.b * ka, col.r * kb, col.g * kb, col.b * kb); };
  for (const j of [0, 1]) { seg(v(0, j, 0), v(1, j, 0)); seg(v(1, j, 0), v(1, j, 1)); seg(v(1, j, 1), v(0, j, 1)); seg(v(0, j, 1), v(0, j, 0)); }
  for (const i of [0, 1]) for (const k of [0, 1]) seg(v(i, 0, k), v(i, 1, k));
  // 楼层环线（窗带），只给高楼加，控制线数
  if (floors) for (let fy = y + floors; fy < y + hh - 0.5; fy += floors) { const a = [X[0], fy, Z[0]], b = [X[1], fy, Z[0]], c = [X[1], fy, Z[1]], dd = [X[0], fy, Z[1]]; seg(a, b); seg(b, c); seg(c, dd); seg(dd, a); }
  if (S) {
    const q = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([i, j, k]) => v(i, j, k));
    for (const [a, b, c, dd] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7]]) for (const p of [q[a], q[c], q[b], q[a], q[dd], q[c]]) { S.push(...p); if (SC) { const cc = bodyAt(p[1]); SC.push(cc.r, cc.g, cc.b); } }   // 朝外为正面
  }
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);
  r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  // 四边渐隐，城市不会有一条硬切边
  const mk = 'linear-gradient(to bottom, transparent 0, #000 9%, #000 88%, transparent 100%), linear-gradient(90deg, transparent 0, #000 5%, #000 95%, transparent 100%)';
  Object.assign(r.domElement.style, { maskImage: mk, webkitMaskImage: mk, maskComposite: 'intersect', webkitMaskComposite: 'source-in' });
  const R = rng(e.seed ?? 11), towers = e.towers || [];
  const base = new THREE.Color(e.line || '#a9cdef'), alt = new THREE.Color(e.line2 || '#b7e1d1'), dimC = new THREE.Color('#96b5d8');
  const L = [], C = [], S = [], SC = [];
  const ext = e.extent || [-64, 64, -150, 40], blk = e.block ?? 9, street = e.street ?? 3, ave = e.avenue ?? 5;
  const dt = e.downtown || [0, -75];
  let count = 0; const maxB = e.blocks || 380;
  for (let gx = ext[0]; gx < ext[1]; gx += blk) for (let gz = ext[2]; gz < ext[3]; gz += blk) {
    if (count >= maxB) break;
    const cx = gx + blk / 2, cz = gz + blk / 2;
    if (Math.abs(cx) < ave + blk / 2 - street) continue;                                   // 中央大道留空给镜头
    if (towers.some(t => Math.hypot(cx - t.at[0], cz - t.at[1]) < blk * 0.9)) continue;   // 数据楼的地块留空
    const dd = Math.hypot(cx - dt[0], (cz - dt[1]) * 0.7), boost = 1 + 1.8 * Math.exp(-dd * dd / 900);
    const lot = blk - street, n2 = R() < 0.35 ? 2 : 1;
    for (let b = 0; b < n2; b++) {
      const w = n2 === 2 ? lot / 2 - 0.4 : lot * (0.6 + 0.35 * R()), d = lot * (0.55 + 0.4 * R());
      const x = n2 === 2 ? cx + (b ? 1 : -1) * lot / 4 : cx + (R() - 0.5) * (lot - w), z = cz + (R() - 0.5) * (lot - d);
      const hh = (2.5 + 16 * Math.pow(R(), 2.4)) * boost, col = R() < 0.2 ? alt : (R() < 0.12 ? dimC : base), type = R();
      const fl = hh > 12 ? 2.2 + R() * 1.4 : 0;
      // 楼身颜色：按所在位置（左蓝右绿）和高度取色阶，楼脚压向深雾蓝；每栋明度略有不同
      const tx = 0.5 + x / (ext[1] - ext[0]) * 0.9, shade = 0.5 + 0.3 * R();
      const bodyAt = yy => { const k = clamp(yy / Math.max(hh * 1.25, 8)); return DEEP.clone().lerp(ramp(tx * 0.6 + k * 0.4), 0.3 + 0.7 * k).multiplyScalar(shade); };
      if (type < 0.55 || hh < 8) boxInto(L, C, S, SC, x, 0, z, w, hh, d, col, fl, bodyAt);
      else if (type < 0.85) {                                   // 阶梯楼
        const h1 = hh * 0.55; boxInto(L, C, S, SC, x, 0, z, w, h1, d, col, fl, bodyAt);
        boxInto(L, C, S, SC, x, h1, z, w * 0.7, hh * 0.3, d * 0.7, col, fl, bodyAt); boxInto(L, C, S, SC, x, h1 + hh * 0.3, z, w * 0.45, hh * 0.15, d * 0.45, col, 0, bodyAt);
      } else {                                                  // 尖顶楼
        boxInto(L, C, S, SC, x, 0, z, w, hh, d, col, fl, bodyAt); boxInto(L, C, S, SC, x, hh, z, 0.25, hh * 0.25, 0.25, col, 0, bodyAt);
      }
      count++;
    }
  }
  // 地面：深雾蓝实面（接阴影）+ 沿街道的细线
  const G = [], gc = new THREE.Color(e.line || '#a9cdef').multiplyScalar(0.5);
  for (let gx = ext[0]; gx <= ext[1]; gx += blk) { G.push(gx - street / 2, 0.03, ext[2], gx - street / 2, 0.03, ext[3]); }
  for (let gz = ext[2]; gz <= ext[3]; gz += blk) { G.push(ext[0], 0.03, gz - street / 2, ext[1], 0.03, gz - street / 2); }
  for (let i = 0; i < G.length / 3; i++) C.push(gc.r, gc.g, gc.b); L.push(...G);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false });
  scene.add(new THREE.LineSegments(lg, lineMat));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(S, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(SC, 3)); sg.computeVertexNormals();
  const solidMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15, clearcoat: 0.4, clearcoatRoughness: 0.4, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const city = new THREE.Mesh(sg, solidMat); city.castShadow = true; city.receiveShadow = true; scene.add(city);
  const FOGC = 0x0a1420;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: 0x122436, roughness: 0.85, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, -55); ground.receiveShadow = true; scene.add(ground);
  scene.fog = new THREE.FogExp2(FOGC, e.fog ?? 0.0085);
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.8); key.position.set(-90, 170, 30); key.target.position.set(0, 0, -55); scene.add(key.target); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -125, right: 125, top: 125, bottom: -125, near: 10, far: 420 }); key.shadow.radius = 4; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.08; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.1); rim.position.set(80, 40, -120); scene.add(rim);
  // 数据楼：单独的实体，从地面长出来。被讲的 = 近白薄荷 + 微微自发光 + 柔光；sm = 暗一档的薄荷
  const WHITE = new THREE.Color(0xf2fbf7);
  const gv = document.createElement('canvas'); gv.width = gv.height = 256; { const gg = gv.getContext('2d'), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(190,232,226,0.5)'); gr.addColorStop(0.4, 'rgba(169,216,222,0.16)'); gr.addColorStop(1, 'rgba(169,216,222,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256); }
  const glowTex = new THREE.CanvasTexture(gv);
  const T = towers.map(t => {
    const w = t.w ?? 6, d = t.d ?? 6, Lt = [], Ct = [], St = [], SCt = [];
    const top = t.sm ? new THREE.Color(0x8fcdb8) : WHITE.clone(); if (t.color) top.lerp(new THREE.Color(t.color), t.sm ? 0.5 : 0.25);
    const lc = t.sm ? new THREE.Color(0x1b4a44) : new THREE.Color(0x5f8f96);
    const bodyAt = yy => (t.sm ? new THREE.Color(0x2c6a66) : new THREE.Color(0xa9d8de)).lerp(top, clamp(yy));
    boxInto(Lt, Ct, St, SCt, 0, 0, 0, w, 1, d, lc, 0, bodyAt);
    if (!t.sm) boxInto(Lt, Ct, St, SCt, 0, 1, 0, w * 0.5, 0.045, d * 0.5, lc, 0, () => top), boxInto(Lt, Ct, St, SCt, 0, 1.045, 0, 0.3, 0.1, 0.3, lc, 0, () => top);   // 屋顶设备间 + 塔尖
    for (let k = 1; k < 14; k++) { const fy = k / 14, a = [-w / 2, fy, -d / 2], b = [w / 2, fy, -d / 2], c = [w / 2, fy, d / 2], dd = [-w / 2, fy, d / 2]; Lt.push(...a, ...b, ...b, ...c, ...c, ...dd, ...dd, ...a); for (let q = 0; q < 8; q++) Ct.push(lc.r, lc.g, lc.b); }   // 层线
    const g1 = new THREE.BufferGeometry(); g1.setAttribute('position', new THREE.Float32BufferAttribute(Lt, 3)); g1.setAttribute('color', new THREE.Float32BufferAttribute(Ct, 3));
    const grp = new THREE.Group(); grp.position.set(t.at[0], 0, t.at[1]);
    grp.add(new THREE.LineSegments(g1, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, fog: false })));
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(St, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(SCt, 3)); g2.computeVertexNormals();
    const tm = new THREE.Mesh(g2, new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.15, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.6,
      emissive: t.sm ? 0x2c6a66 : 0xbfe6e0, emissiveIntensity: t.sm ? 0.12 : 0.3, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, fog: false }));
    tm.castShadow = true; tm.frustumCulled = false; grp.add(tm); scene.add(grp);
    let glow = null;
    if (!t.sm) { glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity: 0, fog: false })); glow.position.set(t.at[0], t.h * 0.6, t.at[1]); glow.scale.set(t.h * 0.75, t.h * 1.5, 1); scene.add(glow); }
    let c = null;
    if (t.text) { const tx = h('div', 'tx-name' + (t.sm ? ' dim' : ''), esc(t.text)); tx.style.position = 'absolute'; n.append(tx);
      const ln = svgEl('line', t.sm ? { stroke: '#a9cdef', 'stroke-width': 1.2, 'stroke-dasharray': '4 6' } : { stroke: TEXT.line, 'stroke-width': TEXT.lineW, 'stroke-linecap': 'round' });
      const dot = svgEl('circle', t.sm ? { r: 3.5, fill: 'none', stroke: '#a9cdef', 'stroke-width': 1.2 } : { r: 4.5, fill: '#f2fbf7' }); svg.append(ln, dot); c = { tx, ln, dot }; }
    return { t, grp, c, glow, top: new THREE.Vector3() };
  });
  const cam = new THREE.PerspectiveCamera(e.fov || 56, e.w / e.h, 0.5, 600);
  const curve = new THREE.CatmullRomCurve3((e.path || [[0, 4, 40], [0, 7, -5], [10, 30, -20], [26, 52, -20]]).map(p => new THREE.Vector3(...p)));
  return { n, st: { noCenter: true, r, scene, cam, curve, T, lineMat, A: new THREE.Vector3(), B: new THREE.Vector3(), aim: new THREE.Vector3(...(e.aim || [0, 20, -75])) } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, curve, T, A, B, aim } = st, W = e.w, H = e.h;
  r.domElement.style.opacity = String(ease(l / 10));
  const fl = e.fly || [e.f0, e.f1], u = smooth((f - fl[0]) / (fl[1] - fl[0])) * 0.999;
  curve.getPointAt(u, A); curve.getPointAt(Math.min(1, u + 0.03), B);
  const ak = e.aimAt ? smooth((f - e.aimAt[0]) / (e.aimAt[1] - e.aimAt[0])) : 0;
  B.y = Math.max(B.y, A.y * 0.85) + (e.lookUp ?? 0) * (1 - ak);   // lookUp：低空时略仰（单位同场景，默认不仰）
  B.lerp(aim, ak);
  cam.position.copy(A); cam.lookAt(B); cam.updateMatrixWorld();
  for (const o of T) { const g = ease((f - (o.t.f ?? e.f0 + 60)) / 22); o.grp.scale.set(1, Math.max(0.001, o.t.h * g), 1); o.grp.visible = g > 0.001;
    if (o.glow) { o.glow.material.opacity = 0.9 * ease((f - (o.t.f ?? e.f0 + 60) - 10) / 14); o.glow.visible = o.glow.material.opacity > 0; } }
  r.render(scene, cam);
  for (const o of T) if (o.c) {
    const t = o.t, t0 = (t.f ?? e.f0 + 60) + 16, s = toScreen(o.top.set(t.at[0], t.h, t.at[1]), cam, W, H);
    s[1] = Math.max(s[1], 30);
    const on = s[2] < 1 && s[1] < H - 20 && s[0] > 0 && s[0] < W, dr = on ? ease((f - t0) / 10) : 0, q = on ? ease((f - t0 - 5) / 10) : 0;
    const dx = t.dx ?? (t.sm ? -150 : 170), dy = t.dy ?? (t.sm ? -30 : 44), right = dx >= 0, lx = clamp(s[0] + dx, 30, W - 30), ly = clamp(s[1] + dy, 50, H - 40), op = t.sm ? 0.7 : 1;
    for (const [k, v] of Object.entries({ x1: s[0], y1: s[1], x2: s[0] + (lx - s[0]) * dr, y2: s[1] + (ly - s[1]) * dr, opacity: dr > 0 ? op : 0 })) o.c.ln.setAttribute(k, String(v));
    o.c.dot.setAttribute('cx', String(s[0])); o.c.dot.setAttribute('cy', String(s[1])); o.c.dot.setAttribute('opacity', dr > 0 ? String(op) : '0');
    Object.assign(o.c.tx.style, { display: q > 0 ? '' : 'none', left: (lx + (right ? 14 : -14)) + 'px', top: ly + 'px', transform: `translate(${right ? 0 : -100}%,-50%)`, opacity: String(q * (t.sm ? 0.62 : 1)) });
  }
}
