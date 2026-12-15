# FilmHarness 会话交接

更新于 2026-12-15。进入项目先读本文件、README.md 和 ARCHITECTURE.md 的当前实现段，再核对实际文件。每轮实质改动后同步这里的进度、验证结果与下一步，保持简短。面向用户用中文解释取舍，用户希望在做开源产品的过程中学习架构。

## 当前阶段

- 12 月 14 日独立制作 BYD 海豹概念片《潮汐之上》，成片、封面及来源见 BYD-潮汐之上/。制作脚本与校验记录在 runs/byd/，未改工作台功能。横版 768 帧、竖版 360 帧均通过 24 fps 全片解码和音画时长校验，CLI scan 可导入。未发布，投放前需核实素材授权及车型。
- v0.1 离线 CLI 加本地 Web 工作台。GitHub 私有仓库 YASUNYQUIST/FilmHarness，分支 main，CLI 基线 6986bf1。未配置发布许可证。本地素材、独立成片和 runs/ 不随代码推送。已有本地 .venv 使用 Python 3.14 与 PyAV 19.1.0。换机器按 README 重建。
- 视频生成实验见 filmharness/generation.py、providers.py 和 web/src/Generation.tsx。任务记录在 runs/generation/。本地测试片与模拟云接口已验证，未调用真实付费服务。下一步继续验证分事件标注和多素材导入。
- filmharness/web.py 用 FastAPI 在 127.0.0.1:8765 提供 demo、review 和 scan，静态文件来自 web/dist。web/src 是 React + TypeScript 界面，修改后重新构建，后端变更须重启。浏览器切换版本、生成第 72 帧提案、添加和撤销标注已实测。导入单视频或工程、时间线、导出和日志基于当前会话。未实现自动保存和多源成片播放。web/public/handoff.png 是生成的分镜示意，非原片。
- filmharness/media.py 扫描本地视频、提取亮度变化候选和可选 SRT 暗号候选。未实现 ASR、VLM、跟踪或视觉语义判断。没有真实交接视频，不能宣称模型准确率。
- filmharness/review.py 负责工程校验、原片到成片区间映射、独立检查必留事件与缺陷、给定对齐量的单切点换尾。__main__.py 是 CLI 和报告输出。runs/ 是可重建的本地输出，勿把样例结果当训练数据。
- examples/handoff.json 为模拟工程。C0 拒绝、C1 待复核、C2 拒绝。备选 take2 偏移 24 帧时可从 C0 搜出第 72 帧。成片不含被删素材的证据。切点偏一帧是关键回归用例。
- VIDEO_UNDERSTANDING.md 是研究记录。ADR/0001-repair-scope.md 仍待共议。生成任务已有独立的审批和额度检查，完整工程的审批、模型路由和回滚属于目标设计。

## 验证与约束

~~~powershell
npm.cmd --prefix web run build
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -m filmharness.web
~~~

另开终端可跑 CLI

~~~powershell
python -m filmharness repair examples/handoff.json --base C0 --asset take2 --offset 24 -o runs/next01
~~~

输出目录需未存在。12 月 15 日前端构建与 20 项测试通过，含 4 项 Web 接口测试和 5 项生成测试。缺少媒体或 Web 测试依赖时部分跳过。Starlette 的测试客户端提示未来迁移 httpx2。保留原始素材与用户改动，禁止用 expected 推导实际结果。左闭右开，音画独立。candidate 不能当作 confirmed。缺失证据与确认缺失分开，review 不等于批准。

## 下一步

1. 用原创真实素材采集交接、遮挡、未交接、暗号错误等对照样本，记录标注时间与误放行。现有测试只有合成媒体和手工标注。
2. 优先验证分事件的标注覆盖、边界不确定性及多素材导入。模型适配器产出带来源的候选，复用确定性检查，不让模型直接提交。
3. 与用户讨论试验结果，再决定接入本地 ASR、VLM 或目标跟踪的顺序。首选单 Agent 加确定性执行器。避免过早引入重型编排或 GUI。任何付费 API 调用前需用户明确确认。未经允许不上传用户素材、不发布项目。
