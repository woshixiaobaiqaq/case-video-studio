# Shotcraft 原子动效调用合同

## 引用原则

758 个原子都在 `catalog/atoms.index.json` 中逐项登记。`atomId` 的形态类似 `shotcraft-atom:<style>:<driver>:<ordinal>`，但它是不可猜测的注册 ID，不是提示词模板。分镜和模型在批准前只能写语义请求；正式 `atomId/styleId` 必须来自确定性 Resolver 的 allocation。

标准链路：

`分镜语义需要 -> 人工批准 -> deterministic resolver -> atomId allocation -> current-run binding -> compatibility composition -> HyperFrames frame-seek host`

禁止链路：手写 ID、从示例样式反推 ID、导入模板演示内容、缺几何时猜坐标、绕过 binding 直接执行源组件。

## 三种合法引用

1. 批准前：按 `capability + targetLayer + phase + requiredGeometry` 请求，不出现 ID。见 `examples/semantic-request.json`。
2. 批准后：读取 Resolver 输出的 `allocation.allocations[].atomId`，再交给 portable binding compiler。见 `examples/post-resolver-reference.json`。
3. 调试/审计：可以用 `node cli.mjs show --atom-id ...` 查看注册项，或 `check-pair/compose` 做只读兼容性核对；该结果不等于当前素材已经可执行。

## 每个原子必须核对的字段

- `capability / targetLayer / phase`：语义和时间位置。
- `requiredGeometry`：`CURRENT_ASSET`、`VERIFIED_RECT`、`VERIFIED_DESTINATION`、`SEPARATE_ELEMENT_GEOMETRY` 或 `VERIFIED_STATE_PAIR`。缺失即阻断。
- `portableProgram.hostCapability / targetChannel / requiredVariables`：HyperFrames host 必须提供的宿主能力、输出通道和变量。
- `semanticFit`：material type、semantic action、understanding task、timeline role 与 energy 的适配范围。
- `compatibility.propertyGroup / concurrencyKey / blendOperator / crossStyleComposable`：组合判断依据。
- `portraitCompatibility`：竖屏保守过滤；本快照 701 READY、57 BLOCKED。
- `codeRef / programRef / sourceRefs / proofRefs`：源码、参数和证明身份；hash 漂移时停止。

## 调用命令

`node verify.mjs` 校验快照；`node cli.mjs stats` 查看限制；`node cli.mjs list --capability OPACITY_REVEAL --layer EVIDENCE --phase REVEAL --portrait-ready true` 检索；`node cli.mjs resolve --request examples/semantic-request.json` 确定性分配；`node cli.mjs show --atom-id <resolver-returned-id>` 查看单个原子。

## 生效上限

Registry 上限 4，Compatibility Matrix 上限 8；消费者必须采用更严格的 **4 个/镜头**。不得利用矩阵的较宽上限绕过 Registry。

完整目录 hash：`d466a450153a24594341926ee081edefd39be3406b748c8bc14def7df5fb5a00`。
