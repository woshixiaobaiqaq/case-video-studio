# 萤火：输入合同与工程结构

## 进入制作前必须有

| 输入 | 要求 |
|---|---|
| 本案绑定 | 唯一 `task_id + task_root`；设计批准、成片接受由主流程 Skill `case-explainer` 的 `scripts/case_state.py` 登记（附负责人原话），未登记前不渲染、不交付。 |
| 逐字稿与 SRT | 已确认；字幕 cue 以最终配音为准 |
| 配音 | 已冻结的混音或配音 WAV；不在本 Skill 内重做 |
| 素材 | 真实素材已登记来源、SHA-256、源区间和语义用途；不用测试图冒充 |
| 风格字段 | `style_id=yinghuo`、`style_version=0.1.0`、`layout_id=yinghuo-1080x1920-v0.1`、`caption_profile_id=yinghuo-caption-v0.1` |

## 工程结构（`scripts/new_project.mjs` 生成）

```
focus_relay_vNN/
  index.html            模板，勿改
  runtime/              motion.js  components.js  style.css  VERSION（勿改；要改风格先升 Skill 版本）
  fonts/                思源黑 Heavy / Medium
  assets/               本案素材：frames/<镜头>/00001.jpg…、图片
  plan.js               本案编排（唯一需要写的文件）
```

## `plan.js` 骨架

```js
'use strict';
(() => {
  const { COLOR, text, scene } = M, Y = COLOR.accent;
  scene({ id: 'S01', f0: 0, f1: 120, capY: 1238, media: [ ... ] });
  M.setCaptions([{ f0: 0, f1: 45, text: '……' }, ...]);
  C.tag({ ... }); C.selector({ ... }); ...
  M.start(第一帧);
})();
```

规则：

- 帧号用整片绝对帧（30fps），镜头区间首尾相接、不重叠。
- 只用 `M.*` 和 `C.*`；新增视觉件先写进组件库并升 Skill 版本，不在本案 `plan.js` 里写一次性样式。
- 不在 `plan.js` 里写颜色值（`COLOR.accent` 除外）、CSS transition 或 Token 之外的缓动。

## 素材准备

```bash
# 视频片段 → 帧序列（按素材框尺寸，30fps，从 00001 开始）
ffmpeg -ss <入点秒> -t <时长秒> -i <源视频> -vf "fps=30,scale=<框宽>:<框高>:force_original_aspect_ratio=increase,crop=<框宽>:<框高>" -q:v 3 -start_number 1 assets/frames/S01_0/%05d.jpg
```

- 整屏素材框默认 `[0,0,1080,1584]`（下方留平台 UI 区）；并排面板默认 `[64,250,450,930]` + `[566,250,450,930]`；原文卡默认 `[48,316,984,480]`。
- 原文截图保持原始像素，用 `camera` 推近，不要预先裁小；高亮坐标用原图像素。

## 渲染

```bash
node scripts/render.mjs --project <工程> --output <目录> --frames 0,30,60          # 静帧
node scripts/render.mjs --project <工程> --output <x.mp4> --from 0 --to 2246 --audio <混音.wav>   # 成片
```

`--audio` 按 `from/30` 秒切入配音区间。输出已存在时拒绝覆盖。
