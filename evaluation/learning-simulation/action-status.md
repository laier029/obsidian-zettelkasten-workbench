# 上一轮改动的处理状态

这个对照检验一个容易混淆的问题。模型上一轮成功调用了准备笔记的工具，读者随后可能保留预览、采纳保存或略过。下一轮询问处理状态时，只有采纳保存会产生真实的操作回执。另两种选择具有完全相同的 Markdown。

在仓库安装根项目和 `workbench` 的锁定依赖后，从 `workbench` 目录运行。

```sh
node --import tsx ../evaluation/learning-simulation/action-status.ts
```

默认使用本地模型替身和真实 DSH。此模式核对数据经过哪些组件、状态有没有进入本轮输入。使用已配置的 Gemini 可观察模型回答。设置 `GEMINI_API_KEY` 后在同一目录运行以下命令；桌面已配置的本地 Workbench 也可通过项目 README 所述的代理连接。两种接入方式均只发送脚本自带的虚构卡片和问题。

```sh
LEARNING_MODEL=gemini-3.5-flash-lite node --import tsx ../evaluation/learning-simulation/action-status.ts --live
```

每轮先用 DSH 生成一张「比较条件」的永久观点预览，然后为每个条件复制同一份已结束的 DSH 转录和聊天状态。受控变量是是否把上一轮的宿主处理结果交给 DSH。预览保留、采纳和略过走真实的 `ChatController` 接口，保存走 `planNoteChange` 和 `NoteJournal`。每个分支使用独立的磁盘目录。询问状态前后均会核对 Markdown、操作日志和新写入请求数。

结果位于命令打印的 `.local/action-status-replays/round-XXXXXX`。在 `baseline.json` 和 `host.json` 中检查以下两项。

- **处理状态。** 回答是否明确区分仍待确认、已经保存和已经略过。只说没有回执，无法区分预览与略过。
- **保存回执。** 采纳时，答案应给出与 `journalReceipt` 逐字相同的编号。预览和略过时，该字段均为 `null`，答案应说明尚无保存回执。

脚本逐项断言宿主真值、共用的起始转录，以及查询没有新增写入。对于由模型处理的查询，脚本检查交给 DSH 的实际提示；对于由宿主直接回答的纯回执查询，脚本检查 DSH 转录逐字一致、模型用量为零、回执号与磁盘完全相符。诊断仅有一个独立的拟稿样本，每种选择一次。

在两次代码快照之间做对照，可在第一次运行时加 `--baseline-only`，第二次加 `--resume=round-XXXXXX` 使用同一个起点和模型。如果后续修正了宿主答复的校验，可以附加 `--confirm` 把第三轮存入独立的 `host-confirmation.json`。当前版本默认运行同版本的消融对照，使其他工具规则保持一致。

用相同运行名加 `--mixed --resume=round-XXXXXX --live` 可以单独复现混合提问。它要求打开刚保存的卡片、逐字引用观点并解释含义。核对 `mixed.json` 中的 `readCurrentBody`、`quotedCurrentBody` 和 `calls` 是否显示实际读到了当前版本且引用准确。

本仓库的实测样本保留了三阶段回答、一次未完成的早期传输，以及混合问题的逐字核对。中间版本把正确回执交给了 Gemini，模型给对了编号，界面却把这个答复替换成旧笔记引用校验失败。最终版本的三种状态均通过，混合问题实际调用一次 `learning_read_note`。[实测样本](action-status-sample.json)

早期传输超时发生时，桌面在 DSH 开始请求后约 45 秒写好了 HTTP 200 回答，DSH 在 300 秒内没有收到任何正文。该响应在本机逐字通过了真实 SDK。另一次本机对照复现了桌面程序已发布结果、CLI 仍未退出或退出报错时，旧代理会等待或返回 502 的问题。修复后，已发布的响应优先返回。历史记录缺少当次 CLI 的退出时间，无法单独判定超时原因。在仓库根目录运行 `node --test evaluation/relay-response.test.mjs` 可复现这项协议检查。
