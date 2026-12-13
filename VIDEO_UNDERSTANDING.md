# 从真实素材到 handoff.json

2026-12-13 · 研究建议，未定架构。对照[纸面样例](examples/handoff.json)、[数据模型](DATA_MODEL.md)和[评估规则](EVALUATION.md)。本轮核读论文摘要、官方文档及固定提交的关键源码。工作区只有模拟标注，没有两条原片和声音文件。未运行模型，所有精度均为原论文特定任务结果，不能外推到此样例。

## 先分清能观察什么

只有导出的 C1 时，可以在成片坐标系描述动作、声音和疑似切点。C1 根本没使用 take1 的后 120 帧和 take2 的前 48 帧，它们可以任意变化而不影响这个成片。单靠 C1 无法恢复这些缺陷，也不能知道 C0、C2 或源入点。只有原片时，可分析原片但不知道导演选了哪几帧。要完整创建样例，还要引入创作要求、时间线和审核决定。

| 字段 | 可用来源或自动产物 | 仍需确认 |
|---|---|---|
| fps、duration、assets | [ffprobe](https://ffmpeg.org/ffprobe-all.html) 读流和逐帧时间戳，必要时解码计数。文件哈希用于关联资产 | 帧率与时间线不一致、变帧率、音频偏移时先建时间映射。voice 的 144 是时间线帧单位，保留原采样时基 |
| plan、shot、beat、description、before | 从剧本拟出候选条件，导入工程版本 | 导演指定谁给谁、是否要直接接触、暗号原文及容许变体。观察到的顺序不能反推出必须如此 |
| cuts、clips、parent | 导入工程或由编辑操作记录，检查源范围、空白和轨道 | 仅有导出片只能猜切点。父版本通常需要独立保存 |
| evidence.signal | 已知 A 与约定动作后定位可见手势 | 招手可能只是整理袖口。明确动作及对方，区分动作发生和行动意图 |
| evidence.contact | 粗定位后在原帧标左右手、掌面、芯片，找接近、接触、分开候选 | 双手轮廓重合、手碰芯片、两掌相触、控制权交接是四个判断。严重遮挡时保留未知 |
| evidence.leave | 追踪 B、道具及出画方向 | 先定义离开画面还是离开房间，确认 B 离开时持有同一芯片。走出画面不证明拿走 |
| evidence.code | 先独立转写，再把匹配的暗号对齐到原声，最后复听混音 | 不能把预期文本直接强制对齐当作说过的证据。核对同音、否定词、被遮盖或来自另一人的情形 |
| defects.芯片复制 | 在允许数量为一时找同时出现的两条独立轨迹，保存首末可疑帧 | 镜像、屏幕、运动残影、幻术和合法第二件道具会误报。一次点选跟踪不会自动发现新副本 |
| defects.持有人错误 | 对照预期交接前后状态，找持有人关系冲突 | 允许共同持有、未知、无人持有。没有预期持有人时，只报告可见关系 |
| expected | 作为测试答案隔离。确定性规则基于确认过的标注算实际判定 | 测试时不得向提取器提供答案、缺陷区间或预标事件。成片批准仍归人 |

## 论文怎么读

- [TimeLens](https://arxiv.org/abs/2512.14698) 将语言查询定位到时间段。先用来理解粗定位与区间交并比。[Moment-Video](https://arxiv.org/abs/2606.02522) 的 1,000 道短暂事件问答中，34 个模型主设置最高 39.6%。这是瞬时事件问答，不能当作边界命中率。
- [Hand-Object Contact Transition Detection](https://arxiv.org/abs/2611.13486) 分别标触碰和释放。4,021 条第一视角视频的手物接触与影视侧拍双掌接触存在明显差异。[HanDyVQA](https://arxiv.org/abs/2512.00885) 报告最佳模型平均 73%，人类 97%，考察细粒度手物问答。两者都未直接验证双人交接。
- [RTAformer](https://arxiv.org/abs/2610.20091) 分开建模实体持续与关系改变。[RGraph-Eval](https://arxiv.org/abs/2610.31121) 在机器人操作视频里区分实体可见性、关系变化和轨迹。可借鉴其评估拆法，先只记 A、B、芯片的关系。
- [BrokenVideos](https://arxiv.org/abs/2506.20103) 提供 3,254 条生成视频中的像素级损坏区域。[JEPA-Loc](https://arxiv.org/abs/2612.05238) 研究生成错误的时间定位。[Artifact-Bench](https://arxiv.org/abs/2605.18984) 比较 19 个模型的伪影判断。逼真的第二枚芯片可能没有视觉破损，仍需剧情数量约束。
- [Qwen3-ASR 技术报告](https://arxiv.org/abs/2601.21337) 区分转写和强制对齐。[AVTrace](https://arxiv.org/abs/2609.19991) 提醒语义相似不保证时间定位正确。分别报告暗号内容和末音时间。

## 实现抽查

均链接到实际核对的源文件。代码、权重、数据及第三方依赖的许可需分别核对。

| 项目 | 抽查结果与边界 |
|---|---|
| [OpenTimelineIO](https://github.com/AcademySoftwareFoundation/OpenTimelineIO/blob/f09c2481a62f28a54056f27fd28443a3fdfe445b/src/opentimelineio/clip.h) · [许可](https://github.com/AcademySoftwareFoundation/OpenTimelineIO/blob/f09c2481a62f28a54056f27fd28443a3fdfe445b/LICENSE.txt) | Apache-2.0。Clip 引用媒体与源范围。评估导入时另测轨道间隙、嵌套和转场 |
| [PySceneDetect](https://github.com/Breakthrough/PySceneDetect/blob/30337dd07c3ae399def2d685e3bff3c5c26518b8/scenedetect/detectors/content_detector.py) · [许可](https://github.com/Breakthrough/PySceneDetect/blob/30337dd07c3ae399def2d685e3bff3c5c26518b8/LICENSE) | BSD-3-Clause。相邻帧内容差检测硬切候选，无法重建编辑历史 |
| [Qwen3-VL](https://github.com/QwenLM/Qwen3-VL/blob/96588727e44c78b25ba03ea03b8e12f7e64fd0da/qwen-vl-utils/src/qwen_vl_utils/vision_process.py) · [许可](https://github.com/QwenLM/Qwen3-VL/blob/96588727e44c78b25ba03ea03b8e12f7e64fd0da/LICENSE) | Apache-2.0。该工具默认 FPS = 2.0，可改。24 fps 下约隔 12 帧取样，不能用插值补出真实接触证据 |
| [sam2](https://github.com/facebookresearch/sam2/blob/2b90b9f5ceec907a1c18123530e92e794ad901a4/sam2/sam2_video_predictor.py) · [许可](https://github.com/facebookresearch/sam2/blob/2b90b9f5ceec907a1c18123530e92e794ad901a4/LICENSE) | Apache-2.0。可点选目标并传播分割掩码。只在必要时引入，跨切点重新确认身份 |
| [Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR/blob/7c6daf77a2421100f5fb066495372c00129d39ff/qwen_asr/inference/qwen3_forced_aligner.py) · [许可](https://github.com/QwenLM/Qwen3-ASR/blob/7c6daf77a2421100f5fb066495372c00129d39ff/LICENSE) | Apache-2.0。中文文本与声音对齐，输出起止秒。小数位数不等于实际精度 |
| [TimeLens](https://github.com/TencentARC/TimeLens/blob/37feb14a58b584bb59335b3befb26f6b7639df58/evaluation/compute_metrics.py) · [许可](https://github.com/TencentARC/TimeLens/blob/37feb14a58b584bb59335b3befb26f6b7639df58/LICENSE) | 只参考评估方法。许可证第 4、5 条涉及欧盟使用和仅限学术用途，排除出生产依赖 |

## 第一次真实试验

1. 保留故事要求，重新采集两条 8 秒手机原片和一条 6 秒干声，24 fps 恒帧率为目标。用有明显缺角的纸卡代替芯片。拍一次后半段出现副本，另一次开头持有人错误。按实拍重新标注，不能照抄纸面帧号。另用生成素材单独复验，手机片只能验证可观察性。
2. 给两名标注者相同的动作定义，各自标首个明确可见帧和最后可见帧的下一帧。分歧或遮挡记录为不确定区间。留出至少一条完全没交接的负例和一条说错暗号的负例。
3. 比较纯人工、视频模型加语音识别、再加局部追踪三种方式。模型先自由报告看到什么，再回答指定问题，允许缺失和未知。记录单条标注与复核总时间、误报、漏报、起止帧绝对误差、未知率、剪辑误放行数。少量样例逐条列结果。
4. 在可见区间上计算事件匹配，分别报 ±1、±3、±6 帧命中数。同样的区间重叠率可能导致不同剪辑结果，另查切点是否把坏帧带入。若时间边界不确定，只有前项最晚结束不晚于后项最早开始才确认顺序，其他情形区分明确颠倒和未知。
5. 在纸面 C1 上做反例。左段取到源帧 72（出点 73），右段从 49 开始接到 120，时间线起点改为 73。保持 144 帧，四项事件时间不变，却多出一帧复制。另把右段提前一帧从 47 接入，左段缩至 71，同样应发现错误。C2 单独验证暗号缺失。完整标注下拒绝，标注不全时复核。

建议先让提取器产出候选，注明来源、观测范围、边界不确定性及审核状态，再生成确认过的样例。若复核总工时不降、漏错不减，保留音频定位和人工区间标注，暂缓自动持有人判断。
