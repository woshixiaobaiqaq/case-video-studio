# 动画优先与素材回退协议

## 决策顺序

先完成当前镜头的语义判断、生产路由和模板设计，再判断是否真的缺素材：

```text
21 套模板能否用代理（Claude Code 等）完成确定性动画？
  -> 能：直接设计动画，不检索外部素材
  -> 不能：写出唯一、具体的 material slot

该 slot 是否属于事实证据、真实产品、UI、网页、图表、原文或数字？
  -> 是：只向项目真实来源索取，不去通用素材站替代
  -> 否：先查本地素材库；无合适结果时再查用户授权的 你有授权的素材站；仍无匹配时去 X 发现候选
```

外部素材是最后一层辅助，不改变已选模板，不反过来驱动文案和镜头语义。

## 可从 你有授权的素材站补充的角色

只允许以下非事实角色：

- `generic_context`：不指向具体人物、公司或事件的通用环境。
- `narrative_broll`：情绪、动作、生活方式等叙事垫片。
- `texture`：纸张、颗粒、光斑、自然纹理。
- `motion_plate`：无字背景、粒子、光效或转场底板。
- `character_plate`：不代表真实当事人的匿名人物情境。
- `environment_plate`：不代表真实地点或事件的环境空镜。
- `mg_support`：供 Editorial MG 裁切、遮罩或拼贴的辅助元素。

不得将通用素材绑定为 `factual_evidence`，也不得替代真实文档、界面、图表、论文、聊天、数字、产品结果或新闻现场。

## 本地优先

本地库默认位于：

```text
/absolute/task/material-library
```

每个明确的 material slot 依次执行：

1. 用语义、画幅、时长、角色和负面条件检索本地库。
2. 只接受 `status=ready`、hash 校验通过且许可状态明确的文件。
3. 没有命中时才浏览 `https://ga.nasuyun.com/`。
4. 在 GA 搜索时使用镜头需求，不使用宽泛词；先看预览、方向、时长和人物风险。
5. 每个 slot 最多暂存 1–3 个强候选，禁止无目的批量下载。
6. 下载后先进入 `incoming/`，再用 `scripts/material_library.py register` 注册。
7. 许可不明确的文件进入 `quarantine/`，不得编译进生成任务。

GA 仍无匹配时，可以去 X 定向搜索。X 候选必须先记录为链接，不自动下载；每个帖子保存精确 `/status/` URL、作者、发布时间、查询词和权利状态。除非素材属于用户本人，或作者/权利人已经提供可核对的素材级复用授权，否则不能转为正式库存。

## GA 许可边界

2026-08-12 只读核对到的站点许可页覆盖网络视频用途，同时明确禁止素材转售、用作商标/标识，以及用人物素材造成负面影响或误导。执行时仍需以素材详情页和当时可见许可为准。

每条入库记录至少保存：

- 素材标题、检索词、详情页 URL、站点和抓取时间。
- 本地绝对路径、SHA-256、媒体规格和原始文件名。
- `role`、语义标签、适合画幅和项目/run 边界。
- `license_status`、许可 URL、许可说明和人物/品牌风险。
- `evidence_level`。GA 通用素材固定为 `D`，即只作非事实说明画面。

许可状态含义：

- `verified_asset_license`：详情页存在可核对的素材级授权。
- `verified_site_terms`：只核对了站点级许可；仍要遵守人物、品牌和用途限制。
- `unverified`：未完成许可核对，必须隔离。
- `restricted`：明确不适合当前用途，必须隔离。

## X 候选边界

X 是发现渠道，不是素材许可库：

- “帖子公开可见”不能记作 `verified_site_terms`，也不能直接编译到镜头。
- 精确帖子只进入 `material_candidates`，初始 `rights_status=unverified`。
- 已联系作者时可改为 `permission_requested`；明确拒绝时为 `rejected`。
- 只有取得可保存的素材级授权后才设为 `authorized`，下载后注册为 `license_status=verified_asset_license`。
- 若帖子来自项目官方/作者本人，它可以成为一手事实来源候选，但仍要把证据真实性和媒体复用权分开审核。
- 找证据时优先检查官方 GitHub 仓库的 README、实验目录、原始运行记录、结果文件、issue、release 与截图资源；仓库原始页面可以直接作为证据展示对象，不得重绘成自制总结卡。
- 不批量抓取、不删除水印、不绕过访问控制，不把第三方人物或事件视频改写成用户项目的真实现场。

