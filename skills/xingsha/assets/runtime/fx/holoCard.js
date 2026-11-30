// holoCard：镭射全息卡（讲“拿到结果 / 成就 / 会员卡 / 这张卡值 xx 万”这类高光时刻）。
// 学自 threejs.cc「Mirage · Holographic Card」（spite codevember）的衍射光栅：相位 u = dot(L.xy + V.xy, g)，色带 = 三角波查 5 色渐变（原作 uRampMix 分支）；
// 卡内徽章用视差 off = V.xy / V.z 做“沉在玻璃下面”。原作无许可证，只借公式，代码自写。彩带限制在规范色阶（雾蓝 → 薄荷），不用紫、黄、金。
// 2.1.0 外观按审美规范 r5 重做：卡 = 有厚度的哑光实体边框（左雾蓝 → 右薄荷）+ 深雾蓝磨砂卡面，衍射彩带只在雾蓝 → 薄荷色阶里走；
// 卡面下面沉着一组逐月升高的小柱和几条细纹（视差层，有含义的细节，代替旧的星徽和刻度环）；卡面文字 = 统一文字规范（宋体渐变名称 + 宋体渐变数字 + 苹方细体小字）；
// 卡边一条细亮线，背后一团很淡的同色光，脚下一片柔和的落地阴影。横版元素框默认用横卡（占框宽约八成）。
// 参数：title（名称）、value（大数字）、tag（可选小字，只在不含英文字母时显示）、grating（radial 默认 | linear）、spacing、order2、depth（视差深度）、
//       flip [开始, 结束]（翻入帧）、tilt（轻摇幅度）、fov、fill（卡占元素框的比例，默认 0.8）。
//       颜色都是可选覆盖：frame（边框）、glow（背后的光）、ramp（5 色彩带）、valueColor（数字纯色，默认规范渐变）。
//       新增可选：orient（'landscape' | 'portrait'，默认按元素框宽高自动）、bars（卡面下小柱的高度数组 0–1，默认 12 根逐步升高）。
//       停用：no、en（编号和英文不显示）；tag 含英文字母时不显示。
import { THREE, RoundedBoxGeometry, clamp, ease, h, stage, TEXT } from '../three3d.js';

const VS = `uniform vec3 uCam; varying vec2 vUv; varying vec3 vVt;
void main(){ vUv = uv; vVt = normalize(uCam - position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FS = `uniform vec3 uRamp[5]; uniform vec3 uL; uniform float uSpacing, uOrder2, uDepth, uRadial, uBoost, uAsp; uniform vec2 uFace;
uniform sampler2D uArt, uText; varying vec2 vUv; varying vec3 vVt;
vec3 ramp5(float t){ t = clamp(t, 0., 1.) * 4.; float i = floor(min(t, 3.999)), k = fract(t);
  return i < .5 ? mix(uRamp[0], uRamp[1], k) : i < 1.5 ? mix(uRamp[1], uRamp[2], k) : i < 2.5 ? mix(uRamp[2], uRamp[3], k) : mix(uRamp[3], uRamp[4], k); }
vec3 band(float w){ float x = clamp((w - 400.) / 300., 0., 1.), tri = 1. - abs(fract(x * 1.5) * 2. - 1.);
  return ramp5(tri) * smoothstep(385., 435., w) * (1. - smoothstep(660., 725., w)); }
