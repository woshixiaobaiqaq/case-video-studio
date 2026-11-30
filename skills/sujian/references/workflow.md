# 素笺完整执行流程

以下命令均从 Skill 根目录（`${CLAUDE_PLUGIN_ROOT}/skills/sujian`）执行；python 使用 python3。已有当前负责人授权覆盖某阶段时沿用授权并如实记录，不重复询问，也不得伪造批准。设计批准、成片接受由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 登记（附负责人原话），未登记前不编译、不渲染、不交付。

## 单一 Schema

1. `review/review-sheet.json` 只使用旧版 `legacy_review_v1` 字段。
2. 根级只写：`project_id`、`version`、`template_registry_version`、`script_source`、`voice_or_srt_source`、`shots`。
3. 每镜只写旧字段：原句、时间、认知任务、route、模板、证据/素材绑定、文字层、layout、element timeline、camera curve、parallax、texture、Codex plan、禁止项和状态。
4. 不在审片单中增加 `execution_contract_version`、`content_master`、`material_display_plan`、`shotcraft_motion_request` 或 `hyperframes_execution`。
5. 批准后的 `prepare_generation_jobs.py` 才生成这些执行字段。执行合同变化不得反向改变审片 Schema。

## 固定包装 authority

始终加载 `assets/fixed-packaging.profile.json`，先用 `scripts/validate_base_r15_authority.py` 核对未改动的 r15 基准。该 profile 保留原版参数用于运行合同及历史复现；外观由注册风格包覆盖。新工程默认 `white-fashion-editorial@1.0.0`，`base-r15-legacy` 用于旧版复现。每个 run 只锁定一个风格，不允许项目 CSS 覆盖；不能把原版 profile 的旧配色误当成白色风格的生效配色。

- 发布画布：`1080x1920`。
- 窗口：`x=43, y=215, w=992, h=1380`。
- 内容宿主坐标：`x=61, y=324, w=956, h=998`，比例 `478:499`；固定母版只锁定这块空洞的坐标和裁切边界，不拥有内部设计。
- 字幕：以最终 r15 生效 CSS 为准，`Source Han Tech`、`46px/900`、line-height `1.08`、字距 `-0.04em`，内容区左右 28px、底部 16px、高 96px，单行白字、黑色 6px 描边、4px 黑色硬阴影、无底板；产品名、金额、成对引号和句末标点不得拆开，不缩字号硬塞。
- 外观默认暖灰背景、奶白纸面、1px细线、32px外卡圆角、18px内容窗圆角和一体底部白板；不显示控制圆点、荧光网格、绿色便签、胶带或硬投影。详细参数与版本来自风格注册表；旧r15配色只属于legacy风格。
- 外壳保持静止；运动只发生在 `CONTENT_MASTER_PIXELS` 内。
- 禁止 `object-fit: cover`、遮罩或事后裁切把不合规素材冒充 `956x998`。
- 固定母版包含背景、窗口、标题栏、内容开口边框、底部主题信息区，以及覆盖在自由素材宿主之上的左上镜头标题、重点贴纸和底部字幕。956x998 的底层素材、HUD、底部事实标签、模板布局和动效全部属于当前项目；脚手架的素材宿主必须为空。固定覆盖层不参与素材构图，字幕继续执行 46px profile。窗口外四角和上下保留区不增加可读信息。

## 硬边界

