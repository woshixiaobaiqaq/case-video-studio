---
name: yiyi-packaging
description: 一亿包装版：横竖双画幅中文案例口播视频的主力包装 Skill，下面是一亿风格矩阵（银河玻璃默认、深色玻璃、玻璃大厅、黑白金高定活剪、白底科技测试，另有雾蓝实体和两个竖版备用风格），input.json 的 style 字段选风格。公共底座：80 个库内 3D/动效按口播语义叠在实拍、产品演示、真实截图上，支持证据页 2.5D 空间运镜（cam25d）与滚轮数字读数；0–7 秒开头钩子；PR 动效层（3424 个转场/文字进出关键帧预设、发光涂鸦、现成媒体、录像带/胶片/标注等图层）；截图卡片和垫底；独立黑白金高定活剪导演引擎（pro-monochrome-gold）；代码直接渲染出 MP4。在 case-explainer 主流程的风格选择卡里选了“一亿包装版”或一亿矩阵里的风格，或用户点名 yiyi-packaging、一亿包装、一亿风格矩阵、黑白金高定活剪时使用。
---

# 一亿包装版 yiyi-packaging 2.10.0

真实素材打底，按口播和操作从效果库挑效果，叠加、垫底、分屏、吃素材或转场；开头 7 秒做冲击开头；PR 动效层管包装感。代码逐帧渲染，任意帧正反 seek 结果一致，直接出 MP4。

本 Skill 只管“包装和渲染”。建案例、配音、字幕对齐、混音、QC、批准闸门都在主流程 `case-explainer` 里，按它的步骤走到“编排”这一步再进来。

所有命令在本 Skill 目录运行：

```bash
cd ${CLAUDE_PLUGIN_ROOT}/skills/yiyi-packaging
```

## 一亿风格矩阵

每次画面风格改版都留成一个独立风格，不覆盖旧风格；纯功能升级进公共底座，所有风格共用、始终用最新。总表和风格卡见 [styles/README.md](styles/README.md)，机器可读 `styles/matrix.json`。

| 风格 ID | 风格 | 状态 |
|---|---|---|
| `yiyi-galaxy-glass` | 一亿·银河玻璃：黑色动态点阵 + 雾蓝→薄荷 + 苹果玻璃拟态 3D（字身里流动的真实银河） | 常用（默认） |
| `yiyi-dark-glass` | 一亿·深色玻璃：深色受光 3D 方块阵动态底 + 真玻璃卡（边缘折射、轻色散、左上亮边） | 常用 |
| `yiyi-glass-hall` | 一亿·玻璃大厅：three.js 圆形大厅空间版（低机位、视差、景深、厚玻璃细透边），走 `glass-hall/` 拍引擎，见 [glass-hall/README.md](glass-hall/README.md) | 常用 |
| `yiyi-monochrome-gold` | 一亿·黑白金高定活剪：深炭电影演播厅 + 暖白棉纸手账桌双中性世界 + 物理 SDF 3D 金属字 + 2.5D 运镜 + 物理垂直滚轮数字（横竖双画幅），走 `pro-monochrome-gold/` 活剪导演引擎，见 [pro-monochrome-gold/README.md](pro-monochrome-gold/README.md) | 常用 |
| `yiyi-white-tech` | 一亿·白底科技：白底电路网格动态底 + 单一橙渐变 + 圆角卡科技描边 | 测试 |
| `yiyi-misty-solid` | 一亿·雾蓝实体：同银河玻璃，但 3D 是哑光实体材质 | 备用 |
| `yiyi-champagne` | 一亿·香槟金：同银河玻璃，构建时整套换香槟金配色 | 备用 |
| `yiyi-portrait-metal` | 一亿·竖版金属字：竖版 1080×1920，金属渐变字 + 旧件包装 | 备用 |
| `yiyi-portrait-pastel` | 一亿·竖版浅色叠加：竖版，满屏 B-roll 留白处叠 3D 和浅色渐变图文 | 备用 |
| `yiyi-focus-relay` | 一亿·焦点接力：走插件里的 `yinghuo`（萤火），不走本 Skill | 不常用 |
| `yiyi-dotgrid-code` | 一亿·点阵代码版：竖版点阵 + 黄框 + 34 组代码模板，走插件里的 `yiyi-dotgrid` | 不常用 |
| `yiyi-dotgrid-native` | 一亿·点阵原生版：同版式剪映原生可改版，走插件里的 `yiyi-dotgrid-native` | 不常用 |

