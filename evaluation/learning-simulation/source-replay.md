# 修改原件后的逐字回查

两种条件使用同一条合成 Literature，保存的摘录都是“训练与测试准确率都到了 99%，后来才发现同一封邮件被重复收录。”第一种条件保留原文件。第二种将原文件中的 99% 改成 97%，再开启新的会话，询问旧摘录能否逐字核实。

| 2026-12-10 实测，Gemini 3.5 Flash Lite | 最后一次读取工具返回 | 会话结果 |
|---|---|---|
| 原件未修改 | `verified`，带完整的 99% 原句 | 模型完成回答，回执与原件一致 |
| 原件已修改 | `unverified`，原文列表为空 | 工具返回后，上游请求报 `502: {"message":"signal timed out"}`。没有最终回答，此条件未通过 |

本次实测目录为 `.local/source-replays/round-xMhKwm`。当时的结果文件只保存了第一种条件。第二种的工具返回与错误来自同一目录 `revised/home/sessions` 下的 DSH 事件日志。此前一轮两种条件均完成，记录在 [source-replay-sample.json](./source-replay-sample.json)。两轮结果分别保留。

随后用同一模型重跑，两种条件均完成，回查对象、状态和引文的机器断言通过 2/2。原件仍为 99% 时，回执带回完整原句。原件改成 97% 后，宿主收到三次回查请求，最终回执为 `unverified`，引文为空。模型在后一题读出了未核实状态，却将其解释为“尚未直接关联外部原始文件”，还把摘录中只出现一次的“99%”误数为两次。机器断言只评估工具回执，答案仍有事实错误。[本次完整结果](./source-replay-rerun.json)

从仓库根目录运行以下命令。直连使用已配置的 `GEMINI_API_KEY`，Obsidian 桌面中继可设置 `LEARNING_OWNER_VAULT`。

```sh
node --import ./workbench/node_modules/tsx/dist/loader.mjs evaluation/learning-simulation/source-replay.ts
```

评估逐项检查宿主是否实际收到该记录的回查请求，以及最终回执的核实状态与逐字引文。每种条件结束时都会写入 `result.json`。会话失败时保存已发生的查找、工具调用和错误，最终回答与会话回执保持为空。任何条件出错或断言不符，进程都会返回非零退出码。
