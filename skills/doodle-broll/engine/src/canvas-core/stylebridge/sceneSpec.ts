// 画面描述（JSON）-> 场景。
// 画面描述只写：每个节拍（一句口播）出现哪些道具、放在哪个位置；时间、焦点、布局、字幕让位由这里自动算。
// 道具在自己的“标准时间”里画好，再整体拉伸进节拍窗口（法槌这类动作随之缩放）。
import { P } from "../core";
import { El, Scene } from "./render";
import { arrows, cards, ell, hamster, jury, person, rect, wavy } from "./sceneCourt";

export type Slot = "L" | "R" | "C" | "M" | "B";
export type PropSpec = {
  prop: "person" | "judge" | "cards" | "crowd" | "phone" | "laptop" | "coins" | "bubble";
  slot?: Slot; her?: boolean; paper?: boolean; label?: string | null; labels?: string[];
  wig?: boolean; benchLabel?: string; tones?: ("her" | "him" | "both")[]; n?: number;
};
export type Beat = { f0: number; f1: number; text?: string; props: PropSpec[]; arrows?: boolean };
export type Spec = { id?: string; frames: number; beats: Beat[]; view?: number; motion?: "v1" | "v2" };

// ---------------------------------------------------------------- 动效 v2：按 skills/doodle-broll/references/motion-v2.md（测试版）
// 次动作晚 2–3 帧、幅度小一半；环境层 ≤ 主动作 20%；成组错开总长 ≤ 15 帧；出结果回弹 ≤ 3%；空间移动不匀速
const bbox = (els: El[]): P => { const pts = els.flatMap((e) => e.lines.flat()); const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
const sm = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const outQ = (x: number) => { x = Math.max(0, Math.min(1, x)); return 1 - (1 - x) ** 3; };
type Mv = { dx: number; dy: number; s: number };
const addMove = (e: El, c: P, fn: (f: number) => Partial<Mv>) => {
  const prev = e.move;
  e.move = (f) => { const a = prev ? prev(f) : { dx: 0, dy: 0, s: 1, cx: c[0], cy: c[1] }, b = fn(f); return { dx: a.dx + (b.dx ?? 0), dy: a.dy + (b.dy ?? 0), s: a.s * (b.s ?? 1), cx: a.cx, cy: a.cy }; };
};
const motionV2 = (els: El[], frames: number) => {
  const by = (re: RegExp) => els.filter((e) => re.test(e.id));
  // 1. 落槌：冲击线晚 2 帧；法官席、卡片、法官吉祥物整体轻震（次动作）
  const impact = els.find((e) => e.id === "impact");
  if (impact) {
    const strike = impact.t0; impact.t0 = strike + 2; impact.t1 = strike + 6;
    const shake = [0, 0, 3, -2, 1, 0];
    for (const e of by(/^(bench|hamster|wig|card\d+)$/)) addMove(e, [960, 500], (f) => { const k = Math.round(f - strike); return { dy: k >= 0 && k < shake.length ? shake[k] : 0 }; });
  }
  // 2. 箭头送出：两份陈述纸朝中间让一下（晚 2 帧、8 帧缓出）
  const arrow = els.find((e) => e.id === "arrows");
  if (arrow) for (const e of by(/-paper$/)) { const c = bbox([e]), dir = c[0] < 960 ? 1 : -1; addMove(e, c, (f) => ({ dx: dir * 8 * outQ((f - arrow.t0 - 2) / 8) })); }
  // 3. 卡片落位：从下方 14px 进来，回弹 ≤3%（出结果）
  for (const e of by(/^card\d+$/)) { const c = bbox([e]), t = e.t0; addMove(e, c, (f) => { const q = (f - t) / 10; return { dy: q < 0 ? 14 : q < 0.8 ? 14 - 15 * outQ(q / 0.8) : q < 1 ? -1 + sm((q - 0.8) / 0.2) : 0 }; }); }
  // 4. 人群：15 帧内依次冒出来，每个小弹一下（0.6 → 1.03 → 1）
  const heads = by(/^j\d+$/);
  if (heads.length) {
    const base = Math.min(...heads.map((e) => e.t0)), step = Math.min(3, 15 / heads.length);
    heads.forEach((e, i) => { e.t0 = base + i * step; e.t1 = e.t0 + 10; const c = bbox([e]), t = e.t0;
      addMove(e, c, (f) => { const q = (f - t) / 9; return { s: q < 0 ? 0.6 : q < 0.66 ? 0.6 + 0.43 * outQ(q / 0.66) : q < 1 ? 1.03 - 0.03 * sm((q - 0.66) / 0.34) : 1 }; }); });
  }
  // 5. 环境层：画完的人和法官吉祥物轻轻呼吸（±0.8%，周期错开），整屏 2.5% 极慢推近（见 specScene）
  const groups: [RegExp, number][] = [[/^p\d+-/, 0], [/^(hamster|wig|gavel)$/, 1]];
  for (const [re] of groups) {
    const members = by(re), keys = [...new Set(members.map((e) => (e.id.match(/^p\d+/) ?? ["ham"])[0]))];
    keys.forEach((k, gi) => {
      const g = members.filter((e) => (e.id.match(/^p\d+/) ?? ["ham"])[0] === k), c = bbox(g), done = Math.max(...g.map((e) => e.t1)), period = 96 + gi * 17 + (k === "ham" ? 9 : 0);
      for (const e of g) addMove(e, c, (f) => ({ s: 1 + 0.008 * Math.sin((2 * Math.PI * (f - done)) / period) * sm((f - done) / 20) }));
    });
  }
  return { camera: (f: number) => 1 + 0.025 * sm(f / frames), easeStrokes: true };
};

const XY: Record<Slot, P> = { L: [330, 520], R: [1590, 520], C: [960, 380], M: [960, 744], B: [960, 940] };

// ---------------------------------------------------------------- 新道具（标准时间从 0 开始）
const phone = ([x, y]: P, label: string | null | undefined, seed: number): El[] => {
  const w = 220, h = 400, body = rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2), scr = rect(x - w / 2 + 16, y - h / 2 + 40, x + w / 2 - 16, y + h / 2 - 34);
  const lines = [0, 1, 2, 3, 4].map((i) => wavy(x - 70, x + (i % 2 ? 30 : 70), y - h / 2 + 90 + i * 46, seed + i));
  return [
    { id: "phone" + seed, stage: 0, t0: 0, t1: 40, seed, lines: [body, scr, ell(x, y - h / 2 + 20, 5, 5, 0, 12), ...lines],
      fills: [{ pts: body, tone: "gavel" }, { pts: scr, tone: "screen", key: true }] },
    ...(label ? [{ id: "phone-l" + seed, stage: 0, t0: 30, t1: 50, seed: seed + 9, lines: [], texts: [{ s: label, x, y: y + h / 2 + 44 }] }] : []),
  ];
};
const laptop = ([x, y]: P, label: string | null | undefined, seed: number): El[] => {
  const sw = 440, sh = 280, top = y - 60, scr = rect(x - sw / 2, top - sh / 2, x + sw / 2, top + sh / 2), inner = rect(x - sw / 2 + 16, top - sh / 2 + 16, x + sw / 2 - 16, top + sh / 2 - 16);
  const base: P[] = [[x - sw / 2 - 10, top + sh / 2], [x + sw / 2 + 10, top + sh / 2], [x + sw / 2 + 50, top + sh / 2 + 34], [x - sw / 2 - 50, top + sh / 2 + 34], [x - sw / 2 - 10, top + sh / 2]];
  return [
    { id: "laptop" + seed, stage: 0, t0: 0, t1: 45, seed, lines: [scr, inner, base, ...[0, 1, 2, 3].map((i) => wavy(x - 160, x + (i % 2 ? 60 : 160), top - 80 + i * 50, seed + i))],
      fills: [{ pts: scr, tone: "gavel" }, { pts: inner, tone: "screen", key: true }, { pts: base, tone: "wood" }] },
    ...(label ? [{ id: "laptop-l" + seed, stage: 0, t0: 35, t1: 55, seed: seed + 9, lines: [], texts: [{ s: label, x, y: top + sh / 2 + 86 }] }] : []),
  ];
};
const coins = ([x, y]: P, label: string | null | undefined, seed: number): El[] => {
  const els: El[] = []; let k = 0;
  [[-90, 3], [0, 5], [90, 4]].forEach(([dx, n]) => { for (let i = 0; i < n; i++) { const c = ell(x + dx, y + 60 - i * 22, 40, 13, 0, 24); els.push({ id: `coin${seed}-${k}`, stage: 0, t0: k * 3, t1: k * 3 + 8, seed: seed + k, lines: [c], fills: [{ pts: c, tone: "coin", key: true }] }); k++; } });
  if (label) els.push({ id: "coins-l" + seed, stage: 0, t0: k * 3, t1: k * 3 + 18, seed: seed + 99, lines: [], texts: [{ s: label, x, y: y + 130 }] });
  return els;
};
const bubble = ([x, y]: P, label: string | null | undefined, seed: number, flip: boolean): El[] => {
  const w = 300, h = 120, box = rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2), tx = flip ? x + 60 : x - 60;
  const tail: P[] = [[tx - 20, y + h / 2], [tx + (flip ? 30 : -30), y + h / 2 + 46], [tx + 20, y + h / 2]];
  return [{ id: "bubble" + seed, stage: 0, t0: 0, t1: 30, seed, lines: [box, tail], fills: [{ pts: box, tone: "card", key: true }],
    texts: label ? [{ s: label, x, y, size: 40 }] : [{ s: "……", x, y, size: 40 }] }];
};

