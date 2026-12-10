# 扩散模型：完整教程与我的阅读记录

[在 GitHub 阅读完整教程](https://github.com/laier029/diffusion_tutorial/tree/8f06eef7b14a971b98bb2fe38cf51922112ea0af) · [浏览 61 条 Literature](notes.md) · [作者的在线阅读版](https://zsc.github.io/diffusion_tutorial/)

正式学习库收录了 zsc 教程的 14 章，我在前 11 章留下了 61 条记录。最后三章保留在目录里，可以继续读、继续写。下表的 **正文** 打开自己账号下保留作者历史的完整 GitHub fork；**网页** 打开作者排版的页面；**笔记** 打开我读到这一章时留下的记录。三篇附录是作者随书提供的补充材料。

网页版中，19 条笔记可以全文直读，另外 42 条把与教材重合的长句标在条末，点击即可读到出处。装入工作台后，61 条记录都可按原来的文字、公式和换行完整阅读。

This notebook contains all 61 reading records from my personal vault, organized by chapter. The full Chinese tutorial is maintained by [zsc](https://github.com/zsc/diffusion_tutorial). The fork preserves the source, figures and history at [the revision used for this example](https://github.com/laier029/diffusion_tutorial/tree/8f06eef7b14a971b98bb2fe38cf51922112ea0af). These are personal study records; the report's evaluation uses a separate synthetic vault.

| 章 | 主题 | 教程 | Literature |
| ---: | --- | --- | ---: |
| 1 | 扩散模型导论 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter1.html) | [7 条](notes.md#chapter-1) |
| 2 | U-Net 与 ViT | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter2.html) | [7 条](notes.md#chapter-2) |
| 3 | 去噪扩散概率模型（DDPM） | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter3.html) | [6 条](notes.md#chapter-3) |
| 4 | 分数生成模型 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter4.html) | [6 条](notes.md#chapter-4) |
| 5 | 连续时间扩散（PDE / SDE） | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter5.html) | [5 条](notes.md#chapter-5) |
| 6 | 流匹配 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter6.html) | [6 条](notes.md#chapter-6) |
| 7 | 扩散 Transformer（DiT） | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter7.html) | [5 条](notes.md#chapter-7) |
| 8 | 采样与加速 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter8.html) | [5 条](notes.md#chapter-8) |
| 9 | 条件生成与引导 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter9.html) | [5 条](notes.md#chapter-9) |
| 10 | 潜在扩散模型（LDM） | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter10.html) | [6 条](notes.md#chapter-10) |
| 11 | 视频扩散 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter11.html) | [3 条](notes.md#chapter-11) |
| 12 | 文本扩散 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter12.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter12.html) | 0 条 |
| 13 | 扩散模型的应用 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter13.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter13.html) | 0 条 |
| 14 | 前沿研究 | [正文](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter14.md) · [网页](https://zsc.github.io/diffusion_tutorial/html/chapter14.html) | 0 条 |

**附录**　[A｜测度与随机过程](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/appendix-a.md) · [B｜倒向随机微分方程](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/appendix-b.md) · [C｜信息几何与分数函数](https://github.com/laier029/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/appendix-c.md)

## 在 Obsidian 工作台中阅读完整材料

按[仓库首页](../../README.md#run-the-workbench-in-obsidian)安装依赖、构建插件并生成试用库。从仓库根目录执行：

```sh
(cd workbench && node --import tsx ../example/diffusion-reading/install.mts ../trial-vault)
```

打开 `trial-vault`，运行 **重新扫描已登记资料**，进入 **扩散模型（完整阅读）**。选择第 2 章可对照原文与 U-Net 笔记；选择第 12–14 章则可以从一页空的批注栏开始。单独打开 `Literature.md` 可以按章阅读笔记。安装器会保留现有目标目录里的内容。

如已将教程克隆至本机，可把教程仓库的路径作为第二个参数，离线装配同一版本：

```sh
(cd workbench && node --import tsx ../example/diffusion-reading/install.mts ../trial-vault /path/to/diffusion_tutorial)
```

## 报告里展示的两条笔记

[原两条笔记](<10 资料/扩散模型（公开节选）/Literature.md>)分别记录了为何在 DDPM 中使用 U-Net，以及训练时的显存和稳定性问题。[配套短导读](<10 资料/扩散模型（公开节选）/阅读材料.md>)保留了报告发表时的示例。完整笔记和全部教程从本页上方进入。