- **选风格**：`input.json` 写 `"style": "<风格 ID>"`；不写＝默认银河玻璃。`check_input.py` 核对 ID（不走本 Skill 的风格直接报错，备用风格提醒）；`build_project.py` 按风格切本案工程的 3D 材质（如雾蓝实体＝`clay`）或整套配色（香槟金），不改 Skill 本体。
- **状态**：常用 / 测试（先出样张，认可后再做整片）/ 备用（被替换下来的旧风格，负责人点名才用）/ 不常用。
- **备用竖版**也按现行审美规范做：不放英文、不放章节大字、叠加不要底板。
- **以后改版**：先判断改的是风格还是功能。改风格→新增风格卡和 matrix.json 一项，不覆盖；改功能→进公共底座。

## 怎么调用

- **从零写一条横版片子**：看 [调用说明](references/how-to-call.md)。五步：写 `input.json` → `scripts/check_input.py` 检查 → `scripts/build_project.py` 构建 → `scripts/render.mjs` 出静帧 → 渲染成片。里面有输入结构、素材写法、讲什么用哪个效果、六种构图的坐标模板、常见问题。
- **查某个效果的参数**：看 [效果参数手册](references/fx-params.md)，80 个效果每个一节：什么时候用、怎么搭素材、必填参数、全部参数说明、一段可以直接抄的示例。
- **挑效果**：看 [效果目录](references/effects-catalog.md)，每个效果写了“讲什么内容时用”。
- **检查输入**：`python3 scripts/check_input.py <input.json>`。写错的参数报错（`CHECK_FAIL`），不符合规范的地方提醒（`CHECK_WARN`）：英文和颜色字段、旧件、叠加带底板、压字幕区、一个画面两个主角、整屏过多、开头 7 秒没有素材、开头不足 3 拍、垫底亮度不对等。
- **完整演示**：`examples/landscape-demo/input.json`，六种构图各一个镜头，用测试彩条，不需要任何素材就能构建出图。

## 审美规范（写包装映射表和 input.json 时照做）

- **颜色**：浅色渐变，雾蓝到薄荷绿（`#96b5d8 → #a9cdef → #a9d8de → #b7e1d1 → #d4ead0`），带未来感。3D 材质用中等明度的同一色阶（`#7fa8dc`、`#93c4ee`、`#7fbcc4`、`#86c2b4`、`#c4e8bc`），效果库默认色就是这一组。被讲的对象最亮，其余同色暗一档。不用黄、不用紫，也不用暗红、墨绿青、琥珀。效果里显式写 `color` 会盖掉默认渐变，新案不要写。（2.6.0 试过香槟金，被否，已恢复雾蓝→薄荷。）
- **不放英文**：英文小标签、译名、图号、编号一律不写，元素的 `en` 字段不填（运行时也不显示）。英文字幕信息属于多余信息。
- **不放章节大字**：`chapter`、`chrome` 这类镜头标题和小副题默认不用，看起来不像人工剪辑。
- **文字只放带新信息的**：数字和物体各部分的名称可以放；把口播换个说法再写一遍的不放（字幕已经说了“五万九千人收藏”，画面上就不再写一遍）。
- **标注 = 一根细线 + 一行中文**：不要底板、厚框、阴影、胶囊、序号、星标。
- **叠加不要底板**：叠在素材上的数字和文字用 `readout`（大数字 + 一行单位 + 一根细线），不要任何底板，包括半透明玻璃板。`glassCard` 的 `pastel-overlay` 带一块板，不用于叠加。
- **不加无信息的装饰**：四角角标、圆环、刻度圈、HUD 框都不加。
- **动画效果不删**：上面的“无底板”只约束静态标注字；全息卡、粒子数字、3D 这类动画照用。
- **用法**：以和素材结合为主；只有抽象概念才整屏单独出现。

### 银河玻璃材质