1. 将项目、窗口、run 和素材根目录视为硬边界。
2. 生产路由优先级为 `EVIDENCE_BINDING > EDITORIAL_MG > source_broll/talking_head/no_visual`。
3. `GENERATIVE_NARRATIVE` 和所有 MiniMax/付费生成任务当前禁用；改用真实素材或确定性 HyperFrames MG，无法改写时阻塞。
4. 原文、产品、UI、网页、图表、数字、论文和实拍表现必须绑定真实来源。
5. 每段只选一个主模板，最多两个 modifier。
6. 批准前不得编译任务、解析 atom ID、启动预览或渲染。
7. 无有效 memory receipt、完整第一层设计卡或四项设计批准时 fail-closed；`needs_timing` 不得绕过 0–10 秒 hook 设计。
8. `preview` 批准不等于 `final` 批准；保留所有 attempt。
9. GA 通用素材保持 D 级，只能进入 `material_bindings`，不能满足事实证据闸门。
10. X 只用于候选发现；没有素材级授权不得下载或编译。
11. 真实素材进入执行前必须已经绑定为一个 `ffprobe` 可读的 `956x998` 图像或视频。PDF 和未绑定源文件不能直接进入原子解析。
12. 758 原子库只从 `vendor/shotcraft-atomic-library/current.json` 读取；不属于 4.3，不读取 4.3 的 run、素材、批准、QC 或 Renderer authority。
13. 分镜和模型不得生成 `atomId/styleId`；批准后只接受独立 Resolver allocation。
14. 每镜最多 4 个 atom；真实素材首条路线默认只请求一个 `OPACITY_REVEAL + CURRENT_ASSET`，没有核验矩形时不得请求 focus atom。
15. bundle 编译成功不等于 HyperFrames 已执行；必须继续生成 consumer plan、完成浏览器 runtime receipt、通过动态预览和人工审片。
16. 正式 consumer 覆盖当前独立快照的完整 portable ABI：758 个原子（735 `SCALAR_CHANNEL`、20 `TEXT_HOST_PROGRAM`、3 `LAYER_HOST_PROGRAM`）、18 个已解析 target channel 和 7 类 driver。覆盖表示可编译并注册对应宿主程序，不绕过 Resolver、portrait compatibility、组合矩阵、当前素材身份、变量、几何或 DOM host contract；任一条件缺失仍必须阻断。
17. 将当前 758 原子库作为内容区卡片、标签、列表、步骤、对比和信息组件动效的第一设计来源。先提出语义 need 并交给 Resolver；只有库中没有合格 allocation 或执行合同阻断时，才允许手写确定性动效，并记录 fallback 原因。
18. 全局禁止“中心荧光圆/圆环 + 六条放射连线 + 六个外围指标框”及其近似变体。需要表达 3–7 个并列项、组成项、能力或指标时，优先使用原子库的卡片栈、Bento、标签组、步骤列表、对比卡或关系分栏；不得把重复的 `默认值` 填充为占位节点。
19. 信息组件按内容密度定尺寸：单项 2–10 字、总项数不超过 7 时，默认使用随文字收缩的小标签、气泡、pill 或 chip，边框不得铺满可用宽高；只有单项包含两层以上信息、证据截图或长句时才升级为大卡片。
20. 小标签只适用于纯概念 `EDITORIAL_MG`。镜头已有或应当使用真实 B-roll、网页、UI、文档或截图时，素材必须成为主视觉；不得把素材降成暗底或小卡片，再让标签墙占据主要面积。
21. 每个 B-roll 或证据镜头最多保留一个由当前口播提取的 2–12 字段落/句义重点贴纸；它是上层语义锚点，不是第二字幕。底部事实标签不是固定模板，而是默认关闭的 `BOTTOM_FACT_LABEL_GROUP` 可选动效组：仅当第一层设计确认需要拆解当前素材里的 `1–3` 个并列数字、对象、步骤或结果，且逐镜人工批准后，才由 Resolver 从 758 原子动效库分配。它必须停在字幕安全带之上，不得重复贴纸、标题、字幕或项目便签；不需要时不得创建、占位或播放。其位置、容器和与审片标注的隔离以 `references/editorial-readability-and-broll.md` 为唯一文字 authority。
22. 网页、UI、文档和截图先用不超过 0.60s 建立来源身份，再连续推近到被讲述区域并保持可读；两个来源需要比较时，按口播顺序全幅切换或横移，不允许双页平铺后让正文缩到不可读。
23. 真实 B-roll 与事实素材都必须先制作为原生 `956x998` 绑定文件并完整填满内容母版；播放器只使用 `object-fit:contain`。禁止依赖 CSS `cover`、9:16 外裁或黑边填充冒充合规画幅。
24. 普通字幕固定使用最终 r15 源码的 `Source Han Tech 46px/900`、白字、黑色 `6px` 描边、`0 4px 0` 黑色硬阴影、无底板；任何镜头、旧模板或内联样式都不得把普通字幕缩成 `35/31/27/23px`。一行放不下时必须重新按完整语义切句，不得缩字号、挤字距或把当前语义的尾词甩到下一句。
25. 全局禁止“空网格/暗底 + 4–7 个散落小气泡、pill、chip 或胶囊标签”作为主视觉。凡语义可以匹配真实 B-roll，必须改为原生 `956x998` 视频主背景。只有并列项本身是当前镜头必要信息并已获批准时，才调用 `BOTTOM_FACT_LABEL_GROUP`：使用 `1–3` 个深色矩形标签，浅色细边、白色粗体大字，随内容等宽排列，整体不得进入底部 `112px` 字幕安全带，只按语义依次进入。它可以和顶部重点贴纸同时存在，但两者不得重复信息。固定母版不得预装该组，模板不得替 Resolver 选择原子；用户截图中圈选标签组的黄色框仅为审片标注，不得进入成片。纯概念 MG 若没有适配素材，改用大卡片、步骤或对比分栏，不得回退为空网格标签墙。
26. 第一层设计卡在选择模板前完成标题/正文隐喻的指代消歧：写出 `literal_referent`、`forbidden_literalization` 和首镜可见证明。未确认指代对象时禁止把“脸、手、战争、流水线”等修辞直接具象成人脸、人物或场景。
27. 内容区镜头标题只保留一个，默认不超过 6 个汉字；无法在 8 个汉字内概括时重写标题，不缩字号、不再增加副标题。标题只负责导航，不复述普通字幕。
28. 审片圈选、箭头、黄色/绿色矩形和批注文字属于 review overlay，必须与成片 DOM、素材和字幕分层；除非审片回执逐项批准为画面元素，否则不得进入 preview/final。
29. 同一镜头组的展示卡和相邻 B-roll 不得仅靠重命名复用同一源文件。最终预览前按原始 source SHA-256 生成唯一性账本；重复项需逐项给出语义必要性并人工批准，否则替换。
30. 中文观众必须不依赖英文理解证据卡。主标题、结论、解释与状态词全部中文；英文只允许保留为原始来源身份、原文标题或 locator。英文证据摘要不得进入预览。
31. 当口播存在可匹配的真实对象或情境时，内容母版必须使用当前 run 的原生 956x998 B-roll/证据满幅填充。居中大字可以覆盖在 B-roll 上，但必须开放行距、保证对比并避开底部字幕；不得回退为纯黑底大字。
32. `assets/base-r15-reference-source/` 保留运行逻辑、字体、几何、结构与字幕来源，外观只使用 `assets/shell-themes.registry.json` 已注册且hash一致的风格包。新增外观不得更改语义结构、相机/HUD、素材绑定、时间线、宿主和QC合同。
33. 对 `information_density=low`，或视觉中心仅有短字、图标、1–3 个空容器的 `medium` 镜头，只要素材库存在许可明确且语义匹配的真实对象，就必须优先增加全幅 B-roll；保留的 MG 只作为一层结论或关系信息覆盖。相邻镜头不得复用同一原始 source SHA，且不得为了凑 B-roll 使用不相干素材。
34. 证据画面必须是官方网站、官方仓库、原始文档、原始数据或官方社交帖的真实截图/录屏；禁止重绘、改写或生成“证据摘要卡”。优先在官方 GitHub 的 README、实验目录、原始结果、issue/release 和媒体资源中寻找可视证据。
35. 证据镜头沿用 r15 的干净原页展示：完整页面建立身份后推近/切换，可在放大完成后使用无文字 HUD 框定位已经核验的关键区域；禁止叠加“来源”“全页展示”“冻结来源”“已核验”等制作状态文字。来源 URL、locator、hash 和冻结状态只进入 ledger/receipt，不进入成片。
36. 若没有能直接支持口播的真实证据页面，改用许可明确的相关 B-roll，并在 ledger 中保持 `evidence_level=D`；不得把 B-roll、第三方帖子或自制示意图冒充事实证据。
37. 生产创新按职责分层：记忆层只保存稳定 authority、偏好和禁用项；逐镜创新的主要归属是语义视觉策略层；模板/758 原子/HyperFrames 只执行已批准策略；审片质检层验证实际实现。不得把逐镜策略堆进记忆层，也不得让原子库越权替代视觉策略判断。
38. 整条视频只使用一套 `SVS01_SEMANTIC_VISUAL_DECISION` 语义视觉决策策略；真实素材、静态文字资料语义相机、语义 B-roll 卡片、多卡满幅、认知动作布局和主动留白是六种可组合能力，不是六套互斥策略。每镜填写一个 `semantic_strategy_id`、一至三个 `capability_ids`、最多两个 `modifier_ids` 和 `selection_reason`；整条视频可以包含全部能力。
39. `prepare_generation_jobs.py` 必须将生产策略 ID、recipe 和必需执行回执编译进 job。HyperFrames 项目必须写出 `production-strategy-map.json`；策略执行审计未通过，不得交付 preview/final。
40. 生产测试候选采用淘汰制：memory、design、r15 authority、r15 project、editorial readability、forbidden motion、production strategy execution、HyperFrames strict check 中任一闸门失败，立即标记 `REJECTED_FROM_PRODUCTION_TEST`，不得降级、兼容旧样式或带病进入队列。被淘汰候选的历史文件与失败回执保留只读追溯，不删除原始素材或旧成片。
41. `SVC02_TEXT_EVIDENCE_SEMANTIC_CAMERA` 只用于静态带文字资料：网页截图、PDF/报告/文章/表格/幻灯片渲染页。视频、GIF、动画 WebP 和录屏一律不得进入语义相机。口播完整语义必须绑定已核验 locator 和 `956x998` 原页矩形；相机终点由确定性公式编译。HUD 不是数量指标：人物来源、知识/文档页和品牌 B-roll 默认使用 `hud_policy=none`；只有必须指认已核验界面控件或局部数据时才用 `exact_rect`，且 HUD 与资料共享 transform group。禁止手写“看起来差不多”的 x/y/scale。
42. 同一张纸的多个正文焦点必须复用同一页面 DOM 和相机：从 transform A 连续 pan/pan_zoom 到 transform B；使用 HUD 时，旧 HUD 必须先退出，落稳后再显示新 HUD。不得复制同页交叉淡化或每次缩回整页。page/source SHA 改变才允许 `slide-left/slide-up/cut/zoom`。
43. 每个语义相机镜头在进入 HyperFrames 前必须用 `assets/semantic-camera-plan.schema.json` 建立计划，并由 `scripts/compile_semantic_camera_plan.py` 生成 `READY_FOR_PRODUCTION_TEST` 回执。未核验焦点、矩形越界、hash 漂移、时间未绑定，或 `exact_rect` HUD 与相机不同组，一律淘汰。
44. 每个语义相机焦点渲染后必须在落稳、停留中段和退出前三个时点运行 `scripts/probe_semantic_camera_drift.py`。运行时 x/y/scale 必须等于编译值；`exact_rect` 模式还要求图片与 HUD 的 transform group 一致，HUD 四边与正文投影的最大误差不得超过 2px；`none` 模式必须不存在 HUD group。缺帧、超差或 hash 漂移立即淘汰。
45. S002/S003/S040/S042 的已认可表现形式以 `validated-expression-recipes.registry.json` 为唯一配方索引。ER01 只允许1个静态资料页；ER02只允许2–4个不同SHA的静态来源；ER03必须正好2段不同SHA的B-roll；ER04必须4–6段不同SHA的B-roll。素材不足时减少信息项或阻塞，不得复制补位。
46. 音效必须先写入 `semantic-audio-plan.json` 并绑定实际视觉语义事件。每个完整 60 秒区间至少 6 个音效；最后不足 60 秒的尾段，时长小于等于 30 秒时固定 2 个，超过 30 秒时固定 3 个。`0.000–0.999s` 内必须有一个 `opening` 开场音效。默认优先使用可听时长不超过 1.5 秒的短提示音；更长音效必须逐条记录语义必要性，不得为了凑密度随机铺音效。
47. 每个新项目必须先用 `scripts/scaffold_fixed_shell.py` 创建外壳源码、字体、`frame.md` 与 `fixed-shell.json`；所有 composition 都必须登记并通过 `scripts/validate_fixed_shell_project.py`。禁止从空白 HTML 手写近似外壳，禁止项目 CSS 覆盖固定外壳。

