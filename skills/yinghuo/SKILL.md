---
name: yinghuo
description: 萤火（yinghuo）竖版 1080×1920 中文案例口播视频的包装风格：黑底动态点阵，画面里只有一个黄色强调物，它在镜头内移动、变形、交接，文字遮罩上推，所有动作只取四种缓动与三档时长 Token。它是主流程 Skill `case-explainer` 可选的风格之一（候选，需验证）。用户在风格选择里选“萤火”、点名萤火 / yinghuo，或想要“单一焦点、连续交接、克制”的竖版案例包装时使用。完整案例人审通过前不算生产风格。
---

# 萤火 yinghuo（候选风格）

> **状态：候选，需验证。** 完整案例人审通过前不算生产风格。可以做验证片；正式交付前必须经过人工审片和负责人接受。

来源：一次 A/B 样片中的第二版，人审认为“可以作为一个新的风格”。它是独立风格，与一亿包装版（`yiyi-packaging`）并列，不替换它。

## 这套风格是什么

一句话：**画面里只有一个黄色的东西，意思永远是“现在看这里”；它不闪现，而是移动、变形、交接。**

| 维度 | 规定 |
|---|---|
| 背景 | 近黑 `#070707` + 动态细点阵（点色 `#343434`，22×20.5px，左移 26.4px/s） |
| 强调色 | 只有 `#FFD43B`；不再引入第二种强调色 |
| 文字 | 思源黑 Heavy / Medium；无描边、无金属渐变、无斜体、无英文副标 |
| 字幕 | 固定字幕层，Heavy 54px / 行高 76px，柔和投影，全片同一高度（默认 y=1238） |
| 动作 | 签名动作“遮罩上推”；状态变化用移动/变形，不用闪现；快切 + 落定 |
| 时长 | 6 / 12 / 24 帧（30fps） |
| 缓动 | 入场 expo-out、出场 expo-in、位移 cubic in-out、落定弹簧（阻尼 0.7，ω=9） |
| 素材框 | 细边框、圆角、大半径低不透明度阴影；透视上推入场 |

## 开工前必读

下面路径都相对本 Skill 目录 `${CLAUDE_PLUGIN_ROOT}/skills/yinghuo/`。

1. [动效语言](references/motion-language.md)：Token 与七条语法，所有设计判断以它为准。
2. [组件](references/components.md)：每个组件对应什么口播语义、参数、最小间隔、能把强调物交给谁。
3. [输入合同](references/input-contract.md)：工程结构、`plan.js` 写法、素材准备命令。
4. [验收](references/verification.md)：机器检查、审美检查表、人工审片和四类效果回执。

## 从案例到成片

下文 `SK="${CLAUDE_PLUGIN_ROOT}/skills/yinghuo"`。

1. **绑定本案**：只读取本案已确认的文案、配音、SRT、素材清单。不跨案例带入事实、素材或批准。
2. **先画“接力图”**：通读全段，先决定黄色强调物这一段怎么走（从哪出现、经过哪些目标、最后交给谁），再逐镜选组件。每镜写清楚观众该看什么、证据是什么、强调物在哪。
3. **四类效果计划**（每镜都要写，不用就写 `none` + 理由）：
   - 花字 `flower_text`：`text` 遮罩上推、`C.lockup` 结论字、`C.chapter` 章节字。不复述整句字幕。
   - 字幕 `subtitle`：固定 `#cap` 层，最终配音 cue 互斥，单行不压字，全片同一高度。
   - 转场 `transition`：硬切 + `settle` 落定；面板 `rise`；接力型转场（章节字缩成角标、选择器指示块压成标尺）。
   - 画中画 `pip`：带框面板（并排/单张）、原文卡；不加圆形头像窗（未实现）。
4. **设计批准**：设计批准、成片接受由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 登记（附负责人原话），未登记前不渲染、不交付。
5. **建工程**：`node "$SK/scripts/new_project.mjs" --dir <本案剪辑工程>/focus_relay_vNN`，把本案素材放进 `assets/`，写 `plan.js`。
6. **静帧先看**：`node "$SK/scripts/render.mjs" --project <工程> --output <目录> --frames …`，看建立 / 停留 / 退出三个时点和每次强调物移动的中间帧。
7. **正式渲染**：设计批准已登记后，`node "$SK/scripts/render.mjs" --project <工程> --output <x.mp4> --from <帧> --to <帧> --audio <混音.wav>`。
8. **验收与交付**：按 [验收](references/verification.md) 做机器检查和审美检查表，停在人工审片；成片接受登记后才交付。

