---
name: doodle-broll
description: 手绘画面（anidoodle 风格转换器）：把口播里讲故事、讲流程、讲规则、讲关系、打比方，又没有真实画面可用的句子，画成一笔一笔画出来的手绘 B-roll，默认“手绘科技·薄荷灰底”。由插件里的主流程 case-explainer 和包装 Skill（yiyi-packaging 一亿包装版、yinghuo 萤火、sujian 白色风格）在需要手绘画面时调用；用户说“手绘画面”“画出来”“doodle”“anidoodle”时也用它。开头 0–7 秒、讲数据、讲产品界面、有真实素材的句子不用。
---

# 手绘画面 doodle-broll

引擎在本 Skill 的 `engine/` 目录（基于 anidoodle 0.10.1 改版，Apache-2.0，改动见 `engine/MODIFICATIONS.md`）。下文命令里的 `$ENGINE` 指：

```bash
ENGINE="${CLAUDE_PLUGIN_ROOT}/skills/doodle-broll/engine"
```

## 首次使用

引擎需要 Node 18+、ffmpeg、一个 Chromium（Playwright 用）：

```bash
cd "${CLAUDE_PLUGIN_ROOT}" && npm install                # 插件根目录统一装依赖（esbuild、playwright-core 等）
npx playwright-core install chromium                      # 第一次装浏览器；已有 Playwright 缓存可跳过
ffmpeg -version                                           # 没有就先装（macOS：brew install ffmpeg）
```

依赖装在插件根目录或 `engine/` 下都可以，引擎会向上查找 `node_modules`。

## 调用规则（默认值，不是定死的）

默认值全部写在 `engine/rules.json`。**改默认就改那个文件，不改这里。**

优先级从高到低：

1. **当轮用户指定**：命令行 `--style <id>`、`--set 键=值`（如 `--set ground.color=#e9e4f0`、`--set fills.cloth=#cfe6dc`）。
2. **本案设定**：案例目录下的 `doodle.json`（`{"style": "...", "output": "full|alpha", "motion": "v1|v2", "overrides": {...}}`），用 `--case <路径>` 传入。
3. **调用方默认**：`rules.json` 的 `callers[调用方 Skill 名]`（`case-explainer`、`yiyi-packaging`、`yinghuo`、`sujian`，现在都是 `tech-mint` + 整屏）。
4. **全局默认**：`rules.json` 的 `default`，现在是 `tech-mint`（手绘科技·薄荷灰底，从三版手绘科技里选定）。

可选风格：`tech-mint`（默认）、`tech-mist`、`tech-navy`、`paper`、`yiyi`、`warm-gold`、`focus`，含义见 `rules.json` 的 `styles_available`，参数在 `engine/src/canvas-core/stylebridge/profiles.ts`。

## 什么时候用、什么时候不用

- 用：讲故事、讲流程、讲规则、讲关系、打比方，又没有真实画面可用的句子。
- 不用：开头 0–7 秒（必须真实动态画面）；讲数据（交给 yiyi-packaging 等效果库）；讲产品界面（用真实录屏或截图）；有真实素材能讲清楚的句子。
- 量：每条片子 1–3 段，不连着用（段间隔 ≥ 8 秒）；每段 5–15 秒，按口播句子卡点，画完留 0.5 秒。

## 画面规范

- **动效（测试版）**：默认 `motion: v2`，口径和参数见 [references/motion-v2.md](references/motion-v2.md)（`rules.json` 的 `motion.default`）。单次改回旧动效：`autodoodle.mjs --motion v1`，或画面描述 JSON / 本案 `doodle.json` 里写 `"motion": "v1"`。v2 目前是测试状态：下一个案例按 v2 做一遍，复审通过后再定为正式口径。
- 横版底部 880px 以下留给字幕：场景用 `view: {s: 0.84}` 整体上移（画面描述 JSON 不写 `view` 时默认就是 0.84）。
- 每个节拍一个主角；画面字只写名称和数字，不写英文，不复述字幕。
- 真实产品的吉祥物要按官方形象画（例：某 App 的吉祥物是戴白色卷毛法官假发的小动物，就用 `judge` 道具 + `wig: true`），不画成通用动物。
- 浅色底接一亿包装版：用 `autodoodle --patch` 写回（自动拆两块素材，避开字幕深色渐变）。

