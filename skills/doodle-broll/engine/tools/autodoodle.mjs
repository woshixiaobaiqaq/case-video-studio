#!/usr/bin/env node
// 一条龙：读口播字幕 -> 挑出适合手绘的句子 -> 自动写画面描述 -> 渲染 -> 写回一亿包装版（yiyi-packaging）工程
//
// node tools/autodoodle.mjs --input <一亿包装版（yiyi-packaging）工程 input.json | 字幕.srt> --out <输出目录>
//        [--caller yiyi-packaging] [--case doodle.json] [--render] [--patch] [--max 3] [--motion v1|v2]
//
// 输出目录里：plan.md（挑了哪几句、为什么、画什么）、spec_N.json（画面描述，可手改后重跑）、
//            doodle_N.mp4（--render）、input.doodle.json（--patch，一亿包装版（yiyi-packaging）工程副本，原文件不动）
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf("--" + k); return i < 0 ? d : a[i + 1]; }, has = (k) => a.includes("--" + k);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rules = JSON.parse(readFileSync(join(ROOT, "rules.json"), "utf8"));
const inPath = get("input"), out = resolve(get("out", "out/auto")), caller = get("caller", "yiyi-packaging");
const caseCfg = get("case") && existsSync(get("case")) ? JSON.parse(readFileSync(get("case"), "utf8")) : {};
const MAX = Number(get("max", caseCfg.max ?? 3));
if (!inPath) { console.error("usage: autodoodle.mjs --input <input.json|.srt> --out <dir> [--caller x] [--case doodle.json] [--render] [--patch]"); process.exit(1); }
mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------- 1. 读字幕（帧号，30fps）
const FPS = 30;
let xl = null, caps;
if (inPath.endsWith(".srt")) {
  const t = (s) => { const [h, m, r] = s.split(":"); return Math.round((+h * 3600 + +m * 60 + parseFloat(r.replace(",", "."))) * FPS); };
  caps = readFileSync(inPath, "utf8").split(/\r?\n\r?\n/).map((b) => b.split(/\r?\n/)).filter((l) => l.length >= 3)
    .map((l) => { const [s, e] = l[1].split(" --> "); return { f0: t(s), f1: t(e), text: l.slice(2).join("") }; });
} else { xl = JSON.parse(readFileSync(inPath, "utf8")); caps = xl.captions; }

// ---------------------------------------------------------------- 2. 识别每句里的“东西”
// 本案 doodle.json 的 entities 先匹配（例：某 App 的吉祥物 -> 戴假发的法官），再走通用词典
const DICT = [
  { re: /两个人|情侣|双方|两人|夫妻|他俩|俩人|男女/, kind: "pair" },
  { re: /陈述|写下|写了|写进|各写|申请书|材料/, kind: "paper" },
  { re: /法官|判官/, kind: "judge" },
  { re: /判决|和解任务|任务|结果|方案|报告|建议|结论|订单|评分/, kind: "output" },
  { re: /网友|陪审|用户|粉丝|观众|顾客|客户|大家/, kind: "crowd" },
  { re: /通讯录|手机|App|应用|小程序/, kind: "phone" },
  { re: /电脑|网站|网页|软件|后台/, kind: "laptop" },
  { re: /赚|收入|付费|订阅|营收|变现/, kind: "money" },
  { re: /想听|说出来|消息|聊天|回复|留言/, kind: "speech" },
];
const PROCESS = /然后|再|先|接着|最后|看完|写|提交|上传|发给|布置|投票|判|吵|找|开庭|就像|好比|相当于|流程|步骤|规则|公开|当面/;
const ents = (text) => {
  const found = [];
  for (const e of caseCfg.entities ?? []) if (text.includes(e.match)) found.push({ kind: e.prop === "judge" ? "judge" : e.prop, word: e.match, opt: e });
  for (const d of DICT) { const m = text.match(d.re); if (m && !found.some((f) => f.kind === d.kind)) found.push({ kind: d.kind, word: m[0] }); }
  return found;
};

