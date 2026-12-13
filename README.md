# FilmHarness · v0.1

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
