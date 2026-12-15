# Modifications / 改动说明

This directory is a modified copy of the **anidoodle** engine
(<https://github.com/alexgreensh/anidoodle>, `skills/anidoodle/engine`, version 0.10.1,
upstream commit `4ae27d2`), Copyright 2026 Alex Greenshpun, licensed under the Apache License 2.0
(see `LICENSE` and `NOTICE`). As required by section 4(b) of the license, the changes are listed below.

本目录是 anidoodle 0.10.1 引擎的改版。以下改动通过与上游同版本逐文件比对得出：
除下面列出的文件外，`src/`、`tools/`、`vendor/`、`assets/` 中的其余文件与上游逐字节一致。

## 新增

| 文件 | 作用 |
|---|---|
| `src/canvas-core/stylebridge/profiles.ts` | **风格档案（stylebridge）**。同一份场景配不同档案画成不同画风；档案不只换颜色，还换材质（铅笔水彩 / 发光细线 / 粉笔 / 平涂）、上色顺序、地面、字体、焦点表现。内置 7 套：`tech-mint`（默认）、`tech-mist`、`tech-navy`、`paper`、`yiyi`、`warm-gold`、`focus`。`profileFor(caller)` 把调用方 Skill 名映射到档案 |
| `src/canvas-core/stylebridge/render.ts` | **场景渲染器**。场景 × 档案 → 每一帧（纯函数，随机只用 `rng(seed)`）。四种下笔方式；地面：纸纹、黑板、黑点阵（慢亮波）、科技网格 + 走线 + 流动光点、透明；焦点权重（当前节拍 1，其余 0，前后 8 帧过渡）；字幕安全区整体缩放 `view`；动效 v2 用的 `move`（次动作 / 呼吸）、`camera`（慢推近）、`easeStrokes`（笔画两头缓） |
| `src/canvas-core/stylebridge/sceneSpec.ts` | **画面描述（sceneSpec）**。JSON 只写每个节拍放哪些道具、放哪个位置（L/R/C/M/B），时间、布局、字幕让位自动算；道具在自己的标准时间里画好再拉伸进节拍窗口。新道具 phone、laptop、coins、bubble。`motionV2()`：落槌次动作、箭头让位、卡片落位回弹 ≤3%、人群 15 帧内冒出、呼吸与 2.5% 慢推近 |
| `src/canvas-core/stylebridge/sceneCourt.ts` | 道具库（人物半身 + 陈述纸、法官吉祥物 + 法官席 + 法槌 + 可选假发、箭头、结果卡片、人群）和一个手写示例场景 `courtScene` |
| `src/canvas-core/stylebridge/sceneCourtXl.ts` | 示例场景按一段 7.2 秒口播重新卡点、上移让字幕的横版排法 |
| `tools/doodle.mjs` | 单段入口：`--spec`/`--scene` × `--caller`/`--style`，支持 `--set` 覆盖、`--case` 本案设定、`--alpha` 透明底、`--still` 样张。生成 `src/canvas-core/sb_*.ts` 后调用上游 `still.mjs` / `render.mjs` |
| `tools/autodoodle.mjs` | **autodoodle 一条龙**：读字幕（SRT 或一亿包装版工程 input.json）→ 识别可画的东西 → 按 `rules.json` 打分、连句成段、挑段（去重、段间隔）→ 写画面描述 → 渲染 → 写回一亿包装版工程副本；输出 `plan.md` 说明挑选理由 |
| `rules.json` | 调用规则默认值：全局默认风格、调用方映射、挑句打分说明、字幕安全区、预算、动效版本 |
| `examples/*.json` | 中性画面描述示例 |
| `README.md`、`MODIFICATIONS.md` | 说明文档 |
| `dist/.gitkeep` | 空目录占位（构建页面输出位置） |

## 修改

- 无上游文件被修改。

## 删除（为缩小体积，不影响 doodle-broll 的使用）

- 上游的 `test/`、`facts/`、`reviews/`、`styles.gen.json`、`styles.legacy.json`、`SFX_VERSIONING.md`、`assets/refs/`、`.cache/`、`dist/` 中的构建产物。
- `src/canvas-core/` 中的 `launch.ts`、`launch2.ts`、`launch3.ts`、`launchClip.ts`、`launchCode.ts`、`typeOptions.ts`、`typeStyles.ts` 及对应的 `src/hosts/page-*.ts`。
- 因此上游的 `facts` / `ship` / `launch` / `registry` / `scaffold` / `test` 等发布与回归工具可能无法完整运行；`still.mjs`、`render.mjs`、`build-page.mjs` 及本改版新增工具已验证可用。
- `NOTICE` 中提到的 `assets/refs/vangogh-almond-blossom.jpg` 未包含在本副本中。