## 执行命令与原始技术约束

### 0. 记忆预检

先读取本包 SKILL.md 与 references/editing-rules.md；读取 r15 基准 authority、运行回执、真实源码快照和注册风格包；运行 r15 authority 校验后生成 `memory-receipt.json`，再运行 `verify`。无 `READY` 回执、r15 样式来源缺失、来源 hash 漂移或冲突未解决时，不得冻结输入、写分镜、审片、下载素材、预览或渲染。

```bash
python3 scripts/validate_base_r15_authority.py
python3 scripts/memory_receipt.py create \
  --project-id PROJECT_ID \
  --project-authority /absolute/path/to/current-project-authority.md \
  --output /absolute/path/to/review/memory-receipt.json
python3 scripts/memory_receipt.py verify \
  --receipt /absolute/path/to/review/memory-receipt.json
```

创建首个 composition 时立即安装固定外壳；后续每个 composition 都从同一脚手架创建：

```bash
python3 scripts/scaffold_fixed_shell.py \
  --project /absolute/path/to/hyperframes-project \
  --composition-id S001 --duration 5.2 \
  --window-title "CURRENT.PROJECT" --shot-code "S001 · T01" \
  --shot-title "当前镜头标题" --keyline "当前镜头重点" \
  --caption "当前语义字幕。" \
  --topic-title "当前项目标题" --topic-subtitle "一句项目副标题" \
  --category "TECH · EXPLAINER" --conclusion "当前项目结论"
```

