// 场景渲染器：场景（画什么、何时画、哪一段是焦点）× 档案（怎么下笔）-> 每一帧。
// 纯函数：只依赖 (frame, env)，随机只用 rng(seed)。
import { Ctx, Env, P, rng, jitter } from "../core";
import { stroke } from "../drawingMarks";
import { Profile, Tone } from "./profiles";

export type Fill = { pts: P[]; tone: Tone; key?: boolean };   // key: 萤火时这块涂成强调色
export type Text = { s: string; x: number; y: number; size?: number; align?: CanvasTextAlign };
export type Pose = (f: number) => { rot: number; cx: number; cy: number; dx?: number; dy?: number };
export type El = {
  id: string; stage: number; t0: number; t1: number;
  lines: P[][]; fills?: Fill[]; texts?: Text[]; pose?: Pose; seed: number;
  move?: (f: number) => { dx: number; dy: number; s: number; cx: number; cy: number };   // 位移/缩放（次动作、环境层），连字一起动
};
export type Scene = { W: number; H: number; frames: number; stages: [number, number][]; els: El[];
  view?: { s: number; cx: number; cy: number };
  camera?: (f: number) => number;   // 环境层：整屏极慢推近
  easeStrokes?: boolean };          // 笔画两头缓（不匀速）   // 整体缩放（以 cx,cy 为锚），给字幕区让位

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };

// 焦点权重：当前阶段的元素 1，其余 0，前后各 8 帧过渡
const focusW = (sc: Scene, el: El, f: number) => {
  const [a, b] = sc.stages[el.stage] ?? [0, 0];
  return Math.min(ease((f - a + 8) / 8), ease((b + 8 - f) / 8));
};

