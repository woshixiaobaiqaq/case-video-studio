// 示例场景 + 道具库：口播段“吵完架，两个人各写一份陈述，吉祥物法官看完给判决，再布置一个和解任务。案子公开以后，网友还能来当陪审员投票。”
// 道具（person / hamster 法官吉祥物 / arrows / cards / jury）也被 sceneSpec.ts 复用。
// 只描述画什么、什么时候画、哪段是焦点；不含任何颜色和笔触（那是风格档案的事）。
import { P, rng } from "../core";
import { ellipsePts } from "../drawingMarks";
import { El, Scene } from "./render";

const FPS = 30, FRAMES = 15 * FPS;
export const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0, n = 30): P[] => { const e = ellipsePts(cx, cy, rx, ry, rot, n); return [...e, e[0], e[1]]; };
export const arcP = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 12): P[] => Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P; });
const seg = (a: P, b: P, n = 10): P[] => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as P);
export const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [...seg([x0, y0], [x1, y0]), ...seg([x1, y0], [x1, y1]), ...seg([x1, y1], [x0, y1]), ...seg([x0, y1], [x0, y0]), [x0, y0]];
export const rotP = (pts: P[], cx: number, cy: number, deg: number): P[] => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
export const wavy = (x0: number, x1: number, y: number, seed: number): P[] => { const r = rng(seed), n = 9; return Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * i) / (n - 1), y + (r() - 0.5) * 5] as P); };

// ---------------------------------------------------------------- 一个人（半身）+ 手里的陈述纸
export const person = (id: string, cx: number, her: boolean, t0: number, seed: number, label?: string | null, paperOn = true): El[] => {
  const hy = 400, side = her ? -1 : 1;
  const head = ell(cx, hy, 60, 72, 0, 32);
  const hair: P[] = her
    ? [[cx - 64, hy + 70], [cx - 72, hy - 10], [cx - 50, hy - 66], [cx, hy - 84], [cx + 50, hy - 66], [cx + 72, hy - 10], [cx + 64, hy + 70]]
    : [[cx - 62, hy - 6], [cx - 58, hy - 52], [cx - 20, hy - 82], [cx + 30, hy - 80], [cx + 60, hy - 48], [cx + 62, hy - 6]];
  const fringe: P[] = her ? [[cx - 54, hy - 34], [cx - 10, hy - 24], [cx + 42, hy - 44]] : [[cx - 60, hy - 26], [cx - 18, hy - 42], [cx + 24, hy - 34], [cx + 60, hy - 38]];
  const hairFill: P[] = her
    ? [...hair, [cx + 52, hy + 70], [cx + 56, hy + 10], ...fringe.slice().reverse(), [cx - 56, hy + 10], [cx - 52, hy + 70]]
    : [...hair, ...fringe.slice().reverse()];
  const neck: P[][] = [[[cx - 22, hy + 68], [cx - 24, hy + 104]], [[cx + 22, hy + 68], [cx + 24, hy + 104]]];
  const shoulders: P[] = [[cx - 150, 640], [cx - 132, 560], [cx - 70, 520], [cx - 24, hy + 104], [cx, hy + 116], [cx + 24, hy + 104], [cx + 70, 520], [cx + 132, 560], [cx + 150, 640]];
  // 五官：眼睛、眉毛（皱着，刚吵完）、嘴
  const eyes: P[][] = [ell(cx - 22, hy + 6, 4.5, 5.5), ell(cx + 22, hy + 6, 4.5, 5.5)];
  const brows: P[][] = [[[cx - 36, hy - 12], [cx - 12, hy - 6]], [[cx + 12, hy - 6], [cx + 36, hy - 12]]];
  const mouth: P[] = [[cx - 14, hy + 40], [cx, hy + 36], [cx + 14, hy + 40]];
  const body: El = {
    id: id + "-body", stage: 0, t0, t1: t0 + 60, seed,
    lines: [head, hair, fringe, ...neck, shoulders, ...brows, mouth],
    fills: [
      { pts: [...shoulders, [cx - 150, 640]] as P[], tone: "cloth" },
      { pts: head, tone: "skin" }, { pts: hairFill, tone: her ? "hairHer" : "hairHim" },
      ...eyes.map((e) => ({ pts: e, tone: "eye" as const })),
    ],
  };
  // 陈述纸：拿在胸前，略斜；上面一行行写出来
  const px = cx + side * 6, py = 760, rot = side * -4;
  const sheet = rotP(rect(px - 115, py - 120, px + 115, py + 120), px, py, rot);
  const writing = [0, 1, 2, 3, 4, 5].map((i) => rotP(wavy(px - 85, px + (i === 5 ? 20 : 85), py - 78 + i * 32, seed + 40 + i), px, py, rot));
  const hands: P[][] = [ell(px - 118, py + 10, 20, 26, 0, 20), ell(px + 118, py + 10, 20, 26, 0, 20)];
  const paper: El = {
    id: id + "-paper", stage: 0, t0: t0 + 45, t1: t0 + 120, seed: seed + 20,
    lines: [sheet, ...writing, ...hands],
    fills: [{ pts: sheet, tone: "paper", key: true }, ...hands.map((h) => ({ pts: h, tone: "skin" as const }))],
    texts: label === null ? [] : [{ s: label ?? (her ? "她的陈述" : "他的陈述"), x: px, y: 948 }],
  };
  return paperOn ? [body, paper] : [body];
};