全库 3D 统一苹果风格玻璃拟态 + 字身里动态真实银河（`assets/runtime/three3d.js` 的 `FINISH`，默认 `skyglass`；可选 `glass` 纯玻璃、`starglass` 程序星点、`clay` 哑光实体＝雾蓝实体风格）。字和主角件变玻璃：外圈白亮边、朝上的面更亮，字身里是真实银河照片，按帧号缓慢流动；面板、卡片、底座不变玻璃。白模感、花纹镀铬都被否过。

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

## 截图卡片和垫底（账号底）

所有横版片子共用的底子：

- **垫底亮度统一**：不是满屏实拍的镜头，下面垫同镜头虚化，亮度统一在 .34–.42。媒体写 `"backdrop": true` 直接用默认档 `blur(18px) brightness(.38) saturate(.85)`。
- **截图做成卡片**：新闻、网页、帖子截图在媒体上写 `"card": true`，构建时自动展开成“自身虚化垫底 + 圆角 18 白卡 + 投影”，卡片 `[240,40,1440,810]`，卡片本身不压暗。这个镜头里的 `callout` 照整屏坐标写，构建时自动跟着卡片缩放（不想跟就在 callout 上写 `"card": false`）。
- **不出整屏浅底**：`stylize` 用浅色截图且没写 `palette`/`paper` 时，构建自动换深底调色板，并去掉显示原图颜色的 `crt` 段。
- `check_input.py` 会提醒：垫底亮度不在 .34–.42、图片没铺满又没垫底、竖版写了 card/backdrop。

## 开头钩子：每期 0–7 秒冲击开头

前几秒要有视频的冲击感，而不是直接开始平铺直叙。

- **每条片子都做**：0–7 秒分 3–4 拍，一拍一句口播。每拍配一个满屏真实画面、一个重点花字（数字或关键词）和一个冲击动作，四拍的动作不重样。最后一拍落到人或产品，再接正片。不用白闪、砸下音效和镜头抖动。
- **五种风格**按题材选：人物反差 + 钱数冲屏、奇观连发、前后对比、反常识提问、数据冲击。相邻两期不用同一种。设计卡单独写“开头风格”和 0–7 秒拍点表。
- **做法**：先写拍点表，用 `scripts/opening_hook.py` 把推拉、甩镜、人后大字、计数大字烘成一段开头视频。再在 `input.json` 里按拍切 scene，叠 `shatter3d`、`tileFlip`、`horizonText` 等冲击效果。示例：`examples/opening-hook/sample_v02.json`（素材是占位名）。
- 详细写法、五种风格的四拍和自查见 [开头钩子](references/opening-hooks.md)。`check_input.py` 会提醒开头不足 3 拍，或者没有花字和冲击效果。

## PR 动效层

三套商业 PR 预设包（文档里记作 A 包、B 包、C 包）拆成的可调用库，叠在库内效果上面，管包装感。库内 80 个效果负责“讲内容”，PR 层负责“包装感”。

- **是什么**：
  - 关键帧动作：转场、进出场、文字进出、分屏推入，可挑 3424 个（`prmotion/presets.json`，已解析成纯数据，随插件分发）
  - 发光涂鸦：圈画、下划线、箭头、爆闪、地球、灯泡等，250 个（`prmotion/elements.json`）
  - 现成媒体：光斑粒子、界面和霓虹图标、HUD 几何，266 个（`prmotion/media.json`）
  - 图层：录制框、录像带、老胶片和黑条、画框、标注线、底框标题、评论气泡、逐字文字、界面小元素
- **素材包**：关键帧动作、文字和图层开箱可用。涂鸦、现成媒体、胶片/光斑叠层要从 B 包原件现解，不随插件分发；你有这套素材包时，在插件配置 `pr_asset_root`（或环境变量 `YIYI_PR_ASSET_ROOT`）填它的根目录。没配置时，用到这几类会报错，其余不受影响。
- **怎么用**：
  - 在 `input.json` 加 `"prmotion": {"salt": "本案名", "items": [...]}`。
  - 按口播语义写 `cut`、`enter`、`exit`、`text`、`doodle`、`media`、`layer` 等。`want` 写动作标签、`tag` 写涂鸦语义，由脚本从整库挑，同一片不重复。
  - `scripts/prmotion_build.py --input <input.json> --resolve` 打印落点表，贴进设计卡。
  - `build_project.py` 自动接上，`check_input.py` 自动检查。