// ---------------------------------------------------------------- 把一组道具挪到某个位置、塞进某个时间窗
const shift = (els: El[], dx: number, dy: number): El[] => (dx === 0 && dy === 0 ? els : els.map((e) => ({
  ...e,
  lines: e.lines.map((l) => l.map(([x, y]) => [x + dx, y + dy] as P)),
  fills: e.fills?.map((f) => ({ ...f, pts: f.pts.map(([x, y]) => [x + dx, y + dy] as P) })),
  texts: e.texts?.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy })),
  pose: e.pose ? (f: number) => { const q = e.pose!(f); return { ...q, cx: q.cx + dx, cy: q.cy + dy }; } : undefined,
})));
const fit = (els: El[], b0: number, b1: number, stage: number): El[] => {
  const lo = Math.min(...els.map((e) => e.t0)), hi = Math.max(...els.map((e) => e.t1)), k = (b1 - b0) / Math.max(1, hi - lo);
  const fwd = (t: number) => b0 + (t - lo) * k, back = (f: number) => lo + (f - b0) / k;
  return els.map((e) => ({ ...e, stage, t0: fwd(e.t0), t1: Math.max(fwd(e.t0) + 3, fwd(e.t1)), pose: e.pose ? (f: number) => e.pose!(back(f)) : undefined }));
};