vec3 diffract(float u){ float a = abs(u) * uSpacing; return band(a) + band(a * .5) * uOrder2 + band(a * .3333) * uOrder2 * .5; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 c = vUv - .5; c.y *= uAsp;
  vec2 g = mix(normalize(vec2(.8, .6)), normalize(vec2(-c.y, c.x) + 1e-4), uRadial);   // 斜条纹 ↔ CD 放射光栅
  vec3 holo = diffract(dot(uL.xy + vVt.xy, g) + length(c) * .35);
  vec2 off = vVt.xy / max(vVt.z, .22);
  vec4 art = texture2D(uArt, vUv - off * uDepth);                                     // 徽章：视差，像在卡面下面
  vec4 txt = texture2D(uText, vUv);                                                   // 文字：印在表面
  float vig = smoothstep(.75, .25, length(c * vec2(1., .8)));
  vec3 base = mix(vec3(.012, .042, .105), vec3(.011, .068, .058), clamp(vUv.x * .8 + (1. - vUv.y) * .3, 0., 1.)) * (.75 + .6 * vig);   // 深雾蓝 → 深青绿的磨砂卡面
  float sheen = exp(-pow((c.x * .8 + c.y * .45) - (vVt.x * 2.2 - vVt.y * .8), 2.) * 30.) * .15;   // 斜向扫光
  float grain = (hash(floor(vUv * 900.)) - .5) * .025;
  vec3 col = base + holo * (.2 + .5 * art.a) * uBoost + art.rgb * art.a * (.35 + .9 * holo) + vec3(sheen + grain);
  col = mix(col, txt.rgb * (1. + .2 * holo), txt.a);
  vec2 ed2 = min(vUv, 1. - vUv) * uFace; float ed = min(ed2.x, ed2.y);
  col = mix(col, vec3(.9, .97, .94), .55 * (1. - smoothstep(.008, .035, ed)));                 // 卡面边缘一条细亮线
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 卡面画布：徽章层（视差）和文字层（表面）。字体由引擎在 init 之前载好。
function canvasTex(W, H, draw) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; draw(cv.getContext('2d'), W, H); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const noLatin = s => s && !/[A-Za-z]/.test(String(s));
function gradText(g, text, x, y, font, maxW, align = 'left') {
  g.font = font; g.textAlign = align; g.textBaseline = 'alphabetic';
  const w = Math.min(maxW, g.measureText(text).width), x0 = align === 'right' ? x - w : x, gr = g.createLinearGradient(x0, 0, x0 + w, 0);
  TEXT.grad.forEach((c, i) => gr.addColorStop([0, 0.55, 1][i], c));
  g.fillStyle = gr; g.fillText(text, x, y, maxW);
}

export function build(e) {
  const n = h('div', 'el x3'); Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene } = stage(n, e.w, e.h);
  const land = e.orient ? e.orient === 'landscape' : e.w >= e.h;
  const CW = land ? 7.4 : 5, CH = land ? 4.6 : 7, TW = land ? 1480 : 1000, TH = land ? 920 : 1400;
  // 视差层：一组逐月升高的小柱（“做满一年”的积累）+ 几条细纹，沉在卡面下面，颜色由衍射彩带给
  const art = canvasTex(TW, TH, (g, W, H) => {
    const bars = e.bars || Array.from({ length: 12 }, (_, i) => 0.14 + 0.86 * Math.pow((i + 1) / 12, 1.6));
    const bx0 = land ? W * 0.6 : W * 0.14, bx1 = W * 0.9, by = land ? H * 0.82 : H * 0.56, bh = land ? H * 0.52 : H * 0.3, bw = (bx1 - bx0) / bars.length;
    bars.forEach((v, i) => { g.fillStyle = `rgba(255,255,255,${(0.4 + 0.55 * (i + 1) / bars.length).toFixed(3)})`; const hh = bh * clamp(v); g.beginPath(); g.roundRect(bx0 + bw * i + bw * 0.16, by - hh, bw * 0.68, hh, 5); g.fill(); });
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(bx0, by + 10, bx1 - bx0, 2);
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1.5;
    for (let k = 0; k < 7; k++) { g.beginPath(); for (let x = 0; x <= W; x += 8) { const y = H * (0.2 + k * 0.1) + Math.sin(x / W * Math.PI * 2 + k * 0.7) * H * 0.035; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  });
  // 表面文字：名称（宋体渐变）在左上，数字（宋体渐变、字距收紧）在左下，可选小字在右上
  const text = canvasTex(TW, TH, (g, W, H) => {
    const mx = land ? 96 : 76, maxW = land ? W * 0.47 : W - mx * 2;
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14; g.shadowOffsetY = 4;
    g.letterSpacing = '2px'; gradText(g, e.title || '', mx, land ? 190 : 230, `${land ? 92 : 100}px ${TEXT.serif}`, land ? W * 0.6 : maxW);
    if (noLatin(e.tag)) { g.letterSpacing = '5px'; g.font = `${TEXT.sansWeight} 34px ${TEXT.sans}`; g.textAlign = 'right'; g.fillStyle = TEXT.note; g.fillText(String(e.tag), W - mx, land ? 180 : 130); }
    g.letterSpacing = '-6px';
    g.font = `200px ${TEXT.serif}`; const vs = Math.floor(Math.min(land ? 210 : 170, 200 * maxW / Math.max(1, g.measureText(e.value || '').width)));   // 数字按可用宽度定字号，不压到小柱
    if (e.valueColor) { g.font = `${vs}px ${TEXT.serif}`; g.textAlign = 'left'; g.fillStyle = e.valueColor; g.fillText(e.value || '', mx, H - (land ? 130 : 170)); }
    else gradText(g, e.value || '', mx, H - (land ? 130 : 170), `${vs}px ${TEXT.serif}`, maxW + 20);
  });
  const ramp = (e.ramp || ['#7fa8dc', '#93c4ee', '#7fbcc4', '#86c2b4', '#c4e8bc']).map(c => new THREE.Color(c));
  const U = { uRamp: { value: ramp }, uL: { value: new THREE.Vector3(0.32, 0.46, 0.83) }, uCam: { value: new THREE.Vector3() },
    uSpacing: { value: e.spacing ?? 900 }, uOrder2: { value: e.order2 ?? 0.35 }, uDepth: { value: e.depth ?? 0.05 },
    uRadial: { value: e.grating === 'linear' ? 0 : 1 }, uAsp: { value: CH / CW }, uFace: { value: new THREE.Vector2(CW - 0.22, CH - 0.22) }, uBoost: { value: 1 }, uArt: { value: art }, uText: { value: text } };
  const card = new THREE.Group(); scene.add(card);
  // 边框：哑光实体，从左到右 雾蓝 → 青 → 薄荷（顶点色）；写了 frame 就整体用它
  const bg = new RoundedBoxGeometry(CW, CH, 0.16, 4, 0.24), BP = bg.attributes.position, BC = new Float32Array(BP.count * 3);
  const stops = (e.frame ? [e.frame, e.frame, e.frame] : [0x5f8ac4, 0x62a8b8, 0x6fb5a0]).map(c => new THREE.Color(c));
  for (let i = 0; i < BP.count; i++) { const u = clamp(BP.getX(i) / CW + 0.5, 0, 0.999) * 2, k = Math.floor(u), c = stops[k].clone().lerp(stops[k + 1], u - k); BC[i * 3] = c.r; BC[i * 3 + 1] = c.g; BC[i * 3 + 2] = c.b; }
  bg.setAttribute('color', new THREE.BufferAttribute(BC, 3));
  const frame = new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.14, roughness: 0.56, clearcoat: 0.3, clearcoatRoughness: 0.5 }));
  card.add(frame);
  // 卡面：圆角矩形，UV 归一到 0–1
  const fw = CW - 0.22, fh = CH - 0.22, rr = 0.16, sh = new THREE.Shape();
  sh.moveTo(-fw / 2 + rr, -fh / 2); sh.lineTo(fw / 2 - rr, -fh / 2); sh.quadraticCurveTo(fw / 2, -fh / 2, fw / 2, -fh / 2 + rr); sh.lineTo(fw / 2, fh / 2 - rr);
  sh.quadraticCurveTo(fw / 2, fh / 2, fw / 2 - rr, fh / 2); sh.lineTo(-fw / 2 + rr, fh / 2); sh.quadraticCurveTo(-fw / 2, fh / 2, -fw / 2, fh / 2 - rr); sh.lineTo(-fw / 2, -fh / 2 + rr); sh.quadraticCurveTo(-fw / 2, -fh / 2, -fw / 2 + rr, -fh / 2);
  const fg = new THREE.ShapeGeometry(sh, 12), P = fg.attributes.position, UV = fg.attributes.uv;
  for (let i = 0; i < P.count; i++) UV.setXY(i, (P.getX(i) + fw / 2) / fw, (P.getY(i) + fh / 2) / fh);
  fg.translate(0, 0, 0.082);
  const face = new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS })); card.add(face);
  // 背后一团很淡的同色光（加性，alpha 承载强度，透明处露出点阵）
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.9, CH * 1.3), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(e.glow || '#8fc4cf') }, uI: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 uC; uniform float uI; varying vec2 vUv; void main(){ vec2 d = (vUv - .5) * 2.; float a = exp(-dot(d, d) * 3.5) * (1. - smoothstep(.8, 1., max(abs(d.x), abs(d.y)))) * uI; gl_FragColor = vec4(uC, clamp(a, 0., 1.)); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.z = -1.5; scene.add(glow);
  // 落地阴影：卡脚下一片淡淡的受光地面，中间一块柔和的暗影
  const sv = document.createElement('canvas'); sv.width = 512; sv.height = 128; const sg = sv.getContext('2d');
  let gr = sg.createRadialGradient(256, 64, 0, 256, 64, 256); gr.addColorStop(0, 'rgba(150,200,215,.24)'); gr.addColorStop(0.5, 'rgba(134,194,180,.09)'); gr.addColorStop(1, 'rgba(134,194,180,0)');
  sg.save(); sg.translate(0, 64); sg.scale(1, 0.25); sg.translate(0, -64); sg.fillStyle = gr; sg.fillRect(0, -200, 512, 528);
  gr = sg.createRadialGradient(256, 64, 0, 256, 64, 150); gr.addColorStop(0, 'rgba(2,6,10,.95)'); gr.addColorStop(0.55, 'rgba(2,6,10,.6)'); gr.addColorStop(1, 'rgba(2,6,10,0)');
  sg.fillStyle = gr; sg.fillRect(0, -200, 512, 528); sg.restore();
  const svt = new THREE.CanvasTexture(sv); svt.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(CW * 1.5, CW * 0.17), new THREE.MeshBasicMaterial({ map: svt, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.position.set(0.1, -CH / 2 - 0.34, -0.4); shadow.renderOrder = -1; scene.add(shadow);
  r.toneMappingExposure = 1.0; r.domElement.style.filter = 'drop-shadow(0 0 24px rgba(169,216,222,.2))';
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.1); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 2.4); rim.position.set(6, 2.5, -3); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(e.fov || 28, e.w / e.h, 0.1, 100);
  const fill = e.fill ?? 0.8, vh = CH / fill;    // 卡占元素框高或宽的 80%（取先顶到的一边）
  cam.position.set(0, -0.12, Math.max(vh, CW / fill / (e.w / e.h)) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)))); cam.lookAt(0, -0.12, 0); cam.updateMatrixWorld();
  return { n, st: { noCenter: true, r, scene, cam, card, U, glow, shadow, tmp: new THREE.Vector3() } };
}

