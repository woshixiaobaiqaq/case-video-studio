---
name: yiyi-dotgrid
description: 一亿·点阵代码版（一亿风格矩阵·不常用）：竖屏 1080×1920，用黑色动态点阵、红底文章标题和黄色圆角 4:3 素材框，把已确认的中文文案、配音、字幕与真实素材自动编排成可编辑 HTML 工程和 MP4，不需要剪映。用户在风格选择卡选了一亿·点阵代码版，或说点阵代码版、点阵剪辑、不用剪映直接出竖屏时使用；要剪映里可改的版本用 yiyi-dotgrid-native。
---

# 一亿·点阵代码版 yiyi-dotgrid 1.0.0

归属：一亿风格矩阵（`skills/yiyi-packaging/styles/`），状态“不常用”。style_id `yiyi-dotgrid-code`，输入 `yiyi-dotgrid/1`。

通过本包 Python → HTML/SVG/GSAP → 无界面 Chromium → FFmpeg 生成视频，不启动剪映。当前有 **34 组 V01–V34 代码模板、10 种关键词入场、4 种镜头切换**；精确边界见[能力说明](references/capabilities.md)。剪映原生外壳另见 `yiyi-dotgrid-native`；本 Skill 不改剪映草稿。

## 从输入到成片

先按主流程 case-explainer 绑定本案任务边界，再读取本案已确认文案、配音、SRT与真实素材清单。检查文件来源、长度与证据；不自动换稿、重配音或发布。需要的是技术自测时，使用独立diagnostic目录，不能把测试图当正式素材。

AI 逐句完成语义配画：这句话让观众看什么对象、字段、动作或关系？先绑定真实素材与源入点，再按解释任务选择模板。生成本案 `input.json`，遵循[输入合同](references/input-contract.md)；[模板目录](references/templates.json)的必需字段和 `scripts/templates.py` 的 `example_data()` 可查询准确数据形状。`none`允许只展示素材。不要为了凑34种效果堆模板，避免相邻重复入场。

- 每镜主素材必填。固定横4:3黄框填满素材，保护主体与证据；不加黑色蒙版。辅助图文放下方，素材为主。顶部始终是文章标题；章节由章节模板单独表达。
- 同一原视频不重复使用重叠源区间，别名不能绕过检查。保留源视频本身运动；静图相机才使用源坐标rect，建立全貌后聚焦语义证据，稳定阅读不强制移动。
- 文章标黄使用原图坐标 `highlights`，与原图共享相机变换。已标出的内容应放大读清，不在下方重复同一截图或整段原文。V14/V34必须有文档图与有效高亮。
- 普通字幕固定60px，单行且时段互斥；先按语义断句，不缩字、不压字。花字至少0.9秒并留完整停读，避开字幕与证据。下方辅助模板和花字可能占同一区域，导演须按语义错开。
- V21需要本案现成透明PNG前景；本包不自动抠人。图表数值来自本案核实资料，不能用模板例值冒充事实。

## 运行

依赖（Playwright、GSAP）装在插件根目录，插件装好后一般已经有；缺了就在插件根目录跑一次 `npm install`。还需要 Node 22+、Python 3、FFmpeg/FFprobe 和本机已有的 Chrome/Chromium（不自动下载浏览器，可用 `YIYI_DOTGRID_BROWSER` 指定）。

```bash
S=${CLAUDE_PLUGIN_ROOT}/skills/yiyi-dotgrid
node $S/scripts/doctor.mjs
python3 $S/scripts/make_video.py --input /本案/input.json --output /本案/自动成片
```

单命令会自动构建、检查并渲染；需要逐步预览或排错时：

```bash
python3 $S/scripts/build_project.py --input /本案/input.json --output /本案/code-project
node $S/scripts/check_project.mjs --project /本案/code-project
node $S/scripts/preview.mjs --project /本案/code-project
node $S/scripts/render.mjs --project /本案/code-project --output /本案/final.mp4 --scale 1 --concurrency 2
```

构建拒绝覆盖已有目录。修改计划后构建新候选目录，再核验；不要手改hash回执绕过失败。工程内 `input.json`、`production/plan.json`、HTML/SVG和逐帧源素材均可检查；输入是编辑入口，重新构建生成新的锁定工程。渲染默认检查完整性、真实字体、几何、字幕宽度、顺序与反向seek，失败保留QC并停止。

预览是本地HTTP常驻服务，终端打印URL；用Ctrl-C结束后再渲染，或在另一终端运行导出。`.5`倍仅为540×960审片，交付用 `--scale 1` 输出1080×1920/30fps。原视频音频只有显式列进audio才会混入；配音时基不随镜头变化。

## 核验与交付

查 `qc/runtime.json` 与 `qc/render.json` 的真实结果；看编码后首中尾、镜头边界、文字读清和高亮相机，连续审看与听审后再交付。自动检查不判断台词事实、素材语义和用户审美，不把自测通过写成用户验收。交付MP4、工程路径、QC及明确限制，更新本案摘要。

开发自测（全部中性生成素材）：

```bash
python3 $S/scripts/create_selftest.py --output /独立新目录 --mode sample
python3 $S/scripts/create_selftest.py --output /另一个独立新目录 --mode catalog
```

然后将所生成的 `input.json` 交给同一build/check/render链。目录自测34组不是正式业务成片；每种模板的实际迁移与限制以能力说明为准。
