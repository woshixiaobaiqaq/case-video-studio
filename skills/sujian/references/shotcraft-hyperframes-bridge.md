# 旧 Schema 到独立 Shotcraft / HyperFrames 的桥

## 边界

只读取：

```text
vendor/shotcraft-atomic-library/current.json
```

`current.json` 必须指向不可变 `standalone-shotcraft-atomic-sdk-snapshot`。不得读取 4.3 的 run、素材、坐标、批准、QC 或 Renderer 状态。

独立 SDK 当前提供 161 个 style、758 个 production-eligible portable atom、确定性 Resolver、组合矩阵和 portable binding compiler。以 SDK 自身 `verify.mjs` 与 `standalone-manifest.json` 为准。

## 调用链

```text
legacy review-sheet
  -> 用户批准版本与镜头
  -> fixed-packaging.profile.json
  -> ffprobe 核验当前 956x998 真实素材
  -> prepare_generation_jobs.py 生成执行 sidecar
  -> deterministic resolver 返回 atomId allocation
  -> portable binding compiler
  -> HyperFrames consumer
  -> 单一 paused seek-safe timeline
```

旧审片单不保存 atom need 或 HyperFrames 字段。批准后的 generation jobs 保存：

1. `material_display_plan`：由真实素材角色、旧 `layout/element_timeline`、locator 和 `ffprobe` 几何生成。
2. `shotcraft_motion_request`：只含语义 capability，不含 ID。
3. `hyperframes_execution`：固定 Renderer、portable adapter、内容母版坐标和连接链。

正式连接字段为：

```text
storyboard -> approval -> deterministic_resolver -> portable_binding -> HyperFrames
```

## 第一条真实素材路径

当前只自动请求一个最保守原子：

```json
{
  "capability": "OPACITY_REVEAL",
  "target_layer": "EVIDENCE",
  "phase": "REVEAL",
  "required_geometry": "CURRENT_ASSET",
  "required": true
}
```

原因：旧 Schema 只有文字 locator，没有可证明的像素矩形。没有独立几何回执时不能请求 `VERIFIED_FOCUS`、`FOCUS_SCALE` 或其他依赖 rect/state 的原子。后续新增几何能力时应放进批准后的执行 sidecar，不能修改旧审片 Schema。

Resolver 返回后还要检查源程序参数。对首条真实素材路线，只接受首值 `<=0.5`、末值 `>=0.85` 且末值大于首值的 opacity 程序；淡出、闪灭或结尾不可见的 style 会被确定性排除并重新解析。没有合格程序时以 `NO_CONSUMER_SAFE_OPACITY_REVEAL` 阻断。

## 原子引用

- `catalog/atoms.index.json`：758 个原子完整字段。
- `catalog/styles.index.json`：161 个 style。
- `catalog/capabilities.index.json`：capability 反向索引。
- `docs/CALLING-CONTRACT.md`：标准引用合同。
- `docs/COMPOSITION-RULES.md`：组合和阻断条件。

只读审计：

```bash
SHOTCRAFT_LIBRARY_HOME=vendor/shotcraft-atomic-library
node "$SHOTCRAFT_LIBRARY_HOME/verify.mjs"
node "$SHOTCRAFT_LIBRARY_HOME/cli.mjs" stats
node "$SHOTCRAFT_LIBRARY_HOME/cli.mjs" list \
  --capability OPACITY_REVEAL \
  --layer EVIDENCE \
  --phase REVEAL \
  --portrait-ready true
```

生产中不得用示例 request 代替当前 review/approval 编译结果。

## 组合限制

- 每镜最多 4 个 atom；真实 B-roll 通常 1 个。
- 同一 phase 最多 1 个主动作 family/style 和 1 个辅助动作 family/style。
- 同 layer、同 phase、跨 style 默认阻断；双方都登记 `crossStyleComposable=true` 才继续。
- 同 property group 默认冲突，只有矩阵明确同一 blend operator 才可 blend。
- 未知 ID、缺 compatibility、重复 atom、缺素材、变量、几何或 host capability 一律阻断。
- 竖屏先应用 portrait compatibility；BLOCKED atom 不得靠 CSS 或裁切强行执行。
- 组合通过只证明原子彼此兼容；仍需当前 run binding、HyperFrames consumer、动态预览和人工复核。

## 设计来源优先级

对内容区的卡片、标签、列表、步骤、对比和信息组件，按以下顺序选择：

1. 当前 758 原子库中与语义、phase、layer、geometry 和 portrait compatibility 匹配的 Resolver allocation。
2. 当前项目已经批准且仍满足同一素材身份和几何合同的 allocation。
3. 没有合格 allocation 或 consumer fail-closed 时，记录阻断原因后使用最小确定性 HyperFrames fallback。

不得先手写组件动画再反向挑一个 atom 名称包装。不得复制原 style 演示文字、素材或布局；只执行 allocation 的动作语法并绑定当前镜头内容。

`styleId`、`atomId`、adapter 名称、工程文件名和调试标签只写入 execution ledger 与 receipt，不得作为画面标签进入发布视频。用户可见标签必须由当前批准文案或当前镜头语义生成。

全局禁止将 3–7 个并列项实现为“中心荧光圆/圆环 + 六条放射连接 + 六个外围指标框”。优先检索 `card`、`stack`、`list`、`bento`、`label`、`tag`、`tile`、`panel` 和 `grid` 风格；真实关系确需连线时也不得退回六向圆环模板。

