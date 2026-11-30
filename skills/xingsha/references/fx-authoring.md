# 效果库：怎么加一个效果（1.2.0 起）

效果库来自 threejs.cc 全站学习（研究笔记未随包分发；每个效果文件头注释写了参考来源和算法要点）。每个效果是 `assets/runtime/fx/` 下的一个模块，在 `fx/registry.json` 登记。引擎和构建脚本都读登记表，加效果不用改 `engine.js`。

## 1. 模块接口

```js
// assets/runtime/fx/<name>.js
import { THREE, stage, chip, leader, setLeader, toScreen, clamp, ease, back, h, YELLOW, RED } from '../three3d.js';

export async function init(plan) { /* 可选：预载本效果需要的数据（只读本地文件） */ }

export function build(e) {
  const n = h('div', 'el x3');                       // 元素根节点，left/top/width/height 自己设
  Object.assign(n.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px' });
  const { r, scene, svg } = stage(n, e.w, e.h);      // WebGL 画布 + 场景 + 引线 SVG
  // …建几何、材质、灯光、标签
  return { n, st: { noCenter: true, r, scene /* …每帧要用的对象 */ } };
}

export function update(e, st, f, l) {               // f：整片帧号；l = f - e.f0
  // 只根据 f / l 设置全部状态，然后 st.r.render(st.scene, cam)
}
```

- 元素默认**没有整体弹入**（入场动画在模块内部做），离场由引擎统一淡出。
- 文字一律用公共样式 `.tx-name` / `.tx-name dim` / `.tx-num` / `.tx-unit` / `.tx-note`（贴图里的字用 `TEXT` 常量）；标注是一根 1.5px 细线加一行中文，没有底板。`chip()` 现在也是无底板的宋体渐变字。

## 2. 硬性要求

| 要求 | 做法 |
|---|---|
| 每帧状态只由帧号决定 | 不用 `THREE.Clock`、`performance.now()`、`requestAnimationFrame` 循环；时间 = `l / 30` |
| 可以正反 seek | 不在 update 里累加状态；模拟类效果（粒子积分、流体、布料）要么写成解析式，要么在 `build` 里按固定步长**预计算全部帧**存起来，update 只查表 |
| 随机可复现 | 不用 `Math.random()`；用种子随机（例如 mulberry32(seed)） |
| 软件渲染能跑 | 无头 Chrome 是 SwiftShader：粒子 ≤ 5 万、全屏后期 ≤ 2 个 pass、画布尽量只覆盖元素区域；单帧目标 < 250ms |
| 不联网 | 模型、贴图、数据放 `assets/runtime/vendor/` 或本模块旁；写明来源和许可证 |
| 配色 | 2.1.0 起：雾蓝到薄荷绿。3D 材质用 `#7fa8dc`、`#93c4ee`、`#7fbcc4`、`#86c2b4`、`#c4e8bc`；文字和光用 `#96b5d8 → #d4ead0`，最亮 `#f2fbf7`；暗部 `#1c3a5c`、`#1b4a44`。不用黄、金、红、紫 |

## 2.1 用图片

元素字段 `img` / `imgA` / `imgB`（或 `images: [键…]`）写 input.json 里 `images` 的键，构建时会拷成 `assets/<键>.jpg`，模块用 `new THREE.TextureLoader().load('assets/' + 键 + '.jpg')`，并在 `init(plan)` 里等它加载完（用 `loadAsync`），保证第一帧就有图。

## 3. 登记

用 `python3 scripts/fx_register.py <type> '<条目 JSON>'`（带文件锁，多人同时登记不会互相覆盖）；不要手改 registry.json。


`fx/registry.json` 的 `types` 里加一项：

```json
"<type>": { "module": "fx/<name>.js", "required": ["x", "y", "w", "h", "..."], "group": "数据|结构|标注|环境|转场|文字|材质|粒子", "status": "ready", "compose": ["overlay|backdrop|band|media|transition"], "source": ["threejs.cc 案例名 + 详情页链接"] }
```

`compose` 必填（1.4.0 起），写这个效果能怎么和 B-roll 同屏：画布背景透明、主体紧凑的写 `overlay`；主体大、需要素材压暗才看得清的写 `backdrop`；自带不透明天空 / 海面 / 地面的写 `band`；要喂截图或素材帧的写 `media`；能把一段素材换成另一段的写 `transition`。可以写多个。新效果登记前，把示例叠在满屏动态测试素材上看一眼（做法见 SKILL.md“效果和素材一起用”）。

## 4. 示例与预览

- 每个效果在 `examples/fx/<type>.json` 放一个最小可运行的 input（中性素材，无版权内容），字段 `preview_frames` 写 3–4 个检查帧。
- `python3 scripts/fx_gallery.py --out <空目录>`：逐个构建示例、渲染检查帧和预览 MP4，拼成总览图，供挑选。
- 自检 `scripts/selfcheck.mjs` 覆盖全部 `status: ready` 的效果（正反 seek 一致）。

## 5. 文档

`references/elements.md` 的效果库表里加一行：类型、参数、什么时候用、来源案例。
