# 风格变体：深色玻璃拟态（新风格，2026-12-08）

状态：**常用风格，已用于生产**（2026-12-08 定稿）。参考方向：深灰 3D 环境 + 玻璃卡 + 细连线 + 打字 + 玻璃胶囊。

## 为什么像玻璃（否掉过的 v01 = 重模糊磨砂片）

1. **几乎不糊**：模糊 ≤1.6px，透过去要看得清背后的方块。
2. **边缘折射**：SVG 位移贴图做圆角矩形边缘透镜（`backdrop-filter: url(#filter)`），边缘把背后画面弯过去，RGB 三通道错开 6%/12% 出轻色散。
3. **背后有受光实物**：Three.js 深色圆角方块阵 + 顶部聚光 + 雾 + 镜头连续游走。平背景上玻璃出不来。
4. **不对称边光**：左上亮（白 95%）→ 右下弱（55%），角度随时间慢转；顶部 1.5px 内高光、底部 1.5px 内暗边、内发光，外投影厚。
5. **入场扫光**：一道斜光从卡面扫过（33 帧）。
6. **包装元素同一光向**：胶囊、图标、按钮、圆点都要顶部高光、底部暗边、投影，光从左上来。

## 参数

| 件 | 值 |
|---|---|
| 底 | `#040405`；方块 0.84 圆角 0.2，金属 .4 粗糙 .42，色 #868990；聚光 215；雾 FogExp2 .06；画布 blur 1.3px + brightness .9；暗角 |
| 玻璃卡（card） | 底色 rgba(14,14,17,.26)；位移 scale 90、边宽 46；blur 1.6；亮度 ×1.12 |
| 托盘（tray，白纸原文卡背后） | scale 60、边宽 30、blur 1.1；比白卡大 14px |
| 胶囊（chip） | scale 26、边宽 16、blur 0.7；高 46 |
| 字 | 白；次级白 66%；落在底上的字加 `0 2px 14px rgba(0,0,0,.55)` |
| 强调 | 雾蓝→薄荷渐变（品牌色），每帧 1–2 处；白纸高亮薄荷浅底 rgba(120,205,170,.34) multiply |
| 状态点 | 绿 #5be08e 径向渐变 + 外发光 |

## 怎么用

- 公共件：`assets/glass/glass.tsx`（Remotion 组件，用在你自己的 Remotion 工程里：`GlassGround`、`Glass`、`GlassTray`、`GlassChip`、`GMark`、`GSourceTag`、`GlowDot`），文件头有硬规则。
- 动态底：`assets/glass/ground.html` + `render_ground.mjs`（Playwright 逐帧，帧数＝整片帧数+10，按成片帧号对齐）：`node assets/glass/render_ground.mjs "" <本案>/素材/glass/frames 30 <秒数>`，再用 ffmpeg 把 `f_%04d.jpg` 合成 `ground.mp4`。
- 自己写单页 HTML 样张时，Playwright 要用 page.route 供文件（ES module 不能走 file://），写法照 `render_ground.mjs`。
- 一亿包装版成片层（字幕/角标）：镜头不写 `light`，按深色底默认白字。

## 硬规则（踩过的坑）

- **祖先层不能有 opacity<1、filter（含 blur(0px)、brightness(1)）、mask、clip-path、mix-blend-mode**，否则 backdrop-filter 读不到背后、折射消失只剩底色。淡入淡出用 Glass 的 `o` 参数；组件里 blur 为 0 时输出 `'none'`。
- 报道原文、截图这类证据保留白纸卡，背后垫玻璃托盘；大段小字不直接放毛玻璃上。
- 节制：每帧一块主玻璃，胶囊做配角，不满屏都是玻璃（做多了就是 2021 年 Dribbble 式 AI 味）。
- Chrome / chrome-headless-shell（Remotion 用的）都支持 `backdrop-filter: url()`，已实测。

## 踩过的坑（实做）

- 白纸卡不能半透明淡入/压暗（深色底上变脏灰块）→ 不透明 + 黑层压暗、擦出。
- 长渐隐遮罩 → 改成玻璃窗内硬裁。
- 样张 v01 被否：“有一点模糊的感觉，没有那种玻璃的光影感，也不是那种真实的透明玻璃。而且我们包装元素上也是有光影感觉的”；背景要深色。
