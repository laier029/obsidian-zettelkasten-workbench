# 一条长 Literature 的结尾能被找回来吗？

使用公开模拟库两份教学材料的 24 条 Literature，只改动其中三条。每条都编写了一个尾部主题及其改述查询。两条由模拟读者写，一条是纯教学摘录。另有三道题查这三条的开头，两道题查未改动的短记录。正确答案、原句和改写均在 [评估脚本](long-semantic.mjs) 中。此对照不调用云模型。

两组共用真实注册的 DSH 工具 `learning_search_notes`，相同的 E5 模型、主题和候选池。工具返回前三名，其中首位关键词结果优先。另记录纯 E5 排名前 20，用来区分向量漏召回与关键词补救。正确记录在 20 名之外时，JSON 中的向量排名是 `null`。

| 条件 | 原工具命中 | 修改后命中 |
|---|---:|---:|
| 短条件，8 道题 | 8/8 | 8/8 |
| 章末长记录，查结尾 | 2/3 | 3/3 |
| 同批长记录，查开头 | 1/3 | 2/3 |
| 同池未改的短记录 | 2/2 | 2/2 |
| 取消换行，查结尾 | 2/3 | 3/3 |
| 收尾再加一句“明天再读”，查结尾 | 2/3 | 3/3 |

受控长设置重复了一段前言，三个尾部主题分别出现在前 512 个 token 之后。只计算前言，两个读者想法已有 1,005 个 token，纯摘录有 805 个。原有向量对三个结尾主题排第 4、9、20 名之外。新结果三条都是第 1。实际工具新增找回的是追溯第一手新闻来源的那条。邮件指纹和少数类别分层，关键词原本就已找回。

手动搜索保留原首向量，仅对前 4,096 字在 E5 分词后已超过窗口的条目多算最后 256 字的一个向量，两个相似度取较高值。已有向量和首页推荐继续复用。有本人文字时只嵌入本人文字，纯摘录才取引文。试过只选最后一段，末尾附一句“明天再读”就会把真正的结论挤走，遂采用固定结尾。这里的实验没有覆盖藏在超长文本中间的主题。长前言检索交叉验证的那个问题仍落在工具前三名以外。排名改善来自受控合成样本；尚未测量个人库的长期误推率。

先在仓库根目录安装项目依赖和一次性的本地模型（见 [安装说明](../../example/learning-simulation/README.md)），然后运行下列命令。第一条把结尾向量关掉，复现最初冻结的基线。两条均会打印候选的原始顺序并核对每道题的工具与向量排名。

```sh
node evaluation/learning-simulation/long-semantic.mjs --baseline --layout-check --check
node evaluation/learning-simulation/long-semantic.mjs --layout-check --check
node --test evaluation/semantic.test.mjs
```

[基线原始排名](long-semantic-baseline.json) · [修改后的原始排名](long-semantic-results.json)

找回后的阅读也可以离线检查。用 `node --test evaluation/read-quotes.test.mjs` 运行真实 DSH 进程和可控的本地模型替身。它先检索笔记，再读取第二条摘录的首字符和最后 64 个 UTF-16 单元。宿主回执分别记录编号与两段范围，留存摘录与核实当前原文各有独立的状态。运行 `node evaluation/learning-simulation/operation-history.mjs` 可检查写入回放和来源后来修改时的显示。

运行该分页测试时，若已打开安装了当前两个插件的桌面试用库，可设 `LEARNING_TRIAL_CLI=/Applications/Obsidian.app/Contents/MacOS/obsidian-cli`。它会把真实 DSH 的合成回执交给试用库聊天视图，核对两个引用区间的文本、署名与点击后的 Markdown 定位。