### 1. 冻结输入

记录确认文案、音频/SRT、帧率、时长、素材根、来源、许可、隐私和本轮 `review/preview/final` scope。缺逐字稿时停止；缺时间码时允许审片，但真实素材原子编译前必须补成精确时间范围。

### 2. 按认知动作切分

使用 `CLAIM / EVIDENCE / COMPARE / NUMBER / PROCESS / DIALOGUE / NARRATIVE / TRANSITION / BREATH`。先写 `audience_takeaway`，再决定画面；不要按标点机械切镜。

### 3. 先完成语义视觉导演第一层与生产策略

对每镜先写唯一视觉主语、观众问题、证明/感受需求、选中与拒绝路线、956x998 构图/焦点/阅读顺序/语义裁切、信息密度、动效目的和转场逻辑；然后填写统一策略 ID、当前镜的一至三个能力和最多两个 modifier，并说明为何服务当前语义。若语义符合已验证配方，再填写 `expression_recipe_id`；配方可以为空，但不得写未知或不兼容 ID。再写全片设计脊柱、独立 0–10 秒 hook 与回扣开场且零尾帧的结尾。保存到 `review/design-foundation.json`；验证通过后才允许填写 `template_candidate`。

```bash
python3 scripts/validate_design_foundation.py \
  --design /absolute/path/to/design-foundation.json \
  --review /absolute/path/to/review-sheet.json \
  --memory-receipt /absolute/path/to/memory-receipt.json
```

