---
type: literature-note
material_id: "diffusion-ch2-public-reading"
material: "[[10 资料/扩散模型（公开节选）/资料.md]]"
---

# 扩散模型（公开节选） · Literature

> 这里集中记录每章真正学到的内容。每条批注默认展示自己的理解；来源、原文与 AI 解释合并折叠。

## 2.1.5 为什么是U-Net？扩散模型的架构选择


<!-- learning-entry:ann-9be641a385e8381c -->

DDPM的架构选择--为什么是U-net
1.输入-输出空间匹配
2.多时间尺度的处理能力
3.实践中的鲁棒性

U-net的未来研究方向和理论基础（深入可看原文）

^ann-9be641a385e8381c

<!-- lw-section:ZGlmZnVzaW9uLXNlY3Rpb24tMA -->

<!-- lw-origin:eyJraW5kIjoibWFya2Rvd24iLCJzb3VyY2VJZCI6ImRpZmZ1c2lvbi1jaDItZ3VpZGUiLCJwYXRoIjoiMTAg6LWE5paZL-aJqeaVo-aooeWei--8iOWFrOW8gOiKgumAie-8iS_pmIXor7vmnZDmlpkubWQiLCJoZWFkaW5nIjoiMi4xLjUg5Li65LuA5LmI5pivVS1OZXTvvJ_mianmlaPmqKHlnovnmoTmnrbmnoTpgInmi6kiLCJzdGFydE9mZnNldCI6MTA0LCJlbmRPZmZzZXQiOjExMywicXVvdGUiOnsiZXhhY3QiOiLkuLrku4DkuYjmmK9VLU5ldCIsInByZWZpeCI6IuWGmeOAguavj-S4quagh-mimOS4i-mDveacieebtOi-vuaVmeeoi-WvueW6lOauteiQveeahOmTvuaOpeOAglxuXG4jIyAyLjEuNSAiLCJzdWZmaXgiOiLvvJ_mianmlaPmqKHlnovnmoTmnrbmnoTpgInmi6lcblxu6ZiF6K-75o-Q56S677ya5bim5Zmq5Zu-5YOP6L-b5YWl572R57uc77yM6aKE5rWL57uT5p6c6KaB5LiOIn19 -->

> [!quote]- 原文与出处 · 1 条
> 为什么是U-Net
> [[10 资料/扩散模型（公开节选）/阅读材料.md#2.1.5 为什么是U-Net？扩散模型的架构选择|Markdown · 2.1.5 为什么是U-Net？扩散模型的架构选择]] · [定位选段](obsidian://learning-workbench/open?kind=quote&entry=ann-9be641a385e8381c&n=0&sourceId=diffusion-ch2-guide)
> <!-- lw-quote:ann-9be641a385e8381c:0:eyJraW5kIjoibWFya2Rvd24iLCJzb3VyY2VJZCI6ImRpZmZ1c2lvbi1jaDItZ3VpZGUiLCJwYXRoIjoiMTAg6LWE5paZL-aJqeaVo-aooeWei--8iOWFrOW8gOiKgumAie-8iS_pmIXor7vmnZDmlpkubWQiLCJoZWFkaW5nIjoiMi4xLjUg5Li65LuA5LmI5pivVS1OZXTvvJ_mianmlaPmqKHlnovnmoTmnrbmnoTpgInmi6kiLCJzdGFydE9mZnNldCI6MTA0LCJlbmRPZmZzZXQiOjExMywicXVvdGUiOnsiZXhhY3QiOiLkuLrku4DkuYjmmK9VLU5ldCIsInByZWZpeCI6IuWGmeOAguavj-S4quagh-mimOS4i-mDveacieebtOi-vuaVmeeoi-WvueW6lOauteiQveeahOmTvuaOpeOAglxuXG4jIyAyLjEuNSAiLCJzdWZmaXgiOiLvvJ_mianmlaPmqKHlnovnmoTmnrbmnoTpgInmi6lcblxu6ZiF6K-75o-Q56S677ya5bim5Zmq5Zu-5YOP6L-b5YWl572R57uc77yM6aKE5rWL57uT5p6c6KaB5LiOIn19 -->
>

## 2.4 性能优化与实用技巧

<!-- learning-entry:ann-7a9174040df833a6 -->

两方向：内存优化和训练稳定性

^ann-7a9174040df833a6

<!-- lw-section:ZGlmZnVzaW9uLXNlY3Rpb24tMQ -->

<!-- lw-origin:eyJraW5kIjoibWFya2Rvd24iLCJzb3VyY2VJZCI6ImRpZmZ1c2lvbi1jaDItZ3VpZGUiLCJwYXRoIjoiMTAg6LWE5paZL-aJqeaVo-aooeWei--8iOWFrOW8gOiKgumAie-8iS_pmIXor7vmnZDmlpkubWQiLCJoZWFkaW5nIjoiMi40IOaAp-iDveS8mOWMluS4juWunueUqOaKgOW3pyIsInN0YXJ0T2Zmc2V0IjoyNzYsImVuZE9mZnNldCI6Mjg1LCJxdW90ZSI6eyJleGFjdCI6IuaAp-iDveS8mOWMluS4juWunueUqOaKgOW3pyIsInByZWZpeCI6ImhhcHRlcjIuaHRtbCMyMTUtdS1uZXQpXG5cbiMjIDIuNCAiLCJzdWZmaXgiOiJcblxu6ZiF6K-75o-Q56S677ya6IO95oqK5LiA5qyh6K6t57uD6KOF6L-b5pi-5a2Y77yM5LiO6IO96K6p6K645aSa5q2l5pu05paw56iz5a6a6L-b6KGM77yM5pivIn19 -->

> [!quote]- 原文与出处 · 1 条
> 性能优化与实用技巧
> [[10 资料/扩散模型（公开节选）/阅读材料.md#2.4 性能优化与实用技巧|Markdown · 2.4 性能优化与实用技巧]] · [定位选段](obsidian://learning-workbench/open?kind=quote&entry=ann-7a9174040df833a6&n=0&sourceId=diffusion-ch2-guide)
> <!-- lw-quote:ann-7a9174040df833a6:0:eyJraW5kIjoibWFya2Rvd24iLCJzb3VyY2VJZCI6ImRpZmZ1c2lvbi1jaDItZ3VpZGUiLCJwYXRoIjoiMTAg6LWE5paZL-aJqeaVo-aooeWei--8iOWFrOW8gOiKgumAie-8iS_pmIXor7vmnZDmlpkubWQiLCJoZWFkaW5nIjoiMi40IOaAp-iDveS8mOWMluS4juWunueUqOaKgOW3pyIsInN0YXJ0T2Zmc2V0IjoyNzYsImVuZE9mZnNldCI6Mjg1LCJxdW90ZSI6eyJleGFjdCI6IuaAp-iDveS8mOWMluS4juWunueUqOaKgOW3pyIsInByZWZpeCI6ImhhcHRlcjIuaHRtbCMyMTUtdS1uZXQpXG5cbiMjIDIuNCAiLCJzdWZmaXgiOiJcblxu6ZiF6K-75o-Q56S677ya6IO95oqK5LiA5qyh6K6t57uD6KOF6L-b5pi-5a2Y77yM5LiO6IO96K6p6K645aSa5q2l5pu05paw56iz5a6a6L-b6KGM77yM5pivIn19 -->
>