当每项只是短词或短语时，先检索 `pill`、`tag`、`label`、`chip`，再考虑 `card`、`panel`、`bento`。解析到卡片类 allocation 也不得机械复制大容器；当前内容只需短标签时，将动作语法绑定到内容自适应的小标签宿主。大卡片仅用于含说明、来源、截图或两层以上信息的项目。

## 正式 consumer 覆盖

正式 consumer 覆盖当前独立快照的完整 portable ABI：

```text
758 atoms
735 SCALAR_CHANNEL
20 TEXT_HOST_PROGRAM
3 LAYER_HOST_PROGRAM
18 resolved target channels
INTERPOLATE | KEYFRAMES | SPRING | SOURCE_LOCKED_TYPOGRAPHY_V1
FLASH_CUT | SLOW_PUSH_IN | STROBE_BLACK_FRAMES
```

标量通道覆盖 `opacity`、`filter.blur`、`transform.rotation/x/y/scale/translate`、`mask.progress`、`path.progress`、`numeric.value`、`color.progress`、`text.progress`、`data.progress`、`scene.progress`、`media.progress`；consumer 也预留 `ui.progress`。文字程序按 20 个显式 program ID 注册，layer 程序按 3 个显式 kind 注册。consumer 读取原子自身 range、keyframes、spring、变量和 easing，保持相对点位与输出值，再同步注册到调用方唯一的 paused GSAP timeline。它不调用 `play()`、timer、RAF 或网络 fetch，也不控制 video seek；媒体仍由 HyperFrames 管理。

图像可以放在内容母版 clip 内的 target wrapper。带 `data-start` 的 video 不能嵌套在另一个 timed clip 内；必须作为 composition root 的直属媒体，固定在 `x=61,y=324,w=956,h=998`，自身携带 target 与素材身份标记，由主 timeline 动画 opacity。字幕作为更高层独立 overlay，不能被 video 覆盖。

每条 route 都必须命中唯一 `data-shotcraft-layer`。绑定当前素材时还必须匹配 `data-shotcraft-asset-id` 与 `data-shotcraft-asset-sha256`。特殊宿主合同如下：

- blur：`data-shotcraft-filter-host="blur"`。
- mask：`data-shotcraft-mask-host="inset-x"`。
- translate：plan 能确定组件，或 DOM 提供 `data-shotcraft-translate-component`。
- color：提供 `data-shotcraft-color-property` 与六位十六进制 from/to。
- spring：提供数值 `data-shotcraft-value-from/to`。
- path：目标必须是可读取 `getTotalLength()` 的 SVG path。
- text：提供 `data-shotcraft-approved-text`，只使用本轮批准文本。

758/758 表示当前 portable ABI 都有编译和宿主执行路径，不表示任意原子可用于任意镜头，也不表示复制原 style demo。Resolver eligibility、portrait compatibility、组合矩阵、当前变量/几何、host capability、真实素材身份、动态预览和人工复核继续逐项生效；缺一项就 fail closed。

## 真实素材规则

- bound 当前素材必须恰为 `956x998`，并由 `ffprobe` 记录宽高、codec 和路径。
- `support_broll` 永远保持 D 级。
- B-roll 保留源视频运动，只增加一个必要的建立/交接动作。
- 文档/UI 先建立身份，再可读停留；没有真实 rect 时不做原子聚焦。
- 素材从全貌到细节必须保持同源连续。
- 原子只负责 motion/framing，不自动调色、模糊、渐变、外壳或字幕。

## 编译

```bash
python3 scripts/prepare_generation_jobs.py \
  --review /absolute/path/to/review-sheet.json \
  --approval /absolute/path/to/approval.json \
  --registry assets/templates.registry.json \
  --output /absolute/path/to/generation-jobs.json

node scripts/compile_shotcraft_hyperframes_jobs.mjs \
  --jobs /absolute/path/to/generation-jobs.json \
  --output /absolute/path/to/shotcraft-hyperframes-bundle.json

node scripts/compile_shotcraft_hyperframes_consumer.mjs \
  --bundle /absolute/path/to/shotcraft-hyperframes-bundle.json \
  --shot-id S001 \
  --composition-id main \
  --output /absolute/path/to/hyperframes-project/assets/shotcraft-plan.js \
  --receipt /absolute/path/to/hyperframes-project/shotcraft-consumer-receipt.json
```

将 `assets/shotcraft-portable-consumer.js` 与 plan 一起同步加载。任何 `BLOCKED`、缺 runtime receipt 或素材身份/固定几何不匹配都不得进入预览。

全库覆盖自查：

```bash
node scripts/audit_shotcraft_hyperframes_consumer.mjs \
  --output /absolute/path/to/shotcraft-consumer-coverage-receipt.json
node scripts/audit_shotcraft_hyperframes_consumer.mjs --output /absolute/task/consumer-audit.json
```

前者逐原子核验 program/params hash、executor、driver 和通道，并要求 `programsCompiled=758`；后者在浏览器内覆盖 18 类通道、20 个 text program、3 个 layer program，并验证缺 host contract 会阻断。两者都通过后，才可声称正式 consumer 对当前 758 portable ABI 完整覆盖。
