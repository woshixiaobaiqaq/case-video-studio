---
name: sujian
description: 素笺竖版（1080×1920）剪辑：把已经定稿的中文文案、配音、字幕和真实素材，做成暖白纸面窗口 + 956×998 内容母版 + 底部标题信息栏的成片，含花字、画面转场、静态资料语义相机、Shotcraft 原子动效、HyperFrames 编译、音效和质检。它是 `case-explainer` 主流程可选的风格之一；在主流程选中“素笺”（id white-fashion-editorial），或用户点名 sujian、素笺时使用。不负责选题、账号定位或写稿，不用于独立访谈和 1:1 磨砂口播风格。
---

# 素笺（sujian）

可独立安装的剪辑包。基于 `white-fashion-editorial@1.0.0` 外观与 r15 运行几何，随包提供字体、CSS、模板、编译/检查脚本及 Shotcraft 原子库快照（`vendor/shotcraft-atomic-library`，Apache-2.0，见该目录 `LICENSE` 与 `NOTICE`）。

本 Skill 的根目录：`${CLAUDE_PLUGIN_ROOT}/skills/sujian`（下文简称 `$SKILL`）。所有命令以 `$SKILL` 为工作目录，脚本内部路径都相对本目录解析。

## 依赖

Python ≥3.9、Node.js ≥18（推荐 20 LTS）与 npm、FFmpeg/ffprobe ≥6（含 libx264/aac）、HyperFrames CLI 0.7.107、HyperFrames 可用的 Chrome/Chromium；预览/渲染时 composition 会从 cdn.jsdelivr.net 加载 `gsap@3.14.2`。可选：`MINIMAX_API_KEY`（只从环境变量读取；付费生成默认关闭）。`python3 scripts/doctor.py` 会逐项报出缺什么，不会自动安装或下载浏览器。

## 开始

1. 读取 [剪辑规则](references/editing-rules.md)、[花字与转场](references/motion-and-transitions.md)和[完整执行流程](references/workflow.md)。只处理已确定内容，补缺素材服务当前文案，不启动选题流程。
2. 建立本次任务根目录与 `任务边界.md`，写明 task_id、确认文案、最终音频/SRT、素材表、输出规格与当前授权范围；禁止借用其他案例输入或批准。
3. 运行 `python3 scripts/doctor.py`。依赖缺失时指出准确缺项，不报告生产可用。缺最终配音时可以完成相对分镜与素材需求，不编造时间码。
4. 完成本包规则预检，随后依据完整执行流程做设计→审片单→授权核对→素材裁切→编译→时间线→QC→交付。

```bash
cd "${CLAUDE_PLUGIN_ROOT}/skills/sujian"
python3 scripts/doctor.py
python3 scripts/memory_receipt.py create --project-id CURRENT_ID --project-authority /absolute/task/任务边界.md --output /absolute/task/review/memory-receipt.json
python3 scripts/memory_receipt.py verify --receipt /absolute/task/review/memory-receipt.json
python3 scripts/scaffold_fixed_shell.py --project /absolute/task/hyperframes --composition-id S001 --duration 5 --theme white-fashion-editorial --window-title CURRENT.PROJECT --topic-title '本片标题' --topic-subtitle '本片副标题' --category '本片分类' --conclusion '本片结论' --caption '当前语义字幕'
```

命令中的路径、文本与时间均替换为当前任务已核实输入；不要原样当成生产内容。`memory_receipt.py`（规则回执脚本），只把本包规则、r15 源码 hash 和当前任务边界绑定到回执。

## 批准闸门

设计批准、成片接受由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 登记（附负责人原话），未登记前不编译、不渲染、不交付。本包内的 `approval.json` 只记录登记结果与 hash 锁，不能替代登记。

## 按需参考

- 设计：template-catalog、visual-system、editorial-readability-and-broll；白色 CSS 优先于历史视觉系统中的深色/绿色外壳描述。
- 字幕与外壳：publisher-shell-contract、publisher-skins；保留完整底部信息栏。
- 相机：semantic-camera-contract；仅静态文字资料，HUD 默认 none。
- 动效：shotcraft-hyperframes-bridge；SDK 在 `vendor/shotcraft-atomic-library`，脚本默认引用随包库（可用环境变量 `SHOTCRAFT_ATOMIC_LIBRARY_ROOT` 覆盖）。
- 审片与编译：review-and-generation；schema 与 examples 在 assets，示例仅字段参考。
- r15 参考源码：`assets/base-r15-reference-source/`（分享版已把案例文案替换为同长度占位，只用于几何、组件结构和时间线实现参考），说明见 base-r15-hyperframes-authority。
- HyperFrames 宿主与检查：[运行说明](references/hyperframes-runtime.md)。本模板 1080×1920 优先于工具通用默认画布。

## 交付口径

产出当前工程、素材/音频账本、字幕、QC 和已登记授权的视频。只报告本次实际完成的验证；包内历史 QC 与 consumer 覆盖证明不等于新片验收。TTS、付费生成、云渲染与发布不由安装自动授权。不加载任何账号的选题规则。

## 第三方许可

- Shotcraft 原子库：派生自 video-shotcraft（github.com/Vincentwei1021/video-shotcraft，Apache-2.0），见 `vendor/shotcraft-atomic-library/LICENSE`、`NOTICE`。
- 思源黑体（Source Han Sans CN）：SIL Open Font License 1.1，见 `assets/base-r15-reference-source/fonts/LICENSE-SourceHanSans.txt`。

分享版 1.0.0，来自内部 1.0.0。
