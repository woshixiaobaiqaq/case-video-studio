---
name: xingsha
description: 星砂：横屏（1920×1080）中文案例口播视频的包装风格。黑色动态细点阵底，真实素材打底，80 个库内 3D/动效按口播语义叠在实拍、产品演示、真实截图上（浅色雾蓝→薄荷渐变、苹果玻璃拟态 + 动态银河 3D 字），代码直接渲染出 MP4。在 case-explainer 主流程的风格选择卡里选了“星砂”，或用户点名 xingsha 时使用。
---

# 星砂 xingsha 2.5.0

真实素材打底，按口播和操作从效果库挑效果，叠加、垫底、分屏、吃素材或转场。代码逐帧渲染，任意帧正反 seek 结果一致，直接出 MP4。

本 Skill 只管“包装和渲染”。建案例、配音、字幕对齐、混音、QC、批准闸门都在主流程 `case-explainer` 里，按它的步骤走到“编排”这一步再进来。

## 怎么调用

- **从零写一条横版片子**：看 [调用说明](references/how-to-call.md)。五步：写 `input.json` → `scripts/check_input.py` 检查 → `scripts/build_project.py` 构建 → `scripts/render.mjs` 出静帧 → 渲染成片。里面有输入结构、素材写法、讲什么用哪个效果、六种构图的坐标模板、常见问题。
- **查某个效果的参数**：看 [效果参数手册](references/fx-params.md)，80 个效果每个一节：什么时候用、怎么搭素材、必填参数、全部参数说明、一段可以直接抄的示例。
- **挑效果**：看 [效果目录](references/effects-catalog.md)，每个效果写了“讲什么内容时用”。
- **完整演示**：`examples/landscape-demo/input.json`，六种构图各一个镜头，用测试彩条，不需要任何素材就能构建出图。

所有命令在本 Skill 目录运行：

```bash
cd ${CLAUDE_PLUGIN_ROOT}/skills/xingsha
```

## 审美规范（写包装映射表和 input.json 时照做）

- **颜色**：浅色渐变，雾蓝到薄荷绿（`#96b5d8 → #a9cdef → #a9d8de → #b7e1d1 → #d4ead0`），带未来感。3D 材质用中等明度的同一色阶（`#7fa8dc`、`#93c4ee`、`#7fbcc4`、`#86c2b4`、`#c4e8bc`），效果库默认色就是这一组。被讲的对象最亮，其余同色暗一档。不用黄、不用紫，也不用暗红、墨绿青、琥珀。效果里显式写 `color` 会盖掉默认渐变，新案不要写。
- **不放英文**：英文小标签、译名、图号、编号一律不写，元素的 `en` 字段不填（运行时也不显示）。
- **不放章节大字**：`chapter`、`chrome` 这类镜头标题和小副题默认不用，看起来不像人工剪辑。
- **文字只放带新信息的**：数字和物体各部分的名称可以放；把口播换个说法再写一遍的不放（字幕已经说了“五万九千人收藏”，画面上就不再写一遍）。
- **标注 = 一根细线 + 一行中文**：不要底板、厚框、阴影、胶囊、序号、星标。
- **叠加不要底板**：叠在素材上的数字和文字用 `readout`（大数字 + 一行单位 + 一根细线），不要任何底板，包括半透明玻璃板。`glassCard` 的 `pastel-overlay` 带一块板，不用于叠加。
- **不加无信息的装饰**：四角角标、圆环、刻度圈、HUD 框都不加。
- **用法**：以和素材结合为主；只有抽象概念才整屏单独出现。
- **3D 材质**：全库统一苹果风格玻璃拟态 + 字身里动态真实银河（`assets/runtime/three3d.js` 的 `FINISH`，默认 `skyglass`；可选 `glass` 纯玻璃、`starglass` 程序星点、`clay` 无质感旧版）。字和主角件变玻璃：外圈白亮边、朝上的面更亮，字身里是真实银河照片，按帧号缓慢流动；面板、卡片、底座不变玻璃。白模感、深色玻璃、花纹镀铬都被否过。
  - 银河照片：ESO/S. Brunier《The Milky Way panorama》（eso0932a），CC BY 4.0。**用到 3D 字的成片要在片尾或简介署名“星空图片：ESO/S. Brunier”**。文件和许可：`assets/runtime/vendor/sky.jpg`、`sky.LICENSE.txt`。
  - 写法约束：材质是否变玻璃只按不随动画变化的属性判断；每个画布各自上传银河贴图、各自做折射底图，银河贴图不用 mipmap；`engine.js` 每帧写 `window.__xlFrame` 给材质取时间。这样直接 seek 到任意帧和顺序渲染结果一致。

