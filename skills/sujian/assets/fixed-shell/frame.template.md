---
fixed_shell_authority: "account-r15-publisher-shell-v2"
fixed_shell_contract_sha256: "__SHELL_CONTRACT_SHA256__"
colors:
  canvas: "#090B0A"
  ink: "#0B0D0C"
  paper: "#F2F0E9"
  accent: "#00F59A"
  sticky_note: "#B8FF38"
  risk: "#FF4D4D"
  control_yellow: "#FFD43B"
typography:
  chinese: "Source Han Tech"
  data: "JetBrains Mono"
geometry:
  publisher_canvas: "1080x1920"
  window_shell: "x=43 y=215 w=992 h=1380"
  content_master: "x=61 y=324 w=956 h=998"
constraints:
  fixed_shell: "required on every composition"
  shell_motion: "forbidden"
  content_motion: "CONTENT_MASTER_PIXELS only"
  paid_generation: "disabled"
---

# 账号固定展示母版

读取项目根目录 `fixed-shell.json` 与 Skill 的 `references/publisher-shell-contract.md`。`[data-current-run-content-host="956x998"]` 完全归当前项目和当前镜头所有，脚手架必须为空；实际素材、HUD、底部事实标签、模板布局和动效不得由固定母版预装。固定包装在宿主上方保留独立 `content-overlay`：左上镜头标题、重点贴纸和底部字幕，它们不参与素材布局；字幕执行 46px/900/6px 的账号 profile。
