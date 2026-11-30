# 账号固定展示外壳

本文件定义每个新项目必须继承的发布外壳运行合同。外观只从 `publisher-skins.md` 的注册风格包选择，默认 `white-fashion-editorial@1.0.0`；下表中的外观描述已经按默认风格更新。机器 authority 是 `assets/fixed-shell.contract.json`，可复制源码在 `assets/fixed-shell/`。先运行 `scripts/scaffold_fixed_shell.py`，再设计当前项目的内容镜头。禁止从空白 HTML 重新手写一个近似外壳。

## 固定区域

| 区域 | 全局坐标 | 固定用途 |
|---|---:|---|
| 发布画布 | `0,0,1080,1920` | 暖灰纯色背景 `#e7e3de` |
| 顶部保留区 | `0,0,1080,215` | 只显示背景，不放标题、Logo、证据或可读文字 |
| 窗口 | `43,215,992,1380` | 奶白编辑卡、1px暖灰细线、32px圆角、低对比柔影 |
| 标题栏 | 窗口顶部 `108px`（边框内偏移） | 左：当前项目字标；右：镜头/模板或配方码；控制键隐藏 |
| 内容开口 | `61,324,956,998` | 底层素材宿主归当前项目/镜头；固定标题、重点贴纸和字幕作为独立覆盖层位于其上 |
| 字幕区 | `89,1210,900,96` | 固定覆盖层；单行 46px/900 白字、6px 黑描边、4px 硬阴影、无底板 |
| 主题信息区 | `61,1322,956,255` | 左侧无底板标题；右侧细线分栏分类与短结论 |
| 底部保留区 | `0,1595,1080,325` | 只显示背景，不放字幕或项目元数据 |

## 固定外壳的可变 slot

- `window-title`：标题栏左侧。写当前项目或账号窗口名，不复制参考项目名称。
- `shot-code`：标题栏右侧。写当前镜头 ID 与批准的模板/配方码。
- `shot-title`：覆盖层左上，可空。使用所选风格的短标题样式；它不属于素材 DOM，也不限制底层素材构图。
- `keyline`：覆盖层标题下方，可空。展示本段或本句的一个关键意思，不重复字幕全文。
- `caption`：覆盖层底部。可包含按时间切换的 cue，但任何时刻只显示一条单行字幕。
- `column-code`：底部标题区小眉题，放稳定栏目编号或栏目码。
- `topic-title`：底部左侧主标题；每个run只换批准文字；外观来自锁定风格包。
- `topic-subtitle`：便签副标题，承担一句项目框架或观众承诺。
- `category`：底部右栏上方，放分类与 taxonomy。
- `conclusion`：底部右栏下方，放简短账号结论或立场。

## 956x998 当前项目内容宿主

- 固定母版提供一个空的 `[data-current-run-content-host="956x998"]` 作为底层素材宿主。它不是固定 slot，不携带默认素材、HUD、标签、模板布局或动效。
- 当前项目可以在宿主内部自由实现真实素材、B-roll、网页、文档、Editorial MG、正文大字、证据标签和组合动效，只要服从证据、语义设计、批准、可读性及边界规则；不得复制固定镜头标题、重点贴纸或字幕。
- 固定母版另建 `content-overlay`，在素材宿主之上保存镜头标题、重点贴纸和字幕源码。三者与素材 DOM 分离：可以为空，但位置、字体和样式不可由素材模板重写。
- 当前项目只向覆盖层提供逐镜批准的文字和字幕 cue，不得把它们复制进素材宿主形成第二套包装。

## 普通字幕执行责任

- 每个composition只用已有固定覆盖层 `caption-zone` 输出普通字幕。项目提供当前批准的文字和cue起止时码；不得在根 `index.html`、素材宿主或其他层再建第二套普通字幕，也不得隐藏固定字幕区后另起全局字幕作为默认方案。
- 时基为最终配音 `final_voice_track`。一个字幕区可有多个cue节点，初始隐藏后交由本镜唯一paused、seek-safe timeline按起止时码互斥切换；全片任何时刻最多显示一条单行普通字幕，镜头交界也不得叠印。字幕不随素材相机/HUD变换。
- 字体、位置、描边和阴影沿用锁定caption profile；内嵌 `SourceHanSansCN-Heavy.otf` 的CSS别名是 `Source Han Tech`。放不下按完整语义重切，不缩字号、不用 `scaleX` 或额外收紧字距硬塞，保护profile规定的不可拆单元。
- `scaffold_fixed_shell.py --caption` 仅填静态单句，不会自动将整份SRT编译成互斥cue，也不会自动关闭另一显示层。执行端必须在现有固定字幕区实现本案cue调度，不创建第二renderer。
- 字幕验收须核对根页面、所有composition和活动字幕层，验证实际字体/变换、单行、cue互斥、镜头切点和安全带，并保留当前版本核验记录与画面证据。现有fixed-shell及可读性静态检查不能独立证明运行时无双字幕；缺少核验时记录待验证，不报告字幕QC完成。

