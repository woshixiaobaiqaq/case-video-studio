# 代码实现协作合同

Skill根目录为本目录 `yiyi-dotgrid`。版本1.0.0，style_id `yiyi-dotgrid-code`。代码版实现34个语义相同、可换内容的V01–V34效果，不宣称剪映预设逐像素相同。画布1080×1920，fps30；原生Skill仅作为明确选定的样式参考，不写入或运行。

## 输入schema_version=yiyi-dotgrid/1

```json
{
  "schema_version":"yiyi-dotgrid/1",
  "task_id":"本案唯一ID",
  "title":["文章主标题","必要副标题"],
  "fps":30,
  "frames":360,
  "diagnostic":false,
  "assets":{
    "picture":{"kind":"image","path":"/本案/图片.png","sha256":"..."},
    "movie":{"kind":"video","path":"/本案/视频.mp4","sha256":"..."}
  },
  "audio":[{"id":"voice","path":"/本案/配音.wav","sha256":"...","source_in":0,"start_frame":0,"end_frame":360,"volume":1,"fade_in":0,"fade_out":0}],
  "scenes":[{
    "id":"s1","start_frame":0,"end_frame":360,
    "template":"V02",
    "data":{"title":"条件比较","columns":[{"title":"A","items":["条件一"]},{"title":"B","items":["条件二"]}]},
    "media":[{"slot":"main","asset":"movie","source_in":0,"crop":[0,0,1440,1080]}],
    "camera":[],"highlights":[],"transition":"cut"
  }],
  "captions":[{"id":"c1","text":"完整单行语义字幕","start_frame":0,"end_frame":120}],
  "flowers":[{"id":"f1","text":"关键词","start_frame":60,"end_frame":150,"effect":"fade","placement":"above","reason":"强调当前语义"}]
}
```

- `diagnostic`仅允许开发器使用程序生成的中性素材；正式案例false且真实素材、来源由本案清单核实。输入title可1至2行，至少1行。
- assets仅image/video；图像或视频外部原件不得改写。路径相对输入文件或绝对路径，sha256必填。图片宽高由ffprobe确认。视频不可超源、不可重叠复用同源区间；以内容sha而非asset别名判断原片身份。同一静图可解释性复用，记录语义原因由导演负责。
- scenes有序完整覆盖[0,frames)，无重叠／空白。template为V01–V34或`none`。每镜media至少main，其他可用a/b/c/d/e/f/foreground/screen/avatar；同一场景slot唯一。裁切`[x,y,w,h]`在实际源图内，主槽裁后4:3，不拉伸。额外槽可用不同裁切并由模板决定适配。
- camera为空或有序`{at_frame,rect:[x,y,w,h]}`，at_frame为镜内相对帧。只支持静态image main，首项at_frame=0，矩形在原图内且4:3；在源图内插值映射到主素材区。真实video不套静图相机。
- highlights为`{rect:[x,y,w,h],start_frame,end_frame}`，时间为镜内帧，源原图矩形和main crop/camera共用变换。矩形可靠性由本案证据定位核实，渲染器不伪造原文。
- transition支持cut/fade/slide/wipe，作用当前镜起始0.3秒内的素材与辅助层，不移动普通字幕、标题及背景；无额外源handles，不复用前一镜，起点出现过渡动作而非冻结源视频。
- audio为显式音轨列表，可空仅在diagnostic=true；正式视频至少一条音轨。时间为输出帧，source_in秒；源长度足够，volume在0–2，淡入淡出是秒且不超过片段长度。FFmpeg混音，保留旁白时基。
- captions半开区间互斥、完整单行、使用固定60px字体，不缩字硬塞；浏览器实际测字校验宽度。
- flowers互相不得争抢相同placement同时段，effects10类：directional_blur_right/slide_right/slide_up/reveal_up/slide_left/bounce_up/fade/enlarge/shrink/feather_wipe_right；placement above/below/overlay。入场0.32s、退出0.18s，需至少0.4s完整停留，短cue不强用花字。
- 未实现字段、未知template/effect、文件hash漂移、视频越界、重叠字幕、非法静图相机、额外重复视觉字段直接拒绝，不静默降级。

## 项目产物与runtime接口

builder输出新目录，内容`index.html,assets/,runtime/,production/plan.json,production/build-receipt.json,qc/`。`plan.json`是已校验输入与媒体绑定的resolved plan，含每个scene的`bindings`：

```json
{"slot":"main","kind":"image","width":1440,"height":1080,"crop":[0,0,1440,1080],"path":"assets/文件.png","frames":[],"source_in":0}
```

video bindings的`frames`是裁后图像逐帧路径数组（相对项目根）；image path为原图复制（便于相机用源矩形），width/height仍为源尺寸。无FFmpeg预烘焙整片，文本与组件保留HTML/SVG可编辑。audio输出`assets/mix.wav`。

页面暴露`window.ready` Promise，`window.seekFrame(frame)` async，`window.inspect()`返回`{frame,activeScene,caption,mediaReady,fontsReady,errors}`；`inspect`可额外返回详细几何。注册`window.__timelines.main`为唯一paused GSAP timeline，并支持`hf-seek`事件waitUntil。按绝对帧计算所有状态，正反seek一致，不依赖wall clock。

固定版式：主素材实际内容区`x54.2832,y404.8918,w971.4337,h728.5753`；黄边外框`x44.2333,y397.3544,w991.5333,h743.65`，6px黄描边；标题中心y218，两行font84，深红底；普通字幕中心y1510,font60/思源CN Medium，白字黑影；辅助组件`x60,y1174,w960,h280`；花字above中心y358（52px，避让标题）、below中心y1400、overlay在主素材下沿。overlay花字与证据避让由计划和检查核实。