// ---------------------------------------------------------------- 地面
const ground = (ctx: Ctx, pr: Profile, sc: Scene, f: number, env: Env) => {
  const { W, H } = sc, g = pr.ground;
  if (g.kind === "transparent") { ctx.clearRect(0, 0, W, H); return; }
  ctx.fillStyle = g.color; ctx.fillRect(0, 0, W, H);
  if (g.kind === "paper" || g.kind === "chalkboard") {
    const key = `grain:${g.kind}:${env.scale}`;
    let layer = env.cache.get(key) as ReturnType<Env["canvas"]> | undefined;
    if (!layer) {
      layer = env.canvas(Math.round(W * env.scale), Math.round(H * env.scale));
      const c = layer.ctx, r = rng(g.kind === "paper" ? 11 : 12); c.scale(env.scale, env.scale);
      for (let i = 0; i < 9000; i++) {
        c.globalAlpha = g.kind === "paper" ? 0.035 + r() * 0.04 : 0.025 + r() * 0.05;
        c.fillStyle = g.kind === "paper" ? (r() < 0.5 ? "#8a7a62" : "#ffffff") : "#d8d6cf";
        c.fillRect(r() * W, r() * H, 1 + r() * 2.2, 1 + r() * 1.4);
      }
      if (g.kind === "chalkboard") {   // 擦过的旧粉笔痕
        for (let i = 0; i < 26; i++) { c.globalAlpha = 0.025; c.fillStyle = "#e9e6dd"; c.beginPath(); c.ellipse(r() * W, r() * H, 140 + r() * 260, 30 + r() * 60, r() * 3, 0, 7); c.fill(); }
      }
      c.globalAlpha = 1; env.cache.set(key, layer);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer.canvas, 0, 0); ctx.restore();
  }
  if (g.kind === "tech") {
    // 静态部分（网格 + 走线 + 节点）缓存一次；每帧只画沿走线流动的光点
    const key = `tech:${pr.id}:${env.scale}`;
    type T = { layer: ReturnType<Env["canvas"]>; traces: P[][] };
    let c0 = env.cache.get(key) as T | undefined;
    if (!c0) {
      const layer = env.canvas(Math.round(W * env.scale), Math.round(H * env.scale)), c = layer.ctx, r = rng(31); c.scale(env.scale, env.scale);
      c.strokeStyle = g.grid!; c.lineWidth = 1;
      for (let x = 0; x <= W; x += 48) { c.globalAlpha = x % 240 === 0 ? 0.9 : 0.45; c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); c.stroke(); }
      for (let y = 0; y <= H; y += 48) { c.globalAlpha = y % 240 === 0 ? 0.9 : 0.45; c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); c.stroke(); }
      // 走线：贴网格的折线，只走画面四边（中间留给主体）
      const traces: P[][] = [];
      for (let i = 0; i < 14; i++) {
        const edge = i % 4, t: P[] = [];
        let x = edge === 0 ? 0 : edge === 1 ? W : 48 * Math.floor(r() * 40), y = edge === 2 ? 0 : edge === 3 ? H : 48 * Math.floor(r() * 22);
        t.push([x, y]);
        for (let k = 0; k < 4; k++) {
          const horiz = (k + edge) % 2 === 0, d = 48 * (2 + Math.floor(r() * 5));
          if (horiz) x += edge === 1 ? -d : d; else y += edge === 3 ? -d : d;
          t.push([x, y]);
        }
        traces.push(t);
      }
      c.globalAlpha = 0.85; c.strokeStyle = g.trace!; c.fillStyle = g.trace!; c.lineWidth = 1.6;
      for (const t of traces) { c.beginPath(); c.moveTo(t[0][0], t[0][1]); for (const q of t.slice(1)) c.lineTo(q[0], q[1]); c.stroke(); const e = t[t.length - 1]; c.beginPath(); c.arc(e[0], e[1], 4, 0, 7); c.fill(); }
      c.globalAlpha = 1; c0 = { layer, traces }; env.cache.set(key, c0);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c0.layer.canvas, 0, 0); ctx.restore();
    ctx.fillStyle = g.pulse!;
    c0.traces.forEach((t, i) => {
      const lens = t.slice(1).map((q, k) => Math.hypot(q[0] - t[k][0], q[1] - t[k][1])), L = lens.reduce((a, b) => a + b, 0);
      let d = (((f * 6 + i * 173) % (L + 400)) - 200); if (d < 0 || d > L) return;
      for (let k = 0; k < lens.length; k++) { if (d <= lens[k]) { const a = t[k], b = t[k + 1], u = d / lens[k]; const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill(); break; } d -= lens[k]; }
    });
    ctx.globalAlpha = 1;
  }
  if (g.kind === "dots") {   // 一亿包装版（yiyi-packaging）的黑色动态点阵：一道很慢的亮波扫过
    const gap = 28, wave = (f / sc.frames) * (W + 600) - 300;
    for (let y = gap / 2; y < H; y += gap) for (let x = gap / 2; x < W; x += gap) {
      const d = Math.abs(x + y * 0.35 - wave), k = Math.exp(-(d * d) / 60000);
      ctx.globalAlpha = 0.13 + 0.22 * k; ctx.fillStyle = "#a9cdef";
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
};

// ---------------------------------------------------------------- 线（每种材质一种下笔方式）
const lineColour = (pr: Profile, w: number, drawn: boolean, ctx: Ctx, W: number): string | CanvasGradient => {
  const grad = (c: string | [string, string]) => { if (typeof c === "string") return c; const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); return g; };
  if (pr.focusMode === "none") return grad(pr.line.base);
  if (w > 0.5) return grad(pr.line.focus);
  return drawn ? (pr.focusMode === "brighten" ? pr.line.dim : grad(pr.line.base)) : grad(pr.line.base);
};

