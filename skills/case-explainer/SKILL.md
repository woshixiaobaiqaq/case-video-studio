---
name: case-explainer
description: 案例口播视频剪辑主流程：从一份定稿口播稿和真实素材，做到可发布的横屏成片 + 双平台发布文案。管建案例、素材清单、风格选择卡、设计卡、负责人批准闸门、配音（火山豆包语音，音色读个人配置）、字幕对齐、背景音乐混音、渲染、三层 QC、审片包和交付。用户说“做一条案例视频 / 产品案例口播 / 用 case-video-studio 剪 / 把这篇稿子做成视频”时使用；具体包装风格交给 yiyi-packaging、sujian、yinghuo，手绘画面交给 doodle-broll。
---

# 案例口播剪辑主流程 case-explainer

适用：讲一个 App / 网站 / AI 工具 / Skill 的案例口播短视频（视频号、小红书、抖音、B 站横屏）。选题和写稿不在本流程里，本流程从**已定稿的口播稿**开始。

插件目录：`${CLAUDE_PLUGIN_ROOT}`。本 Skill 的脚本在 `${CLAUDE_PLUGIN_ROOT}/skills/case-explainer/scripts/`（下称 `$S`）。
个人配置（音色、语速、目录、混音参数）：`python3 ${CLAUDE_PLUGIN_ROOT}/lib/studio_config.py show`。第一次用先跑 `/case-video-studio:setup`。

## 三条底线（任何情况都不能省）

1. **一个案例一个目录。** 用 `case_init.py` 建；只读本案目录里的文件，不把别的案例的文案、素材、进度、批准带进来。
2. **没有负责人批准，不渲染、不交付。** 设计批准 `DESIGN_APPROVED`、成片接受 `USER_ACCEPTED` 必须由负责人本人给出，用 `case_state.py advance --quote "原话"` 登记；AI 不能替人登记，也不能把“好的”“确实”当成批准——只有明确同意设计/成片的话才算。构建、渲染、交付都经 `case_state.py gate` 执行。
3. **事实和素材必须真实。** 数字按原口径写（MRR、累计、单月不混用，写明时间）；画面用可核验的真实素材，不自造产品界面、收入图或“看起来像”的证据。缺证据就补查、缩窄说法或换题。

## 流程（负责人介入 2 次 + 文稿确认）

| 步 | 做什么 | 产出 | 负责人 |
|---|---|---|---|
| 0 | 建案例 | 案例目录 | 已确认的口播稿 |
| 1 | 素材收集（一轮） | 素材清单.md | — |
| 2 | 风格选择卡 + 设计卡 | 设计卡.md | **① 确认风格和设计 → DESIGN_APPROVED** |
| 3 | 下载裁切素材 | 素材/ | — |
| 4 | 配音 | voice/narration.wav | — |
| 5 | 字幕对齐 | voice/captions.json / .srt | — |
| 6 | 背景音乐混音 | voice/mix.wav | — |
| 7 | 编排、动效、渲染（风格 Skill） | 成片 mp4 | — |
| 8 | QC 三层 | qc/qc_report.md | — |
| 9 | 审片包：成片 + 双平台标题 + 发布文案 | review/ | **② 一次确认 → USER_ACCEPTED** |
| 10 | 交付 | 交付目录 | 负责人自己发布 |

### 0. 建案例

```bash
python3 $S/case_init.py --name "产品名 一句话" --script <定稿口播稿.txt>
```
建在配置的 `cases_root` 下，生成 任务边界.md、文稿.md、素材清单.md、设计卡.md、发布文案.md、voice/script.txt、state.json。负责人确认文稿的原话写进 任务边界.md。

### 1. 素材收集（一轮）

