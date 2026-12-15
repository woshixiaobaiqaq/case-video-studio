# 效果参数手册（一亿包装版，横版 1920×1080）

由 `scripts/fx_params.py` 从各模块文件头注释和 `examples/fx/` 生成，不要手改。怎么从零写一条片子见 [调用说明](how-to-call.md)。

每个效果都是 `input.json` 里 `elements` 数组的一项。所有效果共有的字段：

| 字段 | 必填 | 说明 |
|---|---|---|
| `type` | 是 | 效果名，下表的类型 |
| `f0` / `f1` | 是 | 出现和消失的整片帧号（30 帧 = 1 秒），`f1` 不含 |
| `x` / `y` / `w` / `h` | 多数必填 | 效果所在的矩形，画布像素，左上角起算。`callout` 用画布坐标写在 items 里，不需要 |
| `appearance` | 否 | 只有少数效果支持 `"pastel-overlay"`（旧的浅色叠加版），新案一般不写 |

帧号约定：**整片**＝效果内部的帧号参数也写整片帧号；**相对**＝写“`f0` 之后第几帧”。

新案不要写颜色字段（`color`、`colors`、`palette` 等）：它们会覆盖默认的雾蓝到薄荷渐变；`en` 英文字段一律不显示。

## 目录

- **数据**：[`bars3d`](#bars3d)、[`dataPoster`](#dataposter)、[`funnel`](#funnel)、[`globe3d`](#globe3d)、[`hoverChart`](#hoverchart)、[`megaNumber`](#meganumber)、[`milestone`](#milestone)、[`pulsewave3d`](#pulsewave3d)、[`ribbon3d`](#ribbon3d)、[`scale3d`](#scale3d)、[`speedCompare`](#speedcompare)、[`surface3d`](#surface3d)、[`terrainBlocks`](#terrainblocks)、[`treemap3d`](#treemap3d)
- **概念**：[`chladni`](#chladni)、[`demandPile`](#demandpile)、[`gears3d`](#gears3d)、[`glowEdge`](#glowedge)、[`marble2d`](#marble2d)、[`tidyUp`](#tidyup)、[`trace3d`](#trace3d)、[`well3d`](#well3d)
- **结构**：[`autoLoop`](#autoloop)、[`device3d`](#device3d)、[`drop3d`](#drop3d)、[`explode3d`](#explode3d)、[`fanOut`](#fanout)、[`iso3d`](#iso3d)、[`modelRace`](#modelrace)、[`orbit3d`](#orbit3d)、[`prismSplit`](#prismsplit)、[`taskTree`](#tasktree)、[`toolLink`](#toollink)
- **标注**：[`callout`](#callout)、[`cursorZoom`](#cursorzoom)、[`readout`](#readout)
- **文字**：[`glyphGather`](#glyphgather)、[`horizonText`](#horizontext)、[`kineticWords`](#kineticwords)、[`lightSweepTitle`](#lightsweeptitle)、[`neonSign`](#neonsign)、[`pinWall`](#pinwall)、[`title3d`](#title3d)、[`verbStack`](#verbstack)、[`wordField`](#wordfield)
- **转场**：[`cloth3d`](#cloth3d)、[`inkbloom`](#inkbloom)、[`pageCurl`](#pagecurl)、[`portal`](#portal)、[`shatter3d`](#shatter3d)、[`tileFlip`](#tileflip)
- **粒子**：[`galaxy3d`](#galaxy3d)、[`morph3d`](#morph3d)、[`ribbons3d`](#ribbons3d)
- **材质**：[`glassCard`](#glasscard)、[`glassIcon`](#glassicon)、[`holoCard`](#holocard)、[`studioHero`](#studiohero)、[`stylize`](#stylize)
- **环境**：[`aurora3d`](#aurora3d)、[`caustics`](#caustics)、[`city3d`](#city3d)、[`meadow`](#meadow)、[`mistValley`](#mistvalley)、[`sea3d`](#sea3d)、[`sunrise`](#sunrise)、[`terrainFly`](#terrainfly)、[`wirecity3d`](#wirecity3d)

## bars3d

讲几组数字比大小、涨跌（每月收入、几家对比）；一格格叠起的柱子，峰值最亮，大数在背板上

- 分组：数据　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`bars`
- 可选外观：`pastel-overlay`

参数：

```text
x,y,w,h；bars [{ label, v }]（v 是数值，只比大小）；peak（峰值柱序号，默认取最大）；valueText（大数，如 "¥3.8万"，自动拆成数字加前后缀）；
      title（数字上方的小字，可省）；grow（开始长的整片帧号，默认 f0+4）；stagger（相邻两根间隔帧数）；height（最高柱的刻层数）；dolly（推近幅度）；
      color（可选，峰值柱偏色，新案不写）。柱子多于 7 根时轴标签只留两端和峰值。fov 不再使用；en 不显示。
      appearance: "pastel-overlay" 走旧实现（浅色叠加版），参数同上。
```

最小调用示例（完整可运行版在 `examples/fx/bars3d.json`）：

```json
{
  "type": "bars3d",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "bars": [{"label": "1月", "v": 0.1}, {"label": "2月", "v": 0.2}, {"label": "3月", "v": 0.35}, {"label": "4月", "v": 0.5}, {"label": "5月", "v": 0.7}, {"label": "6月", "v": 0.9}, {"label": "7月", "v": 1.1}, {"label": "8月", "v": 1.3}, {"label": "9月", "v": 1.9}, {"label": "10月", "v": 2.3}, {"label": "11月", "v": 2.8}, {"label": "12月", "v": 3.8}],
  "title": "第12个月",
  "valueText": "¥3.8万"
}
```

## dataPoster

讲季度成绩单、几项核心数据一起汇总：3–5 块石墨实体板像海报一样拼成一版，每块只有巨字数字 + 一行中文，主角板（focus）最大、在左侧整列、最亮并可带一条小走势线，其余板依次斜飞落位、数字滚到位；bars3d/treemap3d 比大小讲份额，drop3d 是清单叠一摞，这个讲几项成绩一起看

- 分组：数据　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`items`

参数：

```text
x, y, w, h；items [{ label, value, unit?, prefix?, trend?: [数…], img? }]（3–5 项；value 写成字符串可保留小数位，
      ≥1000 的整数自动加千分位；trend 只在主角板上画；img 为 images 键，铺在该板底下压暗当底图）；
      focus（主角是第几项，默认 0）；可选 at（其余板开始落位的相对帧，默认 26）、step（相邻两块间隔，默认 12）、yaw（整版朝向，默认 -0.2）。
帧号：全部相对 f0。建议元素时长 180–240 帧。
搭素材：垫底（素材压暗虚化，元素居中）为主；元素框收在一半时可分屏。
```

最小调用示例（完整可运行版在 `examples/fx/dataPoster.json`）：

```json
{
  "type": "dataPoster",
  "f0": 0,
  "f1": 210,
  "x": 150,
  "y": 50,
  "w": 1620,
  "h": 870,
  "focus": 0,
  "items": [{"label": "季度收入", "value": 380, "prefix": "$", "unit": "万", "trend": [12, 18, 16, 27, 34, 31, 48, 62, 71, 95]}, {"label": "付费用户", "value": "4.2", "unit": "万人"}, {"label": "同比增长", "value": 216, "unit": "%"}, {"label": "续费率", "value": 87, "unit": "%"}]
}
```

## funnel

讲曝光→点击→试用→付费的转化、推荐分佣、每一层掉多少人：3–5 层磨砂玻璃漏斗竖着叠、越往下越窄，颗粒（人）从上往下流，每层下沿甩出一部分变暗散落（流失），走到底的落进底部亮光；每层右侧细线 + 阶段名 + 人数（滚动），被讲的那层（focus）最亮

- 分组：数据　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`layers`

参数：

```text
x, y, w, h；layers [{ label, value, text? }]（从上到下 3–5 层；value 是人数，只用来定宽度和流失比例；
      text 是显示的人数，如 "120万"，不写就按 value 加千分位；数字部分会滚动）；unit（人数后的单位，默认 "人"，写 "" 不显示）；
      focus（被讲的层号，默认最后一层）；at（颗粒开始落的相对帧，默认 10）；speed（颗粒下落速度，默认 1）；seed（默认 11）。
帧号：全部相对 f0。建议元素时长 150–240 帧。
```

最小调用示例（完整可运行版在 `examples/fx/funnel.json`）：

```json
{
  "type": "funnel",
  "f0": 0,
  "f1": 210,
  "x": 200,
  "y": 20,
  "w": 1520,
  "h": 900,
  "layers": [{"label": "刷到广告", "value": 1200000, "text": "120万"}, {"label": "点进官网", "value": 86000, "text": "8.6万"}, {"label": "免费试用", "value": 21000, "text": "2.1万"}, {"label": "付费订阅", "value": 3600}],
  "focus": 3
}
```

## globe3d

讲全球、出海、多城市连接；中心城市最亮，各城市依次连线

- 分组：数据　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`hub`、`cities`

参数：

```text
hub{text,lat,lon,dx,dy}、cities[{lat,lon,f,text?,dx?,dy?,color?}]、dist（相机距离，默认 11.8）、face、spin、
      dot（陆地小钉大小，默认 3.4，沿用旧字段的量纲）、color（可选覆盖：把所有连线往它偏一些；cities[].color 只偏那一条连线）。en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/globe3d.json`）：

```json
{
  "type": "globe3d",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "hub": {"text": "上海", "lat": 31.23, "lon": 121.47, "dx": 420, "dy": -170},
  "cities": [{"lat": 37.57, "lon": 126.98, "f": 22}, {"lat": 35.68, "lon": 139.69, "f": 28}, {"lat": 1.35, "lon": 103.82, "f": 36, "text": "新加坡", "dx": -330, "dy": 110}, {"lat": -6.2, "lon": 106.85, "f": 44}, {"lat": 19.08, "lon": 72.88, "f": 52}, {"lat": 25.2, "lon": 55.27, "f": 60}, {"lat": -33.87, "lon": 151.21, "f": 92, "text": "悉尼", "dx": 240, "dy": 30}]
}
```

## hoverChart

讲 AI 直接生成了能交互的数据图表、或指着某个数据点讲：石墨实体图表板上曲线画出，实体光标横向扫过，悬停处竖细光线 + 数据珠放大，珠旁一行无底板读数跟着换，最后停在 focus 那格读数放大一档、其余暗一档；bars3d / ribbon3d / milestone 讲数据形状，这个讲交互和指点

- 分组：数据　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`values`、`unit`

参数：

```text
x, y, w, h；values（数值数组，6–16 个最合适）；labels（横轴小字，与 values 等长，如 "1月"；省略时自动写 1月…）；focus（最后停住的那一格下标，默认最大值那格）；
  unit（读数单位，如 "万美元"）；title（板上标题，一行中文，可省）；note（停住后读数上方的一行说明，可省）；
  可选：prefix（数值前缀）；settle（光标停到 focus 的相对帧，默认 124）；tilt [yaw, pitch]（默认 [-0.2, 0.1]）；min（纵轴下限，默认 0）。
帧号：全部相对 f0。建议元素时长 180–240 帧。
搭素材：叠加（画布透明，放在素材留白一侧，宽 ≥ 900 看得清）或垫底（素材压暗虚化，元素居中）。
```

最小调用示例（完整可运行版在 `examples/fx/hoverChart.json`）：

```json
{
  "type": "hoverChart",
  "f0": 0,
  "f1": 210,
  "x": 160,
  "y": 30,
  "w": 1600,
  "h": 900,
  "title": "每月订阅收入",
  "values": [0.6, 0.9, 1.3, 1.2, 1.8, 2.4, 2.2, 3.1, 3.6, 3.3, 4.8, 4.5],
  "labels": ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"],
  "focus": 10,
  "unit": "万美元",
  "note": "冲上付费榜那个月"
}
```

## megaNumber

讲融资金额、总收入、用户规模这类一个大数字就是重点时：数字是一排厚重的实体碑立在会反光的暗地面上，镜头从贴着最后几位（字比画幅还高）一路拉远到看清全貌，同时飞快计数，最后几位像机械计数器一样翻到目标值，停住后一道扫光，上方淡入一行中文；和 title3d（台阶标题字）、milestone（曲线+节点）、pinWall（针阵显字）区分，这里是巨物级尺度的冲击

- 分组：数据　搭素材：垫底、叠加　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`value`

参数：

```text
x, y, w, h；value（最终数值，结尾帧精确等于它；小数位数按写法保留）；
      prefix（可选，数字前的小一号实体字，如 "$"）；suffix（可选，数字后的实体字，如 "万"、"亿"）；
      label（可选，一行中文说明，停住后出现在数字上方，如 "上线第一年总收入"）；
      sep（是否加千分位，默认 value ≥ 10000 时加）；count（计数帧数，默认 112）；pull（镜头拉远帧数，默认 132）；
      seed（浮尘种子，默认 9）。
帧号：全部相对 f0。建议元素时长 180–240 帧。
```

最小调用示例（完整可运行版在 `examples/fx/megaNumber.json`）：

```json
{
  "type": "megaNumber",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "value": 1200,
  "prefix": "$",
  "suffix": "万"
}
```

## milestone

讲产品月收入 / ARR 从 0 涨到某个数、突破里程碑：一根发光实体细管从左下长到右上，沿途 2–3 个关键节点依次点亮（细线 + 一行中文），到顶时大数字滚动计数到最终值，末端一次充能光；ribbon3d 讲曲线形状，这个讲关键节点和最终大数

- 分组：数据　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`value`、`unit`、`points`

参数：

```text
x, y, w, h；value（最终数值，结尾帧精确等于它；小数位数按写法保留，≥1000 的整数自动加千分位）；unit（如 "万美元/月"）；
      points [{ t: 0–1（在曲线上的位置）, label }]（2–3 个最合适）；prefix（可选，如 "$"）；
      at（开始长的相对帧，默认 8）；grow（曲线长完要的帧数，默认 104）；count（计数帧数，默认 36）；
      curve（曲线弯度，默认 2.6，越大越像“后期暴涨”）；seed（曲线小起伏的种子，默认 7）。
帧号：全部相对 f0。建议元素时长 ≥ 190 帧。
```

最小调用示例（完整可运行版在 `examples/fx/milestone.json`）：

```json
{
  "type": "milestone",
  "f0": 0,
  "f1": 200,
  "x": 200,
  "y": 40,
  "w": 1520,
  "h": 880,
  "value": 120,
  "unit": "万美元/月",
  "points": [{"t": 0.24, "label": "上线第 3 个月"}, {"t": 0.55, "label": "第一个 10 万美元"}, {"t": 0.82, "label": "登上付费榜第一"}]
}
```

## pulsewave3d

讲 AI 语音、播客、配音、音乐，或流量 / 热度起伏；上百片无数值的情绪波（bars3d / ribbon3d 讲具体数）

- 分组：数据　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`levels`

参数：

```text
count、height、depth、tilt（相机方位角，度）、levels、levelsEvery、envGain、delay、idle、growStagger、pulses [{ f, x, speed?, amp? }]、
      label（可选，一行中文）、ramp（可选覆盖色阶）。停用：opacity、fov、labelColor、en。
```

最小调用示例（完整可运行版在 `examples/fx/pulsewave3d.json`）：

```json
{
  "type": "pulsewave3d",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 96,
  "tilt": 30,
  "envGain": 1.0,
  "delay": 0.6,
  "levels": [0.05, 0.2, 0.55, 0.8, 0.45, 0.3, 0.7, 0.95, 0.6, 0.25, 0.15, 0.5, 0.85, 0.7, 0.35, 0.6, 0.9, 0.75, 0.4, 0.2, 0.35, 0.6, 0.3, 0.1],
  "pulses": [{"f": 66, "x": 0.2}, {"f": 128, "x": 0.75}],
  "label": "AI 配音"
}
```

## ribbon3d

讲 30–120 个点的时间曲线（每天收入、每月粉丝）；bars3d 讲几个数比大小，这个讲曲线形状

- 分组：数据　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`values`
- 可选外观：`pastel-overlay`

参数：

```text
values、labels { 序号: 文字 }、title（数字上方小字）、valueText、peak（序号或 'max'）、height、grow、stagger、gd、ramp（可选覆盖色阶）。
      新外观下 spacing / depth / fov 不再使用（宽度自动占满元素框）；en 不显示。
appearance: "pastel-overlay" 走下面原样保留的旧实现（buildLegacy / updateLegacy）。
```

最小调用示例（完整可运行版在 `examples/fx/ribbon3d.json`）：

```json
{
  "type": "ribbon3d",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "values": [3, 4, 4, 5, 4, 6, 7, 6, 8, 9, 8, 10, 12, 11, 13, 15, 14, 17, 19, 18, 22, 24, 23, 27, 30, 29, 34, 38, 41, 48],
  "labels": {"0": "第1天", "9": "第10天", "19": "第20天", "29": "第30天"},
  "title": "第30天",
  "valueText": "¥4,800"
}
```

## scale3d

讲规模和量级差距（1 个人 → 一家公司 → 一个行业）；章节高潮的“哇”点

- 分组：数据　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`items`

参数：

```text
items [{ text, v, color? }]（v = 相对大小，color 可选，只把该球往它偏一些；en 不显示）、stops [[帧, 序号]…]、gap、
      rulerLabel（默认“放大倍数”）、rulerY、fov。
```

最小调用示例（完整可运行版在 `examples/fx/scale3d.json`）：

```json
{
  "type": "scale3d",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "items": [{"text": "一个人", "v": 1}, {"text": "小团队", "v": 12}, {"text": "一家公司", "v": 300}, {"text": "一个行业", "v": 200000}],
  "stops": [[15, 0], [60, 1], [110, 2], [170, 3]]
}
```

## speedCompare

讲用了 AI 之后快了几倍、旧流程和新流程耗时对比：两条石墨实体轨道同一起点同时出发，旧方式慢慢爬，新方式加速冲满撞上终点门，倍数大字从终点飞出、滚动到最终倍数成为主角；bars3d 比几组数的大小，这个讲同一件事两种做法的速度差

- 分组：数据　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`old`、`new`、`ratio`

参数：

```text
x, y, w, h；old { label, time }（旧方式名称、耗时）；new { label, time }（新方式名称、耗时）；ratio（倍数，结尾帧精确等于它）；
      可选 prefix（默认 "快"，写 "" 不要）、unit（默认 "倍"）、at（出发的相对帧，默认 14）、sprint（新方式冲满要的帧数，默认 24）。
帧号：全部相对 f0。冲满约在 at+sprint，倍数在之后 30 帧内落定；元素时长建议 150–240 帧。
```

最小调用示例（完整可运行版在 `examples/fx/speedCompare.json`）：

```json
{
  "type": "speedCompare",
  "f0": 0,
  "f1": 200,
  "x": 100,
  "y": 60,
  "w": 1720,
  "h": 860,
  "old": {"label": "自己剪", "time": "6 小时"},
  "new": {"label": "交给 AI", "time": "40 分钟"},
  "ratio": 9
}
```

## surface3d

讲二维数据的热点在哪（7天×24小时发帖效果、地区×月份）；以中值为零，一半凸起一半下陷，峰值挂数值卡

- 分组：数据　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`grid`

参数：

```text
grid（行 × 列）、rowLabels、colLabels、sub、cell、cellZ、amp、gamma、center、grow [起, 止]、peak { text, value }、low { text }、
      yaw、orbit、tilt、flat（true = 折面，默认平滑）、lo / hi（可选，把低处 / 高处的颜色往它偏一些）。停用：mid、fov、dist、lookY、lookZ、en。
```

最小调用示例（完整可运行版在 `examples/fx/surface3d.json`）：

```json
{
  "type": "surface3d",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "grid": [[12.0, 13.0, 11.8, 11.1, 12.5, 13.2, 14.5, 23.7, 34.9, 29.2, 25.4, 39.5, 58.1, 53.3, 36.6, 24.8, 16.6, 12.6, 16.1, 37.5, 73.8, 85.3, 69.1, 38.1], [11.7, 10.8, 11.9, 12.6, 11.3, 11.3, 15.8, 25.5, 29.7, 26.7, 28.8, 39.6, 48.3, 52.7, 41.7, 22.9, 14.1, 13.5, 17.6, 32.3, 65.9, 96.1, 70.8, 31.7], [12.7, 13.8, 12.6, 11.8, 13.2, 14.0, 15.5, 25.0, 37.0, 31.2, 27.0, 41.7, 61.7, 57.0, 38.8, 26.2, 17.7, 13.5, 17.0, 39.6, 78.8, 90.9, 72.9, 40.4], [13.6, 12.4, 13.6, 14.5, 13.1, 12.9, 18.1, 29.6, 34.4, 30.6, 33.2, 46.0, 55.7, 60.4, 48.1, 26.6, 16.2, 15.5, 20.4, 37.5, 75.6, 110.5, 82.2, 36.6], [17.0, 18.6, 17.1, 15.9, 17.7, 19.0, 21.1, 33.7, 49.8, 42.5, 36.6, 56.1, 83.4, 77.7, 52.4, 35.2, 24.0, 18.4, 22.9, 53.4, 107.1, 123.5, 98.1, 54.5], [16.0, 14.5, 15.8, 17.0, 15.4, 15.1, 21.1, 34.7, 40.4, 35.5, 38.6, 54.0, 65.1, 70.0, 56.2, 31.2, 18.8, 17.9, 23.9, 44.0, 87.7, 128.5, 96.5, 42.9], [14.0, 15.4, 14.2, 13.1, 14.6, 15.8, 17.5, 27.7, 41.0, 35.3, 30.4, 46.0, 68.8, 64.6, 43.3, 28.9, 19.9, 15.3, 18.8, 43.9, 88.9, 102.4, 80.5, 45.0]],
  "rowLabels": ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  "colLabels": {"0": "0点", "6": "6点", "12": "12点", "18": "18点", "23": "23点"},
  "sub": 4,
  "amp": 3.0,
  "grow": [8, 60],
  "peak": {"text": "周五 21点", "value": "+186%"},
  "low": {"text": "凌晨低谷"}
}
```

## terrainBlocks

讲地区差异、分布、哪里高哪里低；一块方柱沙盘从中心依次弹起，高点和低点各插一个标签。只用程序生成的中性地形，不做真实国家/地区地图

- 分组：数据　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
cols(≤70)、rows(≤90)、hScale、gap、seed、freq、rise {start, dur, each, from:'edge'}、yaw、spin、tilt、zoom(1.0)、
      ramp [低 … 高]（颜色，可选覆盖）、sea（海面色，可选覆盖）、pins [{ at:'peak'|'low'|[u,v], text, f, dx, dy, small }]。停用：pins[].en、pins[].color。
```

最小调用示例（完整可运行版在 `examples/fx/terrainBlocks.json`）：

```json
{
  "type": "terrainBlocks",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "cols": 64,
  "rows": 40,
  "hScale": 10,
  "gap": 0.1,
  "seed": 9,
  "rise": {"start": 8, "dur": 40, "each": 14},
  "yaw": -0.55,
  "spin": 0.0015,
  "pins": [{"at": "peak", "text": "高地", "f": 75, "dx": 170, "dy": -150}, {"at": "low", "text": "洼地", "f": 90, "dx": 280, "dy": 185, "small": true}],
  "tilt": 1.0,
  "zoom": 0.94
}
```

## treemap3d

讲构成和份额（预算怎么花、收入从哪来、一块蛋糕怎么分），可在两组数据之间变形；bars3d 比大小，这个讲构成

- 分组：数据　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`items`

参数：

```text
items [{ label, v, h?, color? }]（color 可选，只把该块往它偏一些；en 不显示）、size、depth（进深，默认横版取 size 的 0.62）、
      height、gap、split、rise、hot（被讲的块，默认最大）、hotTo（变形后被讲的块，可选）、morphTo、fMorph、chips（挂名称的块数，默认全部、最多 6）、
      yaw、side（名称列在 'right' | 'left'）。停用：zoom、fov、chipLift。
```

最小调用示例（完整可运行版在 `examples/fx/treemap3d.json`）：

```json
{
  "type": "treemap3d",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "items": [{"label": "投流", "v": 46}, {"label": "内容", "v": 21}, {"label": "人力", "v": 18}, {"label": "工具", "v": 9}, {"label": "其他", "v": 6}],
  "split": 12,
  "morphTo": [{"v": 30}, {"v": 40}, {"v": 16}, {"v": 9}, {"v": 5}],
  "fMorph": 140,
  "hotTo": 1
}
```

## chladni

讲混乱到秩序、找到底层规律、同一套方法换个参数结果完全不同；每次换模式像一次鼓点

- 分组：概念　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`modes`

参数：

```text
count、seed、substeps、modes[{f,m,n,text}]、attract、kick、jitter、plateSize、fov、dotSize、view、tilt（默认 48）、yaw、orbit、
  dist（默认 13.5，窄画面自动退远；旧默认 20 时物体太小）、lookY。dot / plate / edge / flash 颜色只作可选覆盖；modes[].en、modes[].color 不再使用。
  新增可选：shiftX（板子往左偏多少世界单位，横版默认 0.55，竖版 0；0 = 居中）；竖版名称放板子上方、label:false（不显示名称）。
```

最小调用示例（完整可运行版在 `examples/fx/chladni.json`）：

```json
{
  "type": "chladni",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 20000,
  "seed": 2,
  "substeps": 3,
  "modes": [{"f": 8, "m": 1, "n": 2, "text": "频率一"}, {"f": 75, "m": 3, "n": 4, "text": "频率二"}, {"f": 135, "m": 5, "n": 8, "text": "频率三"}],
  "kick": 0.03,
  "view": "3q"
}
```

## demandPile

讲很多用户都在求同一个功能、需求爆棚、市场空白：石墨实体请求帖（头像 + 一句中文求助 + 附议数）从四面飞来越堆越高、越来越快，最新的最亮、下面的暗一档，左上角总数滚动；一道薄荷光幕扫过把帖子全部清空，光里展开一张答案卡（宋体渐变一句答案 + 一行小字，可嵌产品截图）成为唯一主角。drop3d 是整齐叠成一摞讲清单，这个讲“需求多到溢出 → 一个回应”

- 分组：概念　搭素材：垫底、吃素材　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`asks`、`answer`

参数：

```text
x,y,w,h；asks（求助短句数组，每句 ≤ 11 字最好，循环填满全部卡）；answer（答案卡大字，一句）；
  可选：sub（答案卡下方一行小字，写字幕里没有的新信息）、count（左上角滚动的总数）、unit（数字下面一行单位/说明）、
        n（卡片数量，默认 26，8–32）、clear（光幕开始扫的整片帧号，默认 f0+128）、seed（默认 11）、
        img（答案卡左侧嵌一张产品截图；input.json images 的键）。
时长建议 180–240 帧（堆 ~110 帧，清场 + 答案 ≥ 60 帧）。
搭素材：垫底（素材压暗虚化，元素居中）为主；也可整屏单独出现在章节转折处。
```

最小调用示例（完整可运行版在 `examples/fx/demandPile.json`）：

```json
{
  "type": "demandPile",
  "f0": 0,
  "f1": 210,
  "x": 200,
  "y": 30,
  "w": 1520,
  "h": 900,
  "asks": ["有没有能批量去水印的？", "求一个批量去水印工具", "一张张去太慢了，求救", "同求，一次处理几百张", "有人做吗？愿意付费", "蹲一个批量去水印", "手机上能批量去吗？", "店铺图太多，求工具", "同样的需求，加一"],
  "count": 2316,
  "unit": "条同类求助",
  "answer": "批量去水印",
  "sub": "上线首月 · 4,100 人付费",
  "n": 26,
  "clear": 128
}
```

## gears3d

讲飞轮效应、环环相扣、一个动作带动整个系统（3–4 个环节的因果链）

- 分组：概念　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`gears`

参数：

```text
gears [{ z, label, color?, dy? }]、layout（zigzag / chain）、angles?、module、depth、spin、wmax、tau、
      focus?（被讲的齿轮：序号，或 [[帧, 序号]…]，-1 = 都不强调；默认 0 = 主动轮）、elev?（俯角，度）、yaw?、zoom?。
      旧的 pitch / fov / colL / colR 不再使用（保留不报错）；en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/gears3d.json`）：

```json
{
  "type": "gears3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "gears": [{"z": 30, "label": "用户"}, {"z": 18, "label": "内容"}, {"z": 24, "label": "收入"}, {"z": 14, "label": "投入"}],
  "layout": "zigzag",
  "spin": 30,
  "wmax": 1.4,
  "tau": 1.2
}
```

## glowEdge

讲底层模型、核心能力、引擎、护城河这类抽象核心；一颗细亮棱边的切面晶体居中，左右标签讲它由什么组成，讲到关键处充能一次

- 分组：概念　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
radius、detail（1–3）、wobble、spin、yaw、seed、size（晶体直径占元素高度的比例，默认 0.58）、charge [[帧, 时长]…]、
      labels [{text, at:[x,y,z], dy, lx?, side?, f?, small?}]、labelsAt、
      glow { color?, size, power, str }（color 是棱线颜色的可选覆盖；size = 棱线粗细，重心坐标；str = 亮度）、
      body [低处色, 高处色]（可选覆盖，不给就用规范色阶）、halo（身后柔光颜色，可选覆盖）、base:false（去掉圆台）。
      不再使用：dust（尘点）、轨道环；labels[].color / en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/glowEdge.json`）：

```json
{
  "type": "glowEdge",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "detail": 1,
  "radius": 2.2,
  "wobble": 0.2,
  "spin": 0.006,
  "seed": 5,
  "glow": {"size": 0.018, "power": 2.2, "str": 1.6},
  "charge": [[72, 16]],
  "labels": [{"text": "推理", "at": [-1, 0.75, 0.4], "dy": -150}, {"text": "记忆", "at": [1, 0.6, 0.4], "dy": -110}, {"text": "工具调用", "at": [-1, -0.6, 0.4], "dy": 130}, {"text": "多模态", "at": [1, -0.7, 0.4], "dy": 160}]
}
```

## marble2d

讲新玩家进场挤压老玩家、市场被一层层改写、影响一圈圈外扩；finale 那滴是被讲的新力量

- 分组：概念　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
seed、n、dur、from、to、spin、radius、cy、verts、drops[{f,x,y,r,color,text,dx}]、finale{f,r,x,y,text,color}。
  colors / dish / drops[].color / finale.color 只作可选覆盖（给了就按纯色画）；paper:true 仍是浅纸底深墨。en 不显示。
  新增可选：squash（盘面压扁比例，默认 0.62；1 = 正俯视）、thick（盘壁厚度像素，默认 26）、cx、labelSide（'right' | 'top'）。
```

最小调用示例（完整可运行版在 `examples/fx/marble2d.json`）：

```json
{
  "type": "marble2d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "seed": 9,
  "n": 20,
  "dur": 14,
  "from": 6,
  "to": 140,
  "finale": {"f": 158, "r": 0.3, "x": 0.05, "y": 0.04, "text": "新玩家进场"}
}
```

## tidyUp

讲手工重复的杂事一团乱、接上 AI / 自动化以后井井有条：一堆写着杂事名的石墨卡片乱压在地上，一道细光沿轨道扫过，卡片被逐张拎起转正落到轨道上排成等距队列，颜色由灰暗变成雾蓝→薄荷渐变；被讲的那张（focus）抬起最亮，一根细线引出一行中文（note）

- 分组：概念　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`items`

参数：

```text
x,y,w,h；items（每张卡上的杂事名，2–5 个字，6–12 张最好）；
  可选：note（被讲那张引出的一行中文，写字幕里没有的新信息，如数量）、focus（被讲的是 items 里第几个，默认正中那张）、
        sortAt（整理开始的整片帧号，默认 f0+66）、copies（每件事几张，默认 2，代表重复劳动；排好后前后叠在同一格）、seed（乱堆的随机种子）、yaw（排好后镜头偏角，默认 -0.12）。
搭素材：垫底（素材压暗虚化，元素居中）为主；也可整屏单独出现讲抽象概念。
```

最小调用示例（完整可运行版在 `examples/fx/tidyUp.json`）：

```json
{
  "type": "tidyUp",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 20,
  "w": 1920,
  "h": 920,
  "items": ["回邮件", "对账", "改价格", "发货单", "退款", "客服回复", "上架商品", "催付款", "写周报", "开发票"],
  "focus": 5,
  "note": "每天自动回复 400 多条",
  "sortAt": 66
}
```

## trace3d

讲蝴蝶效应、小差别导致大结果：两条起点只差一点的轨迹先重合后分开，分叉点挂标签；偏情绪段，频率不高

- 分组：概念　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`lines`

参数：

```text
system、points、dt、scale、warmup、lines[{x0,color,text}]、draw、tail、tube（默认 0.017）、old、split、splitDist、splitText、
  splitDx、splitDy、fov、yaw、spin、tilt、dist、lookY、legendY（横版默认元素高的一半，竖版 70）。lines[].en / splitEn 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/trace3d.json`）：

```json
{
  "type": "trace3d",
  "f0": 0,
  "f1": 240,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "system": "lorenz",
  "lines": [{"x0": [0.1, 0, 0], "text": "方案A"}, {"x0": [0.1001, 0, 0], "text": "只差0.1%"}],
  "draw": [12, 215],
  "tail": 300,
  "splitText": "从这里分开"
}
```

## well3d

讲头部效应、马太效应、平台虹吸流量、巨头吸走一切；几个巨头各压一个坑

- 分组：概念　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`masses`

参数：

```text
size、seg、masses [{ x, z, m, f?, text?, color?, dx?, dy? }]（color 可选，只把该球往它偏一些；en 不显示）、
      balls { n, seed, to, f, every, dur }、yaw、spin、soft（井的软化半径，默认 1.5）；dist / camY 只用来定俯角。停用：fov、gridColor、balls.color。
```

最小调用示例（完整可运行版在 `examples/fx/well3d.json`）：

```json
{
  "type": "well3d",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "masses": [{"x": 0, "z": 0, "m": 5, "f": 10, "text": "头部平台", "dx": -140, "dy": -230}, {"x": 4.5, "z": -6.5, "m": 1.6, "f": 34, "text": "腰部", "dx": 120, "dy": -170}],
  "balls": {"n": 26, "seed": 7, "to": 0, "f": 50, "dur": 90}
}
```

## autoLoop

讲一个自动化流程循环运转（触发→执行→回流）：石墨跑道环上跨着3–5个实体环节站，发光点沿环跑动、经过的环节站依次亮起，跑满一圈整环充能，环中央可浮出一个结果数字（center），之后光点加速跑下一圈；focus 点名某个环节

- 分组：结构　搭素材：垫底、叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`steps`

参数：

```text
x, y, w, h；steps（环节中文名数组，3–5 个，元素可写字符串或 { text, sym }，sym 可选 disc / tri / grid / bars / diamond / plus）；
      center（可选，环中央的结果：{ num, unit }，num 是数字字符串时从 0 数到它，结尾精确等于原文；只放字幕里没有的新信息）；
      focus（可选，[{ f, idx }] 或 [[f, idx]]，f 为整片帧号，idx = -1 取消）；
      start（光点出发的整片帧号，默认 f0+16）；lap（第一圈用多少帧，默认 114）；lap2（第二圈起每圈帧数，默认 66）；
      tilt（俯角，度，默认 40）。不写颜色字段。
```

最小调用示例（完整可运行版在 `examples/fx/autoLoop.json`）：

```json
{
  "type": "autoLoop",
  "f0": 0,
  "f1": 210,
  "x": 120,
  "y": 30,
  "w": 1680,
  "h": 900,
  "steps": ["收到订单", "核对库存", "自动发货", "回访评价"],
  "center": {"num": "1,200", "unit": "单 / 天"}
}
```

## device3d

讲 AI 产品时把真实 App 截图放进 3D 手机：转正、往下滑、细线框点出某个按钮；给 imgB 就是两台并排做前后对比

- 分组：结构　搭素材：吃素材　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`img`

参数：

```text
img（必填，images 键）、imgB（可选，第二台对比）、pose [[帧, yaw, pitch]...]、scroll [[帧, 0..1]...]、
      focus [{ f, f1?, rect: [x0,y0,x1,y1] 截图像素, text, phone?, side?, dy? }]、labels ['之前','之后']、spin（慢转幅度）。
      新增可选：body（机身颜色覆盖，默认规范色阶）、fill（机身高度占元素框高度的比例，默认 0.88）。
      停用：focus[].en（英文不显示）、focus[].color（标注统一为规范文字色）。
```

最小调用示例（完整可运行版在 `examples/fx/device3d.json`）：

```json
{
  "type": "device3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "img": "shot",
  "pose": [[0, -0.95, 0.24], [32, -0.2, 0.05]],
  "scroll": [[48, 0], [112, 1]],
  "focus": [{"f": 122, "rect": [70, 1530, 680, 1770], "text": "一键生成"}]
}
```

用到的图片键要先登记在 `images`：`shot`（示例里是测试彩条，换成本案截图或素材帧）。

## drop3d

列举 3–7 项（清单、工具栈、成本叠加、活越堆越多）：中文卡片一张张落下叠成一摞，最后一张高亮；配音效时不用“砸下”

- 分组：结构　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`items`

参数：

```text
items [{ text, color?, hot? }]（自下而上；en 不显示）、hot（被讲的序号，默认最后一张）、start、stagger、card [宽, 厚, 深]、seed、yaw、
      unit（每单位像素；不写时自动取“整摞宽约占元素框 70%、且高度放得下”的值）、floorY（地面在元素内的像素高度）。
```

最小调用示例（完整可运行版在 `examples/fx/drop3d.json`）：

```json
{
  "type": "drop3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "items": [{"text": "找选题"}, {"text": "写脚本"}, {"text": "拍素材"}, {"text": "剪视频"}, {"text": "做封面"}, {"text": "看数据复盘", "hot": true}],
  "start": 8,
  "stagger": 13,
  "seed": 7,
  "yaw": -0.35
}
```

## explode3d

讲一个东西由几层、几步组成（产品结构、工作流），讲到哪层哪层抬起变亮

- 分组：结构　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`layers`

参数：

```text
x,y,w,h；layers [{ text }]（层号从下往上）；explode [开始帧, 结束帧]（整片帧号，默认 [f0+10, f0+34]，从叠合到拆开）；
      focus [[帧, 层号], …]（从该帧起被讲的层，-1 = 都不强调）；side（'right' 默认 | 'left'，标注放哪一侧）；gap（拆开后层间距，默认 1.0）；
      spin（自转速度，默认 0.001，写 0 静止）；yaw（初始朝向）；zoom（可选，手动取景）；color（可选偏色，新案不写）。shift 不再使用；en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/explode3d.json`）：

```json
{
  "type": "explode3d",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "layers": [{"text": "选题"}, {"text": "脚本"}, {"text": "剪辑"}, {"text": "发布"}],
  "explode": [14, 40],
  "focus": [[78, 2], [130, 3]]
}
```

## fanOut

讲AI同时开好几个子任务并行调研、批量处理，最后汇成一个结论：磨砂玻璃输入条连字带句裂成3–6段，每段飞成一块面板的抬头（原句那一截换成子任务名），石墨面板里走势图（或img截图）和进度条同时推进、完成后亮出读数，最后按名次飞进一张玻璃结论卡汇成排序表，被讲的那一行最亮

- 分组：结构　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`input`、`tasks`、`result`

参数：

```text
x, y, w, h（元素框）；input（中文任务原句，必填）；tasks（子任务数组，3–6 个：字符串或 { title, value?, score?, img? }；
      value 为读数文字如 "41%"，score 为排序用数值，默认取 value 里的数字）；result（结论卡标题，必填）；metric（指标名，如“预估毛利”，可选）；
      focus（结论卡里最亮的那一行 = tasks 下标，默认 score 最大的）；
      时间参数（相对 f0 的帧数，可选）：splitAt（裂开，默认 30）、mergeAt（开始汇总，默认最后一块完成后 10 帧）。
吃素材：tasks[i].img 写 input.json 里 images 的键，同时在元素上写 "images": [这些键]。
全部状态只由帧号决定：不用时钟、不用 Math.random（走势图用种子随机）；贴图只在“进度档位”变化时重画（结果只取决于帧号），可正反 seek。
```

最小调用示例（完整可运行版在 `examples/fx/fanOut.json`）：

```json
{
  "type": "fanOut",
  "f0": 0,
  "f1": 228,
  "x": 110,
  "y": 20,
  "w": 1700,
  "h": 920,
  "input": "帮我调研五个国家，哪里最适合卖宠物智能喂食器",
  "tasks": [{"title": "美国", "value": "31%"}, {"title": "日本", "value": "41%"}, {"title": "德国", "value": "36%"}, {"title": "英国", "value": "28%"}, {"title": "澳洲", "value": "33%"}],
  "metric": "预估毛利",
  "result": "先做日本市场"
}
```

## iso3d

讲一间小店 / 一个人的工作室 / 一个系统内部怎么运转：等距微缩场景先掀屋顶、再水平剖开墙体，里面的工位设备逐个弹出并打标签

- 分组：结构　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`rooms`

参数：

```text
grid [宽, 深]、rooms [{ x, y, w, d, h, label, lx?, ly? }]（lx/ly：房间名位置，格子坐标，缺省房间中心）、
      props [{ x, y, w, d, h, kind, f, text, side?, rot? }]、roof { f, lift }、cut { from, to, f: [起, 止] }（可选）、yaw、elev、zoom、lookY、seed。
      kind：desk / shelf / rack / counter / pawn / plant / box。
      颜色字段都是可选覆盖：rooms[].floor、props[].color（不给就按位置取规范色阶）。en、props[].chipColor 不再使用。
```

最小调用示例（完整可运行版在 `examples/fx/iso3d.json`）：

```json
{
  "type": "iso3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "grid": [8, 6],
  "rooms": [{"x": 0, "y": 0, "w": 5, "d": 4, "h": 2.4, "label": "工作区", "lx": 4.2, "ly": 1.9}, {"x": 0, "y": 4, "w": 5, "d": 2, "h": 2.4, "label": "素材库", "lx": 2.5, "ly": 1.6}, {"x": 5, "y": 0, "w": 3, "d": 6, "h": 2.4, "label": "机房", "lx": 1.5, "ly": 3.0}],
  "props": [{"kind": "desk", "x": 1.0, "y": 1.0, "w": 1.8, "d": 0.9, "h": 0.75, "f": 62, "text": "剪辑台"}, {"kind": "pawn", "x": 1.65, "y": 2.15, "w": 0.5, "d": 0.5, "h": 1.0, "f": 66}, {"kind": "plant", "x": 3.9, "y": 0.4, "w": 0.6, "d": 0.6, "f": 70}, {"kind": "box", "x": 3.2, "y": 2.5, "w": 1.2, "d": 0.8, "h": 0.45, "f": 72}, {"kind": "shelf", "x": 0.4, "y": 4.35, "w": 2.0, "d": 0.6, "h": 1.5, "f": 76}, {"kind": "shelf", "x": 2.6, "y": 4.35, "w": 2.0, "d": 0.6, "h": 1.5, "f": 79}, {"kind": "rack", "x": 5.4, "y": 0.5, "w": 0.8, "d": 0.7, "h": 1.9, "f": 84, "text": "AI 代理"}, {"kind": "rack", "x": 6.6, "y": 0.5, "w": 0.8, "d": 0.7, "h": 1.9, "f": 87}, {"kind": "rack", "x": 5.4, "y": 1.6, "w": 0.8, "d": 0.7, "h": 1.9, "f": 90}, {"kind": "counter", "x": 5.5, "y": 4.3, "w": 2.0, "d": 0.8, "h": 0.85, "f": 93}],
  "roof": {"f": 18, "lift": 5},
  "cut": {"to": 0.9, "f": [36, 62]}
}
```

## modelRace

讲同一个问题交给几个AI模型、比谁答得好：左边石墨问题板写这个问题，出口长出发光细管分叉落到右边2–4张磨砂玻璃答案卡，各卡并行思考、先后出答案和得分，最后最优那张迎向镜头最亮，其余暗一档；models 每项 {name, answer:[结论,补充], score, img?}，best 默认得分最高

- 分组：结构　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`question`、`models`

参数：

```text
x, y, w, h；question（问题，一句中文，过长自动折成两行）；
  models（2–4 个，每个 { name, answer, score, img? }：name 模型泛称如“模型甲”，不写品牌；answer 字符串或 [结论, 补充]；score 0–100；
         img 可选，images 里的键，卡左侧放一张方形缩略图吃素材）；
  可选：best（最优的下标，默认得分最高的）、pick（选中的整片帧号，默认 f0+140）、
        think（每个模型想多久，相对帧数组，默认按下标取 [62, 48, 80, 56]）。不写颜色字段。
搭素材：垫底（素材压暗虚化，元素居中）为主；整屏单独出现也成立。
```

最小调用示例（完整可运行版在 `examples/fx/modelRace.json`）：

```json
{
  "type": "modelRace",
  "f0": 0,
  "f1": 210,
  "x": 160,
  "y": 30,
  "w": 1600,
  "h": 900,
  "question": "下个季度在美国站卖什么最赚钱？",
  "models": [{"name": "模型甲", "answer": ["露营折叠灯", "只给了品类，没有数据"], "score": 64}, {"name": "模型乙", "answer": ["宠物自动喂食器", "月销预估 1.2 万单 · 附 3 家货源"], "score": 91}, {"name": "模型丙", "answer": ["车载手机支架", "竞争太挤，利润不到一成"], "score": 72}],
  "pick": 140
}
```

## orbit3d

讲围绕一个核心的结构：一个IP外围的几种变现、平台生态、产品矩阵；focus 关键帧逐圈点名

- 分组：结构　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`rings`

参数：

```text
core { text, color?, dx?, dy? }、coreSize、rings [{ a, e, w?, M0?, text, color?, f, kind? }]、focus [[帧, 圈序号]]、omega、seed、
      tilt（俯角，度）、yaw、orbit、dist、lookY、satScale?。kind 可选 books / board / boxes / people / blocks，不写时按 text 里的字猜。
      旧的 fov、rings[].size 不再使用（保留不报错）；en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/orbit3d.json`）：

```json
{
  "type": "orbit3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "tilt": 38,
  "seed": 4,
  "omega": 0.035,
  "core": {"text": "个人IP"},
  "rings": [{"a": 1.5, "e": 0.05, "text": "知识付费", "f": 14}, {"a": 2.3, "e": 0.08, "text": "广告", "f": 22}, {"a": 3.1, "e": 0.06, "text": "带货", "f": 30}, {"a": 3.9, "e": 0.1, "text": "社群", "f": 38}],
  "focus": [[100, 0], [140, 2]]
}
```

## prismSplit

讲一个输入、多个输出：一条内容分发到几个渠道、一个能力拆成几种变现方式；白光射进棱镜，散成几束彩光，每束末端一个标签

- 分组：结构　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`outs`

参数：

```text
input { text }、outs [{ text }]、prism { x, y, size, rot }、beamIn [fa, fb]、hit、stagger、grow、xEnd、yRange [上, 下]、inAngle、
      colors [每束光的颜色]（可选覆盖，不给就用规范色阶）、inColor（入射光颜色，可选覆盖）、elev（俯角，弧度，默认 0.72）。en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/prismSplit.json`）：

```json
{
  "type": "prismSplit",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "input": {"text": "一条内容"},
  "outs": [{"text": "图文"}, {"text": "短视频"}, {"text": "直播"}, {"text": "社群"}],
  "prism": {"x": 440, "y": 430, "size": 300, "rot": -8},
  "beamIn": [8, 22],
  "stagger": 5
}
```

## taskTree

讲一个大任务被AI拆成多个子任务并行完成：根节点沿正交折线递归分叉成2–3层树，末端子任务各自进度条并行推进、先后打勾，结果沿线逐层逆流汇回根，根充能后其余暗一档；可选 result 数字（只写字幕里没有的，如用时）、focus 点名某个节点及其到根的路径

- 分组：结构　搭素材：垫底、叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`root`、`kids`

参数：

```text
x, y, w, h；root（根任务中文名）；kids（子任务数组，元素写字符串或 { text, kids }，可再嵌一层；建议第一层 2–3 个、每个 1–3 个末端，最多 3 层）；
      result（可选，汇回根后浮现的数字：字符串或 { num, unit }，只写字幕里没有的新信息，例如用时）；
      focus（可选，[{ f, node }] 或 [[f, node]]：f 为整片帧号，node 为节点中文名，空串取消；被点名的节点和它到根的那条路径最亮，其余暗一档）；
      tilt（俯角，度，默认 40）；yaw（水平朝向，弧度，默认 -0.16）。不写颜色字段。
```

最小调用示例（完整可运行版在 `examples/fx/taskTree.json`）：

```json
{
  "type": "taskTree",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 20,
  "w": 1920,
  "h": 920,
  "root": "上线简历站",
  "kids": [{"text": "写代码", "kids": ["登录接口", "支付接入"]}, {"text": "做页面", "kids": ["首页", "定价页"]}, {"text": "拉流量", "kids": ["写文章", "投广告"]}],
  "result": {"num": "3", "unit": "小时"}
}
```

## toolLink

讲一个AI产品把N个工具串起来、接入N个工具：核心实体块居中，4–6个工具图块依次落位，各自长出发光连线、光脉冲流向核心，全部接通后核心充能一次；focus 点名某个工具

- 分组：结构　搭素材：垫底、叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`core`、`tools`

参数：

```text
x, y, w, h；core（核心中文名，字符串或 { text }）；tools（中文名数组，元素可写字符串或 { text, sym }，sym 可选 disc / tri / grid / bars / diamond / plus）；
      focus（可选，[{ f, idx }] 或 [[f, idx]]，f 为整片帧号，idx = -1 取消聚焦）；
      land（第一块工具开始落下的整片帧号，默认 f0+12）；stagger（相邻工具间隔帧，默认 9）；charge（充能整片帧号，默认最后一根线接通后 8 帧）；
      tilt（俯角，度，默认 32）；yaw（水平朝向，弧度，默认 0）；spread（工具离核心的距离倍数，默认 1）。不写颜色字段。
```

最小调用示例（完整可运行版在 `examples/fx/toolLink.json`）：

```json
{
  "type": "toolLink",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "core": "AI客服",
  "tools": ["邮箱", "表格", "支付", "网店", "日历"],
  "focus": [{"f": 135, "idx": 2}]
}
```

## callout

指着素材里的某个地方讲（截图上的按钮、数据、一行字）；框外压暗，一根细线一行字，最多 3 条

- 分组：标注　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`items`

参数：

```text
items [{ x, y（落点，画布坐标）, lx, ly（文字位置）, text, f（出现帧，整片）, elbow?:'v'（先竖后横）, dir?:'r'|'l'（文字在线的哪侧）, small? }]，一次最多 3 条；
      spot?: { rect:[x,y,w,h]（画布坐标，保持清晰的区域）, f（开始压暗的帧）}。color / lineColor 不再起作用（统一亮薄荷细线）；en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/callout.json`）：

```json
{
  "type": "callout",
  "f0": 0,
  "f1": 180,
  "spot": {"rect": [1320, 153, 349, 765], "f": 110},
  "items": [{"x": 825, "y": 537, "lx": 867, "ly": 880, "elbow": "v", "dir": "r", "text": "实时预览", "f": 12}, {"x": 1613, "y": 145, "lx": 1413, "ly": 54, "elbow": "v", "dir": "l", "text": "一键导出", "f": 64, "small": true}, {"x": 1496, "y": 417, "lx": 1440, "ly": 880, "elbow": "v", "dir": "l", "text": "素材库", "f": 118}]
}
```

## cursorZoom

讲 AI 产品的某个功能“点这里”：产品截图放进石墨窗口板完整展示，实体光标沿弧线移过去点一下，镜头推近这一块，其余压暗虚化，旁边一根细线一行中文

- 分组：标注　搭素材：吃素材、叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`img`、`target`、`label`

参数：

```text
x, y, w, h；img（images 键，产品截图）；target {x,y,w,h}（目标区域，截图归一化坐标，左上为原点）；label（一行中文）；
      可选：clickF（点击帧，相对 f0，默认 78）；from [u,v]（光标起点，截图归一化坐标，默认在目标对侧下方）；
      side（'right' | 'left'，标注放目标哪一侧，默认按目标位置自动）；zoom（推近后目标宽度占元素框宽度的比例，默认 0.40）；
      tilt [yaw, pitch]（窗口倾斜，默认 [-0.2, 0.1]）。
```

最小调用示例（完整可运行版在 `examples/fx/cursorZoom.json`）：

```json
{
  "type": "cursorZoom",
  "f0": 0,
  "f1": 180,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 930,
  "img": "shot",
  "target": {"x": 0.62, "y": 0.615, "w": 0.26, "h": 0.26},
  "label": "一键生成商品图",
  "clickF": 78
}
```

用到的图片键要先登记在 `images`：`shot`（示例里是测试彩条，换成本案截图或素材帧）。

## readout

素材清晰是主角时，在画面留白处放一个数字或名称；没有底板和框，可用一根细线指到画面里的东西

- 分组：标注　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`value`

参数：

```text
x,y,w,h（文字所在的区域）；value（大数字，如 "25"；纯数字会从 0 数上来）；unit（数字后面或下面的一行中文，如 "个预装软件"）；
      title（可选，数字上方的小字）；align（left|right|center，默认 left）；layout（row：单位跟在数字右边；stack：单位在数字下面，默认 stack）；
      anchor [x,y]（可选，整片画布坐标，细线指向的点）；at（开始出现的整片帧号，默认 f0+4）；size（数字字号，默认按 h 取）；
      dark（true 时用深色渐变字，给很亮的素材用）；shade（文字背后的柔和压暗 0–1，默认 0.5；没有硬边，不是底板）。
```

最小调用示例（完整可运行版在 `examples/fx/readout.json`）：

```json
{
  "type": "readout",
  "f0": 0,
  "f1": 120,
  "x": 1240,
  "y": 150,
  "w": 560,
  "h": 330,
  "value": "25",
  "unit": "个示例",
  "anchor": [900, 720],
  "at": 8
}
```

## glyphGather

从一堆零散信息里提炼出结论（上百个工具里挑出三个）；开场标题从关键词字海里聚出来

- 分组：文字　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`text`
- 可选外观：`pastel-overlay`

参数：

```text
pool、text、count、seed、gather、stagger、size、spin、dist、outer、inner、zTitle、titleY、slot、font、label{text}。
  colors 只作可选覆盖（给了就按旧方式逐块取色）；label.en、label.color 不再使用。
```

最小调用示例（完整可运行版在 `examples/fx/glyphGather.json`）：

```json
{
  "type": "glyphGather",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "pool": "工具流量变现私域选题脚本剪辑封面标题投放转化复购社群直播带货口播文案数据增长",
  "text": "三个工具",
  "count": 300,
  "seed": 7,
  "gather": [36, 76],
  "stagger": 4,
  "label": {"text": "能直接变现"}
}
```

## horizonText

讲开场金句、章节转折、一句话重大发布时：低机位看一颗巨大星球的弧形地平线，背后透出雾蓝→薄荷的柔光；地面细尘升起聚成一行宋体渐变中文，落定时地平线光亮一下，换句时字化开、微粒被上升气流带走，下一句从地面再升起（最多 3 句，句间有呼吸）；focus 那句字大一档、光最亮。morph3d 是沙粒聚数字/形状，title3d 是金句站底座，这个是地平线前逐句换字

- 分组：文字　搭素材：分屏/整屏、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`lines`

参数：

```text
x, y, w, h；lines（1–3 句中文，每句建议 4–10 个字，一行放下）；
  focus（可选，第几句是重点，0 起，默认最后一句：字大一档、落定时地平线光最亮）；
  gap（可选，每句占的帧数，默认按时长自动 = (时长 − 24) / 句数）；rise（可选，升起聚字用的帧数，默认 26）；
  size（可选，字号 px，默认按框宽和最长一句自动，最大 120）；textY（可选，字的中线在框内的高度比例，默认 0.40）；
  horizon（可选，地平线顶点在框内的高度比例，默认 0.70）；sky（可选，天空底色不透明度 0–1，默认 0.78；叠在压暗素材上可调低）；seed。
帧号：全部相对 f0；建议时长 150–240 帧（3 句约 240 帧，2 句约 170 帧）。全部状态只由帧号决定，可正反 seek。
```

最小调用示例（完整可运行版在 `examples/fx/horizonText.json`）：

```json
{
  "type": "horizonText",
  "f0": 0,
  "f1": 240,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "lines": ["没有团队，没有融资", "一个人，一个周末", "做到月入十万美元"],
  "focus": 2
}
```

## kineticWords

讲一串口号式卖点或情绪重词、要逐个强调时（一个人 / 零代码 / 三个月 / 月入两万）：3–5 个实体宋体词接力，新词被压扁挤进前排正中弹开、最亮带背光和扫光，上一个词被推到左后方变小压暗、再往雾里沉；stress 让重音词更大。title3d 是一句金句定格，这个是多词接力

- 分组：文字　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`words`

参数：

```text
x, y, w, h；words（3–5 个短词，每个 2–4 个字最合适）；
  stress（可选，和 words 等长的重音系数，默认全 1；1.15–1.3 = 重音词更大、弹得更明显）；
  at（第一个词开始进场的相对帧，默认 0；第 5 帧起出字）；gap（每个词占的帧数，默认按时长自动 = (时长 − 48) / 词数，最少 26）。
帧号：全部相对 f0；建议时长 150–240 帧（4 个词约 200 帧）。全部状态只由帧号决定，可正反 seek。
```

最小调用示例（完整可运行版在 `examples/fx/kineticWords.json`）：

```json
{
  "type": "kineticWords",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 20,
  "w": 1920,
  "h": 900,
  "words": ["一个人", "零代码", "三个月", "月入两万"],
  "stress": [1, 1, 1, 1.22]
}
```

## lightSweepTitle

讲新产品名字揭晓、上线时间公布时：暗场里几片错位的磨砂玻璃板，产品名是宋体挤出的实体字、先只剩暗色剪影，一道竖向光条从左往右横扫，扫过处字被照亮显形，光条在字上留一道亮边、扫过后轮廓留余光，上方一行上线时间、揭开后下方一行带数字的新信息；和 studioHero（转台产品）、glassIcon（玻璃图标）、title3d（台阶标题）区分：主角是一行字，动作是光扫过才显形

- 分组：文字　搭素材：垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`name`

参数：

```text
x, y, w, h；name（产品名，一行，建议 2–6 个字，可带版本号数字）；
      date（可选，上方一行小字：上线时间）；sub（可选，揭开后下方一行：一句带数字的新信息）；
      sweep [开始, 结束]（相对 f0 的帧号，主扫光，默认 [18, 58]）；glint（相对帧号，后面一道弱掠光的开始帧，默认 118，写 false 关闭）；
      img（可选，images 键：产品截图，压暗贴在正中那片玻璃板上，扫光经过时亮一下）。
全部状态只由帧号决定，可正反 seek。
```

最小调用示例（完整可运行版在 `examples/fx/lightSweepTitle.json`）：

```json
{
  "type": "lightSweepTitle",
  "f0": 0,
  "f1": 180,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 920,
  "name": "灵犀 2",
  "date": "2026 年 12 月 3 日 上线",
  "sub": "上线首周 付费用户 1.2 万",
  "sweep": [18, 58],
  "glint": 118
}
```

## neonSign

关键词“点亮”（不当章节大字用）；讲流量 / 爆了 / 夜经济 / 直播间这类题材，或情绪段落转场

- 分组：文字　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`lines`

参数：

```text
lines [{text, size, gap?, color?}]（color 是可选覆盖，不给就用规范渐变；不含中文的副行当英文处理，不显示）、
      on（第一个字通电帧）、stagger（逐字间隔帧）、flicks、broken [字序号…]（全局序号，按行连续计）、seed、
      glow [近,中,远]（模糊半径）、reflect（倒影）、signH（文字区高度，默认元素高的 0.8）。
      不再使用：plate（不放底板）、lines[].font / italic / tube（字体统一宋体，不斜、不描边）。
```

最小调用示例（完整可运行版在 `examples/fx/neonSign.json`）：

```json
{
  "type": "neonSign",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "lines": [{"text": "流量来了", "size": 200}],
  "on": 6,
  "stagger": 5,
  "flicks": 3,
  "seed": 7,
  "glow": [5, 16, 42],
  "reflect": true
}
```

## pinWall

揭示一个关键数字或两三个汉字（10万、0成本）；讲规模、密度、每个人都是一个点

- 分组：文字　搭素材：叠加　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`text`

参数：

```text
text（可用 \n 换行）、pitch（针距 px）、origin [x,y]（波纹起点 0–1）、ripple（波纹扫过整面的秒数）、at（相对 f0 的揭示帧）、out（收回的整片帧号）、
      fill（字宽占面板比例，默认 0.8）、dy、seed、light、label { text }（上方一行说明）。
      font（默认规范宋体）；新增可选 weight（默认 900）。颜色是可选覆盖：tint（凸起针的亮色）、tint2（凸起针的中间色）。停用：label.en、label.color。
```

最小调用示例（完整可运行版在 `examples/fx/pinWall.json`）：

```json
{
  "type": "pinWall",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "text": "10万",
  "pitch": 9,
  "origin": [0.5, 0.5],
  "ripple": 0.9,
  "at": 12,
  "seed": 3,
  "label": {"text": "三个月涨粉"}
}
```

## title3d

关键结论或金句定格（不当章节大字用）（月入三万、0成本）；2–6 个字按字砸入或翻入

- 分组：文字　搭素材：叠加　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`text`

参数：

```text
text、hot[]、depth、stagger、at、yaw、spin、pitch、mode（drop|flip）、sub{text}；
  color / hotColor 是可选覆盖（不给就用规范色阶）；font 传旧默认值 Title 时仍用宋体（实体字规范用宋体），传其他字体才生效；
  size、layers、gap、rim 不再使用（物体按元素框自动铺满）；新增可选 bars（前排小柱根数，0 关闭）、detail:false（去掉横槽）。
字的落位用阻尼弹簧解析解，按帧号算；全部状态只由帧号决定。
```

最小调用示例（完整可运行版在 `examples/fx/title3d.json`）：

```json
{
  "type": "title3d",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "text": "月入三万",
  "hot": [2, 3],
  "depth": 0.35,
  "stagger": 4,
  "at": 4,
  "yaw": -0.35,
  "spin": 0.0012,
  "pitch": 0.31,
  "mode": "drop"
}
```

## verbStack

讲产品能做的几件事（写、剪、发、卖）一串动作时：一个实体宋体大字被几道亮缝横切成 3–5 片，拉开错位后每片像翻牌一样翻 90°，翻上来的一面就是一个动词，左对齐成竖排列表，再从上往下逐个点亮（往前一步、最亮、背光，右侧细线 + 一行小字 notes）。drop3d 是卡片落叠、kineticWords 是多词接力，这个是文字本身拆分重组

- 分组：文字　搭素材：叠加、垫底　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`word`、`verbs`

参数：

```text
x, y, w, h；word（大字，1–2 个字最合适，如 “全包”）；verbs（3–5 个动词短语，每个 2–4 个字，从上往下）；
  notes（可选，和 verbs 等长的一行小字，点亮时出现在该动词右侧，只写口播里没有的新信息，如 “每天 40 条”；不要的写 ""）；
  focus（可选，最后停在哪个动词上，0 起算，默认最后一个；不是最后一个时，逐个点完后再回到它）。
帧号：全部相对 f0；建议时长 180–240 帧（4 个动词约 210 帧）。全部状态只由帧号决定，可正反 seek。
```

最小调用示例（完整可运行版在 `examples/fx/verbStack.json`）：

```json
{
  "type": "verbStack",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "word": "全包",
  "verbs": ["写脚本", "剪视频", "发平台", "回私信"],
  "notes": ["每天 40 条", "自动配字幕", "同步 6 个平台", "24 小时在线"]
}
```

## wordField

讲信息过载里找关键、答案就在眼前：满屏字块里目标词升起变成最亮，其余字波纹下沉

- 分组：文字　搭素材：分屏/整屏　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`words`

参数：

```text
cols、rows、seed、fill、reveal、pitch、yaw、fov、fit、push、grow、words[{text,col,row,vertical,f,chip:{text},chipSide}]。
  face / ink / words[].color 只作可选覆盖；chip.en、chip.color 不再使用。
```

最小调用示例（完整可运行版在 `examples/fx/wordField.json`）：

```json
{
  "type": "wordField",
  "f0": 0,
  "f1": 190,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "cols": 24,
  "rows": 12,
  "seed": 7,
  "reveal": 50,
  "pitch": 18,
  "yaw": 8,
  "words": [{"text": "复购", "col": 11, "row": 5, "vertical": false, "chip": {"text": "利润来源"}}]
}
```

## cloth3d

讲悬念到揭晓（“他一个月赚多少？”“这个产品是……”）：雾蓝到薄荷的缎面布落下盖住答案，讲到揭晓时一角被拉走露出数字

- 分组：转场　搭素材：垫底、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`target`

参数：

```text
mode（reveal | cover）、grid、size、pull { f:[起,止], corner, to }、drop、preroll、dropY、seed、pedestal、
      target { box:[宽,高,深], title, value }（value 开头的数字按数字排，后面的字当单位）、chip { text, dx, dy }、
      yaw、dist（默认 8.3）、camY（默认 3.3）、lookY、fov；
      color / sheen：布面渐变两端的可选覆盖（sheen → color），不给就用规范色阶。target.en、chip.en / color 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/cloth3d.json`）：

```json
{
  "type": "cloth3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "mode": "reveal",
  "grid": 32,
  "size": 5.2,
  "pull": {"f": [118, 150], "corner": "fr", "to": [7, 7, 3]},
  "target": {"box": [1.6, 1.9, 1.0], "title": "月收入", "value": "3.8万"},
  "chip": {"text": "一个人", "dx": -170, "dy": -90},
  "seed": 3
}
```

## inkbloom

墨揭示讲前后对比（imgA→imgB，或点阵底→imgB 从字卡洇到实拍）；dark / paper 模式讲影响扩散、口碑渗透。不写 labelA / labelB（“改造前/改造后”属于复述口播）

- 分组：转场　搭素材：吃素材、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
mode、imgA / imgB、drops [{ f, x, y, r, color?, dur? }]（最多 6 滴）或 n（自动撒几滴）、seed、res（渲染分辨率比例）、rim（湿亮线强度）、
      cover [开始, 结束]（收尾漫开，false 关闭）、dur、radius（圆角）、gradeA（'gray' = 图 A 去色）、labelA / labelB { text }（左上角一行中文，统一文字样式）。
      颜色都是可选覆盖：rimColor、ink、paper、drops[].color。停用：labelA.en / labelB.en、labelA.color / labelB.color。
```

最小调用示例（完整可运行版在 `examples/fx/inkbloom.json`）：

```json
{
  "type": "inkbloom",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "mode": "reveal",
  "imgA": "before",
  "imgB": "after",
  "seed": 3,
  "res": 0.5,
  "rim": 0.4,
  "drops": [{"f": 16, "x": 0.4, "y": 0.36, "r": 0.3}, {"f": 34, "x": 0.64, "y": 0.58, "r": 0.26}, {"f": 52, "x": 0.36, "y": 0.74, "r": 0.24}],
  "cover": [96, 140],
  "gradeA": "gray"
}
```

用到的图片键要先登记在 `images`：`after`、`before`（示例里是测试彩条，换成本案截图或素材帧）。

## pageCurl

章节转场（下一个案例、第二步）或讲复盘 / 笔记 / 手册：当前画面像纸页一样从右下角卷起翻走，露出下一页；card:true 为居中卡片

- 分组：转场　搭素材：吃素材、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`imgA`、`imgB`

参数：

```text
imgA / imgB、start（开始帧）、dur（翻页帧数）、angle（卷曲推进方向，度）、radius（卷曲半径占页宽比例）、
      card（true = 画面中间一张卡片；默认整屏）、cardW / cardH / cardY / cardR。
      paper：纸背颜色覆盖（默认规范色阶渐变）；新增可选 paper2（写了就从 paper 渐变到 paper2）。
```

最小调用示例（完整可运行版在 `examples/fx/pageCurl.json`）：

```json
{
  "type": "pageCurl",
  "f0": 0,
  "f1": 150,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "imgA": "pageA",
  "imgB": "pageB",
  "angle": 125,
  "radius": 0.1,
  "start": 28,
  "dur": 30
}
```

用到的图片键要先登记在 `images`：`pageA`、`pageB`（示例里是测试彩条，换成本案截图或素材帧）。

## portal

章节转场（从现状进入方案、打开一个新赛道）：画面 A 中亮起一道拱门，门里是画面 B，镜头冲过门框后 B 铺满全屏

- 分组：转场　搭素材：吃素材、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`imgA`、`imgB`

参数：

```text
imgA / imgB、shape（arch 默认 | ring | rect）、gateW（门宽 px）、gateRatio（高宽比，默认 1.6）、gateX / gateY（门中心 px）、
      open（开门帧）、push [开始, 结束]（镜头穿门）、fov、label { text }（门上方一行中文；只复述口播就不要写）。
      颜色都是可选覆盖：frame（门框颜色，默认规范色阶渐变）、glow（门外柔光颜色）、edge（门洞细亮边颜色）。
      新增可选：dim（开门后画面 A 压暗到多少，默认 0.55）。停用：label.en、label.color。
```

最小调用示例（完整可运行版在 `examples/fx/portal.json`）：

```json
{
  "type": "portal",
  "f0": 0,
  "f1": 160,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "imgA": "shotA",
  "imgB": "shotB",
  "shape": "arch",
  "gateW": 380,
  "gateY": 480,
  "open": 8,
  "push": [66, 106]
}
```

用到的图片键要先登记在 `images`：`shotA`、`shotB`（示例里是测试彩条，换成本案截图或素材帧）。

## shatter3d

讲打破认知、旧模式失效、泡沫破裂、反转：写着旧说法的玻璃板裂开炸碎，后面推出新标题；mode:solid 为实体块破碎

- 分组：转场　搭素材：垫底、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`text`

参数：

```text
text、img、mode、pieces、impact [x, y]（板面比例，中心为 0）、crack、hit、spread、spin、gravity、seed、reveal { text, f, size }、
      color（字色 / 实体色，可选覆盖）、paneW、paneH、depth、fov、fill、yaw、camY。en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/shatter3d.json`）：

```json
{
  "type": "shatter3d",
  "f0": 0,
  "f1": 180,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "img": "shotA",
  "text": "",
  "pieces": 42,
  "impact": [0.12, 0.1],
  "crack": 26,
  "hit": 44,
  "spread": 1.0,
  "seed": 11,
  "reveal": {"text": "新玩法", "f": 54}
}
```

用到的图片键要先登记在 `images`：`shotA`（示例里是测试彩条，换成本案截图或素材帧）。

## tileFlip

改之前、改之后（改版前→改版后、截图 A→截图 B），或段落转场；默认一条窄竖带从左扫到右，写 sweep:"radial" 可改成从一点波纹式翻开。不加“改版前/改版后”这类复述口播的标签

- 分组：转场　搭素材：吃素材、转场　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`imgA`、`imgB`

参数：

```text
imgA / imgB、cols（默认 16）、rows、at（开始帧，可写数组多次来回翻）、dur（单块翻转帧数）、delay（相邻一列的延迟帧数；dur/delay ≈ 同时在翻的列数）、
      sweep（'lr' 默认 | 'rl' | 'radial'）、slant（竖带倾斜，按“列”计，默认 2.4）、origin（写了就按旧版从一点波纹式翻，等同 sweep:'radial'）、
      axis（'y' 默认 | 'x'）、depth（厚度占格宽比例）、edge（亮边颜色）、radius（画布圆角，默认 0）。labelA / labelB 不再显示（只复述口播的标注已否决）。
```

最小调用示例（完整可运行版在 `examples/fx/tileFlip.json`）：

```json
{
  "type": "tileFlip",
  "f0": 0,
  "f1": 195,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 1080,
  "imgA": "shotA",
  "imgB": "shotB",
  "cols": 16,
  "sweep": "lr",
  "delay": 5.5,
  "dur": 12,
  "at": 30
}
```

用到的图片键要先登记在 `images`：`shotA`、`shotB`（示例里是测试彩条，换成本案截图或素材帧）。

## galaxy3d

讲海量与规模、平台生态和流量池：share 把一小部分点提亮成近白表示“你的那一份”，consume 让外圈卷进中心表示头部吸走流量

- 分组：粒子　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
count、seed、arms、twist、spin、phase、tilt、yaw、orbit、dist（默认 14.5，旧默认 19.5 时物体太小）、lookY、fov、size、dim、
  reveal、share、hotF、hotText、hotAt、consume、coreText、coreF、coreDx、coreDy。hotEn / coreEn 不显示。新增可选：ambient。
```

最小调用示例（完整可运行版在 `examples/fx/galaxy3d.json`）：

```json
{
  "type": "galaxy3d",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 26000,
  "seed": 11,
  "arms": 4,
  "spin": 0.35,
  "tilt": [[0, 24], [110, 40]],
  "reveal": [0, 45],
  "share": 0.03,
  "hotF": 60,
  "hotText": "你能分到的 3%",
  "consume": [[115, 0], [185, 0.85]],
  "coreText": "头部平台",
  "coreF": 122
}
```

## morph3d

开场或章节大数字由粒子聚出来、讲从零散到成型、A 形变 B 形（最多 4 个形：cloud / text / ring / sphere）

- 分组：粒子　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`shapes`

参数：

```text
count、seed、morphDur、stagger、burst、size、depth、spin、shapes[{f,kind,text,font,italic,fit,fitH,size,color,label}]、shocks、shockSpeed、ring。
  en 不显示；label 仍可用但默认示例不放（只是复述口播的标注不要加）；gray / second 不再使用。
```

最小调用示例（完整可运行版在 `examples/fx/morph3d.json`）：

```json
{
  "type": "morph3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 36000,
  "seed": 7,
  "morphDur": 40,
  "stagger": 0.45,
  "shapes": [{"f": 0, "kind": "cloud"}, {"f": 20, "kind": "text", "text": "10万+"}, {"f": 118, "kind": "text", "text": "1个爆款"}]
}
```

## ribbons3d

讲很多条线索、很多用户行为汇成一股；混沌到有序的过程，也可做章节之间的情绪过渡底

- 分组：粒子　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
count、seg、trail、seed、scale、speed、radius、width、converge { f, to, k, text, labelAfter, dy }、yaw、orbit、dist、camY、fov、
      bright（最亮丝带的占比，默认 0.22；旧名 yellow 仍可用）、palette（可选覆盖色阶）、stretch（横向拉宽倍数，横版默认 1.55）、core（收束核半径，默认 0.42，0 = 不要）。
```

最小调用示例（完整可运行版在 `examples/fx/ribbons3d.json`）：

```json
{
  "type": "ribbons3d",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 340,
  "seed": 5,
  "converge": {"f": 110, "to": [0, 0, 0], "k": 0.85, "text": "汇成一股", "labelAfter": 45, "dy": 300}
}
```

## glassCard

一条关键结论、价格/数据卡“浮起来”；垫截图（img）时当放大镜式聚焦卡

- 分组：材质　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`
- 可选外观：`pastel-overlay`

参数：

```text
card {w,h,cx,cy}（元素内像素，默认居中）、radius、bezel、thickness、ior、dispersion、tint、frost、
      grow [fa,fb]、sweep [fa,fb]、lens {from:[cx,cy], to:[cx,cy], f:[fa,fb]}、
      img（images 键，可选；imgBox [x,y,w,h] 元素内像素，等比铺满；dim 卡片中部压暗，垫图时默认 0.5）、orbs [{x,y,r,color,a}]（不给图时的背景色团）、
      title / value / note（卡内文字）、textAt（文字出现帧）。en 不再显示（2.1.0：不放英文小标签，也不放黄色短横条）。
2.1.0（2026-11-22 审美样张 批次1/glassCard 移植）：默认外观换成 3D 实体玻璃板——
  一块有厚度的磨砂玻璃斜着浮在一张“格子盘”上方：先把没有玻璃的场景渲到一张图上，玻璃按法线偏移去采样它（自写折射 + 磨砂 + 边缘亮边，
  不用 MeshPhysicalMaterial.transmission，软件渲染下那个会成灰板）；卡上的字画成贴图贴在玻璃正面，大数字是宋体浅色渐变，单位小号灰字挂在右下。
  盘面：cols×rows 个小格，颜色从左到右沿“浅雾蓝 → 薄荷绿”色阶过渡；前沿几枚发亮的小片是被讲的那几格，上方一层同色柔光。
  暖白主光带柔和阴影（玻璃在盘面上有落影）+ 冷色轮廓光。
  新增可选参数 board { cols, rows, labels:[每列一个中文名], lit:发亮小片数 }；card.w/h 只取宽高比，radius / thickness / ior / dispersion / tint 仍然生效。
  旧的 2D 液态玻璃写法保留给三种情况：appearance:"pastel-overlay"、垫图（img）、放大镜（lens）；或显式写 look:"flat"。
```

最小调用示例（完整可运行版在 `examples/fx/glassCard.json`）：

```json
{
  "type": "glassCard",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "card": {"w": 900, "h": 620},
  "radius": 54,
  "bezel": 40,
  "thickness": 95,
  "ior": 1.5,
  "dispersion": 0.025,
  "tint": 0.1,
  "grow": [2, 28],
  "sweep": [30, 70],
  "title": "把选题交给机器，一周省下",
  "value": "12 小时",
  "note": "示意数据 · 按每天 2 条内容估算",
  "board": {"cols": 7, "rows": 24, "labels": ["周一", "周二", "周三", "周四", "周五", "周六", "周日"], "lit": 12}
}
```

## glassIcon

产品 / App 亮相：“今天讲的工具叫 X”、章节开头点名，1–2 秒的玻璃揭示

- 分组：材质　搭素材：叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
size [起, 终]（玻璃半宽像素；终值 = 图标半宽，默认 [170, 300]）、shape [2, 4.69]、morph [fa,fb]、ior [1.8, 1.0]、iorFade [fa,fb]、ripple（帧）、
      img（images 键，可选，贴在图标正面）、glyph（一个字，可选）、label { text, f, x?, y? }、iconX / iconY（图标中心，元素内像素）、
      colors [c1, c2]（图标渐变两端的可选覆盖，不给就用规范色阶）。
      不再使用：dispersion、hue、range（不做彩色色散）；label.en / label.color 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/glassIcon.json`）：

```json
{
  "type": "glassIcon",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "size": [170, 300],
  "morph": [6, 32],
  "ior": [1.8, 1.0],
  "iorFade": [26, 50],
  "ripple": 48,
  "label": {"text": "灵感助手", "f": 54}
}
```

## holoCard

讲拿到结果、成就、证书、会员卡、“这张卡值 xx 万”这类高光时刻；一张镭射卡翻转入场后轻摇，彩带随视角流动

- 分组：材质　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`title`、`value`

参数：

```text
title（名称）、value（大数字）、tag（可选小字，只在不含英文字母时显示）、grating（radial 默认 | linear）、spacing、order2、depth（视差深度）、
      flip [开始, 结束]（翻入帧）、tilt（轻摇幅度）、fov、fill（卡占元素框的比例，默认 0.8）。
      颜色都是可选覆盖：frame（边框）、glow（背后的光）、ramp（5 色彩带）、valueColor（数字纯色，默认规范渐变）。
      新增可选：orient（'landscape' | 'portrait'，默认按元素框宽高自动）、bars（卡面下小柱的高度数组 0–1，默认 12 根逐步升高）。
      停用：no、en（编号和英文不显示）；tag 含英文字母时不显示。
```

最小调用示例（完整可运行版在 `examples/fx/holoCard.json`）：

```json
{
  "type": "holoCard",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "title": "年度创作者",
  "value": "¥128,000",
  "tag": "2026",
  "grating": "radial",
  "spacing": 900,
  "order2": 0.35,
  "depth": 0.05,
  "flip": [2, 26],
  "tilt": 0.24
}
```

## studioHero

产品 / 品牌正式亮相、“重点来了”的停顿、章节开头主视觉：暗场转台 + 柔光箱反射 + 扫光

- 分组：材质　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
subject {kind:'svg'|'box'|'torus'|'sphere', d:'路径'|svg:'<svg…>', size, depth, bevel}、yaw、spin、intro [fa,fb]、sweep [[fa,fb],…]、
      dist（镜头距离，默认 9.0）、label {text, f, x?, y?}（x / y：标注位置，元素内像素，可选）、
      finish：'chrome'（默认，规范色阶）| 'black'（同色阶暗一档）| 'glass'（半透明磨砂）| 'gold'（不再出金色，按 chrome 处理）、
      color [起, 止]（主体渐变的可选覆盖）、accent（氛围光色，可选覆盖）。
      不再使用：rings（光环不画）；label.en / label.color 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/studioHero.json`）：

```json
{
  "type": "studioHero",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "subject": {"kind": "svg", "size": 2.9, "depth": 0.34, "bevel": 0.06},
  "yaw": -0.75,
  "spin": 0.008,
  "intro": [0, 18],
  "sweep": [[24, 54], [130, 166]],
  "label": {"text": "灵感助手", "f": 40}
}
```

## stylize

把截图变成像素抖动/老电视/报纸网点/汉字成像：讲复古、早期互联网、AI看世界、引用新闻截图；只支持静态图

- 分组：材质　搭素材：吃素材　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`img`、`mode`

参数：

```text
img、mode（字符串，或 [[帧, 模式], …]；模式 = dither | crt | halftone | hanzi | none）、at、wipe（扫描帧数）、px（像素格大小）、cols（汉字列数）、
      glyphs / font（汉字成像用的字和字体）、label（false = 不显示模式名）、radius。颜色都是可选覆盖：palette（4 色）、paper、ink、scan。
```

最小调用示例（完整可运行版在 `examples/fx/stylize.json`）：

```json
{
  "type": "stylize",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "img": "shot",
  "mode": [[22, "dither"], [70, "crt"], [118, "halftone"], [166, "hanzi"]],
  "px": 8,
  "cols": 34,
  "wipe": 16
}
```

用到的图片键要先登记在 `images`：`shot`（示例里是测试彩条，换成本案截图或素材帧）。

## aurora3d

章节转场、情绪段、讲灵感或机会出现的那一刻、片尾留白；暗场里三幅绿蓝极光帘幕展开

- 分组：环境　搭素材：分屏/整屏　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
  curtains(3) 帘幕条数 ≤4；enter([0,18,34]) 各帘幕开始展开的帧；unroll(40) 展开用多少帧
  speed(1) 条纹流动速度；act(0.4) 活跃度（越大越亮越高）；res(0.75) 内部分辨率倍率；gain(1) 帘幕亮度倍率；pitch(16) 镜头仰角；fov(64)
  colors {base:'#86c2b4'（帘幕右侧底色）, baseL:'#8fb8e6'（左侧底色，只给 base 时两侧同色）, top:'#6f97c6', haze:'#7fbcc4'}；ridge(true) 山脊剪影；reflect(true) 水面倒影
  lamp(true) 山脚一盏近白薄荷的小灯（标注的落点）；stars(260) 星星数；seed(3)
  surge [[帧, x]] 在帘幕横向位置 x（0–1）触发一次增亮波；title 可选标注文字（统一文字 .tx-name，一根细线从小灯引出）；chipAt 文字位置（元素内比例坐标，默认在小灯右下方的水面上）；chipF(50) 出现帧；en / chipColor 不再使用
```

最小调用示例（完整可运行版在 `examples/fx/aurora3d.json`）：

```json
{
  "type": "aurora3d",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "curtains": 3,
  "enter": [0, 18, 34],
  "surge": [[118, 0.3]],
  "title": "转折点",
  "chipF": 60
}
```

## caustics

讲流动、现金流、流量时的底，或水下情绪镜头、沉下去研究的比喻；可挂一行标注，gold 配色讲钱

- 分组：环境　搭素材：分屏/整屏　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
  palette('teal') 'teal' 雾蓝→薄荷（默认）| 'blue' 整体偏雾蓝 | 'gold' 旧名保留，现在是更亮的近白薄荷版（不再是金色）；color/base/hi 可单独覆盖亮网色/底色/高光色（给了 color 就不做左右渐变）
  speed(0.42) 流速；density(1.15) 网格密度；tilt(35) 俯角；res(0.6) 内部分辨率倍率；glow(1) 亮度
  dispersion(false) 三色色散（成本 ×3）；rays(true) 斜光柱；motes(160) 悬浮微粒数；seed(5)
  fadeIn(14) 亮网渐亮帧数；dolly(0.012) 相机每帧前推量
  title 可选标注文字，chipF(30) 出现帧，chipX(0.66) / chipY(0.3) 文字位置（元素内比例）；en / chipColor 不再使用
```

最小调用示例（完整可运行版在 `examples/fx/caustics.json`）：

```json
{
  "type": "caustics",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "palette": "teal",
  "title": "现金流",
  "chipF": 30
}
```

## city3d

讲规模和增长（一家店铺开成一座城、用户从 1 万到 100 万、一个生态长起来），也可做章节开场

- 分组：环境　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
blocks [列, 行]、lots [每街区列, 行]、seed、grow [起, 止]、lit [起, 止]、litMax、hero { text, color?, f, i?, dx?, dy? }、
      stat { title, from, to, f, x, y, prefix?, suffix? }、dolly、yaw、elev（弧度）、dist。旧的 fov 不再使用；en 不显示。
```

最小调用示例（完整可运行版在 `examples/fx/city3d.json`）：

```json
{
  "type": "city3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "seed": 94,
  "blocks": [4, 4],
  "lots": [3, 3],
  "grow": [6, 72],
  "lit": [44, 130],
  "litMax": 0.62,
  "hero": {"text": "旗舰店", "f": 118},
  "stat": {"title": "门店数", "from": 1, "to": 1280, "f": [8, 80], "x": 60, "y": 10},
  "dolly": 1.18,
  "yaw": -0.62
}
```

## meadow

讲增长、从 0 到 1、复利、自然流量；草从中心向外长出一片，阵风成片滚过，冷色逆光。写实自然风，只放情绪段

- 分组：环境　搭素材：分屏/整屏　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
count、radius、bladeH、bladeW、seed、near、res、wind {angle, speed, scale, gust}、grow {start, dur, spread, z, from}、cam {h, pitch, fov}、push、topFade、bottomFade、sideFade(0.05)、
      colors {root, tip（右侧叶尖）, tipL（左侧叶尖，只给 tip 时两侧同色）, light, ground}（都是可选覆盖）、text 标注文字、chipAt 出现帧、chipX(0.62) / chipY(0.2) 文字位置比例。停用：en、color。
```

最小调用示例（完整可运行版在 `examples/fx/meadow.json`）：

```json
{
  "type": "meadow",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "count": 10000,
  "radius": 45,
  "bladeH": 0.85,
  "bladeW": 0.09,
  "seed": 7,
  "wind": {"angle": -2.5, "speed": 0.9, "scale": 0.12, "gust": 0.9},
  "grow": {"start": 4, "dur": 24, "spread": 50, "z": 9},
  "cam": {"h": 1.3, "pitch": -7, "fov": 50},
  "push": 0.8,
  "text": "慢慢长出来",
  "chipAt": 60,
  "chipY": 0.2,
  "near": 2.6,
  "chipX": 0.62
}
```

## mistValley

情绪段、讲“前路不明/信息差/看不清的机会”；七层山脊由近到远淡进雾里，镜头缓推，可选结尾雾升起盖满画面当转场

- 分组：环境　搭素材：分屏/整屏　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
layers(7)、seed、ridgeAmp、top、bottom、push、drift、bandsAfter、fogBand {drift, op}、rise [起, 止]、bottomFade、topFade(0.1)、sideFade(0.05)、
      sun {color, x, y, r} | false、near / far / fog（颜色，可选覆盖；默认按规范色阶）、text 标注文字、chipAt 出现帧、chipX / chipY 文字位置比例（默认在日轮左上方）。停用：en、color。
```

最小调用示例（完整可运行版在 `examples/fx/mistValley.json`）：

```json
{
  "type": "mistValley",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "layers": 7,
  "seed": 11,
  "ridgeAmp": 0.16,
  "top": 0.34,
  "bottom": 0.86,
  "sun": {"x": 0.64, "r": 70},
  "push": 0.22,
  "fogBand": {"drift": 0.2, "op": 0.75},
  "text": "看不清的机会",
  "chipAt": 30,
  "rise": [150, 190]
}
```

## sea3d

讲蓝海 vs 红海、市场规模、出海、风口；palette 一键换蓝海/红海，morph 让同一镜头从蓝海变红海（船越来越挤）

- 分组：环境　搭素材：分屏/整屏　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
  palette('blue') 起始配色 'blue' | 'red'；morph([]) 形如 [[60,'red',24]]：第 60 帧起用 24 帧变成红海
  waves(12) 波数 ≤16；amp(1) 总振幅倍率（红海自动 ×1.8）；speed(1)；seed(5)
  horizon(0.38) 地平线在元素内的高度比例；camH(2.2) 相机高度；sun({az:12, el:4}) 太阳方位/仰角（度）
  boats({blue:1, red:14}) 两种配色下海面上的船数（红海越挤越多）；res(0.75) 内部分辨率倍率
  labels({blue:['蓝海'], red:['红海']}) 标注文字（第二项英文不显示），设 false 关闭；chipF(16) 出现帧；chipY 可选，文字的高度比例（默认跟着主角船，在它左上方）
```

最小调用示例（完整可运行版在 `examples/fx/sea3d.json`）：

```json
{
  "type": "sea3d",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "palette": "blue",
  "morph": [[90, "red", 36]]
}
```

## sunrise

章节转场、“新的开始/从 0 到 1/一天过去”；物理天空里太阳从海平线升起，天色由深蓝转薄荷珀，可在太阳上方弹一个标签

- 分组：环境　搭素材：分屏/整屏　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
el [起, 止] 仰角、az、rise [起, 止]、rayleigh / mie / mieG / turbidity、exposure(0.3)、gradeAmt(0.94) 调色强度、topFade / bottomFade / sideFade(0.05)、sea、camH、pitch、fov、seed、
      text 标注文字、chipAt 出现帧、chipDx(190) / chipDy(120) 文字相对太阳的右移 / 上移像素。停用：en、color、grade:'natural'（会带回橙黄，不再支持）。
```

最小调用示例（完整可运行版在 `examples/fx/sunrise.json`）：

```json
{
  "type": "sunrise",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "el": [-3.5, 6],
  "az": 0,
  "rise": [0, 150],
  "rayleigh": 2.5,
  "mie": 0.006,
  "mieG": 0.8,
  "exposure": 0.3,
  "topFade": 0.22,
  "bottomFade": 0.08,
  "text": "新的开始",
  "chipAt": 110
}
```

## terrainFly

讲探索新赛道、起伏、版图；实体地形（带细亮等高线）向镜头滚来，最高峰插一个标签（style: contour / wire）

- 分组：环境　搭素材：分屏/整屏　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
style 'contour' | 'wire'（加一层网格线）、size、depth、segX、segZ、seed、freq、warpFreq、warpStrength、strength、speed、step、grid、cam {h, pitch(-25), fov}、
      topFade、bottomFade、sideFade(0.05)、ramp [谷底, 山腰, 山顶, 峰尖]（可选覆盖）、minor / major 等高线颜色（可选覆盖）、hiColor 峰顶颜色（可选覆盖）、
      peakTag { f, text, at, rings, dx(150), dy(170), side 'r'|'l' }。停用：peakTag.en / peakTag.color。
```

最小调用示例（完整可运行版在 `examples/fx/terrainFly.json`）：

```json
{
  "type": "terrainFly",
  "f0": 0,
  "f1": 195,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "style": "contour",
  "size": 22,
  "depth": 30,
  "segX": 150,
  "segZ": 200,
  "seed": 3,
  "freq": 0.12,
  "strength": 2.4,
  "speed": 2.2,
  "step": 0.12,
  "cam": {"pitch": -25, "fov": 50},
  "peakTag": {"f": 80, "text": "最高点", "at": 0.4}
}
```

## wirecity3d

开场后的世界观镜头或章节转场：一个行业 / 一座生意城市的全景飞越，楼高编码数据，被讲的楼长出来并挂标签

- 分组：环境　搭素材：垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`towers`

参数：

```text
seed、blocks、extent、block、street、avenue、downtown、fog、fov、path、fly、aim、aimAt、lookUp、line / line2（描边色，可选覆盖）、
      towers [{ at:[x,z], h, w, d, text, f, sm, color?（可选覆盖，只往它偏一半）, dx, dy（文字相对楼顶的像素偏移） }]。停用：towers[].en。
```

最小调用示例（完整可运行版在 `examples/fx/wirecity3d.json`）：

```json
{
  "type": "wirecity3d",
  "f0": 0,
  "f1": 200,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "seed": 11,
  "blocks": 380,
  "fog": 0.0085,
  "fov": 56,
  "path": [[0, 4, 40], [0, 7, 0], [8, 26, -22], [24, 48, -18]],
  "aim": [-2, 26, -78],
  "aimAt": [70, 150],
  "towers": [{"at": [6, -72], "h": 46, "text": "头部公司", "f": 95}, {"at": [-12, -86], "h": 30, "text": "第二名", "f": 110, "sm": true}]
}
```

## agentBrowser

讲 AI 代理替用户上网查资料、比价、填表、下单：石墨实体浏览器里 AI 光标自己点搜索框打字、滚动结果点选、填采购单、点提交，被操作的区域最亮其余压暗；右边一列中文执行日志逐行出现，当前一行最亮

- 分组：界面　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`query`、`items`、`fields`、`logs`

参数：

```text
x, y, w, h；query（搜索关键词）；items（结果行 [{ name, price, note }]，3–5 行）；fields（采购单输入框 [{ label, value }]，1–2 个）；
      logs（执行日志，最多 5 行，依次对应：搜索 / 比价滚动 / 选中 / 填表 / 提交）；
      可选：pick（选中第几行，0 起，默认最后一行之前那行）；submit（按钮字，默认“提交订单”）；done（完成后按钮字，默认“已下单”）；
      total（按钮左边的合计，如“合计 ¥4,300”）；site（地址栏站名，默认“货源批发站”）；img（images 键，结果行缩略图从这张图切片）。
时间线（相对 f0）：0 窗口已在画面里，0–16 抬起转正；28 点搜索框；30–54 打字；60 点搜索；62–72 换结果页；74–100 滚动；108 点选；
  112–120 换采购单；130 / 154 点输入框并逐字填；178 点提交；182 起已下单。元素 f1 建议 ≥ f0+200。
搭素材：垫底（素材压暗虚化，元素铺满 1920×930）；或分屏（日志在外侧，元素放一半宽时日志会自动收窄字号）。
```

最小调用示例（完整可运行版在 `examples/fx/agentBrowser.json`）：

```json
{
  "type": "agentBrowser",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 930,
  "query": "便携榨汁杯 批发",
  "items": [{"name": "便携榨汁杯 经典款", "price": "¥12.8", "note": "起订 100 件 · 5 天发货"}, {"name": "便携榨汁杯 迷你款", "price": "¥10.5", "note": "起订 300 件 · 7 天发货"}, {"name": "无线榨汁杯 升级款", "price": "¥9.2", "note": "起订 200 件 · 3 天发货"}, {"name": "便携榨汁杯 工厂直供", "price": "¥8.6", "note": "起订 500 件 · 4 天发货"}, {"name": "榨汁杯 带吸管杯盖", "price": "¥11.0", "note": "起订 100 件 · 6 天发货"}],
  "pick": 3,
  "fields": [{"label": "采购数量", "value": "500 件"}, {"label": "收货仓库", "value": "洛杉矶 一号仓"}],
  "total": "合计 ¥4,300",
  "logs": ["打开货源站，搜关键词", "比了 24 家报价", "选中最低价那家", "填数量和收货仓", "提交采购单"]
}
```

## chatReply

讲“跟 AI 说一句话就出结果”：斜浮的石墨对话面板里用户气泡推入一句需求，AI 光点思考，结果卡从对话里升起放大成为主角（卡上 2–3 行结果，可带同数量竖版小卡），其余暗一档

- 分组：界面　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`ask`、`reply`

参数：

```text
x,y,w,h；ask（用户的一句话）；reply（结果卡行数组，2–3 行最好；第一行写结论，如“5 条短视频 · 已生成”）；
  可选：focus（结果卡开始升起的整片帧号，默认 f0+108）、askAt（用户气泡推入帧，默认 f0+20）、think（思考光点出现帧，默认 f0+50）、
        thumbs（卡底竖版小卡数量，0 = 不画；默认取 reply[0] 开头的整数，2–8 之间才画）、fill（结果卡宽占元素框宽的比例，默认 0.5）。
搭素材：叠加（画布透明，放在素材留白一侧）或垫底（素材压暗虚化，元素居中）。
```

最小调用示例（完整可运行版在 `examples/fx/chatReply.json`）：

```json
{
  "type": "chatReply",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "ask": "帮我把这条播客剪成 5 条短视频",
  "reply": ["5 条短视频 · 已生成", "每条 40 秒 · 自带字幕和封面", "用时 3 分钟"],
  "askAt": 20,
  "think": 50,
  "focus": 108
}
```

## deckGen

讲“跟AI说一句主题，它先出大纲、再一口气出整套PPT/页面”：磨砂玻璃大纲板第一帧就在，主题逐字打出，大纲一条条长出（前面一粒光点，不写序号），每一条依次从板后侧着翻出一页幻灯片（封面/柱图/样图/大数字/步骤/要点，或 img 吃截图），落进右边扇形铺开；最后被讲的那页抽出转正放大最亮，大纲对应那一行同时亮，其余暗一档

- 分组：界面　搭素材：垫底、叠加　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`topic`、`outline`

参数：

```text
x, y, w, h（元素框）；topic（一句主题，必填，最多两行）；outline（大纲数组，3–6 条，必填）：
      字符串，或 { title（大纲那一行）, slide?（页面上的标题，默认同 title）, kind?（cover | bars | photo | number | steps | list）,
      value?（bars 的增幅 / number 的大数字）, unit?（number 的单位）, sub?（cover 的小字）, points?（steps / list 的 2–3 个短词）, img?（photo 页吃截图） }；
      focus（最后抽出来的那一页下标，默认中间那页）；时间参数（相对 f0 的帧数）：outlineAt（第一条大纲，默认主题打完后 12 帧）、
      slidesAt（第一页翻出，默认最后一条大纲后 12 帧）、focusAt（抽出被讲的一页，默认最后一页落定后 8 帧）。
吃素材：outline[i].img 写 input.json 里 images 的键，同时在元素上写 "images": [这些键]。
全部状态只由帧号决定：不用时钟、不用 Math.random；贴图只在量化后的进度变化时重画（只取决于帧号）。
```

最小调用示例（完整可运行版在 `examples/fx/deckGen.json`）：

```json
{
  "type": "deckGen",
  "f0": 0,
  "f1": 210,
  "x": 100,
  "y": 30,
  "w": 1720,
  "h": 900,
  "topic": "宠物头像订阅站，给投资人的路演稿",
  "outline": [{"title": "养猫人想要独一无二的头像", "slide": "宠物头像订阅站", "kind": "cover", "sub": "种子轮路演"}, {"title": "海外宠物市场每年都在涨", "slide": "市场", "kind": "bars", "value": "+18%"}, {"title": "上传照片，三十秒出图", "slide": "产品", "kind": "photo"}, {"title": "订阅制，月付九块九美元", "slide": "收入", "kind": "number", "value": "30万", "unit": "美元 / 年"}, {"title": "接下来半年怎么做", "slide": "计划", "kind": "steps", "points": ["上线", "投放", "出海"]}],
  "focus": 3
}
```

## lockNotify

讲AI在手机上主动推送结果、半夜收到订单 / 收款通知：石墨实体手机锁屏，磨砂玻璃通知卡一条条从顶部落下堆叠，最新一条最亮、旧的往下挤并暗一档；写 total 时右侧到账累计读数随每条金额滚动；img 可把真实截图当锁屏壁纸

- 分组：界面　搭素材：垫底、叠加、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`notes`

参数：

```text
x, y, w, h；notes（通知数组，2–6 条，按到达先后；每条 { text, amount?, app? }，也可直接写字符串）；
  可选：total { label, value }（到账累计：label 一行小字，value 最终值如 "$2,486"；起点 = 最终值 − 各条 amount 之和）、
        clock（锁屏时间，默认 "02:14"）、date（日期行，默认 "11月25日 星期二"）、app（默认 app 名，默认“收款助手”）、
        icon（'coin' 默认 | 'bag' | 'chat'）、img（images 键：真实截图当锁屏壁纸，压暗虚化）、
        start（第一条到达，相对 f0，默认 14）、gap（相邻两条间隔帧数，默认 28）。
搭素材：垫底（素材压暗虚化）或叠加（画布透明，放在素材留白一侧）；img 吃素材当壁纸。
```

最小调用示例（完整可运行版在 `examples/fx/lockNotify.json`）：

```json
{
  "type": "lockNotify",
  "f0": 0,
  "f1": 210,
  "x": 160,
  "y": 20,
  "w": 1600,
  "h": 920,
  "clock": "02:14",
  "notes": [{"text": "新订阅 · 月付", "amount": "$19"}, {"text": "年度会员", "amount": "$149"}, {"text": "新订阅 · 月付", "amount": "$19"}, {"text": "团队版 · 5 席", "amount": "$95"}, {"text": "年度会员", "amount": "$149"}],
  "total": {"label": "今晚到账", "value": "$2,486"}
}
```

## phoneDesk

讲“人在外面用手机给 AI 派活、家里电脑自动干完、手机收到结果”：手机打出任务 → 光束沿弧线飞到电脑 → 电脑逐步亮起执行步骤 → 光束回到手机弹出结果；img / imgB 可把真实截图贴到手机 / 电脑屏幕

- 分组：界面　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`task`、`steps`、`done`

参数：

```text
x, y, w, h；task（手机上派的任务，一句中文）；steps（电脑上的执行步骤，2–4 条，每条一行中文）；done（手机收到的结果，一行中文）；
      可选 img（images 键，真实截图贴到手机屏幕，上面压暗后照常显示气泡）、imgB（images 键，真实截图贴到电脑屏幕，步骤窗口浮在上面）；
      可选 typeDur（打字帧数，默认 30）、stepDur（每步帧数，默认 30）。时间全部相对 f0。
默认时长（3 步）：0–12 入场，12–42 打字，48 发出，50–78 光束去，86 起每 30 帧一步，178–202 光束回，202 起手机弹出结果；元素 f1 建议 ≥ f0+232。
```

最小调用示例（完整可运行版在 `examples/fx/phoneDesk.json`）：

```json
{
  "type": "phoneDesk",
  "f0": 0,
  "f1": 240,
  "x": 160,
  "y": 30,
  "w": 1600,
  "h": 900,
  "task": "把昨天的销售数据做成周报",
  "steps": ["读取昨天的订单表", "汇总成图表和结论", "生成周报发到邮箱"],
  "done": "周报已发到你的邮箱"
}
```

## phoneRow

讲一个工具做出多款 App、几个成品并列展示：3–4 台石墨机身手机立在弧形展台上，各自屏幕独立推进不同内容（记账入账/打卡圆环/柱图长高/卡片流滑动），focusAt 起被讲的那台（focus）离开托槽前移转正最亮，其余后退压暗，细线引出一行中文（note）；images 数组可把真实截图贴到对应那台屏幕

- 分组：界面　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`apps`

参数：

```text
x, y, w, h；apps（3–4 项）[{ name, kind, value?, items? }]，kind ∈ list（记账，items=[[名称, 金额]…]，value=合计数字）
      | ring（打卡，value=天数）| bars（柱图，value=大数字，items=[一行说明]）| feed（卡片流，items=[卡片标题…]）；
      可选 images（与 apps 对齐的 images 键数组，null 表示不用；有图时那台屏幕显示真实截图，长图缓慢下滑）；
      focus（被讲的是第几台，0 起，默认最后一台）、note（被讲那台旁边的一行中文）、focusAt（相对帧，默认 120）。
默认时长 210 帧（focusAt 120 + 前移 26 + 标注 20 + 停留）；150–240 都可以。
```

最小调用示例（完整可运行版在 `examples/fx/phoneRow.json`）：

```json
{
  "type": "phoneRow",
  "f0": 0,
  "f1": 210,
  "x": 60,
  "y": 20,
  "w": 1800,
  "h": 920,
  "apps": [{"name": "记账本", "kind": "list", "value": 1284, "items": [["咖啡", "$4.5"], ["打车", "$12"], ["超市", "$46"], ["房租", "$900"]]}, {"name": "打卡日历", "kind": "ring", "value": 21}, {"name": "睡眠记录", "kind": "bars", "value": 7.5, "items": ["多睡 40 分钟"]}, {"name": "菜谱助手", "kind": "feed", "items": ["番茄牛腩", "香煎三文鱼", "牛油果吐司", "咖喱鸡饭"]}],
  "focus": 3,
  "focusAt": 120,
  "note": "月订阅收入 9800 美元"
}
```

## promptBox

讲“只给AI打了一句话/一段提示词就出了结果”：磨砂玻璃输入条展开成问题框，中文提示词逐字打出，按下发送，下方结果卡（落地页/定价/样图/文字，或 img 吃真实截图）依次亮起，被讲的那张最亮

- 分组：界面　搭素材：叠加、垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`prompt`

参数：

```text
x, y, w, h（元素框）；prompt（中文提示词，必填；可写 \n 手动换行，自动折行时标点不放行首）；results（结果卡数组：字符串或 { title, img?, kind? }，kind = page | price | image | text）；
      focus（最亮的结果卡下标，默认中间那张）；时间参数都是相对 f0 的帧数：typeAt（开始打字，默认 32）、typeSpeed（每个字几帧，默认按字数自动）、
      sendAt（按发送，默认打完后 10 帧）、resultAt（第一张结果亮起，默认 sendAt+16）。
全部状态只由帧号决定：不用时钟、不用 Math.random；贴图只在“打到第几个字 / 显影到第几档”变化时重画（结果只取决于帧号）。
```

最小调用示例（完整可运行版在 `examples/fx/promptBox.json`）：

```json
{
  "type": "promptBox",
  "f0": 0,
  "f1": 180,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "prompt": "帮我做一个给海外养猫人用的宠物头像网站，\n按月订阅，先出落地页",
  "results": [{"title": "头像样图", "kind": "image"}, {"title": "落地页", "kind": "page"}, {"title": "订阅定价", "kind": "price"}],
  "focus": 1
}
```

## scheduleCal

讲“AI 每天/每周按时自己把活干完”：斜放的石墨实体月历上，排了任务的日子按日期一格格亮起打勾（之后的排期只留暗点），镜头推近被讲的那一天，这格抬起长成磨砂玻璃卡，列出当天自动完成的 2–3 件事，其余暗一档

- 分组：界面　搭素材：叠加、垫底　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`day`、`tasks`

参数：

```text
x,y,w,h；days（排了任务的日期数组，如 [1,2,3,4,7,…]；不写 = 每天）；day（被推近展开的那一天，也是“今天”，之后的排期只留小点）；
  tasks（当天自动完成的事，2–3 行中文，最多 4 行）；
  可选：month（月历左上角的月份，如“十二月”，不写不画）、start（1 号是周几，0 = 周一 … 6 = 周日，默认 0）、ndays（本月天数，默认 31）、
        time（卡上日期右边的运行时刻，如“07:00”）、focus（开始推近的整片帧号，默认 f0+104）、fill（卡宽占元素框宽的比例，默认 0.58）。
搭素材：叠加（画布透明，放在素材留白一侧）或垫底（素材压暗虚化，元素居中）。
```

最小调用示例（完整可运行版在 `examples/fx/scheduleCal.json`）：

```json
{
  "type": "scheduleCal",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "month": "十二月",
  "start": 1,
  "ndays": 31,
  "days": [1, 2, 3, 4, 7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 28, 29, 30, 31],
  "day": 17,
  "time": "07:00",
  "tasks": ["抓取三个平台新评论 412 条", "挑出 10 个选题写成清单", "推送到运营群"],
  "focus": 104
}
```

## sketchToSite

讲“上传一张草图 / 截图，AI 直接生成网页”：左边深色描图纸上手绘线稿一笔笔画出，右边石墨网页窗口；线稿区块逐块抬起、弧线飞进窗口对应槽位并长成精致区块（中文文案、样图、卖点、价格），细线连起对应关系；被讲的那块最亮，全部落位后网页转正成为主角。可吃素材（img = 草图照片或截图）

- 分组：界面　搭素材：垫底、吃素材　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`blocks`

参数：

```text
x, y, w, h；blocks（区块数组，自上而下，2–6 块：{ kind, text: [...], r? }）：
    kind = nav（text: [产品名, 按钮字]） | hero（[大标题, 副标题, 按钮字]） | cards（[卖点1, 卖点2, 卖点3]）
         | price（[主价格, 说明, 次价格?, 次说明?]） | text（[小标题, 一句说明]）；
  可选：img；focus（全部落位后保持最亮的区块下标，默认 1）；start（第一块抬起的相对帧，默认 44）；step（相邻两块间隔帧，默认 24）。
逐帧状态只由帧号决定：不读时钟、不用 Math.random（种子随机）；草图贴图只在“画到第几笔”变化时重画，可正反 seek。
搭素材：整屏（抽象讲“草图 → 网页”）或垫底（素材压暗虚化）；吃素材见上。
```

最小调用示例（完整可运行版在 `examples/fx/sketchToSite.json`）：

```json
{
  "type": "sketchToSite",
  "f0": 0,
  "f1": 210,
  "x": 100,
  "y": 30,
  "w": 1720,
  "h": 880,
  "blocks": [{"kind": "nav", "text": ["头像工坊", "免费试用"]}, {"kind": "hero", "text": ["一张自拍", "生成整套职业照", "立即生成"]}, {"kind": "cards", "text": ["40 种风格", "2 分钟出图", "可商用"]}, {"kind": "price", "text": ["29 美元", "一次 100 张", "9 美元", "试用 10 张"]}],
  "focus": 1
}
```

## sourceDigest

讲AI搜遍各平台帖子/网页/评论、汇总成一句结论：十几张石墨来源小卡（平台小图标+平台泛称+一句原话）从四周飞入围着一颗磨砂玻璃球排开，被一张张越来越快地吸进球心（字先熄、压扁成亮片），球里薄片绕转；吞完后球吐出一张磨砂玻璃结论卡迎向镜头成为主角（宋体渐变结论+要点+来源缩略和一行小字），球退暗。和 glyphGather 区分：素材是来源卡不是字；和 demandPile 区分：动作是吸进去再吐出来

- 分组：界面　搭素材：垫底、叠加　帧号：整片
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`sources`、`result`

参数：

```text
x,y,w,h；sources（来源数组，每项 "平台泛称｜一句原话" 或 [平台, 原话]；原话 ≤ 9 字最好，循环填满全部卡）；result（结论卡大字，一句）；
  可选：points（结论卡要点，1–3 行，每行 ≤ 14 字）、note（卡底一行小字，写字幕里没有的新信息，如“汇总 14 个来源 · 2,316 条讨论”）、
        n（来源卡总数，10–14，默认 14；前 10 张先排开，其余从画外补位）、absorb（开始吸的整片帧号，默认 f0+44）、
        out（结论卡开始吐出的整片帧号，默认最后一张吸完后 4 帧，约 f0+146）、seed（默认 7）、fill（结论卡宽占元素框宽的比例，默认 0.6，带 img 时 0.74）、
        img（结论卡右侧嵌一张产品截图；input.json images 的键）。
平台图标按平台名里的字自动选：视频 / 直播 / 播客 → 播放三角；新闻 / 博客 / 长文 / 文章 / 报道 → 文字行；评价 / 测评 / 商店 / 评分 → 小柱图；其余 → 头像。
时长建议 220–240 帧（排开 ~44 帧，吸 ~100 帧，吐出 + 停留 ≥ 80 帧）。
搭素材：垫底（素材压暗虚化，元素居中，常用 x 160 y 30 w 1600 h 900；框窄于 1500 时卡片整体往里收）为主；也可整屏单独出现在章节转折处。
```

最小调用示例（完整可运行版在 `examples/fx/sourceDigest.json`）：

```json
{
  "type": "sourceDigest",
  "f0": 0,
  "f1": 232,
  "x": 160,
  "y": 30,
  "w": 1600,
  "h": 900,
  "sources": ["论坛帖｜上线三个月月入两万刀", "短视频评论｜九块九一个月我也付了", "问答社区｜成本主要是显卡费", "应用商店评价｜出图快就是贵一点", "博客长文｜七成用户来自搜索", "新闻报道｜同类产品超过两百个", "社群聊天｜情侣头像卖得最好", "播客｜创始人一个人做的", "测评视频｜比同类便宜一半", "论坛帖｜退款率不到百分之三", "问答社区｜别做通用的做细分", "短视频评论｜宠物头像也想要", "博客长文｜投放两周就回本", "社群聊天｜已经有人在抄了"],
  "result": "细分头像赛道，还有空位",
  "points": ["情侣、宠物头像需求最旺", "九块九包月最好卖"],
  "note": "汇总 14 个来源 · 2,316 条讨论",
  "absorb": 44
}
```

## templateGrid

讲模板市场、挑一个现成模板一句话改成自己的生意：5×3 石墨实体模板墙，柔光扫过停在一张，它飞到前景放大成完整网页，一条柔光线自上而下把标题/副标题/卖点/配图/配色改写成新的（版式不变），其余退暗；img 可让改写后的页换成真实截图

- 分组：界面　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`、`from`、`to`

参数：

```text
x, y, w, h（元素框）；from（原模板：字符串 = 标题，或 { title, sub, items:[三个卖点] }，必填）；to（改写后，同上，必填）；
      focus（被选中的卡在墙里的下标 0–14，按行从左到右，默认 8）；img（可选，改写后的真实截图）；
      时间参数都是相对 f0 的帧数：pickAt（选中，默认 40）、zoomAt（开始飞到前景，默认 52）、rewriteAt（开始改写，默认 98）。
全部状态只由帧号决定：不用时钟、不用 Math.random（种子随机）；卡面贴图只在“改写进度 / 反光位置”变化时重画，结果只取决于帧号。
```

最小调用示例（完整可运行版在 `examples/fx/templateGrid.json`）：

```json
{
  "type": "templateGrid",
  "f0": 0,
  "f1": 210,
  "x": 260,
  "y": 30,
  "w": 1400,
  "h": 900,
  "from": {"title": "瑜伽小班约课", "sub": "线上小班 · 每周三节", "items": ["直播小班", "课表预约", "会员月卡"]},
  "to": {"title": "宠物头像订阅", "sub": "上传照片 · 一分钟出图", "items": ["九种画风", "批量出图", "按月订阅"]},
  "focus": 8
}
```

## variantWall

讲AI一键生成大量营销图、多尺寸多风格变体：一张原图（石墨实体卡，最亮）在中间，镜头拉远，四周一圈圈长出它的变体（同一产品换背景/构图/裁切/中文卖点，瀑布流排成16:9到9:16不同比例），弧面墙越外越暗；右下无底板读数随长出的卡数数到 num；img 可让原图和变体都用真实产品图

- 分组：界面　搭素材：垫底、吃素材　帧号：相对
- 必填：`type`、`f0`、`f1`、`x`、`y`、`w`、`h`

参数：

```text
x, y, w, h（元素框）；num（最终张数，可选，如 126）；unit（数字下面一行中文，可选，如 "张投放图 · 6 种尺寸"）；
      img（可选，input.json 里 images 的键：原图和全部变体都用这张图，按变体换裁切和色调；元素上同时写 "images": [键]）；
      words（可选，变体卡上轮换的中文卖点数组，2–6 字最好）；seed（可选，排布随机种子，默认 7）；
      时间参数（相对 f0 的帧数）：growAt（第一圈开始长，默认 30）、ring（相邻两圈间隔帧，默认 20）。
搭素材：垫底（素材压暗虚化，元素居中铺满）或整屏独立；吃素材（img = 本案产品图或截图）。
全部状态只由帧号决定：不用时钟、不用 Math.random（种子随机）；卡面贴图在 build 里一次画好，update 只改位置、透明度、亮度。
```

最小调用示例（完整可运行版在 `examples/fx/variantWall.json`）：

```json
{
  "type": "variantWall",
  "f0": 0,
  "f1": 210,
  "x": 0,
  "y": 0,
  "w": 1920,
  "h": 930,
  "num": 126,
  "unit": "张投放图 · 6 种尺寸"
}
```

