# 风格变体：白底科技（测试中）

状态：**测试**（2026-12-04 起）。先出样张给负责人看，认可后再做整片；转正前不改默认风格（银河玻璃）。

## 长什么样

- 白底 + 浅网格 + 浅灰电路走线 + 跑动的橙色脉冲点（动态底，整片按成片时间对齐，切镜连续）。
- 文字近黑 #1D1D1F，次级 #6E6E73；强调只用一种橙渐变 #F7882F→#EE5A36，每帧 1–2 处。
- 不加底框面板、不压暗、不用灰蓝；截图做白卡投影浮在网格上。
- 圆角卡/胶囊/截图加科技描边：发丝边常驻 → 入场一段橙光沿边走一圈（start+4..+40）→ 落定橙渐变细边 + 底边两端渐隐的橙光。每帧只一张主卡亮橙边；不发光、不加角标英文编号。参考 Raycast / Linear（assets/white-tech/描边参考.md）。
- 实拍/游戏画面照常全屏，字幕白字描边；白底镜头字幕近黑无描边、来源角标深灰贴屏幕顶。
- 否掉过的：莫兰迪（“都很丑”）、绿渐变（“不要这种渐变绿的”）、灰蓝带底框（“太AI味了”）。

## 怎么做

1. **动态底**：用插件里的手绘引擎（doodle-broll）渲染：`cd ${CLAUDE_PLUGIN_ROOT}/skills/doodle-broll/engine && node tools/doodle.mjs --spec ${CLAUDE_PLUGIN_ROOT}/skills/yiyi-packaging/assets/white-tech/spec_ground.json --style tech-mint --set ground.color=#ffffff --set ground.grid=#f0f0f0 --set ground.trace=#e8e8e8 --set ground.pulse=#F07A2E --out <案>/素材/手绘/white/ground.mp4`（spec 里 frames 改成整片帧数+10）。
2. **一亿包装版场景**（本 Skill 2.8.2 起支持）：白底镜头写 `"bg": "white", "light": true`，media 第一项垫 `{"kind":"video","asset":"gnd","src_in": f0/30,"mode":"full",...}`（按成片时间对齐）；截图卡 `radius 18`、`filter: drop-shadow(0 18px 40px rgba(29,29,31,.14))`、`"tech": true`。
3. **Shotcraft 段**：`theme_mode.ts` 设 `'W'`；theme 用 assets/white-tech/shotcraft_theme.tsx（THEMES.W、`TechFrame`、`GroundBg` + `GROUND_OFF` 按本片各段起点重填）；段内规则见 assets/white-tech/BRIEF_W.md。
4. **手绘段**：tech-mint 加 `--set ground.color=#ffffff ... --set ground.pulse=#F07A2E`，填色改暖浅色（fills.cloth/both/wood/screen/card/gavel 换成米白、浅杏这类暖浅色）。
5. PR 层：白底镜头撤掉胶片灰尘、光斑这类发光叠层。

