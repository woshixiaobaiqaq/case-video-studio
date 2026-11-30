# 旧版审片与真实素材执行协议

## 单一审片 Schema

`assets/review-sheet.schema.json` 是唯一审片 authority，profile 为 `legacy_review_v1`。

根级只允许：

```text
project_id / version / template_registry_version /
script_source / voice_or_srt_source / shots
```

每镜保留旧字段：`shot_id`、原句、`time_range`、`semantic_task`、`audience_takeaway`、`visual_decision`、`production_route`、`template_id`、置信度、modifiers、证据/素材绑定、缺失素材、文字层、layout、element timeline、camera curve、parallax、texture、`h3_prompt`、Codex plan、禁止项和状态。

不得把以下批准后字段写回审片单：

```text
execution_contract_version
content_master
material_display_plan
shotcraft_motion_request
hyperframes_execution
```

`h3_prompt` 为旧 Schema 兼容字段；当前执行器忽略它并禁止 MiniMax 任务。

## 固定包装

`assets/fixed-packaging.profile.json` 保持r15运行与legacy基准，`prepare_generation_jobs.py` 强制注入；review和approval不得改动以下几何/字幕。外观另按 `publisher-skins.md` 的注册风格锁定，默认素笺，批准必须覆盖 `approval.json.shell_theme`：

- 1080x1920 发布画布。
- `43/215/992/1380` 窗口。
- `61/324/956/998` 内容母版。
- 内容区底部使用 r15 最终源码的 `Source Han Tech 46px/900` 单行白字、黑色 6px 描边、4px 黑色硬阴影、无底板字幕。
- 外观从注册表选择：默认暖灰背景、奶白纸面、细线圆角与一体底部白板；原荧光绿便签/网格只属于legacy复现。

## 批准回执

```json
{
  "review_sheet_version": "2026-08-12-r01",
  "scope": "preview",
  "approved_shots": ["S001", "S002"],
  "rejected_shots": [],
  "notes": {"global": "运行几何和字幕不得改变；本例省略的shell_theme须按publisher-skins.md补齐后方可使用白色风格"},
  "design_approval": {
    "design_foundation_sha256": "<sha256>",
    "memory_receipt_sha256": "<sha256>",
    "design_spine": "approved",
    "hook_0_10": "approved",
    "per_shot_design": "approved",
    "preview_scope": "approved",
    "approved_shots": ["S001", "S002"]
  }
}
```

批准回执是旧 Schema 的状态补充。精确批准可以让 `needs_prompt_review` 进入编译；不能覆盖 `draft`、缺素材、权利阻塞或返工态。

## 真实素材编译

对 `EVIDENCE_BINDING` 和 `source_broll`：

1. 当前执行素材必须是 `ffprobe` 可读的图像或视频。
2. 当前执行文件必须离线按语义主体重构/裁切并固化为满幅 `956x998`；禁止运行时 blind cover、黑边或模糊延展。
3. 证据路径/hash 或 D 级素材路径/hash/许可必须核对。
4. `time_range` 必须是精确起止时间。
5. 编译器从旧字段生成 `material_display_plan`、`shotcraft_motion_request` 和 `hyperframes_execution`。
6. 第一条安全路径只请求 `OPACITY_REVEAL / EVIDENCE / REVEAL / CURRENT_ASSET`，不猜局部坐标。

```bash
python3 scripts/prepare_generation_jobs.py \
  --review /absolute/path/to/review-sheet.json \
  --approval /absolute/path/to/approval.json \
  --memory-receipt /absolute/path/to/memory-receipt.json \
  --design-foundation /absolute/path/to/design-foundation.json \
  --review-markdown /absolute/path/to/review-sheet.md \
  --registry assets/templates.registry.json \
  --output /absolute/path/to/generation-jobs.json
```

输出固定包含：

```text
review_schema_profile=legacy_review_v1
execution_contract_version=1.0.0
content_master=956x998
fixed_packaging_profile
paid_generation_tasks=0
minimax_execution=disabled
```

## Shotcraft 与 HyperFrames

```bash
node scripts/compile_shotcraft_hyperframes_jobs.mjs \
  --jobs /absolute/path/to/generation-jobs.json \
  --output /absolute/path/to/shotcraft-hyperframes-bundle.json
```

编译器只接受独立 758 原子 SDK，不接受 4.3 根目录。通过表示 allocation 和 portable binding 合法，不等于 HyperFrames 已经执行；还必须运行 `compile_shotcraft_hyperframes_consumer.mjs`，同步加载 `assets/shotcraft-portable-consumer.js`，取得 browser runtime receipt，再做动态预览和人工审片。

## QC

- `ffprobe` 能读取 source 和 bound 文件。
- bound 文件恰为 `956x998`。
- 外壳、内容区、字幕、配色与 profile 完全一致。
- 真实素材没有通过 cover、斜卡、黑场小图或猜测裁切改变身份。
- 证据、数字、来源与许可一致。
- 每个 atom ID 来自 Resolver，组合不超过 4。
- HyperFrames 使用一个 paused seek-safe timeline。
- consumer plan、当前素材 path/hash、DOM asset identity 和 browser runtime receipt 一致。
- 全库 consumer audit 为 `758/758`、`735 scalar + 20 text + 3 layer`、`blockers=0`；浏览器全覆盖测试通过且缺失 host contract 的反例被阻断。
- 首条真实素材 reveal 必须低透明度进入、高透明度结束并保持；淡出或闪灭阻断。
- 有声音时重新人工审听。
