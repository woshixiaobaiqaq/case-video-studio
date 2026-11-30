# 创新归层与生产调用

这些创新不能整体写进记忆层。记忆层、语义视觉策略层、模板/原子执行层和审片质检层承担不同职责；同一条规则只保留一个权威归属，其他层只保存 ID、hash 或执行回执。

## 1. 生产记忆层

只保存跨项目长期稳定的内容：唯一 r15 authority、956x998 内容母版、46px 普通字幕、真实素材优先、付费生成禁用、审片标注不得进入成片、禁用放射荧光圆和空网格标签墙、B-roll 原始 source SHA 不重复等。记忆层不保存某一镜选了什么 B-roll、模板、标签或运镜，也不重复保存策略的完整生产 recipe。

## 2. 语义视觉策略层（本批创新的主要归属）

机器权威是 `assets/production-strategies.registry.json`。它只有一套全视频共享的 `SVS01_SEMANTIC_VISUAL_DECISION` 策略；此前列出的六项不是六套互斥策略，而是可在同一条视频中共同出现的六种展示能力。每个 `design-foundation` 镜头在模板选择前必须填写 `production_strategy`：

- `semantic_strategy_id`：固定为同一套语义视觉决策策略；
- `capability_ids`：当前镜调用一至三种兼容能力；
- `modifier_ids`：零至两个；
- `selection_reason`：说明它如何服务当前口播，而不是说明它看起来好看。

当前六种能力包括：真实素材主视觉、静态文字资料语义相机、语义 B-roll 卡片、多卡满幅展示、认知动作布局和主动留白。整条视频可以全部使用；单镜按语义组合。主动留白在单镜内保持独占。关键词素材索引、首镜主题证明、密度自适应组件与语义节点音效只作为 modifier。路线、素材角色或首镜限制不匹配时，`validate_design_foundation.py` 必须阻断。

## 3. 模板/原子动效执行层

这一层不重新做创意判断。批准后，`prepare_generation_jobs.py` 将策略注册表 ID、recipe 和必需执行回执编译进每个 generation job：

```text
口播语义
  -> design-foundation.production_strategy
  -> T01-T21 内容布局 + 真实素材 slot
  -> 758 原子库语义 need / 确定性 HyperFrames
  -> production-strategy-map.json
```

758 原子库只负责实现“怎样进入、切换、锁定、推近和退出”。它不能替代策略层决定“为什么该用视频、证据相机、卡片或分栏”。同一策略允许解析出不同 atom allocation；只要视觉语义和执行回执相同，就不构成策略漂移。

已经经过用户审片认可的表现方法通过 `validated-expression-recipes.registry.json` 作为能力执行配方复用。它们位于统一策略和能力选择之后、原子解析之前；只复用结构、几何与动效语法，不复用原项目文案、品牌、事实、素材或批准。

## 4. 审片质检层

HyperFrames 项目根目录必须写出 `production-strategy-map.json`，逐镜记录批准的主策略、modifier 和实际实现回执。`audit_production_strategy_execution.py` 将它与 `generation-jobs.json` 对照：

- shot ID 必须精确一致；
- 策略 ID 与顺序必须一致；
- 注册表规定的 `layout/material/camera/readability/source_uniqueness/subject_proof/motion/audio/timeline` 回执必须齐全；
- 任何“设计卡选了策略、成片却没有实现”的镜头都阻断 preview/final。

审片截图上的黄色框、箭头和圈选只作为 review overlay，不是策略的一部分，也不得写入 execution map。

## 创新到层的唯一映射

| 创新 | 唯一主归属 | 生产实现 |
|---|---|---|
| 小字空卡改语义 B-roll | 语义视觉策略层 `SV03` | 不同源 B-roll 卡 + 小标签 |
| 视频主视觉、标签次级 | 语义视觉策略层 `SV01` | 原生 956x998 视频 + 标签组 |
| 静态文字资料语义相机 | 语义视觉策略层 `SVC02` | 只处理网页/PDF/文章/报告/表格等静态资料；编译矩形、同页 pan、HUD 同组并通过 2px 防漂移探针 |
| 四卡共同填满内容区 | 语义视觉策略层 `SV04` | 2–4 卡满幅或按语义切换 |
| 认知动作决定布局 | 语义视觉策略层 `SV05` | T01–T21 + 原子库解析 |
| 隐喻消歧与首镜证明 | 第一层语义字段 + `SVM02` | `literal_referent` 对齐首镜主体 |
| 关键词不是第二字幕 | `SVM01` | 每镜最多一个素材索引词 |
| 信息密度决定组件尺寸 | `SVM03` | 小标签或大卡片按内容升级 |
| 语义节点音效 | `SVM04` | 切换、锁定、揭示、卡片进入和结论节点；完整60秒至少6个，首秒有opening，短提示音优先 |
| 原始 source SHA 去重 | 审片质检层 | 唯一性账本与硬闸门 |
| review overlay 隔离 | 审片质检层 | 成片 DOM 泄漏审计 |
| 禁用丑陋重复构图 | 生产记忆层 | 全局 negative constraints |

这个分法的目的，是让稳定偏好被记住、逐镜创新可以选择、执行端可以编译、审片端可以验证，而不是把同一段自然语言复制到每一层。