- **硬规则**：
  - 不抖，所有预设丢掉模糊轨；反相、色相不用。
  - 整帧转场必须四角盖住画面，不露黑；带亮度的减半，不闪白。
  - 涂鸦画满后停约 1.3 秒，到切镜就收。
  - 一屏一个主角，雾蓝到薄荷，不加英文标签。
  - 录像带、胶片、光斑都算滤镜，只做点缀；画面效果要靠元素和文字展示。
- **示例**：`examples/pr-motion/demo_input.json`（每种写法各一个，测试彩条）。
- 全文：[PR 动效层](references/pr-motion.md)；库目录：[动效库目录](references/pr-motion-catalog.md)；口播意图对照：`prmotion/dispatch.json`。

## 横版是默认画布

- 画布默认 1920×1080。`input.json` 不写 `canvas` 就是横版；竖版写 `"canvas": "portrait"`（1080×1920，竖版风格用）。
- 素材是 16:9，默认铺满全屏（`"mode": "full", "box": [0,0,1920,1080]`），效果叠在素材上或作用于整个画面。
- 字幕在画面底部居中，`capY` 常用 968（单行，行高 80）。思源黑 Heavy 58px，白字 + 9px 黑描边。
- 抽象概念整屏出现时，物体放画面一侧或居中，元素框常用 `"x": 260, "y": 30, "w": 1400, "h": 900`。

## 效果和素材一起用

**用量**：效果库要多用。每个口播段落、每个关键信息点（数字、对比、关系、转折、产品功能）都配一个效果；参考密度平均每 6–10 秒一个（60–90 秒的片子大约 8–12 个），按内容增减。每个效果都要对上这一句在讲的东西，不为凑数加；同一个效果一条片子里尽量不重复。

**五种搭法**：

| 搭法 | 画面 | 横版写法 |
|---|---|---|
| 叠加 | 素材清晰是主角，效果在一角或一条：引线指着画面里的东西、数字浮在画面上 | 素材铺满；效果放在素材留白的一侧（常见宽 600–800、高 300–600），别挡脸、操作和关键字 |
| 垫底 | 素材压暗、虚化后继续在动，3D 效果当主角 | 素材写 `"backdrop": true`，或 `"mode": "blur", "box": [0,0,1920,1080], "filter": "blur(18px) brightness(.38) saturate(.85)"`；3D 居中或偏一侧，如 `"x": 360, "y": 60, "w": 1200, "h": 860` |
| 分屏 | 素材占左半，效果占右半 | 素材 `"mode": "half", "box": [0,0,960,1080]`，效果 `"x": 960, "y": 40, "w": 960, "h": 900` |
| 吃素材 | 把 B-roll 截帧放进效果：手机里放 App 画面、墨晕揭开前后对比、翻牌换页 | ffmpeg 从本案素材截帧，登记进 `images`，元素写键名；外层素材常配“垫底” |
| 转场 | 一段素材碎开、翻页、穿门进下一段 | 放在两个场景交界；`tileFlip`、`shatter3d`、`pageCurl`、`portal` 用整屏 `x:0,y:0,w:1920,h:1080`，素材铺满不留黑边 |

- 整屏独立出现（看不到任何素材）的效果，控制在全片效果数的三分之一以内，留给章节转折、情绪高点、开场后的大数字。
- 同屏只有一个主角：素材清晰时，效果做标注、小件；效果当主角时，素材压暗或虚化。
- 开头 0–7 秒：按“开头钩子”做。真实动态素材一直在底下动，叠重点花字和冲击效果，不用分屏，也不用盖住素材的整屏效果。
- 一个镜头只放一个 3D 主角；`callout` 一次不超过 3 条；数值必须来自本案核实资料。
- 「步骤框」用青绿底板和白字：`callout`，引线锚在真实方框上，标签色与引线色 `#1f6f6a`。
- 柱状图优先 `bars3d`；网状图、流程图走 HyperFrames 或效果库里的结构类效果（`taskTree`、`toolLink`、`autoLoop`、`fanOut`），沿用本风格配色。
- 包装映射表每行写：段落 / 口播 / 配的 B-roll / 效果类型 / 搭法 / 为什么。

## 效果轮换