const drawLine = (ctx: Ctx, pr: Profile, pts: P[], p: number, seed: number, col: string | CanvasGradient, w: number) => {
  if (p <= 0 || pts.length < 2) return;
  const asCol = col as string;   // stroke() 只认 fillStyle，渐变也能直接给
  switch (pr.medium) {
    case "pencil-wash": {     // 两遍铅笔：第一遍轻，第二遍沿着回描，有抖动
      stroke(jitter(pts, 1.4, seed), { w: w * 0.8, col: asCol, a: 0.42, taper: 1 }).draw(ctx, p);
      stroke(jitter(pts, 0.9, seed + 7), { w, col: asCol, a: 0.78, taper: 0.8 }).draw(ctx, clamp(p * 1.08 - 0.08));
      break;
    }
    case "glow-line": {       // 外发光 + 一根干净的细线
      stroke(pts, { w: w * 4.5, col: asCol, a: 0.09, taper: 0.3 }).draw(ctx, p);
      stroke(pts, { w: w * 1.8, col: asCol, a: 0.18, taper: 0.5 }).draw(ctx, p);
      stroke(pts, { w, col: asCol, a: 0.96, taper: 0.6 }).draw(ctx, p);
      break;
    }
    case "chalk": {           // 粉笔：断续的短擦痕 + 粉尘
      const r = rng(seed), all = stroke(pts, { w, col: asCol, a: 1, taper: 0 }).cl, n = Math.max(2, Math.floor(all.length * clamp(p)));
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineCap = "round";
      for (let i = 1; i < n; i++) {
        const a = all[i - 1], b = all[i];
        if (r() < 0.1) continue;            // 纸面凹处粉笔没碰到
        ctx.globalAlpha = 0.55 + r() * 0.4; ctx.lineWidth = w * (0.7 + r() * 0.6);
        ctx.beginPath(); ctx.moveTo(a[0] + (r() - 0.5), a[1] + (r() - 0.5)); ctx.lineTo(b[0] + (r() - 0.5), b[1] + (r() - 0.5)); ctx.stroke();
        if (r() < 0.35) { ctx.globalAlpha = 0.25; ctx.fillRect(b[0] + (r() - 0.5) * 7, b[1] + (r() - 0.5) * 7, 1.4, 1.4); }
      }
      ctx.globalAlpha = 1; break;
    }
    case "flat": {            // 平涂风格的线：均匀、不抖
      stroke(pts, { w, col: asCol, a: 1, taper: 0, smooth: true }).draw(ctx, p);
      break;
    }
  }
};

// ---------------------------------------------------------------- 面
const polyPath = (ctx: Ctx, pts: P[]) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]); ctx.closePath(); };
const centroid = (pts: P[]): P => [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];

const drawFill = (ctx: Ctx, pr: Profile, fl: Fill, p: number, seed: number, w: number) => {
  let col = pr.fills[fl.tone]; if (!col || p <= 0) return;
  if (pr.focusMode === "accent" && pr.focusFill && fl.key) col = mix(col, pr.focusFill, w);
  const [cx, cy] = centroid(fl.pts), R = Math.max(...fl.pts.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) + 4;
  ctx.save();
  if (pr.medium === "pencil-wash") {
    // 水彩：从下笔点向外晕开，略微没对齐铅笔线，边缘积色
    const r = rng(seed), k = Math.min(1, R / 40), off: P = [(r() - 0.5) * 6 * k, (r() - 0.5) * 6 * k], pts = jitter(fl.pts.map(([x, y]) => [x + off[0], y + off[1]] as P), 2.2 * k, seed);
    const sx = cx + (r() - 0.5) * R * 0.6, sy = cy + (r() - 0.5) * R * 0.6;
    ctx.beginPath(); ctx.arc(sx, sy, ease(p) * R * 1.9, 0, 7); ctx.clip();
    ctx.globalCompositeOperation = fl.tone === "shine" ? "source-over" : (pr.wash?.blend ?? "multiply");
    if (fl.tone === "shine" || fl.tone === "eye") { ctx.globalAlpha = 0.92; ctx.fillStyle = col; polyPath(ctx, fl.pts); ctx.fill(); ctx.restore(); return; }
    ctx.globalAlpha = pr.wash?.alpha ?? 0.5; ctx.fillStyle = col; polyPath(ctx, pts); ctx.fill();
    ctx.globalAlpha = 0.28; ctx.strokeStyle = col; ctx.lineWidth = 2.5; polyPath(ctx, pts); ctx.stroke();
  } else {
    // 平涂 / 其他：盖章式从中心长出来
    const k = ease(p); ctx.translate(cx, cy); ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k); ctx.translate(-cx, -cy);
    ctx.globalAlpha = k; ctx.fillStyle = col; polyPath(ctx, fl.pts); ctx.fill();
  }
  ctx.restore();
};

