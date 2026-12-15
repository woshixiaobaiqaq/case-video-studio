# 一亿包装版：元素与镜头字段

> 2.4.0：本页上半是 1.x 的旧件（金属字、章节卡、气泡、胶囊、海报、印章等），不符合现行审美，横版新案不用；效果库见 [效果参数手册](fx-params.md)。

所有帧号都是整片绝对帧（30fps）。坐标是画布像素（2.0.0 起默认横版 1920×1080；竖版兼容案是 1080×1920）；带 `x,y` 的元素多数以 (x,y) 为中心（`chapter`、`tag`、`timeline`、`bignum`、`matrix`、`bar` 除外）。默认入场：`bar / matrix / timeline / bignum / chapter / tag / vcards` 无整体入场，其余 `pop` 弹入；可写 `enter:'drop'`（从上落下）或 `'none'`。离场：元素结束帧不是镜头切点时，最后 6 帧淡出并轻微缩小。

## 镜头 `scenes[]`

`{ id, f0, f1, bg, capY, chapter?, whip?, media:[...] }`

- `bg`：`dots`（点阵）/ `black` / `magenta`（暗红斜切）/ `cream`（米色）/ `bars`（彩条）。
- `chapter:true`：章节镜头（不加底部压暗）。`whip:true`：本镜头前 7 帧甩镜进入。
- 镜头首尾相接，第一个从 0 开始，最后一个结束于 `frames`。

media：
- 视频：`{ kind:'video', asset, src_in(秒), mode, box:[x,y,w,h], radius?, border?, filter?, crop_y?, crop? }`。`mode` 取裁切模式（见输入合同），`crop` 可直接给 `[x,y,w,h,输出w,输出h]`。
- 图片：`{ kind:'image', asset, box, camera:[[帧,[x,y,w,h]],...], radius?, border?, highlights?:[[帧,[x,y,w,h]],...], hl?:'marker'|'marker_dark'|'box' }`。相机矩形用原图像素，宽高比与 `box` 一致；高亮用原图坐标，跟相机一起运动，8 帧从左到右画出。
- 全屏素材（高 ≥1500）自动加底部压暗，保证字幕可读。

## 元素 `elements[]`

| type | 参数 | 说明 |
|---|---|---|
| `chrome` | `text, en?, x, y, size, sparkle?` | 金属斜体标题，高光 26 帧扫过；`sparkle` 加闪点 |
| `chapter` | `text, en` | 章节卡（全屏光环 + 半调网点 + 金属大字），配 `chapter:true` 的镜头 |
| `bubble` | `text, en, color, x, y, r` | 玻璃气泡，轻微上下浮动 |
| `chip` | `text, en?, color, x, y` | 一行信息胶囊 |
| `numcard` | `title, en, value, note?, x, y, w, small?` | 数值卡；`small` 用于并排三张 |
| `bar` | `x, y, w, header?:[3列], rows:[{ f0, label, en, color, dim_at?, cells:[{ f, text, kind:'hand'|'ai'|'chip' }], pill?:{ f, text, color } }]` | 主线状态条；行在 `f0` 出现，格子在 `f` 点亮，`dim_at` 起整行变灰 |
| `vcards` | `x, y, w, h, gap, cards:[{ title, en, role, icon, f0 }], states:[[帧,[on|dim|lit,...]],...]` | 概念竖牌，按 states 点亮 / 变灰 |
| `poster` | `text, en, x, y, w, h` | 复古红色海报卡，微倾斜 |
| `stamp` | `text, x, y, rot` | 红色印章，砸下后轻抖 |
| `pip` | `img:'icon', x, y, d` | 圆形画中画（用 input 的 `icon`） |
| `strike` | `text, x, y, fs` | 文字在 `fs` 帧被红线划掉 |
| `timeline` | `x, y, w, items:[{ f, date, text }]` | 时间轴，节点逐个弹出 |
| `bignum` | `num, unit, en?, badge?` | 全屏半调大数字海报（原 `poster12`）；配 `cream` 底 |
| `matrix` | `x, y, w, header:[3], rows:[{ f0, who, step, ans, color }], pulse` | 3D 倾斜总结矩阵；`?` 格在 `pulse` 帧后脉冲 |
| `button` | `text, x, y, fp` | 红色立体按钮，`fp` 帧按下并扩散光环 |
| `tag` | 由 `input.tags` 自动生成 | 来源角标，贴在该镜头第一块 media 左上角 |

## 效果库（3D 元素和全部效果）

2.4.0 起，效果库 50 个效果（含原来的 `explode3d`、`bars3d`、`globe3d`、`callout`）的参数统一写在 [效果参数手册](fx-params.md)，怎么调用见 [调用说明](how-to-call.md)。原来这一节里“暗红峰值柱”“彩色胶囊标签”“高亮黄弧线”等说法已作废。
