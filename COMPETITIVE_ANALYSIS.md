# 影视生产系统源码抽查

2026-12-13 · 第一轮。以下链接固定到本轮读取的提交。按项目名与用途匹配，尤其 Jellyfish、VideoAgents 有同名风险。只做静态检查，未部署、跑测试或验证生成质量。许可证记录用于选型，复用前需另核具体版本、依赖与素材权利。

## waoowaoo · waooAI/waoowaoo

[LICENSE](https://github.com/waooAI/waoowaoo/blob/dfec20e32298ed675050329e4a41477024148399/LICENSE) 为 Elastic License 2.0。[README.md](https://github.com/waooAI/waoowaoo/blob/dfec20e32298ed675050329e4a41477024148399/README.md) 说明从 v0.5.0-beta.1 切换，向第三方托管提供实质功能受限。归为源码可见项目。
[src/lib/task/retry-policy.ts](https://github.com/waooAI/waoowaoo/blob/dfec20e32298ed675050329e4a41477024148399/src/lib/task/retry-policy.ts) 的 shouldRetryTaskFailure 只在 taskReplay 为 safe 时允许重放，最大尝试数来自任务定义。可借鉴之处是把重放安全性放到操作契约里。这个判断无法说明画面失败后再抽一次是否值得。

## Jellyfish · Forget-C/Jellyfish

[LICENSE](https://github.com/Forget-C/Jellyfish/blob/2873f60479e904df7880c81349d8023701bfe3d6/LICENSE) 为 Apache-2.0。[backend/app/services/task_service.py](https://github.com/Forget-C/Jellyfish/blob/2873f60479e904df7880c81349d8023701bfe3d6/backend/app/services/task_service.py) 集中写入任务状态，retry 检查源任务终态，按源任务和请求标识查重，用输入快照建立重试关联。借鉴短事务和尝试谱系。还需检查供应商已接单、本地尚未存回执时的处理。

## ArcReel · ArcReel/ArcReel

[LICENSE](https://github.com/ArcReel/ArcReel/blob/429caaf6f4344ca5b02b0a6505ba01d434cb9790/LICENSE) 为 AGPL-3.0，另读 [NOTICE](https://github.com/ArcReel/ArcReel/blob/429caaf6f4344ca5b02b0a6505ba01d434cb9790/NOTICE) 的附加条款，包括署名保留要求。
[server/agent_runtime/driver.py](https://github.com/ArcReel/ArcReel/blob/429caaf6f4344ca5b02b0a6505ba01d434cb9790/server/agent_runtime/driver.py) 定义引擎能力、审批请求和输入回执。[server/services/project/agent_memory.py](https://github.com/ArcReel/ArcReel/blob/429caaf6f4344ca5b02b0a6505ba01d434cb9790/server/services/project/agent_memory.py) 区分项目与用户记忆。[lib/generation/task_writes.py](https://github.com/ArcReel/ArcReel/blob/429caaf6f4344ca5b02b0a6505ba01d434cb9790/lib/generation/task_writes.py) 对任务状态写入的部分异常做退避重试。这里重试的是写入，不能据此推断视频被重新生成。下一轮优先查它的镜头编辑工具与变更传播。

## VideoAgents · AgenticsWorld/VideoAgents

[LICENSE](https://github.com/AgenticsWorld/VideoAgents/blob/e0536c1928fc8c50d41d0bd35edc660e3dc3f5e2/LICENSE) 为 GPLv3，[README.md](https://github.com/AgenticsWorld/VideoAgents/blob/e0536c1928fc8c50d41d0bd35edc660e3dc3f5e2/README.md) 标注 GPL-3.0-only，v1.0.38 及以前另有历史授权。
[services/api/director.py](https://github.com/AgenticsWorld/VideoAgents/blob/e0536c1928fc8c50d41d0bd35edc660e3dc3f5e2/services/api/director.py) 覆盖批注、提交、版本快照、覆盖项、批准和签收。应把人工审核作为已有基线。还需验证旧版本的批准在内容变动后是否失效。

## DramaAgent · AIGeeksGroup/DramaAgent

[提交目录](https://github.com/AIGeeksGroup/DramaAgent/tree/3460318db163d8ce275861bbb13c42c54bdb8af2) 根部的 LICENSE、LICENSE.md、LICENSE.txt、COPYING 均返回 404。授权未确认，暂不移植代码。
[drama_agent/pipeline.py](https://github.com/AIGeeksGroup/DramaAgent/blob/3460318db163d8ce275861bbb13c42c54bdb8af2/drama_agent/pipeline.py) 是本轮最直接的算法基线。冻结角色参考，按 story.scenes 顺序生成多个候选，选最高分，未达阈值时用弱项与旧提示词生成一个修复候选，得分提升才替换，有轮次限制。抽查的循环沿用 scene_data，未见把一个场景改写成多个镜头并计算依赖影响。[README.md](https://github.com/AIGeeksGroup/DramaAgent/blob/3460318db163d8ce275861bbb13c42c54bdb8af2/README.md) 明确内置 Wan 文生视频路径用文字约束身份，存在参考库并不保证后端消费了参考图。

## 下一步反证

在同一段连续戏里加入新条件“接收者必须戴手套”，观察每套系统能否列出受影响镜头、保留无关验收、解释费用并撤销更改。记录原生支持、可通过工具实现、人工操作、未知四种结果。抽查没有发现的能力一律记未知。若现有系统已覆盖，优先考虑贡献插件或独立评测包。
