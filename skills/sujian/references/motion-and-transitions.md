# 花字、画面动作与转场

## 花字
无底板白色/白黄渐变，少量柔影，按画面留白布置，避脸、证据与普通字幕；通常2–8字，强调必要关键词/数字/结论。渐显、短移入、一次轻弹、遮罩擦入均为可选语义动作，不逐句加花字。同组统一字体/字号/基线，流程排比依语义横向累计，解释→结果可上下累计，语义完成才退出。

## 画面动作与切换选择
| 触发 | 处理 | 禁止 |
| --- | --- | --- |
| 新主体/新源 | cut或短opacity reveal，先主体后细节 | 外壳跟着飞入 |
| 同一资料多个焦点 | 同页pan/pan_zoom连续移动，旧HUD先退 | 复制同页交叉溶解 |
| 隐藏原因/证据揭示 | 前景擦过或撕纸揭示，保留来源上下文 | 无关炫技遮挡原文 |
| 对比 | 逐页可读切换或连续横移 | 两长页缩小并排 |
| B-roll | 原生运动，必要时仅一个交接动作 | 叠加持续摇晃/旋转 |
| 步骤/关系 | 建立主体→按口播累计→当前项高亮→阅读停留→退出 | 全部同时飞入/伪造因果箭头 |

原有参考节奏：0–0.25秒建立主体；0.25–0.70秒第一信息；随后按口播递进，间隔约0.35–0.90秒；末尾0.10–0.35秒短转场。只是起始参考，不强行套满每镜。每镜1–2个主动作，动作后必须有阅读停留，帧率和长度以本案为准。

## 源码与执行
本包vendor/shotcraft-atomic-library包含161个style、758个portable atom的锁定SDK；assets/shotcraft-portable-consumer.js执行其ABI。20个TEXT_HOST_PROGRAM与3个LAYER_HOST_PROGRAM是ABI类别，不能等同于另一个风格库的20花字/30画面适配集。
先通过cli.mjs stats/list和catalog查询语义、layer、phase、portrait兼容性，再Resolver分配，再用当前素材编译binding与consumer。每镜≤4原子，真实B-roll通常1个；同phase≤1主动作+1辅助；同层/属性冲突按组合矩阵阻断。缺宿主、几何、变量、真实素材或授权时不能用演示素材替代。
现有prepare_generation_jobs从旧审片单自动生成的保守素材动作是OPACITY_REVEAL。高级花字、转场需按SDK合同准备本次文字/几何和宿主，不能声称所有动作已由旧Schema自动选择执行。无合格allocation时记录原因，按原桥接合同使用最小确定性HyperFrames fallback，并标明非Shotcraft allocation。
查看references/shotcraft-hyperframes-bridge.md、references/template-catalog.md及SDK docs/CALLING-CONTRACT.md、docs/COMPOSITION-RULES.md。只绑定本次文案；不复制原style的示例画面。独立口播1:1及20/30动作库未在本包适配，不混入。

## 可检索的20个文字宿主程序

名称只供定位；可用性仍由portrait兼容性、当前几何与Resolver决定，不能直接把style demo搬入本片。默认不选高频闪烁或破坏可读性的动作。

| 程序ID | 动作含义 |
| --- | --- |
| cel-flash-stomp | 赛璐璐冲击字 |
| document-typewriter-reveal | 文档打字揭示 |
| drift-assembly | 漂移聚合 |
| error-retype | 错误重打 |
| font-weight-pump | 字重脉冲 |
| gradient-word-sweep | 渐变扫色 |
| karaoke-fill-sync | 随语音填色 |
| letter-drop-physics | 落字 |
| marker-underline-title | 划线强调 |
| paper-title-card | 纸张标题 |
| pill-slot-cycle | 胶囊词切换 |
| scramble-decode | 解码 |
| split-flap-title | 翻牌字 |
| split-text-stagger | 文字错峰 |
| terminal-typewriter | 终端打字 |
| text-column-converge | 文字列汇聚 |
| text-on-path | 沿路径文字 |
| title-demote-to-label | 标题变标签 |
| tracking-expand | 字距展开 |
| word-relay-filmstrip | 词语接力 |

运行 `python3 scripts/motion_catalog.py --executor TEXT_HOST_PROGRAM`，或 `--query gradient-word-sweep` 检索精确原子、变量、宿主能力与兼容条件。画面动作可检索mask、translate、opacity、handoff等。