// ---------------------------------------------------------------- 法官吉祥物（默认小仓鼠造型）+ 法官席 + 法槌
const HX = 960, HY = 330;
export const hamster = (t0: number, opt: { wig?: boolean; benchLabel?: string } = {}): El[] => {
  const bench: El = {
    id: "bench", stage: 1, t0, t1: t0 + 30, seed: 300,
    lines: [rect(690, 500, 1230, 526), rect(712, 526, 1208, 650), [[760, 556], [760, 620]], [[1160, 556], [1160, 620]]],
    fills: [{ pts: rect(690, 500, 1230, 526), tone: "wood" }, { pts: rect(712, 526, 1208, 650), tone: "wood" }],
    texts: opt.benchLabel === "" ? [] : [{ s: opt.benchLabel ?? "法官", x: 960, y: 590, size: 40 }],
  };
  const half: P[] = [[HX, HY - 92], [HX + 62, HY - 82], [HX + 102, HY - 42], [HX + 126, HY + 14], [HX + 124, HY + 58], [HX + 86, HY + 92], [HX, HY + 102]];
  const head: P[] = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [2 * HX - x, y] as P).slice(0, -1), ...half.slice(0, 2)];
  const earL = ell(HX - 74, HY - 80, 22, 18, -0.5), earR = ell(HX + 74, HY - 80, 22, 18, 0.5);
  const innerL = ell(HX - 74, HY - 79, 11, 8, -0.5), innerR = ell(HX + 74, HY - 79, 11, 8, 0.5);
  const bodyL: P[] = [[HX - 118, HY + 70], [HX - 146, HY + 116], [HX - 156, HY + 170]];
  const bodyR: P[] = [[HX + 118, HY + 70], [HX + 146, HY + 116], [HX + 156, HY + 170]];
  const belly: P[] = [[HX - 70, HY + 170], [HX - 60, HY + 112], [HX, HY + 94], [HX + 60, HY + 112], [HX + 70, HY + 170]];
  const muzzle = ell(HX, HY + 34, 44, 30, 0, 24);
  const eyeL = ell(HX - 42, HY - 8, 11, 12.5), eyeR = ell(HX + 42, HY - 8, 11, 12.5);
  const nose: P[] = [[HX - 9, HY + 20], [HX + 9, HY + 20], [HX, HY + 30], [HX - 9, HY + 20]];
  const mouth: P[] = [[HX - 14, HY + 44], [HX - 6, HY + 50], [HX, HY + 42], [HX + 6, HY + 50], [HX + 14, HY + 44]];
  const whisk: P[][] = [-1, 1].flatMap((s) => [0, 1, 2].map((k) => [[HX + s * 40, HY + 30 + k * 8], [HX + s * 110, HY + 18 + k * 16]] as P[]));
  // 法官的白色领结（褶边领）
  const jabot: P[][] = [[[HX - 26, HY + 96], [HX, HY + 140], [HX + 26, HY + 96]], [[HX - 14, HY + 118], [HX, HY + 132], [HX + 14, HY + 118]]];
  const pawL = ell(HX - 96, 494, 26, 18, 0, 20);
  const body: El = {
    id: "hamster", stage: 1, t0: t0 + 20, t1: t0 + 95, seed: 320,
    lines: [head, earL, earR, innerL, innerR, bodyL, bodyR, belly, muzzle, nose, mouth, ...whisk, ...jabot, pawL],
    fills: [
      { pts: [...bodyL, [HX - 156, 500], [HX + 156, 500], ...bodyR.slice().reverse()] as P[], tone: "fur", key: true },
      { pts: head, tone: "fur", key: true }, { pts: earL, tone: "fur", key: true }, { pts: earR, tone: "fur", key: true },
      { pts: innerL, tone: "cheek" }, { pts: innerR, tone: "cheek" },
      { pts: [...belly, [HX + 70, 500], [HX - 70, 500]] as P[], tone: "belly" }, { pts: muzzle, tone: "belly" },
      { pts: ell(HX - 82, HY + 36, 22, 13), tone: "cheek" }, { pts: ell(HX + 82, HY + 36, 22, 13), tone: "cheek" },
      { pts: eyeL, tone: "eye" }, { pts: eyeR, tone: "eye" }, { pts: ell(HX - 38, HY - 13, 3.6, 3.6, 0, 12), tone: "shine" }, { pts: ell(HX + 46, HY - 13, 3.6, 3.6, 0, 12), tone: "shine" }, { pts: nose, tone: "eye" }, { pts: pawL, tone: "fur" },
    ],
  };
  // 法槌：握在右爪里，抬起 -> 落下（第 strike 帧砸到桌面）
  const strike = t0 + 105, pivot: P = [HX + 100, 494], up = -0.95, ez = (x: number) => x * x * (3 - 2 * x);
  const pose = (f: number) => {
    let rot = 0;
    if (f >= strike - 14 && f < strike - 4) rot = up * ez((f - (strike - 14)) / 10);
    else if (f >= strike - 4 && f < strike) rot = up + (0.08 - up) * ((f - (strike - 4)) / 4);
    else if (f >= strike) rot = 0.08 * (1 - Math.min(1, (f - strike) / 6));
    return { rot, cx: pivot[0], cy: pivot[1] };
  };
  const gavel: El = {
    id: "gavel", stage: 1, t0: t0 + 60, t1: t0 + 88, seed: 360, pose,
    lines: [[[pivot[0], pivot[1]], [pivot[0] + 118, pivot[1] - 30]], rotP(rect(pivot[0] + 108, pivot[1] - 72, pivot[0] + 140, pivot[1] + 6), pivot[0] + 124, pivot[1] - 33, -14), ell(pivot[0], pivot[1], 26, 18, 0, 20)],
    fills: [{ pts: rotP(rect(pivot[0] + 108, pivot[1] - 72, pivot[0] + 140, pivot[1] + 6), pivot[0] + 124, pivot[1] - 33, -14), tone: "gavel", key: true }, { pts: ell(pivot[0], pivot[1], 26, 18, 0, 20), tone: "fur" }],
  };
  // 落槌那一下的冲击线（画上去就留着）
  const hit: P = [pivot[0] + 128, 500];
  const impact: El = {
    id: "impact", stage: 1, t0: strike, t1: strike + 8, seed: 380,
    lines: [[[hit[0] - 40, hit[1] - 22], [hit[0] - 62, hit[1] - 44]], [[hit[0], hit[1] - 34], [hit[0], hit[1] - 64]], [[hit[0] + 40, hit[1] - 22], [hit[0] + 62, hit[1] - 44]]],
  };
  // 可选：白色卷毛法官假发（某 App 吉祥物的官方造型示例）：一圈小卷从头顶垂到两侧
  const wig: El[] = opt.wig ? [{
    id: "wig", stage: 1, t0: t0 + 50, t1: t0 + 80, seed: 390,
    lines: Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1.05 + (i / 12) * 0.9); const r = i === 0 || i === 12 ? 0 : 1; return ell(HX + Math.cos(a) * (122 + r * 4), HY - 10 + Math.sin(a) * 108 + (i < 2 || i > 10 ? 40 : 0), 24, 22, 0, 18); })
      .concat([-1, 1].flatMap((sd) => [0, 1, 2].map((k) => ell(HX + sd * 134, HY + 40 + k * 40, 22, 22, 0, 18)))),
    fills: Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1.05 + (i / 12) * 0.9); return { pts: ell(HX + Math.cos(a) * 122, HY - 10 + Math.sin(a) * 108 + (i < 2 || i > 10 ? 40 : 0), 24, 22, 0, 18), tone: "wig" as const }; })
      .concat([-1, 1].flatMap((sd) => [0, 1, 2].map((k) => ({ pts: ell(HX + sd * 134, HY + 40 + k * 40, 22, 22, 0, 18), tone: "wig" as const })))),
  }] : [];
  return [bench, body, ...wig, gavel, impact];
};

