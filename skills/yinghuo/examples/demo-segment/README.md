# 中性示例：demo-segment

一段约 17 秒（第 496–1010 帧，30fps）的编排：产品名 + 对比表扫描 → 选择器压成标尺 → 章节字缩成角标 + 原文高亮 + 人物选框 → 结论字。帧位、相机关键帧、组件参数取自经人审认可的候选样片，文案与名称全部替换为虚构占位，素材用测试图。

```bash
SK="${CLAUDE_PLUGIN_ROOT}/skills/yinghuo"
node "$SK/scripts/new_project.mjs" --dir <空目录>/demo --example demo-segment
node "$SK/scripts/make_test_assets.mjs" --project <空目录>/demo
node "$SK/scripts/render.mjs" --project <空目录>/demo --output <空目录>/stills --frames 520,600,660,700,740,800,900,1000
```

只作写法和节奏参考；不要把占位文案、测试素材带进真实案例。