## 素材绑定与审片

尚未取得权利或尚未下载的外部结果写入 `material_candidates`。辅助素材完成授权、下载和注册后才写入 `material_bindings`；两者都不能写进 `evidence_bindings`。每条绑定至少包含库内 `asset_id`、绝对路径、hash、来源 URL、角色、D 级标记、许可状态和检索词。

审片单要让用户分别批准：

- 模板和动画方案。
- 真实证据绑定。
- 通用辅助素材绑定。
- 固定包装和真实素材绑定；MiniMax 执行当前关闭。

任何辅助素材都不能解除证据模板的 `material_gate`。

## 绑定后的展示与原子动效

素材完成绑定后才设计具体展示，不从候选缩略图猜动作：

- B-roll 保留源视频的原生运动，只增加一个必要的建立、聚焦或交接动作；不叠加持续漂移、旋转或“为了动而动”的推拉。
- B-roll 必须成为内容母版内的主视觉并完整填满 `956x998`；先生成真实 `956x998` 绑定文件，播放器只用 `object-fit:contain`，不得用 CSS `cover` 隐藏比例错误。
- 每个 B-roll 镜头最多抽取一个 2–12 字关键词或结论；它只作素材索引，具体容器和审片标注隔离执行 `editorial-readability-and-broll.md`，不得自动生成黄色外框。
- 同一组展示卡和相邻 B-roll 按原始 source SHA-256 去重；转码、裁切或改名后的 bound SHA 不可代替源哈希。重复只在语义确有必要且人工逐项批准时允许。
- 网上下载并完成授权/注册的真实辅助素材仍是 D 级；Shotcraft 原子不会把它升级为事实证据。
- 证据、文档、UI 与静态图先建立完整身份，再沿同一素材进入已核验区域，保留可读停留；禁止黑场中央小图、斜卡片和猜测裁切。
- 证据展示保持 r15 式干净原页，不叠加“来源”“全页展示”“冻结来源”“已核验”等制作 HUD；这些字段只写入 ledger/receipt。
- 没有真实证据页面时必须退回相关且已授权的 D 级 B-roll，并明确它不满足事实证明；禁止生成或重绘证据摘要卡填空。
- 两个或更多网页/文档来源需要对比时按口播顺序全幅切换或连续横移；不得双页平铺后让正文变成不可读缩略图。
- 审片单继续使用旧 Schema，只写素材绑定、layout、element timeline、camera curve 与禁止项。批准后由 `prepare_generation_jobs.py` 生成 `material_display_plan -> shotcraft_motion_request -> hyperframes_execution`，再由独立 758 原子 SDK Resolver 选择 ID。
- 原子只负责已批准的 framing/motion，不自动调色、加滤镜、换背景或重绘真实素材。

## 常用命令

```bash
python3 scripts/material_library.py init \
  --library /absolute/task/material-library

python3 scripts/material_library.py search \
  --library /absolute/task/material-library \
  --query "匿名办公室 压迫感" \
  --role narrative_broll

python3 scripts/material_library.py register \
  --library /absolute/task/material-library \
  --file /absolute/path/to/incoming.mp4 \
  --title "匿名办公室工作场景" \
  --query "加班 压迫感 竖屏" \
  --source-url "https://ga.nasuyun.com/..." \
  --role narrative_broll \
  --tags "匿名,办公室,竖屏" \
  --license-status verified_site_terms \
  --license-url "https://ga.nasuyun.com/license" \
  --license-note "核对站点许可；不用于指代真实人物或事件"

python3 scripts/material_library.py verify \
  --library /absolute/task/material-library

python3 scripts/material_library.py record-candidate \
  --library /absolute/task/material-library \
  --title "某创作者发布的匿名办公室片段" \
  --query "加班 压迫感 竖屏" \
  --source-url "https://x.com/example/status/1234567890" \
  --creator "@example" \
  --role narrative_broll \
  --tags "办公室,压迫感,竖屏" \
  --rights-status unverified \
  --rights-note "仅登记候选，尚未取得复用授权"
```
