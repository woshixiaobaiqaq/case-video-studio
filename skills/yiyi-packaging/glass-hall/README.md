# 一亿·玻璃大厅（glass-hall 拍引擎）

全片都在一个 three.js 圆形大厅里拍：层叠架子墙、顶光锥、雾、近黑反光地面、手机阵地面（可关）；低机位推进加绕；玻璃面板前后分层有视差、景深只虚背景；玻璃是深色烟心铺到边，只留 12–18px 透明折射细边；两倍超采样。

它不走 `input.json` 构建：每一拍写一个拍页面 `<工程>/<拍>/beat.html`，用下面的拍渲染器逐帧渲染，最后按拍拼成全片（字幕和口播由渲染器统一叠）。不改引擎，默认就是定稿的样子。

## 文件
| 文件 | 内容 |
|---|---|
| `engine/hall.js` | 大厅：架子墙、顶光锥、边光、雾、黑反射广场、手机地面、灯光预设、景深（含玻璃深度）、接触阴影、安全区检查；小工具 `V cl P lerp eio eout ein back rnd COL` |
| `engine/glass.js` | 玻璃工厂：`panel chip readout quoteCard button box disc`，序列帧贴图 `frames`，图片 `image` |
| `engine/camera.js` | 关键帧镜头 `rig`，辅助 `orbit fitDist framePanel faceCam apply` |
| `engine/lines.js` | 发光管线 `tube` 和跑点 `runner` |
| `engine/props.js` | 材质包 `mat.leather / brushed / glass / ceramic / paper / emissive` |
| `engine/stage.css` | 舞台和 HTML 大字 `#title`、`.grad` 薄荷渐变 |
| `engine/render.mjs` | 拍渲染器（下面） |
| `lib/three170/` | three.js r170（MIT）和用到的 6 个 addons |
| `example/beat.html` | 引擎自检页，也是最小可运行例子（帧号 0–150） |

拍页面里写 `/engine/...`、`/lib/...` 就行：本案工程里没有这两个目录时，渲染器自动从本 Skill 供给。案例自己的道具放 `<工程>/props_shared/`，素材帧放 `<工程>/assets/`。

## API 速查
- `const hall=createHall({preset:'default'|'warm'|'cold', phones:true|false})`（`phones:false` 关掉手机阵，只留黑色反光广场） 返回 `{S, cam, floor, render, preset, track, contactShadow, noReflect, ready}`。
  - 灯光：`hall.preset('default','warm',k)` 两套之间按 k 混合，用于慢慢变暖、变冷。
  - 每帧最后调 `hall.render({focus, range})`。`focus` 可以是点、物体或距离；`range` 是合焦的半深度。
  - `hall.track(obj,'名字',{margin})`：渲染器会报告它有没有压到 y≥880，以及左右边距是否小于 60px。故意飞出画面的物体传 `{margin:false}`。
  - `hall.contactShadow()` 返回 `fn(obj, 宽度, 可见)`，每帧调用一次。悬空物体不出影子，字幕带里也不出影子。
- 手机地面 `floor`：
  - 每帧调一次 `floor.setLight((i,x,z,phone)=>null | {color,k})`。null 是暗；k 约 0.8 是常亮，到 2 是闪。
  - 辅助函数：
    - `floor.wave(f,{center,start,speed,width,color,hold})`：一圈圈往外亮。
    - `floor.nearest(x,z,n)`：取离这一点最近的 n 台手机。
    - `floor.scatter(x,z,n,{radius,seed})`：在这一点周围稀疏地挑 n 台，彼此隔开。结果亮灯用这个，不要亮成一整块。
    - `floor.flash(f,a,d)`：否定结果时闪一下灰。
    - `floor.phones`：每台手机的 `{x,z,r,a}`。
  - 颜色：正向用 `COL.mint`，否定用 `COL.grey`，坏消息用 `COL.warmRed`。
  - 亮着的手机会在黑广场上晕出一圈光。
- 玻璃 `panel({w,h,radius,depth,bevel,px,backing,inset,sweep,content})`：
  - 不给 `content`：自己往 `p.ctx` 里画，逻辑尺寸 `p.W×p.H`，画完调 `p.update()`。
  - 给 `content`（图片或序列帧贴图）：贴到细边以内，铺满。
  - 更多层：`p.addLayer(z)`。衬底在 `p.back`，`p.drawBacking(透明度)`。
  - 入场扫光 `p.sweep(f,起始帧,时长)`；厚度跟缩放走用 `p.setThick(k)`；物体本身是 `p.group`。
