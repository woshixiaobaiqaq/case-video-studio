# 注册发布风格包

本独立包只执行素笺；不路由到口播方形风格。

默认外观为素笺底板（替换原 r15 深色底板）。默认 `white-fashion-editorial@1.0.0`，原 `base-r15-legacy@1.0.0` 保留历史复现。注册表为 `assets/shell-themes.registry.json`，只接受已登记、版本与源码hash一致的风格。

## 固定职责

- 继承r15画布1080×1920、窗口43/215/992/1380、内容61/324/956/998、字幕89/1210/900/96、底部61/1322/956/255。
- 字幕仍为Source Han Tech、46px/900、6px黑描边、4px黑硬阴影、单行无底板；底部112px安全带保留。
- 素材真实性、T01–T21/SVS/SVC设计、静态文字相机、可靠矩形HUD、同组变换及≤2px漂移、758原子、审批和严格QC继续执行。
- 外壳静止、素材宿主初始为空；风格包不预装素材、相机、HUD或底部事实标签。
- 原版 `fixed-packaging.profile.json` 是运行与legacy基准，不修改其hash或从中再次套用旧配色；`shell_theme` 是当前run的外观authority。DOM兼容类名不等于旧装饰必须显示。

## 默认视觉

暖灰 `#e7e3de`，奶白 `#fcfaf7`，外卡1px `#c9c3bb`细线、32px圆角和柔影；内容窗18px圆角；底部620px标题栏+230px信息栏、24px间距、1px分栏。移除网格、控制圆点、绿色便签、胶带、硬投影。可选内容关键词为无底板白黄渐变花字，标题不加绿色横条；真实素材保持原色。

1px边框下，内容窗局部17/108、底部17/1106，实测全局坐标与r15相同。不可照搬4px边框的14/105补偿。

## 接入与批准

1. 审片设计前读取本文件并解析注册表，记录风格ID、版本、CSS SHA、layout与caption profile，展示样式样帧。
2. 新工程 `scaffold_fixed_shell.py --theme white-fashion-editorial ...`（省略theme也默认白色）。已有工程省略theme沿用本run原锁，不暗换主题；切换须另建run。`--force`不能跨风格覆盖。
3. `fixed-shell.json.shell_theme` 保存如下锁；将同一对象加入 `approval.json.shell_theme`。不修改 `legacy_review_v1`；批准对象与ID、版本、hash、layout或字幕profile有任何差异均须重新确认画面。

```json
{
  "theme_id": "white-fashion-editorial",
  "version": "1.0.0",
  "css_sha256": "8f4a7d91cfeaa48066e45d919409bfa43b45307158207224f560bc1e8183364b",
  "layout_id": "window-956x998-locked-v1",
  "caption_profile_id": "r15-caption-v1"
}
```

4. `prepare_generation_jobs.py --shell-theme white-fashion-editorial ...` 将批准锁编入jobs；缺批准或不匹配会阻断。历史无此字段的批准只能显式选择 `--shell-theme base-r15-legacy` 复现。
5. `validate_fixed_shell_project.py` 对所选CSS逐字/hash校验；`audit_production_strategy_execution.py` 核验jobs与工程的风格锁一致。r15结构映射、来源与字幕审计仍执行，不能用通过外壳检查替代视频QC。
6. 风格源码变更新增版本与注册项，不能静默替换已批准CSS；旧版工程与原批准保留，新增风格不构成旧案迁移批准。

本阶段只支持现有竖屏几何和两个风格包。任意布局、独立字幕profile切换及自动生成风格包尚未实施。维护样例是模板演示，不是视频案例批准或完整生产QC。
