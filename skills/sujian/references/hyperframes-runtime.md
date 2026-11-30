# HyperFrames运行说明

环境依赖：Node.js/npm、Python3、ffmpeg/ffprobe与HyperFrames CLI及其浏览器。使用目标机器已安装版本，先运行hyperframes --version与check --help；未安装时可由用户常规安装环境流程处理，不假称离线已含浏览器。渲染依赖不随本ZIP复制。

每composition唯一paused GSAP timeline并注册window.__timelines；时钟必须可正反seek。禁止Date.now、非种子随机数、timer、无限repeat和播放期网络fetch。媒体由HyperFrames驱动，不能手动video.play/seek。所有音频有id；timed video不得嵌套另一个timed clip；字幕始终在固定覆盖层。

先运行原包逐项审计，再用本机CLI的check --strict --snapshots；如版本不支持选项，按--help查找等效检查并记录差异，不能跳过。逐镜进入/停留/退出抽帧，正反seek检查；预览后按当前授权render。检查和渲染命令参数查本机--help，避免跨版本猜测。

细节参考：hyperframes-format.md、hyperframes-runtimes.md、hyperframes-motion.md。这些是工具参考，画布、字幕与外壳以本Skill锁定合同为准。
