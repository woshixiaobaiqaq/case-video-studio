# 生产记忆与语义视觉导演第一层

## 唯一知识源

每次run读取本包SKILL.md和剪辑规则，memory_receipt.py将七份剪辑规则、白色风格、r15源码hash和当前任务边界绑定到回执。此独立包不依赖个人知识库、账号定位或选题规则；无READY回执或来源漂移即阻断。

## 层级职责

生产记忆层只保存跨项目稳定的 authority、偏好、禁用项和质量底线，不保存逐镜方案。本次生产创新的主要归属是语义视觉策略层；详细策略、执行层和质检层的唯一分工读取 `innovation-layering-and-production-use.md`，机器选择只认 `assets/production-strategies.registry.json`。

## 第一层先于模板和素材

逐镜卡至少填写：`narration_unit`、`cognitive_task`、`audience_takeaway`、`viewer_question`、`proof_or_feeling_needed`、`literal_referent`、`forbidden_literalization`、`visual_subject`、`chosen_route`、`rejected_routes_and_reason`、`composition_thesis`、`focal_point`、`reading_order`、`information_density`、`material_role`、`semantic_crop_goal`、`motion_purpose`、`transition_logic`、`risk_and_negative` 和 `production_strategy`，最后才填 `template_candidate`。

每镜只有一个视觉主语。标题或正文使用“脸、手、战争、流水线、孩子”等隐喻时，先写明实际指代对象和禁止的字面化路线，并让首镜可见证明与 `literal_referent` 一致；不得因关键词相似直接生成人脸、人物或情境。随后确定 956x998 的最终构图、层级、焦点、阅读顺序和语义裁切，选择一个主生产策略和最多两个 modifier，再检索素材和选择 T01–T21。证据走 `EVIDENCE_BINDING`，展示对象走 `source_broll`，氛围走 `BACKGROUND_BROLL`，抽象关系走 `EDITORIAL_MG`，呼吸段可 `no_visual`。动效只强化语义动词。

全片另写设计脊柱、独立 0–10 秒 hook 和结尾。无最终配音时，hook 仍须写明确的 0–10 秒规划范围、镜头、主体、冲突和证据承接，并设 `timing_basis=planned_0_10_prevoice`、`needs_timing=true`；这不构成豁免。结尾必须回扣开场、形成视觉结论、明确停帧且 `extra_tail_frames=0`。

## 旧 Schema 与审批

完整卡写入 `review/design-foundation.json`，不得给 `legacy_review_v1` 增字段。`review-sheet.md` 依次显示“全片设计脊柱”“第一层设计卡摘要”“逐镜模板/素材/动效”，并绑定 memory/design hash。

批准回执的 `design_approval` 必须绑定两个 hash，并将 `design_spine`、`hook_0_10`、`per_shot_design`、`preview_scope` 分别标为 `approved`；`approved_shots` 必须精确覆盖 design/review 的全部 shot ID。少一镜、伪造 hash、缺 hook、来源漂移或四项任一未通过均不得下载素材、分配 Shotcraft、预览或渲染。