这 12 个效果已经按审过的样张重做，优先选用：

| 效果 | 现在的样子 |
|---|---|
| `explode3d` | 薄板加有含义的小零件，被讲的层实色最亮，其余半透明 |
| `bars3d` | 石墨底座、渐变玻璃背板、一格格叠起的柱子，峰值柱最亮，大数字在背板上 |
| `callout` | 聚焦框外压暗虚化，被讲的一条亮实线，其余灰虚线 |
| `gears3d` | 带轮辐的实体齿轮平放在机架上，被讲的那只最亮（`focus`） |
| `orbit3d` | 石墨转盘，核心是手机，卫星是书、广告牌、快递箱、小人（`kind` 可指定） |
| `city3d` | 积木城，主角楼最高近白带塔尖，窗灯浅薄荷 |
| `title3d` | 宋体渐变实体字加底座高台，强调字站前排 |
| `glassCard` | 实体玻璃板斜浮在格子盘上，字贴在玻璃上 |
| `morph3d` | 浅色沙粒聚成字，带景深和地面散沙 |
| `shatter3d` | 浅色半透明玻璃碎开；写 `img` 可让整屏素材碎开 |
| `tileFlip` | 有厚度的方块，窄竖带从一侧扫到另一侧（`sweep`） |
| `drop3d` | 哑光实体卡片，颜色沿堆叠方向渐变，被讲的那张最亮 |

全库文字统一用 `three3d.js` 里的公共样式：名称 `.tx-name`（宋体渐变；不是正在讲的用 `.tx-name dim`）、数字 `.tx-num`、单位 `.tx-unit`、小字 `.tx-note`，画在贴图里的字用 `TEXT` 常量。字幕不在其内，保持思源黑白字加黑描边。

## 横版是默认画布

- 画布默认 1920×1080。`input.json` 不写 `canvas` 就是横版；竖版写 `"canvas": "portrait"`（1080×1920，兼容）。
- 素材是 16:9，默认铺满全屏（`"mode": "full", "box": [0,0,1920,1080]`），效果叠在素材上或作用于整个画面。
- 字幕在画面底部居中，`capY` 常用 968（单行，行高 80）。思源黑 Heavy 58px，白字 + 9px 黑描边。
- 抽象概念整屏出现时，物体放画面一侧或居中，元素框常用 `"x": 260, "y": 30, "w": 1400, "h": 900`。

## 效果和素材一起用

**用量**：效果库要多用。每个口播段落、每个关键信息点（数字、对比、关系、转折、产品功能）都配一个效果；参考密度平均每 6–10 秒一个（60–90 秒的片子大约 8–12 个），按内容增减。每个效果都要对上这一句在讲的东西，不为凑数加；同一个效果一条片子里尽量不重复。

**五种搭法**：

| 搭法 | 画面 | 横版写法 |
|---|---|---|
| 叠加 | 素材清晰是主角，效果在一角或一条：引线指着画面里的东西、数字浮在画面上 | 素材铺满；效果放在素材留白的一侧（常见宽 600–800、高 300–600），别挡脸、操作和关键字 |
| 垫底 | 素材压暗、虚化后继续在动，3D 效果当主角 | `"mode": "blur", "box": [0,0,1920,1080], "filter": "blur(18px) brightness(.42) saturate(.8)"`；只压暗用 `"filter": "brightness(.5) saturate(.9)"`；3D 居中或偏一侧，如 `"x": 360, "y": 60, "w": 1200, "h": 860` |
| 分屏 | 素材占左半，效果占右半 | 素材 `"mode": "half", "box": [0,0,960,1080]`，效果 `"x": 960, "y": 40, "w": 960, "h": 900` |
| 吃素材 | 把 B-roll 截帧放进效果：手机里放 App 画面、墨晕揭开前后对比、翻牌换页 | ffmpeg 从本案素材截帧，登记进 `images`，元素写键名；外层素材常配“垫底” |
| 转场 | 一段素材碎开、翻页、穿门进下一段 | 放在两个场景交界；`tileFlip`、`shatter3d`、`pageCurl`、`portal` 用整屏 `x:0,y:0,w:1920,h:1080`，素材铺满不留黑边 |

- 整屏独立出现（看不到任何素材）的效果，控制在全片效果数的三分之一以内，留给章节转折、情绪高点、开场后的大数字。
- 同屏只有一个主角：素材清晰时，效果做标注、小件；效果当主角时，素材压暗或虚化。
- 开头 0–7 秒：真实动态素材是主角，只叠“叠加”类（引线、数字），不用分屏和整屏效果。
- 一个镜头只放一个 3D 主角；`callout` 一次不超过 3 条；数值必须来自本案核实资料。
- 「步骤框」用青绿底板和白字：`callout`，引线锚在真实方框上，标签色与引线色 `#1f6f6a`。
- 柱状图优先 `bars3d`；网状图、流程图走 HyperFrames 或效果库里的结构类效果（`taskTree`、`toolLink`、`autoLoop`、`fanOut`），沿用本风格配色。
- 包装映射表每行写：段落 / 口播 / 配的 B-roll / 效果类型 / 搭法 / 为什么。