const build = (p: PropSpec, seed: number): El[] => {
  const slot = p.slot ?? ({ person: "L", judge: "C", cards: "M", crowd: "B", phone: "C", laptop: "C", coins: "M", bubble: "C" } as Record<string, Slot>)[p.prop];
  const [x, y] = XY[slot];
  switch (p.prop) {
    case "person": { const her = p.her ?? slot === "R"; return shift(person("p" + seed, slot === "R" ? 1590 : slot === "L" ? 330 : x, her, 0, seed, p.label === undefined ? null : p.label, p.paper ?? false), 0, 0); }
    case "judge": return shift(hamster(0, { wig: p.wig, benchLabel: p.benchLabel ?? "" }), x - 960, y - 380);
    case "cards": return shift(cards(0, p.labels ?? [p.label ?? "结果"]), x - 960, y - 744);
    case "crowd": {
      const n = p.n ?? 15, tones = p.tones ?? Array(n).fill("both");
      return shift(jury(0, tones, p.label ?? ""), x - 960, y - 940);
    }
    case "phone": return phone(slot === "C" ? [x, y - 20] : [x, y], p.label, seed);
    case "laptop": return laptop([x, y], p.label, seed);
    case "coins": return coins([x, y - 40], p.label, seed);
    case "bubble": return bubble(slot === "L" ? [560, 200] : slot === "R" ? [1360, 200] : [x, 160], p.label, seed, slot === "R");
  }
};

export const specScene = (spec: Spec): Scene => {
  const els: El[] = [], stages: [number, number][] = [];
  spec.beats.forEach((b, i) => {
    const dur = b.f1 - b.f0, b0 = b.f0 + 2, b1 = b.f0 + Math.max(18, dur * 0.88), step = Math.min(14, dur * 0.18);
    stages.push([b.f0, i === spec.beats.length - 1 ? spec.frames + 20 : b.f1]);
    if (b.arrows) els.push(...fit([arrows(0)], b0, b0 + Math.max(10, dur * 0.3), i));
    b.props.forEach((p, k) => els.push(...fit(build(p, 10 + i * 100 + k * 17), Math.min(b1 - 10, b0 + k * step), b1, i)));
  });
  const v2 = spec.motion === "v2" ? motionV2(els, spec.frames) : {};
  return { W: 1920, H: 1080, frames: spec.frames, stages, els, view: { s: spec.view ?? 0.84, cx: 960, cy: 30 }, ...v2 };
};
