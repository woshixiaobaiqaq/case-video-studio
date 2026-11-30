# 萤火：组件

运行时 `M` 提供基础件，组件库 `C` 提供成品组件。所有帧号都是整片绝对帧（30fps）。示例写法见 `examples/demo-segment/plan.js`（中性示例）。

## 选型：口播语义 → 组件

| 口播在说 | 用 | 强调物怎么走 |
|---|---|---|
| 产品名、关键词、短判断 | `M.text`（遮罩上推） | 无，或配合下划线 |
| 旧方式 vs 新方式、步骤耗时对比 | `C.scanTable` | 黄色扫描线扫过新方式一行，逐格点亮，留进度线，结果弹簧落定 |
| 几个选项 / 模式 / 档位 | `C.selector` | 黄色指示块跟着口播滑到当前项；可 `morph` 交给下一个组件 |
| 尺寸、比例、刻度、精确 | `C.ruler` | 接住上一个指示块压成的细线，刻度从中心向两边出现 |
| 段落切换（谁做的、为什么、怎么赚钱） | `C.chapter` | 大字建立 → 缩成下一镜左上角角标，下划线变成竖条 |
| 读原文 / 网页 / 文章里的证据 | `C.docMarks`（挂在图片 media 的 `marks`） | 一条高亮按口播在原文里移动，离开处留细线；相机同步推近 |
| 几个人 / 几个方案 / 几个角色 | `C.picker` | 同一个黄框在卡之间移动，未选中变暗；`'all'` 时张开包住全部 |
| 段落结论 | `C.lockup` | 多行大字上推，关键词用强调色，指定时刻在关键词下画线 |
| 来源 | `C.tag` | 无（小、半透明、晚于主体出现） |

## 参数

### `M.text(o)`
`{ text | parts:[[字符串, 颜色?]], x, y, size, font:'Heavy'|'Medium', align:'left'|'center', f0, f1, at, stagger=1.5, dur=14, ls='-0.01em', shadow?, exitAt?, tx?, ty?, scale?, colorFn? }`
`tx/ty/scale` 可以是数字或 `M.track([...])`；`align:'center'` 时 `x` 是中心。

### `C.tag({ text, x, y, f0, f1, at=f0+10 })`

### `C.scanTable({ x, y, w=1000, labelW=230, resultW=230, headers, rows, f0, f1 })`
`headers`：n 个步骤列 + 1 个结果列。`rows`：
- `{ kind:'muted', label, cells, result, dimAt? }`：旧方式行，`dimAt` 起 12 帧变暗到 .3。
- `{ kind:'sweep', label, cells, result, enterAt, sweep:[s0,s1], resultAt? }`：新方式行；扫描线 `s0→s1`（move），经过格子中心即点亮；结果默认在 `s1+1` 弹簧落定。
表高 = `78 + 行数×118 − 2`。

### `C.selector({ cx, cy, w=720, h=104, options, picks, exitAt, morph?, size=42 })`
`picks[0]` 是出现时刻，`picks[k]` 是切到第 k 项的口播时刻（移动从 `picks[k]-2` 到 `picks[k]+8`）。`exitAt` 起 6 帧淡出容器与文字。`morph:{ at, rect:[x,y,w,h], f1 }`：指示块在 `at→at+18` 变形到 `rect`，常用于交给 `C.ruler`。返回 `{ indicator, seg }`。
最小间隔：两次 pick ≥ 10 帧；`exitAt` ≥ 最后一次 pick + 10。

### `C.ruler({ rect, ticks=10, ticksAt, label?, labelY, labelSize=128, labelAt, f0, f1 })`
`rect` 与上游 `morph.rect` 相同即可无缝接住。

### `C.chapter({ text, size=150, cx=540, y, at, f0, f1, demote:{ at, dur=16, x, y, scale } })`
`f1` 设到下一镜结束，角标就跟着进下一镜。建议 `demote.at ≥ at + 22`（下划线画完）；更早时自动提前收尾。

### `C.docMarks({ rects, seq })` → 传给图片 media 的 `marks`
`rects` 用原图像素坐标 `[x,y,w,h]`；`seq:[[帧, rect序号], ...]`：第一项出现（宽度 10 帧展开），之后每项 12 帧移动过去。相机关键帧建议跟随当前 rect。

### `C.picker({ x, y, w, h, gap, items:[[名称, 角色]], enterAt, picks:[[帧, 序号|'all']], f0, f1 })`
卡片逐张上推（错峰 3 帧）。黄框相邻移动 12 帧、跨卡或 `'all'` 14 帧。

### `C.lockup({ lines:[{ parts, at }], x, y, size=168, leading=180, f0, f1, underline?:{ line, part, at } })`
下划线位置按实际字形测量，不用手填坐标。

## 镜头（`M.scene`）

`{ id, f0, f1, capY=1238, shadeTop?, media:[...] }`；media：
- 视频：`{ kind:'video', dir, count, box:[x,y,w,h], radius?, framed?, enter?, filter? }`，帧序列 `00001.jpg` 起。
- 图片：`{ kind:'image', src, iw, ih, box, radius?, framed?, camera:[[帧,[x,y,w,h],缓动?]], enter?, marks? }`；相机矩形宽高比必须等于 `box` 宽高比。
- `enter`：`{ type:'rise', at }`（面板）或 `{ type:'settle', at }`（硬切后的整屏素材）。