## 效果轮换

- 写设计卡前先跑 `python3 scripts/fx_usage.py`，看最近 3 期的用量表（按 A/B/C 三档列出，★＝近几期没用过），贴进设计卡。往期从配置的案例根目录 `cases_root` 里统计。
- 本期和最近 3 期相比，重复的效果最多 3 个；`callout`、`readout` 这两个标注工具（C 档）不计。
- 全片前两个动画效果（按出现顺序，跳过标注工具）必须从 A 档里挑，优先 A 档★。开头 7 秒以真实动态素材为主、只叠标注，所以前两个动画一般落在 7 秒之后。
- 档位在 `assets/runtime/fx/impact.json`，可以直接改；新效果登记时同步写进档位，没写的按 B 档算。
- `check_input.py` 会自动查这两条（本案在 `cases_root` 下时），不合格报 `CHECK_FAIL`。

## 效果库

80 个效果，分组见[效果目录](references/effects-catalog.md)：

- 界面：`chatReply` AI 对话出结果、`promptBox` 提示词输入框、`phoneDesk` 手机派活电脑执行、`agentBrowser` 代理操作浏览器、`sketchToSite` 草图变网页、`templateGrid` 模板墙放大改写、`deckGen` 一句话生成幻灯片、`phoneRow` 多台手机并列、`lockNotify` 锁屏通知、`sourceDigest` 多来源汇成结论、`scheduleCal` 日历定时任务、`variantWall` 一图生成变体墙
- 数据：`milestone` 收入里程碑、`speedCompare` 新旧速度对比、`funnel` 转化漏斗、`megaNumber` 超大数字、`dataPoster` 多项成绩拼版、`hoverChart` 悬停交互图表、`bars3d`、`ribbon3d`、`surface3d`、`treemap3d`
- 文字：`kineticWords`、`verbStack`、`lightSweepTitle`、`horizonText`、`title3d`、`morph3d`、`wordField`、`neonSign`
- 结构：`toolLink`、`taskTree`、`autoLoop`、`modelRace`、`fanOut`、`explode3d`、`gears3d`、`orbit3d`、`prismSplit`、`iso3d`
- 概念与情绪：`tidyUp`、`demandPile`、`galaxy3d`、`aurora3d`、`mistValley`、`sunrise`、`meadow`、`sea3d`、`well3d`、`scale3d`、`trace3d` 等
- 转场：`portal`、`pageCurl`、`tileFlip`、`shatter3d`、`inkbloom`
- 标注：`callout`、`readout`、`cursorZoom`

步骤：
1. 按本片每一段要讲的内容从效果目录挑效果，写进包装映射表。同一类内容有多个效果可选时，优先选近几期没用过的。
2. 照 `examples/fx/<类型>.json` 的写法，把元素放进本案 `input.json` 的 `elements`；按本案填写文字、真实数据、图片键、帧号和位置。
3. 帧号：元素的 `f0` / `f1` 一律写整片帧号；元素内部的时间参数看目录里的“帧号”一栏：“整片”写整片帧号，“相对”写 `f0` 之后第几帧。
4. 要垫真实截图或素材画面的效果（`pageCurl`、`portal`、`device3d`、`inkbloom`、`tileFlip`、`stylize`、`glassCard` 等），图片先登记在 `images`，元素里写键名（`img` / `imgA` / `imgB`）。
5. 想看某个效果长什么样：`python3 scripts/fx_gallery.py --out <空目录> --only <类型>`。
6. 加新效果按 [fx-authoring.md](references/fx-authoring.md)，用 `scripts/fx_register.py` 登记，再跑 `scripts/fx_catalog.py` 更新目录。

效果文件头注释写了每个效果的视觉参考来源（three.js 社区作品、动效模板）和算法要点；代码、配色、文案都是自写的。

## 四类效果计划（设计卡里每镜都写，不用就写 none + 理由）

- 花字：`readout`、`kineticWords`、`megaNumber` 等；只出关键数字或词，不复述整句字幕。
- 字幕：固定 `#cap` 层，最终配音 cue 互斥，按镜头设 `capY`，避开包装件。
- 转场：硬切为主；`portal`、`pageCurl`、`tileFlip`、`shatter3d` 只在段落边界用。不许黑帧、闪白、A-B-A 闪回。
- 画中画：`phoneRow`、`device3d`、分屏；必须有真实的第二来源。

