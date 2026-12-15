---
name: setup
description: case-video-studio 首次安装与环境配置：自动装好运行依赖（HyperFrames、Playwright/Chromium、Whisper 等），建好按本机路径生成的配置和目录，引导填写配音 API Key 和音色。用户刚装完插件、说“初始化 / 配置一下 / 装依赖 / 换音色 / 改 Key”，或其他 Skill 的自检报缺依赖时使用。
---

# 安装与配置

插件目录：`${CLAUDE_PLUGIN_ROOT}`（文档里出现的 `${CLAUDE_PLUGIN_ROOT}` 都指这个目录）。

## 1. 装依赖（AI 直接跑，不用让用户手动装命令行工具）

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/lib/bootstrap.py"
```
- 缺什么装什么：Node 依赖（HyperFrames CLI、Playwright、three、esbuild，约 400MB）装进 `~/.case-video-studio/runtime`；Python 依赖（faster-whisper 等）装进 `~/.case-video-studio/venv`；没有浏览器时下载 Playwright Chromium。已装好的跳过，可重复运行。
- 跑之前告诉用户大概要下载多少、装到哪；不需要逐项征求同意。
- 系统前提缺失时（Node.js ≥ 22、ffmpeg）脚本会明确报出来：macOS 用 `brew install node ffmpeg`，其他系统按提示装，装好后重跑。系统软件要征得用户同意再装。
- 只检查不安装：`python3 "${CLAUDE_PLUGIN_ROOT}/lib/bootstrap.py" --check`

## 2. 个人配置（路径自动按本机生成）

第一次开会话或跑过 bootstrap 后，`~/.case-video-studio/config.json` 和案例、交付目录会自动建好（默认 `~/CaseVideos/cases`、`~/CaseVideos/delivery`）。看当前生效的配置：

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/lib/studio_config.py" show
```

要用户填的只有两样：

1. **配音 API Key**（火山引擎豆包语音合成 2.0 的 X-Api-Key）。两种方式任选，**不要让用户把 Key 贴在聊天里**：
   - 在 Claude Code 里输入 `/plugin configure case-video-studio`，在弹出的表单里填（存进系统钥匙串）
   - 或让用户在终端运行（不回显）：`! python3 "${CLAUDE_PLUGIN_ROOT}/lib/studio_config.py" set-key`
2. **音色**：默认 `zh_male_liufei_uranus_bigtts`（刘飞 2.0）。换成用户在火山控制台开通的音色 ID：
   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/lib/studio_config.py" set tts_speaker_id <音色ID>
   ```

其他可改项（都有默认值）：`tts_speech_rate`、`tts_loudness_rate`（-50..100，默认 28）、`tts_pitch`（-12..12，默认 0）、`tts_instruction`（语音指令）、`tts_playback_speed`（默认 1，原速）、`cases_root`、`output_dir`、`bgm_dir`、`whisper_model`、`default_style`（默认 `yiyi-packaging`）、`pr_asset_root`（PR 动效层素材包目录，可空）、混音电平 `bgm_base_db`/`bgm_pause_db`、`target_lufs`。用 `set <项> <值>` 改。

## 3. 自检

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/skills/case-explainer/scripts/doctor.py"
```
全绿就能开工：说“用 case-explainer 把这篇稿子做成视频”。

## 在 Codex 里用

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/install_codex.py"
```
把全部 Skill 接进 `~/.codex/skills`（大文件软链、文档里的路径换成本机实际路径；已有同名 Skill 不覆盖）。
