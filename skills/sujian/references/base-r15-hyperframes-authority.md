# r15 运行基准与历史视觉 authority

> r15 是一个已完成并经负责人确认的竖版案例工程的最终源码 authority（分享版已把其中的案例文案替换为同长度占位）。r13 是最终视觉形成版本，r14 与 r15 沿用同一组 21 个 composition；r15 进一步锁定最终根时间线、最终音乐、混音和 encoded QC。r14 仅保留为历史中间版本。

本文件不是根据截图推测的风格说明。它由已完成工程 `hyperframes-base-r15` 的真实 `index.html`、`frame.md`、21 个 composition、字体和 encoded QC 提取。每个新项目在冻结输入、第一层设计、模板选择、预览或渲染前，都必须先读取本文件并运行 `scripts/validate_base_r15_authority.py`。校验失败即停止。

## 必读顺序

1. 读取本 Skill 的 `SKILL.md` 与 `references/editing-rules.md`。
2. 只继承 r15 的方法、几何与组件结构，不继承项目事实（原工程复盘文档为内部资料，未随包分发）。
3. 读取本文件和 `assets/base-r15-runtime-receipt.json`。
4. 按需直接查看 `assets/base-r15-reference-source/` 中的真实源码。禁止用记忆或手工近似值替代。
5. 运行 authority 校验；回执未进入当前 `memory-receipt.json` 时不得继续。

## 注册风格与运行基准的关系

外观按 `publisher-skins.md` 和 `assets/shell-themes.registry.json` 选择，默认 `white-fashion-editorial@1.0.0`。下列配色、粗边框、便签属于未改动的r15历史源码，不再要求白色风格逐像素复制。几何、字幕、真实来源、语义相机/HUD、时间线/host和QC继续继承r15运行基准。r15来源校验仍必须通过，所选风格由固定外壳校验另行核验。

## 真实工程锁定参数（legacy外观）

以下是 21 个 `S001–S021.html` 共同、最终生效的样式，而非 `frame.md` 中的早期文字摘要：

- 根画布：`1080x1920`，30fps；r15 final encoded QC 为 1080x1920、136.233333 秒、4087 帧。
- 外部背景：`#090b0a`；48px 网格，网格线来自 `rgba(184,255,56,.07)` 的 2px 线。
- 窗口：`left:43px; top:215px; width:992px; height:1380px`，4px `#0b0d0c` 描边，纸白 `#f2f0e9`，`14px 14px 0 rgba(0,245,154,.18)` 硬阴影。
- 标题栏：高 109px、左右 28px 内边距、24px/900 JetBrains Mono 语法；三个控制键为 22px、3px 黑边，依次 `#ff4d4d / #ffd43b / #00f59a`。
- 内容母版：窗口内 `left:18px; top:109px; width:956px; height:998px`，即发布画布 `x=61,y=324,w=956,h=998`。这是唯一视觉舞台。
- 内容内框：4px 黑边，并有 3px `rgba(242,240,233,.22)` 内框。
- 主题区：窗口内 `left:18px; top:1107px; width:956px; height:255px`，纸白背景，顶边 4px 黑线，左右 38px 内边距，右栏 250px。
- 便签：实际有效尺寸 600x184px；`#b8ff38`、4px 黑边、10px 硬阴影、-1.1deg，主标题最终覆盖为 62px/900，副标题最终覆盖为 34px/800。
- 中文正文与字幕字体：工程内嵌 `SourceHanSansCN-Regular.otf` 和 `SourceHanSansCN-Heavy.otf`，CSS family 名为 `Source Han Tech`。迁移包必须携带这两份字体和 OFL 许可。
- 普通字幕最终样式：区域左右 28px、底部 16px、高 96px；单行居中；46px/900、line-height 1.08、letter-spacing -0.04em、白字、6px `#0b0d0c` 描边、`0 4px 0 #0b0d0c` 硬阴影、无底板。
- 74 条实际 caption 节点全部内联 `font-size:46px`；不得按 `frame.md` 早期“36–46px 自适配”文字回退缩字。

## 源码如何复用

- `assets/base-r15-reference-source/index.html`：真实根时间线与 21 镜装配方式，仅供读取；不要继承时长、音频或镜头分配。
- `assets/base-r15-reference-source/compositions/S001.html`：开场、固定外壳、字幕、标题便签和产品识别层的真实实现。
- `S002/S003/S004/S006/S008/S009/S011/S020`：证据全貌、连续推近、HUD 与同组相机实现参考。
- `S014–S019`：满幅 B-roll、数字、问句、循环和权利流向的分流参考。
- `S021.html`：回扣开场、视觉结论与停帧实现参考。
- 其他 S 文件用于理解 21 种表达词汇；不得按 S 编号顺序套用到新项目。

参考源码故意不携带原工程的产品视频、网页截图、合同、音频或成片，文案也已替换为占位。它是样式、组件结构和实现来源快照，不是可直接渲染的项目；新项目必须绑定自己的合法素材和时码，并为每镜记录所复用的 r15 composition 或批准的结构变体。

新项目根目录必须提供 `r15-template-map.json`：

```json
{
  "authority_id": "hyperframes-base-r15-real-source",
  "shots": {
    "S001": {"r15_reference": "S001", "variation": "content_rebinding_only"}
  }
}
```

`r15_reference` 表示当前镜头复用哪一个 r15 composition 的内容结构；允许替换事实、文案、素材和当前项目主题，不允许只保留外壳后重新发明内部组件。

## 不可继承

- 不继承原工程的品牌、法规文件、价格、网页、合同、Logo、逐字稿、音频、镜头号、时码、素材路径或素材 hash。
- 不继承 r15 的 preview/final 批准、QC、Renderer authority 或发布许可。
- 不将 S001–S021 的项目分配当成跨项目模板顺序。
- 不从 reference-source 直接运行 `npm run render`；新项目应创建独立 HyperFrames 工程并复制必要的固定壳层和字体。
- 不用旧的 `46px/800/5px` 手工母版覆盖 r15 的真实最终 `46px/900/6px + 4px shadow`。
- 不允许只复制几何和配色后重新手写一套内容结构，却仍声明“按 r15 模板制作”。

## 校验

```bash
python3 scripts/validate_base_r15_authority.py
python3 scripts/audit_base_r15_project.py --project /absolute/path/to/current-hyperframes-project
```

输出必须包含 `status=READY`、`compositions=21`、`caption_nodes=74`、`caption_source=46px/900/6px`。任何文件缺失、hash 漂移、字体缺失或共同 CSS 不一致都 fail-closed。
