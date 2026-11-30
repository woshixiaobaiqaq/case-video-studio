---
colors:
  canvas: "#090B0A"
  ink: "#0B0D0C"
  paper: "#F2F0E9"
  accent: "#00F59A"
  sticky_note: "#B8FF38"
  risk: "#FF4D4D"
  control_yellow: "#FFD43B"
typography:
  chinese: "Source Han Sans CN"
  data: "JetBrains Mono"
  headline_weight: 900
  body_weight: 700
geometry:
  publisher_canvas: "1080x1920"
  window_shell: "x=43 y=215 w=992 h=1380"
  content_master: "x=61 y=324 w=956 h=998"
  content_aspect: "478:499"
components:
  shell: "fixed-retro-desktop-window"
  account_title: "bottom-left fluorescent sticky-note layer"
  sticky_note: "600x184, -1.1deg, hard shadow, paper tape, folded corner"
  non_material_style: "full-bleed semantic B-roll + bys-pv-prompt L1-L3"
  captions: "single-line white with black stroke, no backing plate"
constraints:
  paid_generation: "disabled"
  evidence_repaint: "forbidden"
  video_full_bleed: "required inside 956x998 content master"
  video_crop: "shot-specific focal crop allowed; no letterbox or blurred extension"
---

# r12 Design truth

固定复古桌面窗口与 956×998 内容母版沿用 r08，不移动、不缩放。抖音上方遮挡区继续留空；主标题只存在于窗口底部左侧安全区。

## 便签标题层

- 标题变为独立荧光绿便签：黑色 4px 描边、10px 硬投影、顶部纸胶带和右下折角。
- 便签轻微逆时针倾斜 1.1°，保持静态，避免每镜切换时重复晃动或闪烁。
- 主标题为 58px、900 字重黑字；副标题为 25px。`TOPIC NOTE · 01` 作为小型信息标识。
- 便签宽度服从左栏 600px，不进入右侧元数据栏，也不越出窗口外壳。

## 冷开场与 HUD 中心

- S001 使用官方 5 秒产品动效，按主体安全区裁成原生 956×998 满幅；不留黑边、不拉伸、不伪造品牌界面。
- S001 以“主体 → 反差动作 → 价格”三段标签强化 0–4.84 秒钩子，S002 继续用官方新闻稿承接事实。
- 证据页、HUD 与相机保持同组运动；相机终点由目标坐标预计算，HUD 被圈内容落在母版视觉中心。
- S014、S016、S017、S019 使用本地登记的 D 级通用 B-roll；仅表达签约、支付、持机和交易行为，不作为事实证据。
- 所有 9:16、16:9 和近方形视频都先做逐条焦点裁切，再固化为 956×998 满幅视频；`956×998` 就是素材展示全屏，不使用 contain、黑边或模糊延展。
- S015 原视频内嵌黑边已去除并重新满幅裁切；视频作为背景时保留原生运动，不附加多余运镜。
- 大字行距、无闪白策略、单行字幕和 BYS-PV 非证据辅助层均保持不变。
- 付费视频生成关闭，Shotcraft 暂停；当前仅为 preview，不授权 final。

## 语义字幕与结尾

- 字幕使用批准原文的完整语义短句；产品全名、带小数的金额、成对引号和句末标点禁止拆开。
- 每个字幕 cue 都绑定到最终配音（默认 profile、原速 1 倍）；一页只显示一条单行字幕，字号在 36–46px 内按整句宽度适配并保持居中。
- S021 使用 T01 结论锁定语法，但改为“附属组件退出、主体保留”的确定性二维收束；结尾最终停帧保留三层结论文字（中文两行 + 英文一行）。