## 硬约束

- 时长、缓动、颜色只能取 Token；`track()` 遇到 Token 外的缓动会直接报错。
- 每镜 1 个主焦点 + 最多 1 个辅助；同一时刻只能有一个“活动”的黄色强调物（它留下的细线、进度线除外）。
- 状态切换必须让强调物移动过去；禁止高亮瞬间换位、卡片瞬间变色。
- 禁用：黑粗描边字、金属渐变、玻璃气泡、星爆、外发光、英文小字副标、厚重偏移投影、CSS `will-change`、CSS transition/animation。
- 真实素材优先，保持原亮度；只允许底部字幕可读性渐变（`shadeTop`），不整片压黑。每段素材标注来源角标。
- 口播两次切换比移动时长更密时，组件会自动让前一次移动提前收尾；仍要在设计上避免过密。

## 状态与边界

| 已验证 | 未验证 / 未实现 |
|---|---|
| 一段约 17 秒的 A/B 样片经人工看片认可 | 完整长度案例、配乐音效混音 |
| 中性素材自检：全部组件渲染、正反 seek 逐像素一致、Token 约束、字体加载 | 横版、其他画幅 |
| 组件版重建认可样片段与原型逐像素一致（33 帧，去掉 will-change 前） | 数据图表（可另用 HyperFrames）、圆形人物画中画 |

运行时相对认可样片改了两处渲染细节：去掉 `will-change`，每帧截图前重建一次栅格。缩放中的文字改为按实际尺寸绘制，比样片略清晰，正反 seek 逐像素一致（与原型 PSNR 约 38–40dB，差异集中在字形边缘）。

## 文件

| 路径 | 作用 |
|---|---|
| `assets/runtime/motion.js` | Token 表与引擎（轨道、遮罩上推文字、矩形、镜头、字幕、seek 接口） |
| `assets/runtime/components.js` | 组件库 `C.*` |
| `assets/runtime/style.css`、`assets/fonts/` | 视觉样式与字体（思源黑体 1.000，Apache-2.0，许可见 `assets/fonts/LICENSES/`） |
| `assets/style.json` | Token 与版式常量（机器可读） |
| `assets/template/index.html` | 工程入口模板 |
| `scripts/new_project.mjs` / `render.mjs` / `selfcheck.mjs` | 建工程 / 渲染 / 安装自检 |
| `scripts/make_test_assets.mjs` | 生成中性测试素材（只用于示例，不进成片） |
| `examples/demo-segment/` | 中性示例：约 17 秒真实节奏的组件编排（占位文案 + 测试素材） |
| `examples/selftest/` | 自检用中性工程，覆盖全部组件 |

## 依赖与环境

| 依赖 | 版本 / 要求 | 用途 |
|---|---|---|
| Node.js | ≥ 18（ESM、顶层 await；实测 v24.15.0） | 运行脚本 |
| npm 包 `playwright` | 1.56.1（唯一 npm 依赖，由插件根 `package.json` 统一声明） | 无界面 Chromium 逐帧截图 |
| Chromium | Playwright 自带的 chromium / headless shell，或本机 Chrome | 渲染 |
| ffmpeg | 含 libx264、aac、lavfi（`testsrc2`） | 编码、合入配音、自检测试素材 |

查找顺序与环境变量（本 Skill **不自动下载浏览器**，也不在包内 `npm install`）：

- Playwright：`YINGHUO_PLAYWRIGHT_ROOT`（覆盖）→ 本 Skill 目录 → `${CLAUDE_PLUGIN_ROOT}/node_modules` → 插件根目录（本 Skill 上两级）→ `NODE_PATH`。
- 浏览器：`YINGHUO_BROWSER`（覆盖）→ Playwright 默认 chromium → macOS `Google Chrome.app` → `~/Library/Caches/ms-playwright` 下已装的 chromium。
- ffmpeg：`YINGHUO_FFMPEG`（覆盖）→ `PATH` 中的 `ffmpeg`。

安装自检：`node "$SK/scripts/selfcheck.mjs" --out <空目录>`，`selfcheck.json` 为 `SELFCHECK_PASS` 即环境可用（不代表任何案例可交付）。

---

分享版 1.0.0，来自内部 0.1.0。