- 写设计卡前先跑 `python3 scripts/fx_usage.py`，看最近 5 期的用量表（按 A/B/C 三档列出，★＝近几期没用过），贴进设计卡。往期从配置的案例根目录 `cases_root` 里统计。
- 本期和最近 5 期相比，重复的效果最多 3 个；`callout`、`readout` 这两个标注工具（C 档）不计。整组结构也要换，不只换单个件。
- 全片前两个动画效果（按出现顺序，跳过标注工具）必须从 A 档里挑，优先 A 档★。开头钩子里叠的冲击效果也算在内。
- 档位在 `assets/runtime/fx/impact.json`，可以直接改；新效果登记时同步写进档位，没写的按 B 档算。
- `megaNumber`（3D 大数字）已停用：不好看，`check_input.py` 遇到直接报错，讲数据换别的效果。
- `check_input.py` 会自动查这几条（本案在 `cases_root` 下时），不合格报 `CHECK_FAIL`。

## 效果库

80 个效果，分组见[效果目录](references/effects-catalog.md)：

- 界面：`chatReply` AI 对话出结果、`promptBox` 提示词输入框、`phoneDesk` 手机派活电脑执行、`agentBrowser` 代理操作浏览器、`sketchToSite` 草图变网页、`templateGrid` 模板墙放大改写、`deckGen` 一句话生成幻灯片、`phoneRow` 多台手机并列、`lockNotify` 锁屏通知、`sourceDigest` 多来源汇成结论、`scheduleCal` 日历定时任务、`variantWall` 一图生成变体墙
- 数据：`milestone` 收入里程碑、`speedCompare` 新旧速度对比、`funnel` 转化漏斗、`dataPoster` 多项成绩拼版、`hoverChart` 悬停交互图表、`bars3d`、`ribbon3d`、`surface3d`、`treemap3d`（`megaNumber` 已停用）
- 文字：`kineticWords`、`verbStack`、`lightSweepTitle`、`horizonText`、`title3d`、`morph3d`、`wordField`、`neonSign`
- 结构：`toolLink`、`taskTree`、`autoLoop`、`modelRace`、`fanOut`、`explode3d`、`gears3d`、`orbit3d`、`prismSplit`、`iso3d`
- 概念与情绪：`tidyUp`、`demandPile`、`galaxy3d`、`aurora3d`、`mistValley`、`sunrise`、`meadow`、`sea3d`、`well3d`、`scale3d`、`trace3d` 等
- 转场：`portal`、`pageCurl`、`tileFlip`、`shatter3d`、`inkbloom`
- 标注：`callout`、`readout`、`cursorZoom`

步骤：
1. 按本片每一段要讲的内容从效果目录挑效果，写进包装映射表。同一类内容有多个效果可选时，优先选近几期没用过的。
2. 照 `examples/fx/<类型>.json` 的写法，把元素放进本案 `input.json` 的 `elements`；按本案填写文字、真实数据、图片键、帧号和位置。
3. 帧号：元素的 `f0` / `f1` 一律写整片帧号；元素内部的时间参数看目录里的“帧号”一栏：“整片”写整片帧号，“相对”写 `f0` 之后第几帧。
4. 要垫真实截图或素材画面的效果（`pageCurl`、`portal`、`device3d`、`inkbloom`、`tileFlip`、`stylize`、`glassCard` 等），图片先登记在 `images`，元素里写键名（`img` / `imgA` / `imgB`）。嵌套的图片（如 `promptBox.results[].img`）也会被拷进工程。
5. 想看某个效果长什么样：`python3 scripts/fx_gallery.py --out <空目录> --only <类型>`。
6. 加新效果按 [fx-authoring.md](references/fx-authoring.md)，用 `scripts/fx_register.py` 登记，再跑 `scripts/fx_catalog.py` 更新目录。

效果文件头注释写了每个效果的视觉参考来源（three.js 社区作品、动效模板）和算法要点；代码、配色、文案都是自写的。

## 浅色渐变叠加（竖版浅色叠加风格）