// ---------------------------------------------------------------- 陈述送到法官席的箭头
export const arrows = (t0: number): El => {
  const L: P[] = [[470, 700], [560, 600], [640, 540], [700, 512]], R: P[] = L.map(([x, y]) => [1920 - x, y] as P);
  const head = (a: P, b: P): P[][] => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l; return [[[b[0] - ux * 24 - uy * 13, b[1] - uy * 24 + ux * 13], b], [[b[0] - ux * 24 + uy * 13, b[1] - uy * 24 - ux * 13], b]]; };
  return { id: "arrows", stage: 1, t0, t1: t0 + 30, seed: 200, lines: [L, R, ...head(L[2], L[3]), ...head(R[2], R[3])] };
};

// ---------------------------------------------------------------- 判决 + 和解任务两张卡
export const cards = (t0: number, labels: string[] = ["判决", "和解任务"]): El[] => labels.map((s, i) => [s, 960 - (labels.length * 232 + (labels.length - 1) * 32) / 2 + i * 264, i] as const).map(([s, x0, i]) => {
  const x = x0 as number, box = rect(x, 678, x + 232, 810);
  return {
    id: "card" + i, stage: 2, t0: t0 + (i as number) * 18, t1: t0 + (i as number) * 18 + 42, seed: 400 + (i as number) * 10,
    lines: [box, wavy(x + 30, x + 200, 760, 410 + (i as number)), wavy(x + 30, x + 150, 788, 420 + (i as number))],
    fills: [{ pts: box, tone: "card", key: true }],
    texts: [{ s: s as string, x: x + 116, y: 716, size: 40 }],
  };
});

