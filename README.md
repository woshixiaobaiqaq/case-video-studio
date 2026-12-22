# 案例口播剪辑工作室 case-video-studio

给 Claude Code（也能接进 Codex）用的插件：拿一份定稿口播稿和真实素材，按一套固定流程做出横屏案例口播视频和双平台发布文案。

```
定稿口播稿 ─▶ 建案例 ─▶ 素材清单 ─▶ 风格选择卡 + 设计卡 ─▶【负责人批准】─▶ 下载裁切
          ─▶ 配音（你的音色）─▶ 字幕对齐 ─▶ 背景音乐混音 ─▶ 包装渲染 ─▶ QC 三层
          ─▶ 审片包 ─▶【负责人确认】─▶ 交付
```

## 里面有什么

| Skill | 作用 |
|---|---|
| `case-explainer` | 主流程：建案例、风格选择、设计卡、批准闸门、配音、字幕对齐、混音、QC、交付 |
| `yiyi-packaging` | 一亿包装版（现行主力）：横竖双画幅，80 个 3D/动效叠在真实素材上 + 2.5D 证据运镜 + 滚轮读数 + 0–7 秒开头钩子 + PR 动效层 + 黑白金高定活剪引擎，代码直出 MP4；下面是一亿风格矩阵（银河玻璃默认、深色玻璃、玻璃大厅、黑白金高定活剪、白底科技等 12 个） |
| `yiyi-dotgrid` | 一亿·点阵代码版（不常用）：竖版黑色点阵 + 红底标题 + 黄色圆角素材框，34 组代码模板，不用剪映直出 MP4 |
| `yiyi-dotgrid-native` | 一亿·点阵原生版（不常用）：同版式的剪映原生可改外壳（标题/点阵/黄框/字幕）+ 10 类剪映关键词入场，要装剪映 |
| `sujian` | 素笺（现行）：暖灰底、奶白纸面、细线窗口，竖版，HyperFrames 编译 |
| `yinghuo` | 萤火（候选，需验证）：单一强调物在画面里移动交接 |
| `doodle-broll` | 手绘画面：把讲故事、讲流程、打比方的句子画成一笔一笔的手绘 B-roll |
| `setup` | 首次安装：自动装依赖、建配置、引导填 Key 和音色 |

## 安装

**方式一：Claude Code 插件市场（推荐）**

在 Claude Code 里输入：

```
/plugin marketplace add woshixiaobaiqaq/case-video-studio
/plugin install case-video-studio@case-video-studio
```

安装时会弹出配置表单：填**配音 API Key**（火山引擎豆包语音合成 2.0，存进系统钥匙串）和**音色 ID**，其余都有默认值，可以直接跳过。之后随时用 `/plugin configure case-video-studio` 修改。

**方式二：只在本次会话试用**

```
git clone https://github.com/woshixiaobaiqaq/case-video-studio.git
claude --plugin-dir ./case-video-studio
```

**方式三：Codex**

```
git clone https://github.com/woshixiaobaiqaq/case-video-studio.git
python3 case-video-studio/install_codex.py
```

## 第一次用

在 Claude Code 里说“初始化 case-video-studio”或运行 `/case-video-studio:setup`。AI 会自己：

1. 跑 `lib/bootstrap.py`，把依赖装进 `~/.case-video-studio/`（HyperFrames CLI、Playwright + Chromium、faster-whisper 等，合计约 1GB）。
2. 按你电脑的用户目录建好配置和文件夹（默认 `~/CaseVideos/cases`、`~/CaseVideos/delivery`）。
3. 跑自检，告诉你还缺什么。

系统前提要你自己有：**Node.js ≥ 22、Python ≥ 3.9、ffmpeg**（macOS：`brew install node ffmpeg`）。

然后说：“用 case-explainer 把这篇稿子做成视频”，把稿子和素材链接给它。

## 个人配置

都在 `~/.case-video-studio/config.json`，插件升级不会覆盖。查看：`python3 lib/studio_config.py show`；修改：`python3 lib/studio_config.py set <项> <值>`。

| 项 | 默认 | 说明 |
|---|---|---|
| `tts_speaker_id` | `zh_male_liufei_uranus_bigtts` | 配音音色 |
| `tts_speech_rate` / `tts_loudness_rate` / `tts_pitch` | 28 / 28 / 0 | 语速、音量、音调 |
| `tts_instruction` | 中文口播、自然清楚… | 语音指令 |
| `tts_playback_speed` | 1 | 合成后整体倍速，默认原速 |
| `cases_root` / `output_dir` | `~/CaseVideos/...` | 案例目录、交付目录 |
| `bgm_dir` | 空 | 你的纯音乐库 |
| `whisper_model` | `small` | 字幕对齐用的本地模型 |
| `default_style` | `yiyi-packaging` | 默认包装风格 |
| `pr_asset_root` | 空 | 一亿包装版 PR 动效层的涂鸦/媒体素材包目录；不填只用关键帧动作、文字和图层 |
| `bgm_base_db` / `bgm_pause_db` | −24.5 / −20.5 | 背景音乐在人声段 / 停顿处的电平 |
| `target_lufs` | −15 | 成片响度 |

