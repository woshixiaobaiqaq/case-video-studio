# PR 插件动效层（2.8.0）

2026-12-03 审片认可 PR 动效 Demo v04 后并入本 Skill（2.8.0）。

一亿包装版的 80 个库内效果负责“讲内容”：3D、数字、图表、手绘这类主角。PR 动效层负责“包装感”，叠在它们上面：

- 转场和进出场：A 包、B 包（两套商业 PR 预设包）的关键帧预设，已解析成纯数据随插件分发
- 文字进出
- 会动的发光涂鸦：B 包 AE 模板自带的透明素材（要自备素材包，见“依赖与限制”）
- 现成媒体：光斑粒子、界面和霓虹图标、HUD 几何、故障线
- 图层：录制框、录像带、老胶片、画框、标注线、底框标题、评论气泡、逐字文字、界面小元素

两层都写在同一份 `input.json` 里。

## 能调用多少

| 层 | 能直接挑 | 怎么点名 |
|---|---|---|
| 关键帧动作 | 2519 个，约 712 种样子（库里共 3424 个，去掉抖动、反相、色相和只有模糊的） | `want` 动作标签自动挑，或 `preset` 写 id |
| 发光涂鸦 | 250 个，37 类语义 | `tag` 自动挑，或 `pick` 写序号 |
| 现成媒体 | 266 个 | `idx`，例如 `ui27` 声波、`ui80` 霓虹美元、`A10` 光斑粒子 |

全部标签、语义和 idx 见 [动效库目录](pr-motion-catalog.md)。口播意图对应用途和标签的规则在 `prmotion/dispatch.json`。

## 怎么写

在 `input.json` 顶层加：

```json
"prmotion": {"salt": "本案名", "items": [ ... ]}
```

`salt` 让不同案例挑出不同的样式，同一份 input 每次挑出来的都一样。每一项都写 `type` 和 `at`（起始帧）。`line` 写对应的口播，`why` 写为什么放这个，都会进落点表。

| type | 用途 | 必填 | 常用可选 |
|---|---|---|---|
| `cut` | 两镜之间的转场，出场预设贴前一镜末尾，进场预设贴后一镜开头，自动配对 | `at`（切点帧），`want` 或 `preset` | `level`：frame 整帧（默认）/ scene 画面层 / media 演示窗；scene 和 media 层要写 `from`、`to`，media 层还要写 `index`；`out:false` 或 `in:false` 只要一半 |
| `enter` / `exit` | 单独的进场或出场 | `at`，`want` 或 `preset` | `level`、`scene`、`index`、`usage`（默认 transition，也可以写 broll_show 等） |
| `preset` | 点名一个预设，只借它的曲线 | `at`、`preset` | `drop`（丢掉某些轨，例如 `["tx","ty"]`），`amp`（倍率），`speed`，`f1` |
| `text` | 人名条、关键词、电影标题 | `at`、`f1`、`text` | `sub`、`x`、`y`、`size`、`style`（name / key / film）；`in`、`out` 默认 `auto`，从文字进出库里成对挑，也可以写 id；`inAmp` |
| `doodle` | 发光涂鸦，画面里的元素 | `at`、`tag`（或 `pick`）、`x`、`y`（中心点）、`w`（宽） | `ink:true`：浅色画面上用深色线；`color`：mint / mist / #hex；`speed`；`hold`（画满后停多少帧，默认 40） |
| `media` | 现成媒体 | `at`、`f1`、`idx` | 写 `x`、`y`、`w` 是画面元素（只裁元素区域），不写是整帧叠；`tint`：默认 mint，光斑粒子默认原色，写 null 是原色；`loop`；`opacity` |
| `overlay` | 插件自带的叠加素材 | `at`、`f1`、`name`：film_lines、film_dust、bokeh | `scene`：插在这一镜的背景和卡片之间；`opacity`、`offset` |
| `layer` | 图层 | `at`、`f1`、`kind` | 各 kind 的字段见下 |

`layer` 各 kind 的字段：