// ---------------------------------------------------------------- 3. 打分、连句成段、挑段
const TOPIC = /^(最后一件事|最后一个|第[一二三四五六七八九十\d]+[个件条]|再来看|另一个|下一个|还有一个|接下来)/;
const score = (c) => {
  let s = 0; const why = [];
  if (TOPIC.test(c.text)) return { ...c, s: -9, why: ["换话题句，断开"], ents: [] };
  const e = ents(c.text), p = c.text.match(PROCESS);
  if (p) { s += 2; why.push(`过程词“${p[0]}”`); }
  if (e.length) { s += Math.min(3, e.length); why.push("可画：" + e.map((x) => x.word).join("、")); }
  if (c.f0 < 7 * FPS) { s -= 5; why.push("开头7秒内"); }
  const nums = (c.text.match(/\d/g) ?? []).length;
  if (nums >= 2 || /万|美元|%|块钱|倍/.test(c.text)) { s -= 2; why.push("数据句"); }
  if (/界面|页面|截图|点开|按钮|录屏/.test(c.text)) { s -= 2; why.push("产品界面句"); }
  if (/说[，,：:]/.test(c.text) && !e.length) { s -= 1; why.push("引述对话"); }
  // 这句底下原本就是清楚的实拍视频（不是虚化垫底）：规则“有真实素材的句子不用手绘”
  const real = xl?.scenes.find((sc) => sc.f0 < c.f1 && sc.f1 > c.f0 && sc.media.some((m) => m.kind === "video" && !/blur\((?:[89]|\d{2,})px/.test(m.filter ?? "")));
  if (real) { s -= 3; why.push(`已有实拍(${real.id})`); }
  const shot = !real && xl?.scenes.find((sc) => sc.f0 < c.f1 && sc.f1 > c.f0 && sc.media.some((m) => m.kind === "image" && !/blur\((?:[89]|\d{2,})px/.test(m.filter ?? "")));
  if (shot) { s -= 2; why.push(`已有真实截图(${shot.id})`); }
  return { ...c, s, why, ents: e };
};
const scored = caps.map(score);
const runs = []; let cur = null;
for (const c of scored) {
  // 开段要 ≥2 分且有可画的东西；段中间 ≥1 分就能接上（过渡句不打断一段）
  const joinable = cur && c.s >= 1 && c.f0 - cur.caps[cur.caps.length - 1].f1 <= 12 && c.f1 - cur.caps[0].f0 <= 15 * FPS;
  if (joinable) cur.caps.push(c);
  else if (c.s >= 2 && c.ents.length) { cur = { caps: [c] }; runs.push(cur); }
  else cur = null;
}
const segs = runs.map((r) => ({ ...r, f0: r.caps[0].f0, f1: r.caps[r.caps.length - 1].f1, total: r.caps.reduce((x, c) => x + c.s, 0) }))
  .filter((r) => r.f1 - r.f0 >= 4 * FPS)
  .sort((x, y) => y.total - x.total);
const picked = [], kinds = (r) => new Set(r.caps.flatMap((c) => c.ents.map((e) => e.kind)));
const SIM = rules.budget?.similar_max ?? 0.6;   // 两段画的东西重合度（Jaccard）超过它就算构图重复
for (const r of segs) {
  if (picked.length >= MAX) break;
  if (picked.some((p) => r.f0 < p.f1 + 8 * FPS && r.f1 > p.f0 - 8 * FPS)) continue;   // 不连着用：前后至少隔 8 秒
  const k = kinds(r), dup = picked.find((p) => { const q = kinds(p), inter = [...k].filter((x) => q.has(x)).length; return inter / new Set([...k, ...q]).size >= SIM; });
  if (dup) { r.skip = `和第 ${dup.f0} 帧那段构图重复`; continue; }
  picked.push(r);
}
picked.sort((x, y) => x.f0 - y.f0);

// ---------------------------------------------------------------- 4. 每段写画面描述
const capAfter = (f) => caps.find((c) => c.f0 >= f);
const specOf = (seg) => {
  const nxt = capAfter(seg.f1), tail = Math.min(15, nxt ? nxt.f0 - seg.f1 : 15);
  const frames = seg.f1 - seg.f0 + Math.max(0, tail), used = new Set(), beats = [];
  const segText = seg.caps.map((c) => c.text).join("");
  const wantPaper = /陈述|写/.test(segText);
  let persons = false;
  seg.caps.forEach((c, i) => {
    const f0 = c.f0 - seg.f0, f1 = i + 1 < seg.caps.length ? seg.caps[i + 1].f0 - seg.f0 : frames, props = []; let arrows = false;
    for (const e of c.ents) {
      if (e.kind === "pair" && !persons) { props.push({ prop: "person", slot: "L", her: false, paper: wantPaper, label: null }, { prop: "person", slot: "R", her: true, paper: wantPaper, label: null }); persons = true; used.add("L").add("R"); }
      else if (e.kind === "judge" && !used.has("C")) { props.push({ prop: "judge", wig: e.opt?.wig ?? false, benchLabel: e.opt?.benchLabel ?? e.word + (e.word.includes("法官") ? "" : "法官") }); used.add("C"); arrows = persons; }
      else if (e.kind === "output" && !used.has("M")) { const labels = [...new Set(seg.caps.slice(i).flatMap((x) => (x.text.match(/判决|和解任务|任务|结果|方案|报告|建议|结论|订单|评分/g) ?? [])))].slice(0, 3); props.push({ prop: "cards", labels }); used.add("M"); }
      else if (e.kind === "crowd" && !used.has("B")) { props.push({ prop: "crowd", label: /陪审/.test(c.text) ? (/网友/.test(c.text) ? "网友陪审团" : "陪审团") : e.word, n: 15 }); used.add("B"); }
      else if (e.kind === "phone" || e.kind === "laptop") { const slot = ["C", "L", "R"].find((s) => !used.has(s)); if (slot) { props.push({ prop: e.kind, slot, label: /[A-Za-z]/.test(e.word) ? null : e.word }); used.add(slot); } }
      else if (e.kind === "money" && !used.has("M")) { props.push({ prop: "coins", slot: "M", label: e.word.length <= 3 ? e.word : null }); used.add("M"); }
      else if (e.kind === "speech" && persons && !used.has("bubble")) { props.push({ prop: "bubble", slot: "L", label: null }); used.add("bubble"); }
    }
    if (props.length || !beats.length) beats.push({ f0, f1, text: c.text, props, arrows });
    else { beats[beats.length - 1].f1 = f1; beats[beats.length - 1].text += c.text; }   // 这句没新东西：并进上一拍，接着画
  });
  return { id: "", frames, beats, abs: [seg.f0, seg.f0 + frames] };
};
const specs = picked.map((seg, i) => { const s = specOf(seg); s.id = `seg${i + 1}`; return s; });

// ---------------------------------------------------------------- 5. 写 plan.md + spec
const style = caseCfg.style ?? rules.callers[caller]?.style ?? rules.default.style;
let md = `# 手绘画面自动方案\n\n- 输入：${inPath}\n- 调用方：${caller} → 风格 ${style}\n- 挑中 ${specs.length} 段（上限 ${MAX}，段间隔 ≥ 8 秒，开头 7 秒不用）\n\n`;
specs.forEach((s, i) => {
  const seg = picked[i];
  writeFileSync(join(out, `spec_${i + 1}.json`), JSON.stringify({ id: s.id, frames: s.frames, motion: get("motion", caseCfg.motion ?? rules.motion?.default ?? "v1"), beats: s.beats }, null, 1));
  md += `## 段 ${i + 1}：第 ${s.abs[0]}–${s.abs[1]} 帧（${((s.abs[1] - s.abs[0]) / FPS).toFixed(1)} 秒），得分 ${seg.total}\n\n`;
  for (const c of seg.caps) md += `- 「${c.text}」 ${c.why.join("；")}\n`;
  md += `\n画面：\n`;
  for (const b of s.beats) md += `- ${(b.f0 / FPS).toFixed(1)}s ${b.props.map((p) => p.prop + (p.label ? `(${p.label})` : p.labels ? `(${p.labels.join("/")})` : "")).join(" + ") || "（接着画）"}${b.arrows ? " + 箭头" : ""}\n`;
  md += `\n画面描述：spec_${i + 1}.json（可手改后用 doodle.mjs --spec 重出）\n\n`;
});
md += segs.filter((r) => r.skip).map((r) => `- 落选段 第 ${r.f0}–${r.f1} 帧：${r.skip}\n`).join("") + "\n";
md += `## 落选的高分句\n\n` + scored.filter((c) => c.s >= 2 && !picked.some((p) => c.f0 >= p.f0 && c.f1 <= p.f1)).slice(0, 8).map((c) => `- 第 ${c.f0} 帧「${c.text}」${c.why.join("；")}`).join("\n") + "\n";
writeFileSync(join(out, "plan.md"), md);
console.log(md);

// ---------------------------------------------------------------- 6. 渲染
if (has("render")) for (let i = 0; i < specs.length; i++) {
  const args = [join(ROOT, "tools/doodle.mjs"), "--spec", join(out, `spec_${i + 1}.json`), "--caller", caller, "--out", join(out, `doodle_${i + 1}.mp4`)];
  if (get("case")) args.push("--case", resolve(get("case")));
  const r = spawnSync("node", args, { stdio: "inherit", cwd: ROOT }); if (r.status) process.exit(r.status);
}

// ---------------------------------------------------------------- 7. 写回一亿包装版（yiyi-packaging）工程（副本）
if (has("patch") && xl) {
  const d = JSON.parse(JSON.stringify(xl)); const removed = [];
  specs.forEach((s, i) => {
    const [A, B] = s.abs, id = `DOODLE${i + 1}`, next = [];
    for (const sc of d.scenes) {
      if (sc.f1 <= A || sc.f0 >= B) { next.push(sc); continue; }
      if (sc.f0 < A) next.push({ ...sc, f1: A });
      if (sc.f1 > B) next.push({ ...sc, id: sc.id + "_b", f0: B, media: sc.media.map((m) => (m.kind === "video" ? { ...m, src_in: +(m.src_in + (B - sc.f0) / FPS).toFixed(3) } : m)) });
      if (sc.f0 >= A && sc.f1 <= B) removed.push(sc.id);
    }
    // 拆成上下两块（各自 < 画面 78% 高），一亿包装版就不会在字幕下垫深色渐变（那条渐变在浅色底上显脏）
    next.push({ id, f0: A, f1: B, bg: "black", capY: 968, media: [
      { kind: "video", asset: `doodle${i + 1}`, src_in: 0, mode: "full", box: [0, 0, 1920, 840], crop: [0, 0, 1920, 840, 1920, 840] },
      { kind: "video", asset: `doodle${i + 1}`, src_in: 0, mode: "full", box: [0, 840, 1920, 240], crop: [0, 840, 1920, 240, 1920, 240] }] });
    d.scenes = next.sort((x, y) => x.f0 - y.f0);
    const before = d.elements.length; d.elements = d.elements.filter((e) => e.f1 <= A || e.f0 >= B); removed.push(`${before - d.elements.length} 个效果`);
    d.sources[`doodle${i + 1}`] = join(out, `doodle_${i + 1}.mp4`);
  });
  if (d.tags) for (const k of Object.keys(d.tags)) if (!d.scenes.some((s) => s.id === k)) delete d.tags[k];
  d.basis = (d.basis ?? "") + ` ｜ autodoodle：替换 ${specs.map((s) => s.abs.join("–")).join("、")} 帧`;
  writeFileSync(join(out, "input.doodle.json"), JSON.stringify(d, null, 1));
  console.log(`[patch] 一亿包装版（yiyi-packaging）工程副本 -> ${join(out, "input.doodle.json")}（移除：${removed.join("、")}）`);
}
