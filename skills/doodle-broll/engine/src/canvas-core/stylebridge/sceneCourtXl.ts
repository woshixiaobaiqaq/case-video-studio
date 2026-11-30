// 示例场景的横版短排法：把 court 场景压进一段 7.2 秒口播（215 帧）重新卡点，并整体上移给字幕（capY 968）让位。
// 卡点（相对本段开头）：0 “两个人可以各写一份陈述” · 57 “法官看完给判决，还会布置和解任务” · 143 “网友也能来当陪审员”
import { Scene } from "./render";
import { courtScene } from "./sceneCourt";

// 原场景关键帧 -> 新时间线（帧，相对本段开头）
const A = [0, 140, 262, 322, 415, 450], B = [0, 54, 100, 140, 200, 215];
const map = (x: number, a = A, b = B) => { for (let i = 1; i < a.length; i++) if (x <= a[i]) return b[i - 1] + ((x - a[i - 1]) * (b[i] - b[i - 1])) / (a[i] - a[i - 1]); return b[b.length - 1] + (x - a[a.length - 1]); };

export const courtXlScene = (): Scene => {
  const sc = courtScene();
  return {
    ...sc, frames: 215,
    view: { s: 0.84, cx: 960, cy: 30 },
    stages: sc.stages.map(([a, b]) => [map(a), map(b)] as [number, number]),
    els: sc.els.map((e) => ({
      ...e, t0: map(e.t0), t1: Math.max(map(e.t0) + 3, map(e.t1)),
      pose: e.pose ? (f: number) => e.pose!(map(f, B, A)) : undefined,
    })),
  };
};