| kind | 是什么 | 字段 |
|---|---|---|
| `recframe` | 摄像录制框：四角、红点、电量、时间码 | `tc0`（起始时间码，单位帧） |
| `vhs` | 录像带：红蓝错位、扫描线、噪点、跟踪条 | `osd`（角上的字，例如 "▶ 2024"） |
| `grade` | 整帧调色 | `saturate`、`contrast`、`flicker`、`vhs:true`、`inFrames`、`outFrames` |
| `letterbox` | 电影黑条 | `preset` 可不写 |
| `pframe` | 画框，跟着素材盒子一起动 | `scene`、`index`、`style`（card / cell）、`delay` |
| `callout` | 标注指示线 | `anchor`、`elbow`、`end`（三个点）、`text`、`sub`、`side` |
| `lower` | 底框标题 | `x`、`y`、`text`、`sub`、`small` |
| `bubble` | 评论气泡 | `x`、`y`、`text` |
| `ktext` | 逐字文字 | `lines: [{t, at}]`、`x`、`y`、`size`、`color`（light / ink）、`mode`（rise 上浮 / pop 弹出 / decode 数字跳码 / bar 高亮条） |
| `el` | 界面小元素 | `el`：typing / check / cross / spinner / burst / circle / underline / wave，再加 `x`、`y`、`w`、`h`，以及 `label`、`text`、`textAt`、`doneAt` |

完整例子：

- `examples/pr-motion/demo_input.json`：每种写法各一个，用测试彩条，不需要本案素材。

## 流程

1. 先写一亿包装版本体：镜头、素材、效果、字幕。
2. 按口播挑 PR 动效：
   - 换场用 `cut`。
   - 人物出场用 `text`。
   - 讲到具体东西时画 `doodle`：圈出来、划线、指过去、爆闪。
   - 产品界面感用 `media` 或 `layer el`。
   - 讲过去和别人的故事，用 `vhs` 或胶片加黑条。
3. 跑 `python3 scripts/prmotion_build.py --input input.json --resolve`，打印落点表：每项挑中了哪个预设或涂鸦。把它贴进设计卡。
4. 跑 `scripts/check_input.py`。prmotion 写错会报错，两个画面元素同时在屏、压字幕区会提醒。
5. 跑 `scripts/build_project.py`，有 `prmotion` 字段时自动接上：
   - 写 `prmotion.json`、`prm/` 序列帧和 `prmotion_落点表.md`
   - 在 index.html 挂上 `runtime/prmotion.js`
   - 涂鸦和媒体现解后缓存在 input.json 旁边的 `.prm_cache/`，所以示例要复制到本案目录再构建
6. 出静帧自查，再渲染。

## 硬规则（一亿 2026-12-02/03）

- **不抖**：不用抖动和模糊抖动。挑选自动排除 shake（曲线来回 3 次以上，或名字带摇晃、抖动、震动），所有预设一律去掉模糊轨。点名的预设带 shake 会报错，只借曲线时用 `drop` 丢掉 tx/ty/rot。
- **不闪黑、不闪白**：
  - 反相、色相两类不用。
  - 带亮度的转场自动减半（`amp` 0.5）。
  - 整帧和画面层转场只挑“四角始终盖住画面”的预设：不透明度不低于 0.6，不用 3D 翻转、裁切、擦除、倾斜，所以不会露黑。
- **滤镜不能代替画面效果**：录像带、胶片、光斑、画框都算滤镜层。负责人要的画面效果是画面里会动的元素（涂鸦、界面元素）和文字展示（逐字、高亮条、跳码）。滤镜只做点缀。
- **涂鸦画完再走**：AE 原片太快的（少于 40 帧）放慢到 0.6 倍，画到最满那一帧停约 1.3 秒再收，遇到切镜就收。颜色按底色选：深底用亮线（screen 叠），浅底用 `ink:true` 深线（multiply 叠）。
- **一屏一个主角**：涂鸦和画面元素放在空处，不压人脸、不压字幕区（y 在 940–1040 之间会提醒），同一时间只放一个。
- **配色**：雾蓝到薄荷（`#cfe6ff` → `#b8f2dc`），深线 `#0f5a5a`。不加英文小标签、不加角标。不用“砸下”音效。
- **不重复**：同一片里同一个预设、同一个涂鸦不重复，转场尽量不重复同一套。
- 图层层级：PR 动效层在一亿包装版效果（z 18–30）之上、字幕（z 40）之下。字幕永远不参与任何转场和变换。

## 依赖与限制

- 涂鸦、现成媒体和胶片/光斑叠层从 B 包原件现解，素材不随插件分发。你自己有这套素材包时，在插件配置 `pr_asset_root`（或环境变量 `YIYI_PR_ASSET_ROOT`）填它的根目录（里面有“04 包装元素”“07 效果素材”）。没配置时，用到 doodle、media 或 overlay 会报错；关键帧动作、文字和图层不受影响。
- 暂时不能用的：
  - 水墨遮罩 45 个：运行时还没有遮罩功能。
  - 文字类 AE 模板 428 个：预览里的字是写死的，只能照着重做，逐字文字 ktext 就是这么来的。
  - C 包 的 431 个 .eemo：加密，不破解，只看预览当参考。