## 一条龙（推荐）

```bash
cd "${CLAUDE_PLUGIN_ROOT}/skills/doodle-broll/engine" && node tools/autodoodle.mjs \
     --input <一亿包装版（yiyi-packaging）工程 input.json 或 字幕.srt> --out <输出目录> \
     --caller yiyi-packaging [--case <本案 doodle.json>] [--max 2] [--motion v2] --render --patch
```

它会：读字幕 → 按 `rules.json` 的 `auto_pick` 打分挑句子（会看一亿包装版工程里这句底下原本是不是实拍或截图） → 每段写一份画面描述 `spec_N.json` → 渲染 `doodle_N.mp4` → 写一亿包装版工程副本 `input.doodle.json`（原文件不动）。挑选理由、画了什么、落选原因都在 `plan.md`，**先给用户看，确认后再往下走**。

- `--caller` 填调用方 Skill 名：`case-explainer`、`yiyi-packaging`、`yinghuo`、`sujian`。`--patch` 只对一亿包装版（yiyi-packaging）工程的 `input.json` 有效；输入是 `.srt` 时只出 spec 和 mp4。
- 画面描述是 JSON：每个节拍（一句口播）放哪些道具、放哪个位置（`L` 左人 / `R` 右人 / `C` 中心 / `M` 中下卡片 / `B` 底部人群）。自动结果不满意就手改 JSON，用 `node tools/doodle.mjs --spec spec_N.json` 重出。示例：`engine/examples/review_flow.json`（两人交材料 → 吉祥物评审 → 结果卡）、`engine/examples/app_subscription.json`（App → 用户 → 订阅收入）。
- 道具库：`person`（可拿陈述纸）、`judge`（法官吉祥物，可戴卷毛假发）、`cards`、`crowd`、`phone`、`laptop`、`coins`、`bubble`、箭头（节拍里 `"arrows": true`）。新道具加在 `engine/src/canvas-core/stylebridge/sceneSpec.ts`。
- 本案设定 `doodle.json` 可写 `entities`（例：`{"match":"小狐狸","prop":"judge","wig":true,"benchLabel":"狐狸法官"}`，口播里出现“小狐狸”就画成戴假发的法官吉祥物）、`style`、`max`、`motion`、`overrides`。
- 写回一亿包装版时，手绘镜头拆成上下两块素材（0–840px 与 840–1080px），避免一亿包装版在浅色底上垫深色渐变；与该段重叠的效果会被移除，`plan.md` / 命令输出会列出移除了什么。
- 接着照一亿包装版（yiyi-packaging）的流程检查、构建、渲染。正式渲染前由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 确认设计已批准。

## 手动流程

```bash
cd "${CLAUDE_PLUGIN_ROOT}/skills/doodle-broll/engine"
node tools/doodle.mjs --spec examples/review_flow.json --still 200 --out /tmp/look.png     # 1. 先出样张（第 200 帧）
node tools/doodle.mjs --spec x.json --caller <调用方> --out x.mp4                          # 2. 出片
node tools/doodle.mjs --spec x.json --caller <调用方> --alpha --out x.webm                 #    局部叠在实拍上用透明底
```

- `--spec` 是画面描述 JSON；`--scene court` / `--scene courtXl` 是引擎自带的手写示例场景。
- `--out` 的相对路径按当前目录解析；不写就放到 `engine/out/`。
- 引擎会在 `engine/src/canvas-core/` 生成 `sb_*.ts`、在 `engine/dist/` 生成页面，这是正常的中间文件，可随时删除。

## 加新风格

在 `engine/src/canvas-core/stylebridge/profiles.ts` 加一个档案；在 `rules.json` 的 `styles_available` 登记；要让某个 Skill 默认用它，就改 `rules.json` 的 `callers`。

---

分享版 1.0.0，来自内部 0.3.0 / 引擎 anidoodle 0.10.1 改版