API Key 不进配置文件：存在系统钥匙串（插件表单）或 `~/.case-video-studio/secrets.env`（权限 600，`python3 lib/studio_config.py set-key` 写入，不回显）。也可以用环境变量 `VOLCENGINE_TTS_API_KEY`。

## 付费与安全

- 配音按字符计费。脚本先记账再请求，结果不确定时不自动重试；同一份稿子合成过会拒绝重复合成。
- 没有负责人登记的批准原话，构建、渲染、交付命令不会执行（`case_state.py gate`）。
- 插件不代发任何平台。

## 目录

```
.claude-plugin/   插件清单、市场清单、图标
hooks/            会话启动时同步你的配置（不打印任何密钥）
lib/              studio_config.py（配置）、bootstrap.py（装依赖）
skills/           8 个 Skill
package.json      Node 依赖（Claude Code 安装时按 lockfile 自动装）
requirements.txt  Python 依赖
install_codex.py  接入 Codex
THIRD_PARTY_NOTICES.md  第三方许可
```

## 更新记录

- **2.2.0**（2026-12-21）：一亿风格矩阵扩充至 12 个，新增 **一亿·黑白金高定活剪（`yiyi-monochrome-gold`）** 独立导演引擎（`skills/yiyi-packaging/pro-monochrome-gold/`）：含距离场 PBR 物理 3D 倒角拉丝金属汉字生成器（`metal3d_text.py`）、零依赖活剪动效原语库（`pro_runtime.js`：连续 2.5D 空间摄像机运镜、物理垂直 0–9 滚轮翻页箱含分母稳锁、270° 精密环形刻度仪表盘、双轨声学冲击波脉冲仪、双层光学光环）、通用高定样式表与双路并行渲染器（`render_pro.mjs`，支持 `--stills` 先审关键帧）。公共运行时同步升级：`engine.js` 的 `media` 新增 `cam25d` 连续 2.5D 空间透视运镜；`fx/readout.js` 升级 PR 阻尼平滑上升、30 帧数字/区间滚动、自动隐去打字机光标与逐字错峰显影。`editing-rules.md` 补齐高定活剪与系统融合 6 条硬准则（中性背景收敛、柱状图最多 1 次、小数字滚轮与卡片图标微动效、证据页 2.5D 运镜、先审静帧且成片必带声实看自修）；`requirements.txt` 补入 `opencv-python-headless>=4.8`。
- **2.1.0**（2026-12-14）：一亿风格矩阵补齐到 11 个：新增玻璃大厅（`yiyi-packaging/glass-hall/` three.js 圆形大厅拍引擎，带 three r170）、香槟金（构建时整套换色，`styles/champagne_palette.json`）、点阵代码版（新 Skill `yiyi-dotgrid`）、点阵原生版（新 Skill `yiyi-dotgrid-native`，只带外壳，内部 60 组原生模板库不跨机器、没放）。主流程补上现行做法：文稿写法与逻辑链、设计卡第一层“文稿视频风格分析”、开头真实画面冲击、真实素材当主角 3D 只用在需要的拍、背景层、丝滑规则、混音“说话时音乐比人声低约 14 dB”（`mix_bgm.py` 会量并提示，新增 `--bgm-db`）、不用打击音效、封面恢复（3:4、4:3，`deliver.py --cover`）、渲染完直接打开。Node 依赖加 GSAP 3.13.0。
- **2.0.0**（2026-12-14）：星砂（`xingsha`）升级并改名为一亿包装版（`yiyi-packaging`，来自内部 2.9.0）：一亿风格矩阵（银河玻璃、深色玻璃、白底科技、雾蓝实体、两个竖版备用）、每期 0–7 秒开头钩子（`opening_hook.py`）、PR 动效层（3424 个关键帧预设 + 涂鸦/媒体/图层）、截图卡片和垫底、效果轮换放宽到近 5 期、3D 大数字停用。输入 schema 改为 `yiyi-packaging-input/1`（旧的 `xingsha-input/1` 仍兼容）；旧配置里的 `default_style: xingsha` 自动映射；手绘风格 `xingsha` 改名 `yiyi`。
- **1.0.0**（2026-11-30）：首次发布。

版本 2.2.0。版权所有，保留所有权利，使用范围见 [LICENSE](LICENSE)。第三方组件的许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