### 4. 选择 route 与模板

```text
需要看见来源、界面、图表、真实结果或 A/B 证据？ -> EVIDENCE_BINDING
否则关系、结构、流程、概念或数字可确定性表达？ -> EDITORIAL_MG
否则已有展示对象、背景 B-roll、口播或无需画面？ -> source_broll / BACKGROUND_BROLL / talking_head / no_visual
否则 -> 阻塞，不进入生成模型
```

从 T01–T21 选择一个语义布局。T01–T21 只决定 r15 内容母版内部的信息组织，不是可替换的视觉主题；几何、字幕和动效合同继续来自r15运行基准；外壳和底板外观来自本run锁定的注册风格包。置信度低于 `0.70` 时保持 `draft/needs_prompt_review`；缺证据时标记阻塞，不生成替代图。

选择 `T07` 或 `T21` 时不得直接实现放射式中心节点图。先将语义重排为卡片、标签、步骤或关系分栏，再向 758 原子库提交语义请求；只有真实关系图必须保留方向连接时，才允许少量有证据的连接线，且不得形成六向荧光圆环模板。

每次预览在 HyperFrames `check` 前运行禁用图形审计：

```bash
python3 scripts/audit_forbidden_motion_patterns.py \
  --project /absolute/path/to/hyperframes-project \
  --output /absolute/path/to/forbidden-motion-pattern-audit.json
```

审计非零退出时不得交付预览。

同时运行编辑可读性与 B-roll 去重审计；有 B-roll 时传入当前 run 的绑定账本：

```bash
python3 scripts/audit_editorial_readability.py \
  --project /absolute/path/to/hyperframes-project \
  --broll-ledger /absolute/path/to/current-broll-ledger.json \
  --output /absolute/path/to/editorial-readability-audit.json
```

标题过长、多个标题、审片 overlay 泄漏、字幕字号漂移或源 SHA-256 重复时不得交付预览；没有 B-roll 的项目可省略 `--broll-ledger`。

### 5. 差量补真实素材

先完成模板和确定性动画骨架，再只寻找缺失 slot。本地库优先；GA 只补 D 级辅助素材；X 只记录候选。真实证据必须保存绝对路径、来源、locator、hash 和隐私要求。

