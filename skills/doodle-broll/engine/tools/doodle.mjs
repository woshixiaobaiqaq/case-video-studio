#!/usr/bin/env node
// 风格转换器入口：剪辑 Skill 调用它，按“调用方是谁”自动换画风。
// node tools/doodle.mjs (--spec examples/flow_court.json | --scene court) --caller yiyi-packaging --out out/x.mp4 [--alpha] [--still 120]
//   --caller  调用方 Skill 名（按 rules.json 的 callers 映射到风格），或 --style tech-mint|tech-mist|tech-navy|paper|yiyi|warm-gold|focus 直接指定
//   --spec    画面描述 JSON（见 examples/）；--scene 用 src/canvas-core/stylebridge/scene<Name>.ts 里的手写场景
//   --case    本案 doodle.json；--set k=v 当轮覆盖（可重复）
// 可以在任意目录运行：生成文件写在引擎目录里，--out 的相对路径按你当前目录解析。
//   --alpha   透明底（输出 .webm / .mov 可叠在实拍上）；不加则带该风格的地面
//   --still N 只出第 N 帧静帧（先看样张）
import { writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf("--" + k); return i < 0 ? d : a[i + 1]; }, has = (k) => a.includes("--" + k);
import { readFileSync, existsSync } from "node:fs";
const rules = JSON.parse(readFileSync(resolve(ROOT, "rules.json"), "utf8"));
// 规则优先级：当轮指定(--style/--set) > 本案 doodle.json(--case) > 调用方默认 > 全局默认
const caseCfg = get("case") && existsSync(get("case")) ? JSON.parse(readFileSync(get("case"), "utf8")) : {};
const caller = get("caller", "default");
const style = get("style") ?? caseCfg.style ?? rules.callers[caller]?.style ?? rules.default.style;
const output = has("alpha") ? "alpha" : (caseCfg.output ?? rules.callers[caller]?.output ?? rules.default.output);
const alpha = output === "alpha", specPath = get("spec") ? (await import("node:path")).resolve(get("spec")) : null;
const scene = get("scene") ?? (specPath ? "spec" + (await import("node:path")).basename(specPath, ".json").replace(/[^a-z0-9]/gi, "") : undefined);
// --set ground.color=#334455 可重复；本案 doodle.json 的 overrides 也合进来
const overrides = { ...(caseCfg.overrides ?? {}) };
a.forEach((x, i) => { if (x === "--set") { const [k, v] = a[i + 1].split("="); overrides[k] = v; } });
if (!scene) { console.error("usage: doodle.mjs (--scene <name> | --spec <画面描述.json>) [--caller <skill>] [--style <id>] [--set k=v] [--case doodle.json] [--out file] [--alpha] [--still N]"); process.exit(1); }
const tag = Object.keys(overrides).length ? "_o" + Buffer.from(JSON.stringify(overrides)).toString("hex").slice(0, 8) : "";
const id = `sb_${scene}_${style.replace(/[^a-z0-9]/gi, "")}${alpha ? "_alpha" : ""}${tag}`;
const Scene = scene[0].toUpperCase() + scene.slice(1);
writeFileSync(resolve(ROOT, `src/canvas-core/${id}.ts`), `// 由 tools/doodle.mjs 生成，勿手改
import { Film } from "./film";
import { PROFILES, profileFor } from "./stylebridge/profiles";
import { renderScene } from "./stylebridge/render";
${specPath ? `import { specScene } from "./stylebridge/sceneSpec";\nimport spec from ${JSON.stringify(specPath)};` : `import { ${scene}Scene } from "./stylebridge/scene${Scene}";`}
const sc = ${specPath ? "specScene(spec as any)" : `${scene}Scene()`}, base0 = PROFILES[${JSON.stringify(style)}] ?? profileFor(${JSON.stringify(caller)});
const base: any = JSON.parse(JSON.stringify(base0));
for (const [k, v] of Object.entries(${JSON.stringify(overrides)})) { const ks = k.split("."); let o = base; ks.slice(0, -1).forEach((q) => (o = o[q] ??= {})); o[ks[ks.length - 1]] = v; }
const pr = ${alpha ? `{ ...base, ground: { ...base.ground, kind: "transparent" as const } }` : "base"};
export const ${id}: Film = {
  meta: { title: "${scene} · " + pr.label, W: sc.W, H: sc.H, fps: 30, bpm: 60, durationFrames: sc.frames, kind: "drawing", raster: "cpu", holds: [[sc.frames - 36, sc.frames, "画完停留"]] },
  assets: { images: {} },
  shots: [{ id: "all", start: 0, end: sc.frames, draw: (ctx, f, env) => renderScene(ctx, sc, pr, f, env) }],
};
`);
const still = get("still"), out = get("out") ? resolve(get("out")) : resolve(ROOT, `out/${id}.${still ? "png" : alpha ? "webm" : "mp4"}`);
mkdirSync(dirname(out), { recursive: true });
const args = still ? ["tools/still.mjs", id, "--frame", still, "--out", out] : ["tools/render.mjs", id, "--out", out];
console.log(`[doodle] caller=${caller} style=${style} output=${output}${tag ? " overrides=" + JSON.stringify(overrides) : ""} -> ${id}`);
const r = spawnSync("node", args, { stdio: "inherit", cwd: ROOT }); process.exit(r.status ?? 1);
