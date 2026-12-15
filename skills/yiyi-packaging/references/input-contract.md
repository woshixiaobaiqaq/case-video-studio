# 一亿包装版：输入合同

## 进入制作前必须有

| 输入 | 要求 |
|---|---|
| 本案绑定 | 唯一案例目录（由主流程 `case_init.py` 建），按主流程 `case_state.py` 的状态推进 |
| 文案、配音、字幕 | 已确认；字幕 cue 以最终配音为准，帧号 = 秒 × 30 |
| 素材 | 真实素材已登记来源、SHA-256、源区间和语义用途 |
| 包装映射表 | 设计批准前给负责人看过（见 SKILL.md 第 2 步）；每行写段落、口播、配的 B-roll、效果类型、搭法、为什么（1.4.0） |
| 风格字段 | `style_id=yiyi-packaging`、`style_version=2.0.0`、`layout_id=yiyi-packaging-1920x1080-v2`（竖版兼容案用 `yiyi-packaging-1080x1920-v1`）、`caption_profile_id=yiyi-packaging-caption-v1` |

## `input.json`

```json
{
  "schema": "yiyi-packaging-input/1",
  "canvas": "landscape",
  "fps": 30, "frames": 2247,
  "sources": { "v1": "素材/xxx.mp4" },
  "images":  { "doc": "素材/网页截图.png" },
  "icon":    { "image": "doc", "crop": [x0, y0, x1, y1] },
  "crops":   { "full": [0, 0, 1920, 1080, 1920, 1080] },
  "audio":   "配音/mix.wav",
  "captions": [{ "f0": 0, "f1": 45, "text": "……" }],
  "scenes":   [ ... ],
  "elements": [ ... ],
  "tags":     { "S01": "TikTok @xxx" },
  "basis":    "本案包装映射表路径"
}
```

- `canvas`：`"landscape"`（1920×1080，默认，可省略）或 `"portrait"`（1080×1920，旧竖版案例重建时必须写）；也可写 `[宽, 高]`。所有 `box`、`x/y/w/h`、`capY` 都是这个画布上的像素。
- 路径可以是绝对路径，也可以相对 `input.json` 所在目录。
- `icon` 也可以写 `{ "path": "图标.png" }`；不用 `pip` 时可以省略。
- `tags` 的值会显示成“来源 xxx”。
- 字幕不能重叠；镜头必须连续覆盖 `0 … frames`。构建前会校验，不合格直接报错。
- 2.6.0 账号底开关（只在横版生效）：
  - 媒体写 `"card": true`：截图/网页/新闻自动展开成“自身虚化垫底 + 圆角白卡投影”，卡片框 `[240,40,1440,810]`，不用写 `box`；同镜头的 `callout` 照整屏坐标写，构建时跟着卡片缩放（callout 上写 `"card": false` 可关掉）。
  - 媒体写 `"backdrop": true`：垫底虚化，默认铺满画布，滤镜统一 `blur(18px) brightness(.38) saturate(.85)`。
  - `stylize` 用浅色截图且没写 `palette`/`paper`：自动换深底金点调色板，去掉 `crt` 段。

```json
{ "id": "S02", "f0": 202, "f1": 288, "media": [
  { "kind": "image", "asset": "news", "card": true, "camera": [[202, [200, 380, 1440, 810]]] } ] }
```

## 浅色渐变叠加

新案把 `glassCard`、`glyphGather`、`ribbon3d`、`bars3d` 叠在亮色、清晰的实拍视频、产品演示、截图或真实图片留白上时，在对应元素写 `"appearance": "pastel-overlay"`。位置和尺寸仍按本镜素材确定。例如下列比例适合左侧留白较多的亮色素材。

```json
{
  "type": "ribbon3d",
  "appearance": "pastel-overlay",
  "f0": 120, "f1": 225,
  "x": 1180, "y": 120, "w": 660, "h": 300,
  "values": [0, 16, 32, 49, 81, 123],
  "title": "下移", "valueText": "123 px"
}
```

- `glassCard` 采用浅玻璃和渐变文字，可用原参数绑定真实图。 `glyphGather` 的 `colors`、`ribbon3d` 的 `ramp` 和 `peakColor`、`bars3d` 的 `color` 可按本期配色指定；省略使用雾蓝到薄荷绿的默认值。
- `bars3d` 双柱要分列呈现单位时，每个 `label` 可填 `名称\n数值＋单位`，省去重复的 `title`、`en` 和 `valueText`。
- 内置字色为较深的蓝绿渐变。落位前先看素材亮度，选读数清楚的真实留白。
- 「步骤框」写 `callout`，按素材定位 `items` 的锚点和标签位置，`color`、`lineColor` 用 `#1f6f6a`，字用白色。它使用常规引线标签。
- 其他库效果按目录选可透明叠加的组合，去掉外置暗卡，把渐变配色和文字对比写进映射表。强不透明环境类可沿用各自的分屏或转场方式。

## 裁切模式 `crops`

格式 `[x, y, w, h, 输出w, 输出h]`。按画布取默认值。

横版画布（默认值针对 1920×1080 横版源）：

| 模式 | 默认 | 用途 |
|---|---|---|
| `full` | `[0, 0, 1920, 1080, 1920, 1080]` | 铺满全屏 |
| `half` | `[480, 0, 960, 1080, 960, 1080]` | 左右分屏的一半（取源画面中间） |
| `window` | `[0, 0, 1920, 1080, 1280, 720]` | 缩小的窗口，配 `border`、`radius` |
| `blur` | `[0, 0, 1920, 1080, 960, 540]` | 垫底虚化（再加 filter） |

源不是 1920×1080（比如竖版手机录屏、4K）时，在 `crops` 里覆盖，或在单个 media 上写 `crop`。

竖版画布（`"canvas": "portrait"`，默认值针对 1080×1920 竖版源，顶部、底部常有烧录字）：

| 模式 | 默认 | 用途 |
|---|---|---|
| `full` | `[172, 380, 736, 1080, 1080, 1584]` | 满幅上区素材（下方留给字幕与状态条） |
| `band` | `[0, 540, 1080, 810, 1080, 810]` | 4:3 横条 |
| `tall` | `[211, 330, 657, 1300, 470, 930]` | 并排竖窗 |
| `blur` | `[0, 0, 1080, 1920, 540, 960]` | 章节卡背景（再加 filter 模糊） |

其他构图：在 `crops` 里覆盖，或在单个 media 上写 `crop`、`crop_y`。素材不够长时末帧冻结，构建会给出警告；正式片不应出现。

## 构建产物

```
run_vNN/
  index.html  plan.json
  runtime/    engine.js  style.css（来自 Skill，勿改）
  assets/     字体、mix.wav、图片 jpg、icon.png、frames/<镜头>_<序号>/00001.jpg…
```
