# FilmHarness · 本地审片工作台

## 打开工作台

已有本地环境与构建产物时，双击 [start-workbench.cmd](start-workbench.cmd)，再访问 [本地工作台](http://127.0.0.1:8765/)。服务已启动时直接访问。关闭启动窗口或按 Ctrl+C 停止前台运行的服务。

全新检出需 Python 3.11+、Node.js 22.12+ 和 npm。在项目根目录执行下列 PowerShell 命令。网页仅在本机运行，安装依赖时需要联网。

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[web,test]"
npm.cmd --prefix web ci
npm.cmd --prefix web run build
.\.venv\Scripts\python.exe -m filmharness.web
~~~

- 首次打开显示 C1。点 C2 查看被删的暗号，再打开「修复提案」，以 C0 和 Take 02、偏移 24 帧搜索切点。结果会追加独立版本。内置图片为原创生成分镜，波形为示意，均无实际视听证据效力。
- 素材库的 + 可导入本地视频或工程。每个文件开一个项目，点左上项目名切换。建议用整数恒帧率的 H.264 MP4，最大 512 MB。文件只传给回环地址的服务进行临时解码，浏览器需支持视频编码才能预览。
- 空格播放或暂停，左右方向键按帧定位，时间码为分、秒、帧。浏览器定位仅用于辅助检查。点「添加标注」写入一段人工确认的事件或缺陷。标注不能跨切点。修改会影响所有引用该段素材的版本。
- **刷新前导出工程 JSON**。当前会话保存在内存，工程快照不含媒体和运行记录。重新打开单原片工程后，点素材库 + 的「重新关联原视频」，选择指纹相同的文件。多素材自定义工程只展示元数据与时间线，暂不合成播放。网页不能自动识别剧情或渲染成片。

## 视频生成实验

工作台的「视频生成」支持本地测试片和可选的通义万相文生视频。任务、提示词和输出保存在本机 `runs/generation/`。本地测试片无需密钥或联网。常规审片和创建报价不会向生成服务发送内容。

云端任务会向供应商提交提示词和生成参数，可能产生费用。须在本机配置 `DASHSCOPE_WORKSPACE_ID`、`DASHSCOPE_API_KEY` 和累计额度 `FILMHARNESS_WAN_LIMIT_FEN`（单位为分，默认 0），并逐次确认付费。估价来自代码中的预设值，使用前请核对供应商报价。云端接口仅通过模拟测试。未取得回执时先查供应商控制台，避免重复提交。

## 离线 CLI

离线检查一段粗剪是否保留必需信息，定位混入的坏帧，并尝试用已有素材替换片尾。当前输出是供人复核的剪辑决定和报告。不会渲染成片，也不会发起生成请求。

## 先跑六秒交接样例

在项目根目录使用 Python 3.11+，校验和修复只需标准库。以下命令适用于 PowerShell。每次指定一个新输出目录，避免覆盖上次结果。

~~~powershell
python -m filmharness review examples/handoff.json -o runs/check01
python -m filmharness repair examples/handoff.json --base C0 --asset take2 --offset 24 -o runs/repair01
python -m unittest discover -s tests -v
~~~

C0 含复制的芯片，C1 需要连播复核，C2 删除了暗号。repair 在工程副本追加 C0-repair。对齐量定义为时间线帧减备选素材源帧，24 表示第 72 帧可以衔接到源帧 48。切点由搜索得出，偏移由人给定。仅支持一段画面换尾，保留全部原声轨片段，要求完整标注和必留条件。

每个输出目录均包含可再次输入的 project.json、逐版 results.json 及 evaluation_report.md。命令成功返回 0，输入错误、目录冲突或无可行提案返回 2。剪辑被拒绝属于正常审片结果，请读 verdict。

## 扫描本地视频

已有 .venv 时可跳过创建。仅扫描使用 PyAV，安装依赖需要联网，运行时不需要模型或网络。

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install "av>=16,<20"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m filmharness scan media/take.mp4 -o runs/scan01
.\.venv\Scripts\python.exe -m filmharness scan media/take.mp4 --srt media/take.srt --phrase "候鸟归巢" -o runs/scan02
~~~

请用自己的本地文件替换示例路径。首版仅处理首条视频及首条可选音轨，需整数恒帧率，音视频起点一致。音轨按画面时长占位，未验证整条原声长度。仅支持 UTF-8、带序号的标准 SRT。

1. 打开扫描输出。cues 按相邻帧缩小到 64×36 后的平均灰度绝对差筛选，归一化阈值 0.25。快速运动也会误报。字幕匹配只给出整条字幕的候选范围。
2. 复制 project.json，按[数据模型](DATA_MODEL.md)补 required、before、evidence、defects。核对原声和动作，记录真实观察者。未检查完整时保持 complete 为 false。多原片暂按样例手工合并并改资产标识。
3. 运行 review 检查修改后的副本。review 表示等待人工复核。当前没有自动识别人物、芯片、接触或台词的模型。

## 设计资料

[项目目标](PROJECT_VISION.md) · [架构](ARCHITECTURE.md) · [视频理解调研](VIDEO_UNDERSTANDING.md) · [评估](EVALUATION.md) · [路线](ROADMAP.md) · [会话交接](AGENTS.md)
