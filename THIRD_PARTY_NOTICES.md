# 第三方组件与许可

| 组件 | 位置 | 来源 | 许可 |
|---|---|---|---|
| Shotcraft 原子动效库（快照） | `skills/sujian/vendor/shotcraft-atomic-library/` | github.com/Vincentwei1021/video-shotcraft 派生整理 | Apache-2.0（目录内 LICENSE、NOTICE） |
| anidoodle 引擎（改版） | `skills/doodle-broll/engine/` | github.com/alexgreensh/anidoodle 0.10.1 | Apache-2.0（目录内 LICENSE、NOTICE、MODIFICATIONS.md） |
| three.js r160 及示例模块 | `skills/yiyi-packaging/assets/runtime/vendor/` | threejs.org | MIT（`three.LICENSE`） |
| three.js r170 及 6 个示例模块 | `skills/yiyi-packaging/glass-hall/lib/three170/` | threejs.org | MIT（目录内 LICENSE） |
| three.js（手绘引擎用） | `skills/doodle-broll/engine/vendor/three/` | threejs.org | MIT（目录内 LICENSE） |
| 银河全景照片 | `skills/yiyi-packaging/assets/runtime/vendor/sky.jpg` | ESO/S. Brunier《The Milky Way panorama》（eso0932a） | CC BY 4.0：**用到 3D 玻璃字的成片要署名“星空图片：ESO/S. Brunier”** |
| 思源黑体 Source Han Sans CN 1.000 | 各风格 `assets/fonts/` | Adobe | Apache-2.0（各 `fonts/LICENSES/`） |
| 优设标题黑 | `skills/yiyi-packaging/assets/fonts/`、`skills/yiyi-dotgrid/assets/fonts/` | 优设网 | 官方发布为免费商用；转发、商用前请核对最新授权条款 |
| PR 动效关键帧数据 | `skills/yiyi-packaging/prmotion/` | 从商业 PR 预设包解析出的关键帧数值与分类标签（不含原始预设文件和素材） | 原预设包的权利归各自权利人；涂鸦、现成媒体素材不随包分发，需自备素材包 |
| 火山引擎语音 WebSocket 协议模块 | `skills/case-explainer/scripts/volc_protocols.py` | 火山引擎官方 Python 示例 | 随官方示例发布，原样收录 |
| npm 依赖（HyperFrames、Playwright、three、esbuild、GSAP） | 安装时下载，不随包分发 | npm | 各自许可，见 `node_modules/*/LICENSE` |
| Python 依赖（faster-whisper 等） | 安装时下载，不随包分发 | PyPI | 各自许可 |

效果库（一亿包装版 80 个效果）的代码、配色、文案为自写；每个效果文件头注释写了视觉参考来源（three.js 社区作品、动效模板），仅作参考，未复制其代码。

背景音乐、素材不随包分发；你用到的音乐和素材，版权和署名自己负责。