- 其他玻璃件：
  - `chip({text,tone:'ok'|'bad'|'info'})`
  - `readout({label,value,grad})`，之后用 `.set(value,label)` 改值
  - `quoteCard({lines:[{text,y,at,per,grad,group}],circleAt,markAt,source})`，每帧调 `.draw(f)`
  - `button({label}).press(k)`、`.lock(k)`
  - `box({w,h,d}).setFill(k)`
  - `disc({r,tex})`
- 真实录屏：先抽帧 `ffmpeg -i clip.mp4 -q:v 3 <工程>/assets/<名>/f_%04d.jpg`。页面里 `const v=frames('/assets/<名>/f_%04d.jpg')`，用 `panel({content:v.tex})`；每帧在 `render` 里 `await v.set(本地帧号)`，帧帧对得上。
- 镜头：
  - `const shot=rig([{f,pos,target,focus,range,fov,ease},...])`，每帧 `apply(cam, shot(f))`，再把返回的 focus、range 交给 `hall.render`。
  - 关键帧之间走样条，一直在动，不会卡住。焦点按距离插值，所以能做拉焦。
  - `orbit(target,dist,角度,高度)`、`framePanel(obj,{w,fill:0.6})` 用来算正对面板、占画面 60% 的机位。
- 字号检查：`hall.screenRect(obj)` 给出物体在 1920×1080 上的范围。面板逻辑宽 W、画布字号 F 的字，屏上字号约等于 F×rect.w/W。底线：表格正文 ≥40px，胶囊 ≥28px，引文 ≥64px。机位和推近照 `example/beat.html` 里 f110 那种正对面板、占画面 50–60% 的机位，不要拉远。
- 线：`tube(点列,{color,r,bright})` 有 `.grow(k)`、`.fade(k)`、`.at(u)`；`runner().put(tube,u)`。


## 拍页面最小例子

照 `example/beat.html` 抄：引 `/engine/stage.css` 和 importmap（`three` → `/lib/three170/build/three.module.js`，`three/addons/` → `/lib/three170/examples/jsm/`），`createHall()` → 摆玻璃件 → `rig` 写镜头 → `window.render=async f=>{…; hall.render({focus,range})}` → `hall.ready()`。

## 硬规则（引擎已兜住的打 ✓）
- ✓ 30fps、yuv420p、帧数正好等于 to−from；两倍超采样后用 lanczos 缩回 1920×1080。
- ✓ 字幕由渲染器统一叠，页面里不要自己画字幕。字幕带（y≥880）里，地面压暗层是实的，镜面倒影、接触阴影和玻璃投影都进不来，不会再有那块暗影。
- 左右至少留 60px：`track` 过的物体如果贴边，渲染器打印 `MARGIN`，结果写进 `_安全区.json` 的 `margins`。调机位的 target，别缩字。
- 画面元素不许进 y≥880。用 `hall.track` 登记过的物体如果压线，渲染器会报出来，结果写在 `<out>_安全区.json`。HTML 大字自己守住。
- 不用英文小标签、编号、角标；不抖动，不闪白；只用薄荷一个强调色，坏消息用克制的暖红。
- 死帧不超过 1.5 秒：镜头用 `rig`（自带微漂移），每拍至少一个有意图的镜头动作。
- 不在本案里改引擎；要改引擎就改本 Skill 的 `glass-hall/engine/`，所有案例一起受益。


## 渲染

在本案工程目录里跑（正式渲染经主流程闸门 `case_state.py gate --need DESIGN_APPROVED`）：

```bash
R=${CLAUDE_PLUGIN_ROOT}/skills/yiyi-packaging/glass-hall/engine/render.mjs
# 先看几帧（输出到 <out>_test/，带字幕的 s_<帧>.jpg）
node $R --root <工程> --page B2/beat.html --from 859 --to 1364 --out <样张目录>/B2 --frames 1035,1359 --captions <本案 input.json>
# 全拍：出 <out>.mp4（干净版）、<out>_审片.mp4（字幕+口播）、<out>_总览.jpg（16 格，红线 = y880）、<out>_安全区.json
node $R --root <工程> --page B2/beat.html --from 859 --to 1364 --out <样张目录>/B2 --captions <本案 input.json> --audio <本案 mix.wav>
```
- `--from` 包含，`--to` 不包含，都是全片帧号。
- `--captions` 读 `{"captions":[{"f0","f1","text"}]}`（主流程字幕对齐的输出、一亿包装版的 input.json 都行）；`--audio` 是全片混音。不给就不叠。
- `--query '&nodof=1'` 关掉景深，用来对比边缘。
- 省内存：默认整机同时 1 个渲染、每个 1 个 worker（`GLASSHALL_MAX_RENDERS`、`GLASSHALL_MAX_WORKERS` 可改）；`<系统临时目录>/glasshall_slots/PAUSE` 存在时全部排队暂停。源码没改时断点续渲，`--fresh` 强制重来。