## 从案例到成片

前面的步骤（建案例、文稿、素材清单、设计卡、配音、字幕对齐、混音）按主流程 `case-explainer` 做完，再到这里：

1. **写 `input.json`**：按[输入合同](references/input-contract.md)和[调用说明](references/how-to-call.md)填。字幕直接贴主流程产出的 `voice/captions.json` 里的 `captions`，`frames` 用它的 `frames`，`audio` 写 `voice/mix.wav`。
2. **检查**：`python3 scripts/check_input.py <本案>/剪辑工程/input.json`，`CHECK_FAIL` 必须改完。
3. **构建**（要求已登记 DESIGN_APPROVED）：
   `python3 ${CLAUDE_PLUGIN_ROOT}/skills/case-explainer/scripts/case_state.py gate --case <本案> --need DESIGN_APPROVED -- python3 scripts/build_project.py --input <本案>/剪辑工程/input.json --out <本案>/剪辑工程/run_v01`（输出目录已存在会拒绝，换 run 号）
4. **静帧先看**：`node scripts/render.mjs --project <run_v01> --output <目录> --frames …`，每个效果看弹入、停留、退出三个时点（`f0 + 15`、中间、`f1 - 5`）。
5. **正式渲染**（同样经闸门）：`… gate --case <本案> --need DESIGN_APPROVED -- node scripts/render.mjs --project <run_v01> --output <成片.mp4> --from 0 --to <frames-1> --audio <run_v01>/assets/mix.wav`
6. **回主流程**：登记 RENDERED，跑 `qc_scan.py`，出审片包，等负责人确认。

## 硬约束

- 真实素材优先：素材保持原亮度，只有垫底时压暗、虚化。每段素材都要标来源角标（`tags`；半透明白字 rgba(255,255,255,.58) + 轻阴影，无底板）。
- 包装件按语义出现，不硬塞；相邻镜头避免用同一种效果开场。
- 排除紫色。浅色渐变按素材亮度检查文字对比。
- 大数字、数值必须来自本案核实资料，不能沿用示例里的数字。

## 旧件（兼容保留）

金属字、章节卡、气泡、竖牌、状态条、数值卡、画中画、海报、印章、甩镜、彩条，只在效果库没有对应件时用。参数见[元素](references/elements.md)，用法见[包装规范](references/packaging-rules.md)。

## 状态

| 已验证 | 未验证 |
|---|---|
| 80 个效果横版示例全部构建成功、正反 seek 逐字节一致；全部示例 `check_input.py` 无错误 | 2.5.0 新增 30 个效果里有 7 个待返工；新材质只在演示片和示例里看过 |
| 2.4.x 版做过完整横版成片并通过审片 | `examples/fx_portrait/` 竖版示例没跟新效果 |

## 文件

| 路径 | 作用 |
|---|---|
| `assets/runtime/engine.js`、`style.css` | 运行时：每帧状态只由帧号决定 |
| `assets/runtime/three3d.js`、`assets/runtime/vendor/` | 效果库加载器 + 3D 公共样式；three.js r160（MIT）、银河照片（CC BY 4.0） |
| `assets/runtime/fx/` | 效果库：每个效果一个模块；`registry.json` 登记类型、必填参数、帧号约定、用途、参考来源；`impact.json` 档位 |
| `assets/fonts/` | 优设标题黑、思源黑 Medium / Heavy；许可见 `assets/fonts/LICENSES/` |
| `examples/fx/`、`examples/fx_portrait/` | 每个效果的最小示例（横版 / 竖版） |
| `examples/landscape-demo/input.json` | 横版完整演示 |
| `scripts/check_input.py` | 输入检查 |
| `scripts/build_project.py` | input.json → 工程（取帧、裁切、组装、校验） |
| `scripts/render.mjs` | 静帧 / 区间渲染，可合入音频 |
| `scripts/selfcheck.mjs` | 中性素材安装自检：`node scripts/selfcheck.mjs --out <空目录>` |
| `scripts/fx_usage.py` | 效果轮换统计和检查 |
| `scripts/fx_gallery.py`、`fx_register.py`、`fx_catalog.py`、`fx_params.py`、`fx_frame_convention.py` | 效果预览与正反 seek 校验、登记、生成目录和参数手册 |

依赖：`python3`（Pillow）、`ffmpeg`、Node 18+、Playwright（插件根目录 `npm install` 自动装）、Chromium（`npx playwright install chromium`，或设 `XINGSHA_BROWSER` 指向本机 Chrome）。

分享版 1.0.0，来自内部 2.5.0。