把所有候选素材合成一份 `素材清单.md`，只填 3 列：URL、用途（对应哪句口播）、源区间。**设计批准前只登记，不下载、不裁切。**素材硬要求见 [剪辑规则](references/editing-rules.md#素材)。

### 2. 风格选择卡 + 设计卡

1. **弹风格选择卡**（AskUserQuestion，单选）让负责人选整片风格。选项：
   - `yiyi-packaging` 一亿包装版（现行主力）：横屏，80 个 3D/动效叠在真实素材上 + 0–7 秒开头钩子 + PR 动效层，代码直出 MP4。下面还有一亿风格矩阵，选它后再弹一次风格卡在矩阵里选：一亿·银河玻璃（默认）、一亿·深色玻璃、一亿·白底科技（测试），备用风格负责人点名才列（见该 Skill 的 `styles/README.md`）
   - `sujian` 素笺（现行）：暖灰底、奶白纸面、细线窗口，竖版 1080×1920，HyperFrames 编译
   - `yinghuo` 萤火（候选，需验证）：单一强调物在画面里移动交接，Token 化动效
   - 推荐项排第一并写一句理由；说明里标出最近 2–3 期用过的风格（看 `cases_root` 下最近几个案例的 任务边界.md），防审美疲劳；候选风格标“需验证”。负责人没选之前不填风格、不默认套任何风格。
2. **加载所选风格 Skill**，按它的规则写设计卡（模板已在案例目录）：
   - 按口播的认知动作切段，**每镜一个视觉主语**；写清素材段、字幕/花字、相机推拉、标注
   - 流程、解释、柱状图、网状图、MG 一律走 HyperFrames 或风格里对应的结构效果，不用静态图凑
   - 讲故事、讲流程、打比方又没有真实画面的句子，可以用 `doodle-broll` 手绘（每片 1–3 段，不连着用，开头 7 秒不用）
   - 每期从产品本身找 1–3 个视觉母题做专属组件，不复用上一期版式
   - 一亿包装版：先跑 `fx_usage.py` 贴用量表；前两个动画用 A 档；和近 5 期重复的效果 ≤ 3 个；单独写“开头风格”和 0–7 秒拍点表
   - 四类效果计划（花字 / 字幕 / 转场 / 画中画）每镜都写，不用就写 none + 理由；同时填进 任务边界.md 的“风格选择结果”
3. 登记设计已就绪，然后把设计卡交给负责人：
   ```bash
   python3 $S/case_state.py advance --case <本案> --to DESIGN_READY --evidence 设计卡.md
   ```
4. **介入 ①**：负责人确认风格和设计后，用原话登记：
   ```bash
   python3 $S/case_state.py advance --case <本案> --to DESIGN_APPROVED --quote "负责人原话"
   ```
   之后改设计要 `case_state.py reopen --to DESIGN_READY --reason …` 并重新批准。

### 3. 下载裁切

批准后统一下载清单里的素材，派生文件记 SHA-256；打码二维码和价格页、裁台标、录屏去鼠标。只下载批准的设计里用到的。

### 4. 配音

```bash
python3 $S/tts.py --case <本案> --dry-run   # 先看参数，不花钱
python3 $S/tts.py --case <本案>             # 正式合成（计费）
```
音色、语速、音量、音调、语音指令都读个人配置（默认刘飞 2.0、28/28/0、原速）。先走 HTTP，403/45000030 时自动改走 WebSocket。账本里有未结清请求、或同一份稿子已合成过时会拒绝，防止重复扣费；结果不确定时**不重试**，先去控制台核对。付费合成前跟负责人确认一次。

### 5. 字幕对齐

```bash
python3 $S/align_subtitles.py --case <本案>
```
本地 faster-whisper 词级时间戳 + 文稿逐字对齐，按最终音频出 `captions.json`（帧号）和 `captions.srt`。一行不超过 20 字（横版），按语义拆，不缩字号；首尾相接、任一时刻只有一条。对上的字少于 80% 会报错（配音和稿子不是同一版）。规则见 [字幕规则](references/subtitle-rules.md)。

### 6. 背景音乐

```bash
python3 $S/mix_bgm.py --case <本案> --bgm <音乐> --frames <总帧数> --check-vocals
```
选节奏感强、没有人声的纯音乐（版权自己确认，署名写进发布文案）。人声段压到 -24.5dB、停顿处抬到 -20.5dB，首尾淡入 0.65s / 淡出 2.25s，整体 -15 LUFS、真峰值 -0.5。`--check-vocals` 会先用 Whisper 听一遍音乐，听出词就换曲。口播案例不加点缀花字和转场用的电子提示音。

### 7. 编排、动效、渲染

回到所选风格 Skill 按它的步骤做。所有构建、渲染命令都包在闸门里：
```bash
python3 $S/case_state.py gate --case <本案> --need DESIGN_APPROVED -- <构建或渲染命令>
```
先出静帧看（每个效果看入场、停留、退出三个时点），再渲染整片。审片版也要带完整包装（字幕、花字、标注、相机、画面效果），只拼了画面的、静音的都不算成片。渲染完登记：
```bash
python3 $S/case_state.py advance --case <本案> --to RENDERED --evidence <成片.mp4>
```

### 8. QC 三层

1. **机器检查**：`python3 $S/qc_scan.py --case <本案> --video <成片.mp4> --expect-frames <总帧数>`。逐帧全扫近黑帧、近白帧、单帧闪、A-B-A 闪回（必须全为 0），规格、音轨、响度、字幕重叠。不过就只重做出问题的地方再扫。
2. **动态视听**（人看）：正反拖动、证据可读、避脸、焦点居中、声音节点。
3. **审美自查**（人看）：动效语言统一、强调色唯一、没有老旧拟物装饰、画面一直在动。

### 9. 审片包

一次交给负责人：成片、视频号和小红书各一版标题（都带“谁 + 金额”）、发布文案（模板在案例目录）。默认不做封面，负责人点名要再做。
**介入 ②**：负责人一次确认（可以只改其中一项）。确认后：
```bash
python3 $S/case_state.py advance --case <本案> --to USER_ACCEPTED --quote "负责人原话"
```
改动意见：先保留负责人已认可的设计元素，只改意见涉及的镜头，替换后逐镜对照原设计。

### 10. 交付

```bash
python3 $S/case_state.py gate --case <本案> --need USER_ACCEPTED -- python3 $S/deliver.py --case <本案> --video <成片.mp4>
python3 $S/case_state.py advance --case <本案> --to DELIVERED
```
交到配置的 `output_dir/<案例名>/`：`<案例名>_vNN.mp4` + `<案例名>_发布文案.md`。发布由负责人自己定时，AI 不代发。

## 参考

- [剪辑规则](references/editing-rules.md)：素材、画面、转场、花字、声音、审美（从大量已交付案例沉淀）
- [字幕规则](references/subtitle-rules.md)
- 环境自检：`python3 $S/doctor.py`

分享版 1.0.0。