审片阶段可以引用原始 PDF；执行阶段必须把当前要显示的页、界面或视频预先绑定成 `956x998` 图像/视频，并将该文件写入相应 `evidence_bindings[].path` 或 `material_bindings[].local_path`。

### 6. 输出旧版审片包

```text
review/
├── review-sheet.json
├── memory-receipt.json
├── design-foundation.json
├── review-sheet.md
├── material-request.md
└── decision-log.md
```

运行：

```bash
python3 scripts/validate_review_sheet.py \
  --review /absolute/path/to/review-sheet.json \
  --registry assets/templates.registry.json
```

修复全部 error，并向用户呈现 warning。审片单中不得出现执行期新字段。

### 7. 核对已有制作授权与批准范围

设计批准、成片接受由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 登记（附负责人原话），未登记前不编译、不渲染、不交付。

批准回执除旧字段外，必须分别确认全片设计脊柱、0–10 秒 hook、全部设计/审片镜头的第一层设计与模板、预览 scope，并绑定 memory/design hash。少一镜也阻断。旧审片单中的 `needs_prompt_review` 在收到精确批准回执后可以编译；`draft`、素材阻塞、权利阻塞和返工态仍不可编译。

### 8. 批准后编译真实素材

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

脚本必须：

- 注入固定运行 profile 与 `shell_theme` 锁；非legacy风格必须与 `approval.json` 中的 `shell_theme` 完全一致。风格选择不写入旧审片单schema。
- 从 `PATH` 自动发现 `ffprobe`；也可用 `DIRECT_VIDEO_FFPROBE` 显式指定。
- 用 `ffprobe` 验证当前真实素材恰为 `956x998`。
- 展示对象才进入 Shotcraft；背景 B-roll 满幅保留自身运动，不强制 Shotcraft 或附加动画。
- 将旧字段编译为 `material_display_plan`、一个安全的语义 atom need 和固定 HyperFrames 连接链。
- 将批准的生产策略 ID、生产 recipe 与必需执行回执编译到每个 job，执行端不得重新选择另一策略。
- 记录 `paid_generation_tasks=0`、`minimax_execution=disabled`。
- 对 PDF、错误尺寸、缺 hash、缺许可或不精确时间码停止。

### 9. 解析原子并生成 portable binding

```bash
node scripts/compile_shotcraft_hyperframes_jobs.mjs \
  --jobs /absolute/path/to/generation-jobs.json \
  --output /absolute/path/to/shotcraft-hyperframes-bundle.json
```

连接固定为：

```text
legacy storyboard -> approval -> fixed packaging + ffprobe -> deterministic_resolver -> portable_binding -> HyperFrames
```

收到任何 `BLOCKED` 时停止。HyperFrames 只能读取 allocation 与 current-run binding，不得导入原 style 演示内容。

### 10. 编译并挂载正式 HyperFrames consumer

每个镜头单独编译同步加载的 plan：

```bash
node scripts/compile_shotcraft_hyperframes_consumer.mjs \
  --bundle /absolute/path/to/shotcraft-hyperframes-bundle.json \
  --shot-id S001 \
  --composition-id main \
  --output /absolute/path/to/hyperframes-project/assets/shotcraft-plan.js \
  --receipt /absolute/path/to/hyperframes-project/shotcraft-consumer-receipt.json
```

HyperFrames 工程同时复制 `assets/shotcraft-portable-consumer.js`，在创建唯一 timeline 后同步挂载：

```js
const tl = gsap.timeline({paused: true});
window.ShotcraftPortableConsumer.register({
  root: document.querySelector('[data-composition-id="main"]'),
  timeline: tl,
  plan: window.__shotcraftConsumerPlans.main
});
window.__timelines.main = tl;
```

DOM 必须逐字携带 plan 中的当前素材身份：`data-shotcraft-layer`、`data-shotcraft-asset-id`、`data-shotcraft-asset-sha256`；root、窗口和内容母版分别标记 `data-shotcraft-profile`、`data-shotcraft-window-shell`、`data-shotcraft-content-master`。consumer 会在注册时核对实际 `1080x1920 / 43,215,992,1380 / 61,324,956,998` 几何，任何漂移立即抛错。