// ---------------------------------------------------------------- 网友陪审团：18 个人依次举牌
export const jury = (t0: number, tones: ("her" | "him" | "both")[] = [...Array(9).fill("her"), ...Array(7).fill("him"), ...Array(2).fill("both")], label = "网友陪审团"): El[] => {
  const els: El[] = [{ id: "jury-label", stage: 3, t0, t1: t0 + 24, seed: 500, lines: [], texts: label ? [{ s: label, x: 960, y: 868, size: 40 }] : [] }];
  const breaks = tones.map((t, i) => (i > 0 && t !== tones[i - 1] ? 1 : 0)).map((_, i, a) => a.slice(0, i + 1).reduce((x, y) => x + y, 0));
  const span = (tones.length - 1) * 42.4 + breaks[breaks.length - 1] * 14, x0 = 960 - span / 2;
  tones.forEach((tone, i) => {
    const x = x0 + i * 42.4 + breaks[i] * 14, y = 958, s = t0 + 10 + i * 3;
    const head = ell(x, y - 18, 12, 13, 0, 18), sh = arcP(x, y + 30, 18, 22, Math.PI, 2 * Math.PI, 10);
    els.push({ id: "j" + i, stage: 3, t0: s, t1: s + 14, seed: 520 + i, lines: [head, sh], fills: [{ pts: head, tone, key: true }, { pts: [...sh, [x + 18, y + 30]] as P[], tone, key: true }] });
  });
  return els;
};

export const courtScene = (): Scene => ({
  W: 1920, H: 1080, frames: FRAMES,
  // 焦点阶段：0 两份陈述 · 1 法官看完落槌 · 2 判决和和解任务 · 3 网友投票
  stages: [[20, 140], [140, 262], [262, 322], [322, FRAMES + 20]],
  els: [
    ...person("him", 330, false, 10, 10),
    ...person("her", 1590, true, 34, 60),
    arrows(140),
    ...hamster(150),
    ...cards(266),
    ...jury(322),
  ],
});
