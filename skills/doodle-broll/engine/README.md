# anidoodle 风格转换器（doodle-broll 引擎）

一份场景 × 一个风格档案 = 一条手绘画面。剪辑 Skill 只需告诉它“我是谁”（`--caller`），按 `rules.json` 自动换画风。

基于 [anidoodle](https://github.com/alexgreensh/anidoodle) 0.10.1（Apache-2.0，见 `LICENSE`、`NOTICE`），改动见 `MODIFICATIONS.md`。

## 安装

```bash
npm install                          # 在插件根目录或本目录装都可以，引擎会向上查找 node_modules
npx playwright-core install chromium # 第一次装浏览器
ffmpeg -version                      # 出 mp4 需要 ffmpeg（也可用 FFMPEG=/path/to/ffmpeg 指定）
```

## 调用

```bash
cd "${CLAUDE_PLUGIN_ROOT}/skills/doodle-broll/engine"
node tools/doodle.mjs --spec examples/review_flow.json --still 200                 # 先出一张样张
node tools/doodle.mjs --spec examples/review_flow.json --caller case-explainer      # 出 mp4（按调用方默认风格）
node tools/doodle.mjs --spec examples/review_flow.json --style xingsha             # 黑点阵 + 发光细线
node tools/doodle.mjs --spec examples/review_flow.json --style warm-gold           # 粉笔白 + 淡金
node tools/doodle.mjs --spec examples/review_flow.json --style focus               # 灰平涂 + 单黄
node tools/doodle.mjs --spec examples/review_flow.json --style paper               # 纸本铅笔水彩
node tools/doodle.mjs --spec examples/review_flow.json --alpha                     # 透明底 webm，叠实拍
node tools/doodle.mjs --scene court --still 400                                    # 手写示例场景
node tools/autodoodle.mjs --input 字幕.srt --out out/auto --render                 # 字幕 -> 自动挑句 -> 出片
```

## 结构

- `rules.json`：调用规则默认值（调用方 → 风格、挑句打分、字幕安全区、动效版本）
- `src/canvas-core/stylebridge/profiles.ts`：风格档案（材质、上色顺序、地面、配色、字体、焦点表现）
- `src/canvas-core/stylebridge/render.ts`：渲染器，四种下笔方式：铅笔+水彩晕染 / 发光细线 / 粉笔断续擦痕 / 平涂盖章；地面：纸纹 / 科技网格走线 / 黑点阵 / 黑板 / 透明
- `src/canvas-core/stylebridge/sceneSpec.ts`：画面描述 JSON → 场景，含动效 v2
- `src/canvas-core/stylebridge/sceneCourt.ts`：道具库（人、法官吉祥物、箭头、卡片、人群）+ 手写示例场景；`sceneCourtXl.ts` 是它压进 7.2 秒的横版排法
- `tools/doodle.mjs`：单段入口；`tools/autodoodle.mjs`：字幕一条龙
- `examples/`：画面描述示例

## 加一种新风格

在 `profiles.ts` 加一个档案，在 `rules.json` 的 `styles_available` 登记，`callers` 写上要默认用它的 Skill 名。

## 已知问题

- 整屏线稿叠在复杂实拍上太乱：透明底适合局部元素，整屏概念用自带地面。
- 人物是简化半身，法官吉祥物默认是小仓鼠造型；离 anidoodle 自带作品的精度还有距离。
- 未跑 anidoodle 的 gate 全检；无配乐。
