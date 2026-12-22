# 一亿·黑白金高定活剪引擎 (`pro-monochrome-gold/`)

为高质感中文案例口播打造的**可编程活剪导演引擎**（支持横版 `1920×1080` 与竖版 `1080×1920`），把**物理级 PBR 3D 倒角金属字 + 双中性实景世界 + 2.5D 透视运镜 + 物理滚轮数字 + 多元化数据可视化**融合进同一套无黑盒导演舞台。

## 为什么不用死模板
- 甩掉预烘焙黑盒 `.mov` 贴图和纯 CSS `text-shadow` 假偏移艺术字，每一拍按口播逐字时间轴错峰编排；
- 渲染前必须先出 12–20 镜关键静帧网格预检；渲染后必须带声全程实看成片 MP4，把黑闪、残余外文字幕、重叠、错拍全部直接修清再交付。

## 包含文件

| 文件 | 作用 |
|---|---|
| `metal3d_text.py` | 距离场 PBR 3D 倒角拉丝金属汉字生成器（`titanium` 冷钛银 / `champagne_gold` 香槟铂金），2x 超采 RGBA PNG |
| `pro_runtime.js` | 浏览器端零依赖动效原语：`cam25dTransform`（2.5D 空间运镜）、`rollingFlipBox`（垂直 0–9 物理滚轮数字）、`buildCircularGauge`（270° 环形刻度仪表盘）、`buildAcousticTrackSVG`（双轨声学冲击波脉冲仪）、`buildOpticalRings`、`metalImg` |
| `pro_styles.css` | 物理滚轮窗、拍立得相纸、无底框单行字幕与底部星点进度条共享样式 |
| `render_pro.mjs` | 确定性 Playwright + ffmpeg 双路渲染器（`--stills` 抓静帧预检板；并发硬顶 `≤2`，自动清理临时目录） |

## 快速用法

### 1. 生成物理级 3D 倒角拉丝金属大字

```bash
python3 metal3d_text.py --text "AI声纹裁判" --out ./assets/m3d_hero.png --preset titanium --size 152
python3 metal3d_text.py --text "笑着掏钱"   --out ./assets/m3d_gold.png --preset champagne_gold --size 168
```

### 2. 编写逐帧导演舞台 `stage.html`
- 页面暴露 `window.ready`（等待字体与静态图加载完毕）和 `window.renderFrame(f)`（任意帧号 `f` 确定性绘制，正反 seek 一致）；
- 引入 `pro_styles.css` 与 `pro_runtime.js`，用 `cam25dTransform` 驱动所有网页/证据截图，用 `rollingFlipBox` 驱动价格、分数、销量等小数字盒，用 `buildCircularGauge` / `buildAcousticTrackSVG` 替代重复柱状图。

### 3. 先静帧预检，再双路渲染

```bash
# 抓 12 镜关键帧审校排布与荧光笔对齐
node render_pro.mjs --html ./stage.html --stills 22,134,196,428,686,820,1126,1528,1834,1975,2055,2248 --stills-dir ./qc

# 确认无穿帮后渲染有声成片（workers <= 2）
node render_pro.mjs --html ./stage.html --audio ./master.wav --out ./out.mp4 --frames 2474 --width 1080 --height 1920 --workers 2
```

## 五条视觉底线
1. **双中性实景素色体系**：全片背景锁死至多 2 套中性实景空间（深炭 35mm 电影暗调演播厅/双阶石墨影棚 `#0B0C10 × #181A20` + 真实俯拍暖白棉纸手账桌），**严禁大面积饱和蓝/绿/红/紫彩底与彩虹色块**；唯一强调色锁死**冷钛银白 + 香槟铂金 / 柔鹅黄 `#F5EC9D`**。
2. **同类图表不重复**：柱状图全片最多出现 1 次；其余数据/对比按句意换用声学冲击波脉冲仪、270° 环形刻度仪表盘、双窗建筑放大镜或纸面渗纸荧光笔。
3. **小数字与卡片图标全动效**：所有价格框、计分框、销量框用 `rollingFlipBox` 物理滚轮滚转落位（分母 `/100` 稳锁）；卡片内图标逐帧律动。
4. **素材证据页必用 2.5D 透视运镜**：所有网页、应用商店、文档证据页通过 `cam25dTransform` 呈现立体微倾与随角移动的接触投影，告别扁平贴图。
5. **零底框、零装饰英文、零残余外文**：文字无矩形底框/彩色胶囊/糊黑阴影；不加无信息英文副标；外语录屏切净底部原字幕。