// ---------------------------------------------------------------- 字（从左往右写出来）
const drawText = (ctx: Ctx, pr: Profile, t: Text, p: number, w: number) => {
  if (p <= 0) return;
  const size = t.size ?? pr.text.size; ctx.save(); ctx.font = `${size}px ${pr.text.font}`; ctx.textAlign = t.align ?? "center"; ctx.textBaseline = "middle";
  const tw = ctx.measureText(t.s).width, x0 = t.align === "left" ? t.x : t.align === "right" ? t.x - tw : t.x - tw / 2;
  ctx.beginPath(); ctx.rect(x0 - 4, t.y - size, (tw + 8) * clamp(p), size * 2); ctx.clip();
  const c = pr.text.color;
  let fill: string | CanvasGradient = typeof c === "string" ? c : (() => { const g = ctx.createLinearGradient(x0, 0, x0 + tw, 0); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); return g; })();
  if (pr.focusMode !== "none" && w > 0.5) fill = pr.text.focus;
  ctx.fillStyle = fill; ctx.fillText(t.s, t.x, t.y); ctx.restore();
};

// ---------------------------------------------------------------- 一帧
export const renderScene = (ctx: Ctx, sc: Scene, pr: Profile, f: number, env: Env) => {
  ctx.save(); ctx.setTransform(env.scale, 0, 0, env.scale, 0, 0);
  ground(ctx, pr, sc, f, env);
  if (sc.view) { const v = sc.view; ctx.translate(v.cx, v.cy); ctx.scale(v.s, v.s); ctx.translate(-v.cx, -v.cy); }
  if (sc.camera) { const k = sc.camera(f); ctx.translate(960, 420); ctx.scale(k, k); ctx.translate(-960, -420); }
  for (const el of sc.els) {
    if (f < el.t0) continue;
    const w = focusW(sc, el, f), span = el.t1 - el.t0;
    // 上色顺序由档案决定：先线后色（水彩）、先色后线（平涂）、只有线
    const nL = el.lines.length, fills = el.fills ?? [], nF = fills.length;
    let lw: [number, number], fw: [number, number];
    if (pr.order === "fill-then-line") { fw = [0, 0.45]; lw = [0.35, 1]; }
    else if (pr.order === "line-then-fill") { lw = [0, 0.7]; fw = [0.55, 1]; }
    else { lw = [0, 1]; fw = [0.6, 1]; }
    const prog = (i: number, n: number, [a, b]: [number, number]) => {
      const slot = (b - a) / Math.max(1, n), s = el.t0 + span * (a + slot * i), e = s + span * slot * 1.6;
      const q = clamp((f - s) / Math.max(1, e - s));
      return sc.easeStrokes ? ease(q) : q;
    };
    ctx.save();
    if (el.move) { const m = el.move(f); ctx.translate(m.cx + m.dx, m.cy + m.dy); ctx.scale(m.s, m.s); ctx.translate(-m.cx, -m.cy); }
    ctx.save();
    if (el.pose) { const q = el.pose(f); ctx.translate(q.cx + (q.dx ?? 0), q.cy + (q.dy ?? 0)); ctx.rotate(q.rot); ctx.translate(-q.cx, -q.cy); }
    const done = f >= el.t1;
    // 科技底：色块下先垫一层不透明底色，免得网格和走线透过人物
    if (pr.ground.kind === "tech" && pr.medium === "pencil-wash") fills.forEach((fl, i) => {
      const p = prog(i, nF, fw); if (p <= 0 || !pr.fills[fl.tone]) return;
      const [cx, cy] = centroid(fl.pts), R = Math.max(...fl.pts.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) + 4;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, ease(p) * R * 1.9, 0, 7); ctx.clip(); ctx.fillStyle = pr.ground.color; polyPath(ctx, fl.pts); ctx.fill(); ctx.restore();
    });
    const paintFills = () => fills.forEach((fl, i) => drawFill(ctx, pr, fl, prog(i, nF, fw), el.seed + 100 + i, w));
    const paintLines = () => el.lines.forEach((ln, i) => drawLine(ctx, pr, ln, prog(i, nL, lw), el.seed + i, lineColour(pr, w, done, ctx, sc.W), pr.line.w));
    if (pr.order === "fill-then-line") { paintFills(); paintLines(); } else { paintLines(); paintFills(); }
    ctx.restore();
    (el.texts ?? []).forEach((t, i) => drawText(ctx, pr, t, prog(i, (el.texts ?? []).length, [0.3, 1]), w));
    ctx.restore();
  }
  ctx.restore();
};
