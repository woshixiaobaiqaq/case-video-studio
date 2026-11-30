# Shotcraft 原子组合规则

## 硬限制

- 每镜有效上限：`min(registry=4, matrix=8) = 4`。
- 同一 phase 最多 1 个 PRIMARY/CAMERA **动作 family/style**、1 个辅助动作 family/style。同一个已选 style 可以贡献多个属性域互不冲突的 atom channel；这不等于允许第二个主动作 family。
- 未知 atom、缺兼容合同、重复 atom、缺当前素材/变量/几何、host capability 不符：一律 `BLOCK`。
- source adapter fallback 禁止；必须走 `shotcraft-portable-atomic-abi-v1`。
- 同 layer、同 phase、跨 style 时，只有两边都标记 `crossStyleComposable=true` 才能继续；否则 `ORIGINAL_ADAPTER_STYLE_CONFLICT`。当前可跨 style 原子数为 3。
- phase 不同时按 `SEQUENCE`；layer 不同时可 `PARALLEL`，但仍受主/辅 family/style 并发上限。
- 同 property group 默认冲突；只有 Matrix 明确给出 `BLEND_WITH_REGISTERED_OPERATOR` 且双方 blend operator 相同时才可 `BLEND`。
- 两个不同 adapter family 的 registered component program 在同 layer/phase 阻断。
- 竖屏调用先过滤 portrait compatibility；57 个 BLOCKED 原子不得在竖屏强行执行。

## 推荐组合形态

- 素材建立：一个 `OPACITY_REVEAL` 或 `MASK_REVEAL`。
- 连续聚焦：一个建立动作 + 一个有真实 rect 的 `VERIFIED_FOCUS/FOCUS_SCALE`，分相位执行。
- B-roll：保留源视频原生运动，只加一个轻量建立/交接原子；不要叠持续漂移、旋转和无意义缩放。
- 文档/UI：`ESTABLISH -> REVEAL -> READABLE_HOLD -> SETTLE`，只有核验过坐标才进入局部。
- 转场：`ATTENTION_HANDOFF` 只放 EXIT，且必须有下一镜头身份。

## 组合前后闸门

组合前必须完成真实素材 hash、许可/证据等级、source geometry、content master、phase timing 和目标 layer。组合通过只代表原子彼此兼容；还必须通过 portable binding、HyperFrames 单一 paused seek-safe timeline、预览和人工动态复核。

用 `node cli.mjs check-pair --left <id> --right <id>` 检查一对；用 `node cli.mjs compose --atom-id <id1>,<id2>` 检查栈。ID 必须来自 Resolver 或用于只读审计。