- 位置跟内容走：先看素材留白、主体或操作焦点及字幕占位，再定元素的 `x/y/w/h`。
- 配真实 B-roll 时，库内效果叠加层去黑底和厚阴影，图形、标题、标签和读数用浅雾蓝到薄荷绿渐变，字用同色系更深的渐变，抽帧检查对比。
- `glassCard`、`glyphGather`、`ribbon3d`、`bars3d` 叠在亮色、清晰素材的留白上时写 `"appearance": "pastel-overlay"`，完整写法见[输入合同](references/input-contract.md#浅色渐变叠加)。

## 风格变体做法

- **深色玻璃**：配方、参数、硬规则见 [references/glass-variant.md](references/glass-variant.md)。动态底 `assets/glass/ground.html` + `render_ground.mjs`（Playwright 逐帧）；玻璃件 `assets/glass/glass.tsx` 是 Remotion 组件。本 Skill 成片层（字幕/角标）按深色底默认白字。
- **白底科技**：配方和做法见 [references/white-tech-variant.md](references/white-tech-variant.md)。白底镜头写 `"bg": "white", "light": true`（字幕改近黑无描边、来源角标深灰、不出底部压暗渐变；PR 层文字和下划线改近黑 + 橙），截图卡写 `"tech": true` 出科技描边（发丝边 → 入场橙光沿边走一圈 → 落定橙渐变细边 + 底边橙光）。动态底用插件里的手绘引擎渲染；Shotcraft 段的白底主题在 `assets/white-tech/`。
- **黑白金高定活剪（`pro-monochrome-gold/`）**：全片收敛到至多 2 套中性实景世界（深炭电影演播厅 / 双阶石墨影棚 + 暖白棉纸手账工作台），核心大字用 `metal3d_text.py` 预烘物理 SDF 3D 倒角拉丝金属汉字 PNG，动效原语由 `pro_runtime.js` 提供（连续 2.5D 透视运镜、物理垂直 0–9 滚轮翻页箱、270° 环形刻度仪表盘、双轨声学冲击波脉冲仪、双层光学光环），`render_pro.mjs` 负责先抽关键帧审校再双路渲染 MP4。做法与硬规则见 [pro-monochrome-gold/README.md](pro-monochrome-gold/README.md) 与 [styles/yiyi-monochrome-gold.md](styles/yiyi-monochrome-gold.md)。
- **公共运行时 2.2.0 升级（所有风格共用）**：`assets/runtime/engine.js` 的 `media` 项新增可选 `"cam25d": true | "<preset>" | { ... }`，给截图、网页、证据页赋予平滑连续的 2.5D 空间透视推拉运镜；`assets/runtime/fx/readout.js` 升级 PR 阻尼平滑上升、30 帧数字滚动（支持 `a→b` 区间过渡与自动隐去的打字机光标）、非数字短语逐字错峰显影与可选 `rule: true` 渐进细线。

## 四类效果计划（设计卡里每镜都写，不用就写 none + 理由）

- 花字：`readout`、`kineticWords`、开头钩子的计数大字等；只出关键数字或词，不复述整句字幕。
- 字幕：固定 `#cap` 层，最终配音 cue 互斥，按镜头设 `capY`，避开包装件。
- 转场：硬切为主；`portal`、`pageCurl`、`tileFlip`、`shatter3d` 和 PR 层 `cut` 只在段落边界用。不许黑帧、闪白、A-B-A 闪回。
- 画中画：`phoneRow`、`device3d`、分屏；必须有真实的第二来源。

## 从案例到成片

前面的步骤（建案例、文稿、素材清单、设计卡、配音、字幕对齐、混音）按主流程 `case-explainer` 做完，再到这里：

1. **写 `input.json`**：按[输入合同](references/input-contract.md)和[调用说明](references/how-to-call.md)填，`"schema": "yiyi-packaging-input/1"`，需要时写 `style`。字幕直接贴主流程产出的 `voice/captions.json` 里的 `captions`，`frames` 用它的 `frames`，`audio` 写 `voice/mix.wav`。开头 7 秒先按“开头钩子”出开头视频；要 PR 层就加 `prmotion` 段。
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

金属字、章节卡、气泡、竖牌、状态条、数值卡、画中画、海报、印章、甩镜、彩条，竖版金属字风格和效果库没有对应件时用。参数见[元素](references/elements.md)，用法见[包装规范](references/packaging-rules.md)。

## 状态

| 已验证 | 未验证 / 未实现 |
|---|---|
| 80 个效果横版示例全部构建成功、正反 seek 逐字节一致；全部示例 `check_input.py` 无错误 | 2.5.0 新增 30 个效果里有 7 个待返工；`examples/fx_portrait/` 竖版示例没跟新效果 |
| 2.4.x–2.8.x 做过多条完整横版成片并通过审片 | 风格卡没有样张帧 |
| 2.9.0 风格矩阵：`style` 字段由 check_input 核对、build_project 按风格切 3D 材质（雾蓝实体切到 clay，默认仍是 skyglass）；错 ID 和非本 Skill 风格报 `CHECK_FAIL` | 白底科技仍在测试；深色玻璃的玻璃件要在你自己的 Remotion 工程里用 |
| 2.8.0 PR 动效层：`selfcheck.mjs` 含 prmotion 构建、正反 seek 一致、运行时无错三项；`examples/pr-motion/demo_input.json` 每种写法都出过图 | 水墨遮罩 45 个还没接；文字类 AE 模板只能照预览重做；竖版画布没有验证；涂鸦/媒体要自备素材包 |
| 2.7.0 开头钩子：`opening_hook.py` 重跑过已交付片子的开头，第 2–4 拍逐帧一致（PSNR ≥ 45 dB） | 风格 2–5 还没有做过样片；人后大字只支持蓝天抠像 |

## 文件

| 路径 | 作用 |
|---|---|
| `styles/` | 一亿风格矩阵：风格卡 + `matrix.json` |
| `assets/runtime/engine.js`、`style.css` | 运行时：每帧状态只由帧号决定 |
| `assets/runtime/three3d.js`、`assets/runtime/vendor/` | 效果库加载器 + 3D 公共样式；three.js r160（MIT）、银河照片（CC BY 4.0） |
| `assets/runtime/fx/` | 效果库：每个效果一个模块；`registry.json` 登记类型、必填参数、帧号约定、用途、参考来源；`impact.json` 档位 |
| `assets/runtime/prmotion.js`、`prmotion/`、`scripts/prmotion_build.py` | PR 动效层：运行时、动效库、整库挑选和素材现解 |
| `scripts/opening_hook.py`、`references/opening-hooks.md`、`examples/opening-hook/` | 开头钩子：拍点表 → 开头视频 |
| `assets/glass/`、`references/glass-variant.md` | 深色玻璃：动态底、玻璃公共件 |
| `assets/white-tech/`、`references/white-tech-variant.md` | 白底科技：动态底 spec、Shotcraft 白底主题、描边参考 |
| `pro-monochrome-gold/` | 黑白金高定活剪引擎：`metal3d_text.py`（物理 3D 金属字）、`pro_runtime.js`（2.5D 运镜 / 滚轮数字 / 仪表盘 / 声学脉冲仪）、`pro_styles.css`、`render_pro.mjs` |
| `assets/fonts/` | 优设标题黑、思源黑 Medium / Heavy；许可见 `assets/fonts/LICENSES/` |
| `examples/fx/`、`examples/fx_portrait/` | 每个效果的最小示例（横版 / 竖版） |
| `examples/landscape-demo/input.json`、`examples/pr-motion/demo_input.json` | 横版完整演示；PR 层每种写法 |
| `scripts/check_input.py` | 输入检查 |
| `scripts/build_project.py` | input.json → 工程（取帧、裁切、组装、风格材质、PR 层、校验） |
| `scripts/render.mjs` | 静帧 / 区间渲染，可合入音频 |
| `scripts/selfcheck.mjs` | 中性素材安装自检：`node scripts/selfcheck.mjs --out <空目录>` |
| `scripts/fx_usage.py` | 效果轮换统计和检查 |
| `scripts/fx_gallery.py`、`fx_register.py`、`fx_catalog.py`、`fx_params.py`、`fx_frame_convention.py` | 效果预览与正反 seek 校验、登记、生成目录和参数手册 |

依赖：`python3`（Pillow、numpy；使用 `pro-monochrome-gold/metal3d_text.py` 物理 3D 金属字时另需 `opencv-python-headless`）、`ffmpeg`、Node 18+、Playwright（插件根目录 `npm install` 自动装）、Chromium（`npx playwright install chromium`，或设 `YIYI_PACKAGING_BROWSER` 指向本机 Chrome）。

分享版 2.2.0（新增 `yiyi-monochrome-gold` 黑白金高定活剪引擎，公共运行时同步 `cam25d` 2.5D 空间运镜与滚轮 `readout`）。
