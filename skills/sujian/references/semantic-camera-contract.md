# 证据语义相机执行合同

`SVC02_TEXT_EVIDENCE_SEMANTIC_CAMERA` 是同一套语义视觉决策策略中的一种展示能力；本文件定义它怎样准确运行。它只用于网页截图、PDF 渲染页、文章、报告、表格和幻灯片等静态带文字资料；视频、GIF、动态 WebP 和录屏不得使用语义相机。语义相机不是让模型凭画面印象猜一个缩放值，而是把口播语义绑定到静态文字资料上的已核验矩形，再由确定性几何编译相机和 HUD。

账号固定母版与 `scaffold_fixed_shell.py` 不包含 HUD DOM、焦点框或示例 locator。HUD 不是参考母版装饰：只有镜头获批进入本能力、locator 已核验且编译回执为 `READY_FOR_PRODUCTION_TEST` 时，编译器才根据 `source_rect` 自动注入。未选择本能力的镜头不得因为母版存在而出现 HUD。

## 一、四个坐标与时间事实

每个焦点都必须同时存在四类事实：

1. `meaning`：这块正文支持哪一句口播；
2. `locator`：DOM selector/range、PDF bbox、OCR 文本命中或人工复核定位；
3. `source_rect`：在原生 `956x998` 页面世界里的 `x/y/width/height`；
4. `cue_start/cue_end`：对应完整口播语义在当前镜头内的时间。

`locator.verified=true` 且验证截图/回执存在，才允许 `hud_policy=exact_rect`。只有 URL、页码、模糊描述或“页面中间那段”都不算可靠 locator。没有可靠矩形时可展示原页，但必须删掉 HUD 和定点推近；不得画一个大概的框。

## 二、为什么相机能框住正文

所有网页、PDF 和 HUD 都进入同一个页面坐标世界：

```text
内容展示窗：Wv × Hv
页面世界：956 × 998，transform-origin = 0 0
正文矩形：R = (rx, ry, rw, rh)
相机变换：translate(tx, ty) scale(s)
```

先算完整页面铺满展示窗的建立比例：

```text
establish = max(Wv / 956, Hv / 998)
```

再根据正文矩形和可读安全区求焦点比例：

```text
fitX = safeWidth  / (rw + 2 * framePaddingX)
fitY = safeHeight / (rh + 2 * framePaddingY)
s = clamp(min(fitX, fitY), establish, maxZoom)
tx = Wv / 2 - (rx + rw / 2) * s
ty = Hv / 2 - (ry + rh / 2) * s
```

最后把 `tx/ty` 限制在页面边缘内，禁止露出空背景：

```text
Wv - 956*s <= tx <= 0
Hv - 998*s <= ty <= 0
```

编译器还要反算正文的屏幕矩形：

```text
screenR = (tx + rx*s, ty + ry*s, rw*s, rh*s)
```

`screenR` 任一边越出展示窗、焦点面积为零、缩放超过上限或页面尺寸/hash 不一致，均阻断生产。边缘正文可能无法严格居中，但必须完整可见；“视觉居中”不能以露黑边或裁掉正文为代价。

## 三、HUD 为什么不会漂

HUD 不是按最终屏幕坐标另画一层。它必须作为页面世界的子元素，用原始矩形直接布局：

```css
.evidence-camera { width:956px; height:998px; transform-origin:0 0; }
.semantic-hud {
  left:rx; top:ry; width:rw; height:rh;
}
```

图片和 HUD 的共同父级 `.evidence-camera` 同时接受 `translate + scale`。因此 HUD 的每个边会和正文保持同一仿射变换，不需要第二套估算。禁止把 HUD 放到内容母版、字幕层或独立 overlay 后再用肉眼对齐。

HUD 的时序固定为：旧 HUD 先淡出 → 相机移动 → 相机落稳 → 新 HUD 出现 → 可读停留。HUD 不得在相机移动时抢先出现，也不得带“来源、已核验、重点”等制作状态文字。

## 四、怎样在同一张纸上从一处滑到另一处

同一 `page_id` 的多个焦点必须复用同一个页面 DOM 和同一个 `.evidence-camera`，不能把同一张纸复制成两张图再交叉淡化。

时间线：