export function update(e, st, f, l) {
  const { r, scene, cam, card, U, glow, shadow, tmp } = st;
  const [a, b] = e.flip || [e.f0 + 2, e.f0 + 24], q = clamp((f - a) / Math.max(1, b - a)), t = l / 30, tilt = e.tilt ?? 0.24;
  r.domElement.style.opacity = String(ease(q * 3));
  const settle = ease((f - b) / 20);                     // 翻完以后才开始轻摇
  card.rotation.set(0.4 * tilt * Math.sin(t * 0.9) * settle - 0.05, -Math.PI / 2 * (1 - ease(q)) + tilt * Math.sin(t * 1.2 + 0.4) * settle, 0);
  card.position.y = 0.06 * Math.sin(t * 1.1) * settle;
  card.scale.setScalar(0.9 + 0.1 * ease(q));
  shadow.material.opacity = ease(q) * 0.95; shadow.scale.x = 0.25 + 0.75 * Math.abs(Math.cos(card.rotation.y));
  card.updateMatrixWorld(); U.uCam.value.copy(card.worldToLocal(tmp.copy(cam.position)));
  // 翻转瞬间彩带冲亮一次
  U.uBoost.value = 1 + 0.8 * Math.max(0, Math.sin(Math.PI * clamp((f - a - 6) / 18)));
  glow.material.uniforms.uI.value = 0.22 * ease(q) + 0.05 * Math.sin(t * 1.3) * settle;
  r.render(scene, cam);
}