## 层级与禁区

1. 外壳、窗口、控制键、内容开口边框、便签和栏目区始终静止。
2. 当前项目自行管理底层素材层级；固定覆盖层顺序为镜头标题 `z=18`、重点贴纸 `z=19`、字幕 `z=40`，内容开口边框位于最上方。HUD 和可选标签仍由当前镜头系统管理。
3. 内容底部 `112px` 是字幕安全带。关键证据、金额、产品名和 HUD 最终焦点不得依赖该区域才能读懂。
4. 外部四角不新增可读信息。平台安全区优先，窗口外只保留所选背景与柔影。
5. 标题只存在于底部便签；内容区不得再次重复项目主标题。内容区短标题仍执行 6 字默认、8 字硬上限。
6. 空外壳 slot 必须保持空，不使用“默认值、待填写、SOURCE、TITLE”等占位文字进入预览；底层素材宿主在脚手架生成时必须完全为空。

## 重点贴纸与可选底部标签动效组

- 底部事实标签组不是固定模板、固定外壳 slot 或默认内容组件，而是 956x998 当前项目内容中的 `BOTTOM_FACT_LABEL_GROUP` 可选动效组。固定脚手架和正式外壳预览必须完全不含该组，默认状态为 `off`。
- 只有第一层设计明确判断当前镜头需要展示并列事实、数字、步骤或结果，并通过逐镜人工批准后，才可由 Resolver 从 758 原子动效库分配实现。分镜、模板和模型不得预填或臆造 `atomId/styleId`。
- 获批时每组使用 `1–3` 个深色矩形标签，位于内容区下三分之一，并且整体完全停在底部 `112px` 字幕安全带之上；不需要时不创建 DOM、不占位、不播放。
- 重点贴纸回答“这段/这句最该记住什么”；可选标签动效组回答“当前素材里有哪些并列子事实”。两者职责不同，可以共存，但标签不得重复镜头标题、重点贴纸、普通字幕或项目标题。
- 获批组的层级固定为：素材 `z=1` → 标签动效组 `z=12` → 重点贴纸 `z=19` → 字幕 `z=40`。若语义相机焦点与标签遮挡，优先改变组的出现时间或在推近前退出；不得移动 HUD、缩小正文或牺牲证据可读性。

## HUD 与语义相机不属于母版

- 固定母版、脚手架和外壳预览中不创建 HUD、焦点框、locator 标签、固定 `provenance`、`OFFICIAL SOURCE` 或其他来源徽章；它们都属于当前项目内容。
- 只有当前镜头已批准使用 `SVC02_TEXT_EVIDENCE_SEMANTIC_CAMERA`，并且 `compile_semantic_camera_plan.py` 产出 `READY_FOR_PRODUCTION_TEST` 后，才由语义相机编译结果自动生成 HUD。
- HUD 必须来自已核验 `source_rect`，作为真实证据页面的子元素，与证据素材和相机使用同一 transform group；不得由母版、分镜或人工凭感觉预画。
- 不得把 `FULL PAGE → FOCUS`、`FROZEN SOURCE`、`VERIFIED` 等制作状态当成账号固定包装。来源 URL、hash、冻结与核验状态进入 ledger/receipt，不进入成片。

## 新项目接入

```bash
python3 scripts/scaffold_fixed_shell.py --theme white-fashion-editorial \
  --project /absolute/path/to/hyperframes-project \
  --composition-id S001 --duration 5.2 \
  --window-title "CURRENT.PROJECT" --shot-code "S001 · T01" \
  --shot-title "当前镜头标题" --keyline "当前镜头重点" \
  --caption "当前语义字幕。" \
  --topic-title "当前项目标题" --topic-subtitle "一句项目副标题" \
  --category "TECH · RIGHTS" --conclusion "当前项目结论"

python3 scripts/validate_fixed_shell_project.py \
  --project /absolute/path/to/hyperframes-project
```

脚手架复制外壳 CSS、两套字体、contract 和 `frame.md`，创建空的 956x998 底层素材宿主及独立固定覆盖层，并写出 `fixed-shell.json`。CSS、contract、字体、frame authority、覆盖层 slot、空宿主责任或 composition 清单任一漂移都会 fail-closed；宿主内部的项目设计不参与外壳 hash。

风格锁另存 `fixed-shell.json.shell_theme`；合同中的旧便签/控制键类名为DOM兼容标记，不要求白色风格显示旧装饰。未带风格锁的历史回执按legacy核验。旧工程切换样式须建立新run并重新确认画面。