```text
建立整页 0.30–0.60s
→ 推近 A 0.65–1.10s
→ A 的 HUD 出现并可读停留
→ A 的 HUD 提前 0.12–0.18s 淡出
→ 相机从 transformA 连续 tween 到 transformB
→ B 落稳后 0.04–0.10s 出现 HUD
→ B 可读停留
```

若 `movement_to_here=pan`，一组相邻焦点共用能容纳所有矩形的比例，只改变 `tx/ty`，形成真正的纸面滑动；适合正文上下段、表格行列和同页图文之间移动。若两个区域尺寸差异过大，使用 `pan_zoom`，同时缓慢改变 `tx/ty/s`，但仍然保持同一个页面世界。

同页移动优先使用 `power2.inOut` 或 `power3.inOut`，持续 `0.65–1.10s`；不得瞬移、漂浮、弹簧回弹或先缩回整页再重新推近。相邻目标距离超过页面高度的 65%，或口播已经转换来源时，改为页面切换，不伪装成纸面滑动。

## 五、不同纸张/网页之间怎么切换

`page_id` 或 source SHA 改变就是换页，不能使用同页 pan：

- 强因果连续：`slide-left`；
- 同文档向下翻页：`slide-up`；
- 新来源/新证据：`cut`，先短暂建立来源身份；
- 强调进入细节：`zoom`，仅用于新页，不代替准确定位。

新页拥有自己的 `956x998` 页面世界、hash、locator 和焦点矩形。切换完成后才允许启动该页焦点相机。不同页面的 HUD 不得跨页保留。

## 六、口播语义如何驱动相机

焦点时间必须绑定完整语义，不按单个关键词猜：

- `cue_start/cue_end` 覆盖完整字幕语义，产品名、数字、引号和句末标点不得拆开；
- `camera_start` 在对应语义开始前 `0.25s` 至开始后 `0.20s`；
- `hud_in_at` 不早于相机落稳前 `0.08s`；
- `hud_out_at` 不早于 `hud_in_at + 0.70s`，并在下一焦点移动前退出；
- 一段正文横跨多句且缩到 `maxZoom` 仍不可读时，必须拆成同页顺序子矩形，不得把整段缩小硬塞。

## 七、生产闸门

生产测试前先运行 `scripts/compile_semantic_camera_plan.py`，渲染后再用 `scripts/probe_semantic_camera_drift.py` 对每个焦点的 `settled/hold_mid/pre_exit` 三帧做防漂移复核。以下任一情况标记 `REJECTED_FROM_PRODUCTION_TEST`：

- 页面不是当前 run 的冻结本地文件，或 SHA 不匹配；
- 页面不是 `956x998`；
- 素材是视频、动画或录屏；
- locator 未核验却请求 HUD；
- 矩形越界、为空或屏幕反算后被裁切；
- 同页目标却复制页面交叉淡化；
- 换页目标却用同页 pan；
- HUD 与页面不在同一 transform group；
- 三个探针帧中 HUD 任一边与正文投影误差超过 `2px`，或运行时 x/y/scale 偏离编译值；
- 焦点没有绑定完整口播时间；
- 建立页、移动、HUD 和可读停留顺序被破坏。

编译产物保存每个焦点的 `source_rect`、`screen_rect`、`scale/x/y`、移动类型和 HUD 时序。HyperFrames 只消费这些编译值，不在运行时重新猜矩形。

### 运行时探针接线

HyperFrames 的素材窗、页面、图片和 HUD 分别增加：

```html
<div data-semantic-viewport>
  <div data-semantic-page-id="p1" data-source-sha256="..." data-camera-group-id="cam-p1">
    <img data-semantic-media data-camera-group-id="cam-p1">
    <div data-semantic-focus-id="f1" data-camera-group-id="cam-p1"></div>
  </div>
</div>
```

加载 `assets/semantic-camera-drift-probe.js`，在每个焦点的 `settled`、`hold_mid` 和 `pre_exit` 时间点调用 `window.__semanticCameraDriftProbe.sample(...)`，把结果汇总为 `semantic-camera-runtime-probe.schema.json`。随后运行：

```bash
python3 scripts/probe_semantic_camera_drift.py \
  --compiled semantic-camera-S001.compiled.json \
  --runtime-probe semantic-camera-S001.runtime.json \
  --output semantic-camera-S001.drift.json
```

只有 `semantic-camera-S001.drift.json` 为 `PASS`，`production-strategy-map.json` 才能把它登记为 `drift_probe` 回执。
