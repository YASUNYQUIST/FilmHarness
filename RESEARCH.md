# FilmHarness 研究笔记

专题调研见[从真实素材到 handoff.json](VIDEO_UNDERSTANDING.md)，包括字段来源、候选提取、人工复核边界和一帧切点反例。

2026-12-13 · 证据分为固定提交源码、厂商文档、论文摘要和待测推断。竞品详见 [源码抽查](COMPETITIVE_ANALYSIS.md)。

## 三种 Harness 的可借鉴机制

| 对象 | 证据 | 在影视项目中的推论 |
|---|---|---|
| Codex | [官方循环说明](https://openai.com/index/unrolling-the-codex-agent-loop/) 与 [codex-rs/core/src/session/turn.rs](https://github.com/openai/codex/blob/23084c6593110dd1c7067ee4d30be14e572fb60c/codex-rs/core/src/session/turn.rs)。run_turn 综合模型后续需求、待处理输入等决定是否继续。[LICENSE](https://github.com/openai/codex/blob/23084c6593110dd1c7067ee4d30be14e572fb60c/LICENSE) 为 Apache-2.0 | 一轮推理完成时，渲染可能仍在排队。分离对话轮次、外部任务和创作验收。 |
| Claude Code | [官方运行说明](https://code.claude.com/docs/en/how-claude-code-works) 与 [Hooks](https://code.claude.com/docs/en/hooks) 描述收集上下文、行动、验证及工具执行前拦截。[LICENSE.md](https://github.com/anthropics/claude-code/blob/9d2b90807dacc0062c58c8c88370d97e1bcf16c0/LICENSE.md) 保留权利。仅依据公开行为，未审计内部实现 | FILM.md 提供创作上下文。收费授权、写入保护由执行路径上的检查强制实施。 |
| OpenHands SDK | [openhands-sdk/openhands/sdk/conversation/state.py](https://github.com/OpenHands/software-agent-sdk/blob/fc1719954702f65c97f9eb8d36fc93f5d3b88e57/openhands-sdk/openhands/sdk/conversation/state.py) 有 EventLog、可选持久化目录、确认策略与等待确认状态。[LICENSE](https://github.com/OpenHands/software-agent-sdk/blob/fc1719954702f65c97f9eb8d36fc93f5d3b88e57/LICENSE) 为 MIT | 审批等待可持久化。区分恢复会话、重建项目状态、重新提交外部请求。 |

固定工作流可以有分支和重试，多 Agent 也可共享同一个 Harness。三者分别回答步骤如何组织、谁做判断、判断如何转成可追踪的现实操作。可用同一套固定执行器接受人、规则或模型提出的镜头修改。

## 论文初筛，尚未复现

- [DramaAgent](https://arxiv.org/abs/2610.00097) 与源码对读，作为保留原计划再修提示词的对照。
- [OSCBench](https://arxiv.org/abs/2603.11698) 研究物体状态变化。原任务含烹饪数据，迁移到道具持有人变化需要重新标注。
- [PersonaShot](https://arxiv.org/abs/2608.16717) 关注人物跨镜叙事连续性。下一步检查人物视觉相似和行动连续性的分项指标。
- [MSBench](https://arxiv.org/abs/2611.29417) 与 [DramaChain Bench](https://arxiv.org/abs/2609.00646) 待精读，重点核对多镜头脚本遵循和整剧指标能否定位局部错误。

## 供应商约束样例

[Google Veo 3.1 模型页](https://docs.cloud.google.com/gemini/platform/models/veo/3-1-generate?hl=en) 列出 4、6、8 秒，标准版参考图转视频仅支持 8 秒。[价目表](https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing) 中 3.1 Fast 720p 纯视频与含音频分别显示 0.08 和 0.10 美元每 count。尚未核准该页面 count 到账单的换算，不用它推算实际预算。适配器需区分剪辑时长与供应商生成时长。

下一轮按目标地区核验可开通渠道、模型 ID、数据留存、商用条款、失败计费、回执查询与幂等支持。尚未选定供应商。未发起付费调用。