通道还必须满足明确的宿主合同：blur、mask、translate、color、spring 分别使用 plan 指定的 `data-shotcraft-filter-host`、`data-shotcraft-mask-host`、`data-shotcraft-translate-component`、color from/to/property 和 value from/to；path 必须绑定 SVG path；text program 必须绑定当前批准文本。不得用原 style 的 demo 文字、素材或布局代替当前 run 内容。

### 11. QC

先验证所有 composition 的固定外壳源码、slot、字体、`frame.md` 与项目回执：

```bash
python3 scripts/validate_fixed_shell_project.py \
  --project /absolute/path/to/hyperframes-project \
  --output /absolute/path/to/fixed-shell-audit.json
```

缺失 composition、slot、源码 hash、字体或 authority 时立即淘汰，不得进入 r15 项目审计或 HyperFrames check。

HyperFrames 根目录必须提交 `production-strategy-map.json`，并先通过逐镜策略执行审计：

```bash
python3 scripts/audit_production_strategy_execution.py \
  --jobs /absolute/path/to/generation-jobs.json \
  --project /absolute/path/to/hyperframes-project \
  --output /absolute/path/to/production-strategy-audit.json
```

该 map 必须按 jobs 的镜头顺序记录 `shot_id`、`semantic_strategy_id`、`capability_ids`、`modifier_ids`、`status=implemented` 与 `implementation_receipts`。注册表要求的任一回执缺失即阻断。

先验证源与绑定素材：

```bash
python3 scripts/validate_content_master.py \
  --source /absolute/path/to/source \
  --bound /absolute/path/to/bound-956x998.mp4
```

当前 HyperFrames 项目根目录必须提供 `r15-template-map.json`，逐镜记录 `r15_reference=S001–S021`。随后先运行：

```bash
python3 scripts/audit_base_r15_project.py \
  --project /absolute/path/to/hyperframes-project \
  --output /absolute/path/to/r15-project-audit.json
```

再运行 `npx hyperframes check --strict --snapshots`。前者检查新项目自身是否继承r15运行几何、字体、字幕、内容母版、素材填充、结构映射及所选注册风格的源码锁；不能用“参考源码本身未漂移”代替当前项目合规。之后继续检查源证据、数字、许可、连续性、atom allocation、组合上限、portable binding、consumer runtime receipt、单一 paused seek-safe timeline、动态预览和人工审片。只有全部通过才能报告完成；不得在人工批准前 final render。

同一生产候选还必须执行可读性/B-roll 去重与禁用动效审计：

```bash
python3 scripts/audit_editorial_readability.py \
  --project /absolute/path/to/hyperframes-project \
  --broll-ledger /absolute/path/to/broll-ledger.json \
  --output /absolute/path/to/editorial-readability-audit.json
python3 scripts/audit_forbidden_motion_patterns.py \
  --project /absolute/path/to/hyperframes-project \
  --output /absolute/path/to/forbidden-motion-audit.json
```

任一审计输出 `candidate_status=REJECTED_FROM_PRODUCTION_TEST` 时停止，不得继续动态预览、人工审片或 final render。

存在音效时必须同时审计语义绑定、首秒开场音效、短提示音优先和分钟密度：

```bash
python3 scripts/audit_semantic_audio_plan.py \
  --plan /absolute/path/to/semantic-audio-plan.json \
  --output /absolute/path/to/semantic-audio-audit.json
```

完整 60 秒区间少于 6 个音效、尾段数量不符合 `<=30s:2 / >30s:3`、首秒没有 `opening` 音效、音效未绑定语义事件，或超过 1.5 秒且没有例外理由时，候选必须标记 `REJECTED_FROM_PRODUCTION_TEST`。

独立 consumer 覆盖审计与浏览器契约测试：

```bash
node scripts/audit_shotcraft_hyperframes_consumer.mjs \
  --output /absolute/path/to/shotcraft-consumer-coverage-receipt.json
node scripts/audit_shotcraft_hyperframes_consumer.mjs --output /absolute/task/consumer-audit.json
```

审计必须报告 `atoms=758`、`programsCompiled=758`、`SCALAR_CHANNEL=735`、`TEXT_HOST_PROGRAM=20`、`LAYER_HOST_PROGRAM=3`、`blockers=0`；浏览器测试必须同时通过严格 HyperFrames 检查和缺失 host contract 的 fail-closed 反例。它们证明 portable consumer ABI 覆盖，不等于 758 个原 style demo 的逐像素复刻，也不代替当前镜头人工审片。
