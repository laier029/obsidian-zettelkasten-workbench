# 扩散模型 · 全部阅读记录

这份 Literature 收录了我读教程时保存的 61 条批注，保留原来的顺序。每条的「当时圈出的原文」指向教材固定版本中的具体行。笔记里也有抄录的教材长句；网页版把这些句子作为整体标出，并在条末链接出处。用工作台安装完整示例，可以看到当时保存的全部文字、公式和换行。

[完整材料、章节目录和安装说明](README.md)

<a id="chapter-1"></a>

## 第1章：扩散模型导论

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md) · 7 条阅读记录

<a id="ann-4ac304ad8a276db6"></a>

### 阅读记录 01

[当时圈出的原文（第 7 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L7)

扩散模型：
〔对应教材见条末〕

布朗运动的描述方法：单个粒子的轨迹
随机微分方程
$d \mathbf{x}_{t} = - \nabla U \left(\mathbf{x}_{t}\right) d t + \sqrt{2 D} d \mathbf{W}_{t}$ 
〔对应教材见条末〕

本质：时间的可逆性
通过学习分布之间的映射关系，实现“时间逆转”

定义：扩散模型是一类概率生成模型，定义了两个马尔科夫过程
〔对应教材见条末〕

训练目标：最大化数据的对数似然下界，即学习每个时间步精准预测和去噪声的能力

本条对应的教材段落：[L9](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L9)、[L25](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L25)、[L38–39](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L38-L39)。

<a id="ann-d5d5574579b4577d"></a>

### 阅读记录 02

[当时圈出的原文（第 43 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L43)

- 数学原理：
前向：
两个要求 1.必须可控，每一步发生了什么 2.最终将任何数据转化为简单分布
〔对应教材见条末〕

$$
q \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{t - 1}\right) = \mathcal{N} \left(\mathbf{x}_{t} ; \sqrt{1 - \beta_{t}} \mathbf{x}_{t - 1} , \beta_{t} \mathbf{I}\right)
$$

公式含义：给定第t-1步的状态，第t步是如何生成的
两部分：
1.均值 以一个比例保留前一步状态的部分信息
2.方差 添加了方差为系数的各向同性高斯噪声
这个系数（向量形式）是预先设定的，通常值很小，能够保证相邻步的变化是渐进的

整体来看，每一步推进都在削弱原始信号，同时添加随机噪声，累积起来，原始信号会指数衰减，噪声主导分布

重参数化：高斯分布性质（独立高斯分布相加）
可以直接跳步，从第0步到第t步
〔对应教材见条末〕
$$
q \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0}\right) = \mathcal{N} \left(\mathbf{x}_{t} ; \sqrt{\bar{\alpha}_{t}} \mathbf{x}_{0} , \left(1 - \bar{\alpha}_{t}\right) \mathbf{I}\right)
$$
〔对应教材见条末〕

信噪比：描述原始噪声和噪声的相对强度
〔对应教材见条末〕
$$
\text{SNR} \left(t\right) = \frac{\text{Signal Power}}{\text{Noise Power}} = \frac{\bar{\alpha}_{t}}{1 - \bar{\alpha}_{t}}
$$
〔对应教材见条末〕当 $t = 0$ 时， $\text{SNR} \left(0\right) = \infty$ （纯信号，无噪声）；当 $t \rightarrow T$ 且 $\bar{\alpha}_{T} \rightarrow 0$ 时， $\text{SNR} \left(T\right) \rightarrow 0$ （纯噪声，无信号）。

对数尺度下，可以将其转化为线性形式（对数相减），因此好的噪声调度可以保证：
1.每个时间步去噪任务的难度相同
2.训练过程中各时间步对梯度的贡献较均衡
3.避免某些时间步，信息损失过快或过慢

因此当训练到最后时，累积保留的信息比例应趋于0，原分布趋于各向同性的标准高斯分布

本条对应的教材段落：[L53](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L53)、[L74](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L74)、[L78](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L78)、[L82](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L82)、[L86](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L86)。

<a id="ann-01195090b4c148b3"></a>

### 阅读记录 03

[当时圈出的原文（第 115 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L115)

反向去噪：学习如何从纯噪声恢复有意义的数据
〔对应教材见条末〕

$$
p_{\theta} \left(\mathbf{x}_{0 : T}\right) = p \left(\mathbf{x}_{T}\right) \prod_{t = 1}^{T} p_{\theta} \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t}\right)
$$

〔对应教材见条末〕

高斯假设：
为了使问题可解，假设反向每一步都是高斯分布：

$$
p_{\theta} \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t}\right) = \mathcal{N} \left(\mathbf{x}_{t - 1} ; \mathbf{\mathit{\mu}}_{\theta} \left(\mathbf{x}_{t} , t\right) , \sigma_{t}^{2} \mathbf{I}\right)
$$
〔对应教材见条末〕

其中，均值由一个参数化的神经网络预测（U-net或transformer），接收当前噪声图像和时间步为输入，输出去噪后的均值

而这个预测有多种等价的方式：
1.直接预测
2.预测原始数据，即预测x0，然后通过贝叶斯公式计算
3.预测添加的噪声（DDPM）

第三种十分优雅，因为回忆前向的“跳跃公式”，如果能够预测噪声，就能恢复出x0

$$
\hat{\mathbf{x}}_{0} = \frac{\mathbf{x}_{t} - \sqrt{1 - \bar{\alpha}_{t}} \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right)}{\sqrt{\bar{\alpha}_{t}}}
$$
 这种参数化的优势在于：

〔对应教材见条末〕

- 实践中训练更稳定，收敛更快

本条对应的教材段落：[L121–123](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L121-L123)、[L127](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L127)、[L135–138](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L135-L138)、[L155–156](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L155-L156)。

<a id="ann-3d9a6a16279316dc"></a>

### 阅读记录 04

[当时圈出的原文（第 159 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L159)

这也是一个微妙的设计决策

固定方差（DDPM）
设置 $\sigma_{t}^{2} = \beta_{t}$ 或 $\sigma_{t}^{2} = \frac{1 - \bar{\alpha}_{t - 1}}{1 - \bar{\alpha}_{t}} \beta_{t}$
- 这些选择基于在已知 $\mathbf{x}_{0}$ 时的真实后验方差
〔对应教材见条末〕

学习方差
网络预测均值和方差
对数据的不确定性捕捉更好
提升质量，但增加了优化难度

〔对应教材见条末〕但实践中，学习方差会导致训练不稳定。
结合方法：
学习方差的插值系数： $\sigma_{t}^{2} = exp \left(v_{\theta} log \beta_{t} + \left(1 - v_{\theta}\right) log \overset{\sim}{\beta}_{t}\right)$ ，其中 $v_{\theta} \in \left[0 , 1\right]$ 由网络预测。〔对应教材见条末〕

贝叶斯视角：

本条对应的教材段落：[L166](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L166)、[L174](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L174)。

<a id="ann-5906410efa934846"></a>

### 阅读记录 05

[当时圈出的原文（第 176 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L176)

贝叶斯视角来看，反向过程是在做后验推断
即我们想要求：在知道x0和xt的情况下，xt-1的分布
通过贝叶斯定理（条件）可以进行转化为一个高斯分布，

$$
q \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t} , \mathbf{x}_{0}\right) = \mathcal{N} \left(\mathbf{x}_{t - 1} ; \overset{\sim}{\mathbf{\mathit{\mu}}}_{t} \left(\mathbf{x}_{t} , \mathbf{x}_{0}\right) , \overset{\sim}{\beta}_{t} \mathbf{I}\right)
$$
其均值是x0和xt的线性组合（高斯分布的乘积和除法求解），方差也和t时间步的系数有关

$$
\overset{\sim}{\mathbf{\mathit{\mu}}}_{t} \left(\mathbf{x}_{t} , \mathbf{x}_{0}\right) = \frac{\sqrt{\bar{\alpha}_{t - 1}} \beta_{t}}{1 - \bar{\alpha}_{t}} \mathbf{x}_{0} + \frac{\sqrt{\alpha_{t}} \left(1 - \bar{\alpha}_{t - 1}\right)}{1 - \bar{\alpha}_{t}} \mathbf{x}_{t}
$$


$$
\overset{\sim}{\beta}_{t} = \frac{1 - \bar{\alpha}_{t - 1}}{1 - \bar{\alpha}_{t}} \beta_{t}
$$
 
因此，如果能准确预测x0（三种方式），就能计算出最优的去躁方向。

<a id="ann-04bcca77cf3abafd"></a>

### 阅读记录 06

[当时圈出的原文（第 204 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L204)

训练目标：给定观测数据，最大化其在模型下的对数似然 $log p_{\theta} \left(\mathbf{x}_{0}\right)$ 。〔对应教材见条末〕因此，我们转而优化其变分下界（Evidence Lower Bound, ELBO）。

对数似然：
似然：已知已经发生的事实（数据），推测哪种模型参数最可能产生这个数据。这里就是改变神经网络的参数
对数：log函数的计算方式和求导的便利性

变分下界：对数似然推导出的一个下界，只要逼近变分下界，对数似然自然被推的更高

〔对应教材见条末〕
$$
L_{\text{simple}} = \mathbb{E}_{t , \mathbf{x}_{0} , \mathbf{\mathit{\epsilon}}} \left[\left|\right. \mathbf{\mathit{\epsilon}} - \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right) \left|\right.^{2}\right]
$$
〔对应教材见条末〕



本条对应的教材段落：[L206–208](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L206-L208)、[L212–217](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L212-L217)。

<a id="ann-47cfae325b2f87a9"></a>

### 阅读记录 07

[当时圈出的原文（第 222 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L222)

训练完成后，怎么通过反向过程产生样本
〔对应教材见条末〕

1. 采样初始噪声： $\mathbf{x}_{T} \sim \mathcal{N} \left(0 , \mathbf{I}\right)$
2. 对于 $t = T , T - 1 , . . . , 1$ ： - 如果 $t > 1$ ，添加噪声： $\mathbf{z} \sim \mathcal{N} \left(0 , \mathbf{I}\right)$ - 否则： $\mathbf{z} = 0$ - 应用去噪步骤： $\mathbf{x}_{t - 1} = \frac{1}{\sqrt{\alpha_{t}}} \left(\mathbf{x}_{t} - \frac{1 - \alpha_{t}}{\sqrt{1 - \bar{\alpha}_{t}}} \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right)\right) + \sigma_{t} \mathbf{z}$

噪声z的加入既符合高斯分布的形式，也符合朗之力方程（随机性，也是给机会给模型改正）


！！每往回走一步都是采样，在这个过程中不断优化



扩散模型优势

生成质量非常好，尤其是细节层面
训练稳定性：训练目标只是去躁，非常稳定，梯度平滑，收敛可预测
理论基础扎实：可解释性强，可与其他方法进行连接，也可拓展
灵活性：一个框架可以多种应用，例如条件生成，图像编辑，精确似然估计
可控性：生成过程能够精确控制，例如噪声控制，中间状态、引导强度

劣势：采样速度慢

本条对应的教材段落：[L224](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter1.md#L224)。

<a id="chapter-2"></a>

## 第2章：神经网络架构：U-Net与ViT

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md) · 7 条阅读记录

<a id="ann-8b4b09868038e761"></a>

### 阅读记录 08

[当时圈出的原文（第 5 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L5)

没有发明新网络结构
而是借用了两种计算机视觉领域的里程碑式架构

U-net的诞生和演变（具体可看原文）
源于医疗领域的挑战：标注数据稀缺，图像分辨率高，细节至关重要，分割边界不清
直觉：医学图像分割同时需要全局语义信息（什么器官）和每个像素的精确定位
U-net通过引入跳跃连接，解决这一问题

为何能适配去躁：任务本质相似
图像分割数学表述：给定输入图像，预测每个像素的类别。做确定性映射
去躁：给定噪声图像，预测噪声。同样是确定性映射

共同点：
1.像素级预测：每个空间位置都有输出
2.多尺度信息融合：需要结合微观和宏观的信息
3.空间对应关系：输出的空间结构与输入严格对应

U-net设计哲学
1.对称性：encoder先降维，进行抽象；decoder再逐步升维，恢复细节。（扩散同样哲学）
2.跳跃连接：原先的结构在压缩过程中，大量信息无法挽回；而U-net就像搭桥一样，某些信息可以直接跳过
带入扩散模型：噪声很大时，以来瓶颈处的全局信息重建大致结构；后期噪声小时，依赖跳跃连接的局部信息来恢复细节

3.效率和效果的权衡。低分辨率信息做大量计算，高分辨率只进行简单操作

U-net的拓展
3D：多一维的卷积
attention：跳跃连接中加入门控
U-net++：密集的跳跃连接中创建嵌套的U-net结构
transNet：编码器的瓶颈部分换成transformer

<a id="ann-9be641a385e8381c"></a>

### 阅读记录 09

[当时圈出的原文（第 67 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L67)

DDPM的架构选择--为什么是U-net
1.输入-输出空间匹配
2.多时间尺度的处理能力
3.实践中的鲁棒性

U-net的未来研究方向和理论基础（深入可看原文）

<a id="ann-e5ae402f96881d89"></a>

### 阅读记录 10

[当时圈出的原文（第 108 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L108)

融合了许多深度学习的先进架构

1.残差块（借鉴ResNet）
输入X在经过两个卷积层（groupNorm+SiLu+Conv2d（3*3））后进行残差连接

2.时间嵌入注入（time embedding）
时间步t通过小型MLP从正弦转化为嵌入向量，再通过自适应归一化层注入各个残差块
〔对应教材见条末〕

3.自注意力
〔对应教材见条末〕


| 组件 | 原始U-Net (2015) | 扩散U-Net (2020+) |
> | --- | --- | --- |
> | **卷积类型** | Valid卷积 (无padding) | Same卷积 (保持尺寸) |
〔对应教材见条末〕
> | **激活函数** | ReLU | SiLU / Swish (更平滑) |
> | **残差连接** | 无 | 每个块内部都有 (类ResNet) |
〔对应教材见条末〕



本条对应的教材段落：[L118](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L118)、[L121–122](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L121-L122)、[L135–137](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L135-L137)、[L140](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L140)。

<a id="ann-53273eee132c2e81"></a>

### 阅读记录 11

[当时圈出的原文（第 142 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L142)

在采样过程中，如何正确降低和恢复是核心问题之一

下采样：信息压缩，本质是怎么用更少的数字表示更大的区域
传统方式
1.最大池化：取最强特征，关注是否存在某个特征，而不是特征在哪里。（分类任务）
但对于生成任务，会有以下问题：
位置信息丢失、梯度稀疏、不可逆

2.步进卷积。网络自己学习如何下采样
优势：可学习、梯度流畅、保留更多信息

3.最佳实践：分而治之。将改变分辨率和提取特征解耦
优势：功能解耦（更易优化）、灵活性（两步之间可以插入）、数值稳定（单个操作不会剧烈变换）

上采样：重建细节
解压缩，需要“创造”原本不存在的细节

1.转置卷积。〔对应教材见条末〕
但会出现棋盘效应，当卷积尺寸无法被步长整除时，输出像素接收到的“贡献”不均匀

2.插值+卷积
避免棋盘效应：插值可选择最近邻或双线性
先扩大尺寸，再提取特征

3.亚像素卷积
〔对应教材见条末〕

采样策略对于扩散模型的意义
1.信息保真 2.多尺度统一 3.计算效率高

本条对应的教材段落：[L202](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L202)、[L240](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L240)、[L251](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L251)。

<a id="ann-36080fcad33b31bf"></a>

### 阅读记录 12

[当时圈出的原文（第 266 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L266)

影响训练稳定性，扩散模型中更成为了条件信息注入的机制
本质：对抗内部协变量便宜
```
归一化输出 = γ × (输入 - 均值) / 标准差 + β
```

〔对应教材见条末〕

batchNorm的局限
1.批次依赖性不一致--训练时使用当前批次，推理使用移动平均
对于扩散模型是致命：生成时批次大小为1，无意义，训练、推理差异会放大
2.时间步混淆--不同时间步的数据一起计算，无意义
3.小批量训练方差很大

改进：groupNorm
不夸样本计算统计量，而是在样本内部，将通道分组计算
〔对应教材见条末〕
优势：批次无关，时间步隔离、稳定性好
实际上，当G取不同数时，会进行一定程度退化

自适应归一化
固定的γ和β参数变为可学习的参数--适配扩散模型的需求：
1.不同时间步的去躁需求不同
2.高效条件注入
3.分层控制粒度高

pre-norm还是post-norm？
普遍采用pre-norm
梯度更稳定，训练更容易

RMSNorm：简化的归一化，虽应用不广泛，但暗示了重要趋势：不断简化和优化基础组件

本条对应的教材段落：[L278](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L278)、[L316–317](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L316-L317)、[L320–322](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L320-L322)。

<a id="ann-bdc939734d474e86"></a>

### 阅读记录 13

[当时圈出的原文（第 431 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L431)

transformer用于计算机视觉领域
ViT
图像分割成固定大小的patches，投影成token，将token序列以及一个可学习的【CLS】token放入编码器，使用输出的token进行分类

扩散DiT--在ViT基础上做改造
1.输入：带噪声的patches
2.无【CLS】token：这是生成任务，去除分类任务
3.条件注入：时间步t和类别标签c的嵌入向量视为额外的条件tokens，通过自适应层归一化或交叉注意力注入
〔对应教材见条末〕

应用：SOTA（文生图）

本条对应的教材段落：[L452](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L452)。

<a id="ann-7a9174040df833a6"></a>

### 阅读记录 14

[当时圈出的原文（第 469 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter2.md#L469)

两方向：内存优化和训练稳定性

<a id="chapter-3"></a>

## 第3章：去噪扩散概率模型 (DDPM)

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md) · 6 条阅读记录

<a id="ann-6af9f55b1f14b3ee"></a>

### 阅读记录 15

[当时圈出的原文（第 7 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L7)

三个关键简化：
1.固定前向过程：加躁时的方差调度贝塔t是固定的
2.简化反向过程：学习高斯分布的均值即可
3.重参数化目标：学习均值转换为学习噪声

减少模型负担的同时，确保了训练的稳定性--变成了标准的监督学习问题

为什么预测噪声会更好？
核心：匹配简单分布要比复杂分布容易得多
例如：完成两个任务：预测一副被污染的画作的原样，和预测被污染的形状和位置，后者所需的难度更小
统计学角度：标准正态分布最“无信息”，网络无需记忆任何特定信息
优化角度：梯度更稳定，只需要识别出有别于原始数据的成分即可
信息论角度：更好利用了不同时间步的信息

<a id="ann-11c7f31e3bfaad39"></a>

### 阅读记录 16

[当时圈出的原文（第 60 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L60)

DDPM训练伪代码**

〔对应教材见条末〕

5. 将 $x_{t}$ 和 $t$ 输入到神经网络 $\epsilon_{\theta}$ 中，得到预测的噪声 $\epsilon_{p r e d}$ 。
6. 计算损失： $l o s s = \text{MSE} \left(\epsilon , \epsilon_{p r e d}\right)$ 。
7. 使用梯度下降更新模型参数 $\theta$ 。

自监督：只需要原始数据本身，无需标注

关键设计：
时间步随机采样：在不同噪声水平上都能学习，鲁棒性、泛化性
闭式解：降低计算复杂（只算一次），减少误差（避免中间误差累计）
MSE损失：对应最大似然分布

实践洞察：时间步采用正弦位置编码

本条对应的教材段落：[L65–68](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L65-L68)。

<a id="ann-2db29d337e44083f"></a>

### 阅读记录 17

[当时圈出的原文（第 98 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L98)

大部分内容和第1章一致
亮点：
方差保持：步进后输出方差不变
方差项设置：各向同性的噪声，是做了简化假设。--不同通道其实噪声特性不同，但简化利大于弊

重参数化的具象理解：
低通道滤波器+白噪声，随着时间推进，高频细节首先被破坏，低频信息保留的更久

噪声调度：线性、余弦、二次
好调度的标准：
1.早期步骤保留足够的原始信息
2.最终应该充分接近先验分布
3.相邻时间步之间变化适度

实际中余弦表现优异，可由信噪比得出：
线性调度下，log-信噪比是线性下降的，但人类对高SNR区域的变化更敏感，而余弦调度在此区域变化速度较慢
经验：64*64的低分辨率，线性足够；256*256以上的，余弦几乎更好；一些特定的数据就需要定制了

<a id="ann-ad2457536e4d13a9"></a>

### 阅读记录 18

[当时圈出的原文（第 210 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L210)

具体过程第1章有写
简单来说，就是通过贝叶斯公式，用xt和x0得出xt-1，xt已知，而x0可以通过重参数化用噪声求出，所以只需要预测噪声即可

此过程中方差的处理：
后验方差其实有精确函数，但在实际过程中，我们是不知道x0的
因此有两种方案
固定方差vs学习方差
1. **方案一** ： $\sigma_{t}^{2} = \overset{\sim}{\beta}_{t} = \frac{1 - \bar{\alpha}_{t - 1}}{1 - \bar{\alpha}_{t}} \cdot \beta_{t}$ （后验方差的精确值）
2. **方案二** ： $\sigma_{t}^{2} = \beta_{t}$ （更简单的选择）
实验中：两者生成的质量十分接近，但固定方差大大简化了训练过程和实现难度

<a id="ann-61ee9dcdaed8d138"></a>

### 阅读记录 19

[当时圈出的原文（第 290 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L290)

变分下界可简化为简单的MSE
完整的VLB损失可以写成三项之和： $L_{\text{VLB}} = L_{T} + \underset{t > 1}{\sum} L_{t - 1} + L_{0}$ 。〔对应教材见条末〕
通过推导，这个KL散度可以简化为MSE，同时前面的系数发现在训练过程中省略反而更好，因此进一步简化。

探索：对不同时间步中的损失进行加权--解决高分辨率生成任务

本条对应的教材段落：[L294](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L294)。

<a id="ann-3a1bbcff2b3e717e"></a>

### 阅读记录 20

[当时圈出的原文（第 303 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter3.md#L303)

完成训练后，进行反向过程即可。
整个反向过程较慢，这是其中一个局限
局限：
1.采样速度慢
2.高斯假设
3.固定向前过程
未来研究思路：可看原文

<a id="chapter-4"></a>

## 第4章：基于分数的生成模型

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md) · 6 条阅读记录

<a id="ann-85a983bd7a064181"></a>

### 阅读记录 21

[当时圈出的原文（第 7 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L7)

〔对应教材见条末〕
$$
\nabla_{x} log p \left(x\right) = \frac{\nabla_{x} p \left(x\right)}{p \left(x\right)}
$$
直观：把概率分布想象成山地，分数函数就是在某一点的最陡上升方向
〔对应教材见条末〕

2.归一化：求梯度时归一化常数自动消失
3.信息论：对数概率和信息量直接相关

例子：标准正态分布
对于标准正态分布 $p \left(x\right) = \frac{1}{\sqrt{2 \pi}} e^{- \frac{x^{2}}{2}}$ ： 
$$
log p \left(x\right) = - \frac{x^{2}}{2} - \frac{1}{2} log \left(2 \pi\right)
$$
 分数函数为： 
$$
\nabla_{x} log p \left(x\right) = - x
$$
从中得到的消息：
1.分数函数是x的线性函数--“拉力”和离中心的距离成正比，像弹簧
2.方向：指向概率密度的极值点
3.尺度不变：一般高斯分布，分数函数是标准形式（但分母为方差）

如果是多峰分布（多个高斯分布相加）

$$
p \left(x\right) = \frac{1}{2} \mathcal{N} \left(x ; - 2 , 0.5\right) + \frac{1}{2} \mathcal{N} \left(x ; 2 , 0.5\right)
$$
 其分数函数为： 
$$
\nabla_{x} log p \left(x\right) = \frac{\frac{1}{2} e^{- \frac{\left(\right. x + 2 \left.\right)^{2}}{1}} \cdot \frac{- \left(x + 2\right)}{0.5} + \frac{1}{2} e^{- \frac{\left(\right. x - 2 \left.\right)^{2}}{1}} \cdot \frac{- \left(x - 2\right)}{0.5}}{\frac{1}{2} e^{- \frac{\left(\right. x + 2 \left.\right)^{2}}{1}} + \frac{1}{2} e^{- \frac{\left(\right. x - 2 \left.\right)^{2}}{1}}}
$$
1.分数函数高度非线性
2.吸引域：存在分界点，将空间分成两个吸引域（分别拉向两个峰）
3.临界行为：鞍点处分数函数为0，微小扰动会使系统流向某一个峰

本条对应的教材段落：[L11](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L11)、[L25–27](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L25-L27)。

<a id="ann-18ffa56f87df6ec1"></a>

### 阅读记录 22

[当时圈出的原文（第 76 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L76)

1.无需归一化常数：跳过计算瓶颈
一些复杂的概率模型，无法知道归一化常数（对全空间概率积分得到，可理解为所有微观状态的总和）
称为配分函数Z，高维空间中不可解
但如果使用分数函数，求梯度时Z会消掉（因为是常数），只留下能量函数本身
〔对应教材见条末〕

p \left(x\right) = \frac{1}{Z} exp \left(- E \left(x\right)\right) , Z = \int exp \left(- E \left(x\right)\right) d x
$$
\nabla_{x} log p \left(x\right) = \nabla_{x} log \frac{1}{Z} + \nabla_{x} log exp \left(- E \left(x\right)\right) = 0 - \nabla_{x} E \left(x\right) = - \nabla_{x} E \left(x\right)
$$

2.采样算法的基础：静态到动态
分数函数也定义了一个动态系统
$$
x_{t + 1} = x_{t} + \epsilon \nabla_{x} log p \left(x_{t}\right) + \sqrt{2 \epsilon} \xi_{t}
$$
第一项代表当前位置，第二项指确定性漂移，前往高概率方向，第三项是随机扰动

转变为连续视角
$$
d X_{t} = \nabla log p \left(X_{t}\right) d t + \sqrt{2} d W_{t}
$$

几何视角看分数函数
数据流形上的一个向量场，每个点上都有一个箭头，指着上山的方向

性质1:临界点
当分数函数为0，代表x*是局部极值点，结合海森矩阵，可以区分是局部极大/小，或是鞍点

性质2：体积收缩与概率流
对分数函数求散度
$$
\nabla \cdot \left(\nabla log p \left(x\right)\right) = \nabla^{2} log p \left(x\right) + \left|\right. \nabla log p \left(x\right) \left|\right.^{2}
$$
第一项：衡量局部的凹凸性，第二项：模长平方
反映向量场的“源“和”汇“

性质3:和信息几何的联系--Fisher信息矩阵
费希尔矩阵--黎曼度量就是分数函数的协方差矩阵
几何意义：分数函数（切向量）的内积，定义了流形上两点之间的微小距离（Fisher-Rao 距离），表明分数函数描绘数据空间的几何结构

在低维流形上，欧几里得空间不可用
因为数据不能脱离曲面。例如：飞机只能绕地球飞，不能穿过地球
因此：需要考虑
1.切空间投影：分数函数只在流形内部进行
2.黎曼度量：不能算直线距离
3.采用测地线：最优路径不是直线了

本条对应的教材段落：[L86](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L86)。

<a id="ann-54b23e0ba47689e0"></a>

### 阅读记录 23

[当时圈出的原文（第 223 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L223)

关键：怎么从有限数据样本中学习连续分数函数
经典分数匹配：显式转隐式
最小化模型分数和真实分数的差异
$$
\mathcal{L}_{n a i v e} = \mathbb{E}_{p_{d a t a}} \left[\frac{1}{2} \left|\right. \nabla_{x} log p_{m o d e l} \left(x\right) - \nabla_{x} log p_{d a t a} \left(x\right) \left|\right.^{2}\right]
$$
但问题是我们不知道真实分数函数--通过数学推导转换（关键的分步积分，真实分数函数的平方项能被消去）
最后目标函数只保留和模型有关的部分

从几何角度解释：分数匹配是最小化两个向量场之间的能量
通过约束数据分布的“形状”（海森矩阵的迹）来间接约束模型

去躁分数匹配：
前者虽然优雅，但计算复杂度高（d^2）
该方案核心：从去躁中学习分数
institution：知道怎么去躁，就知道了分数函数
〔对应教材见条末〕
$$
\overset{\sim}{x} = x + \sigma \epsilon , \epsilon \sim \mathcal{N} \left(0 , I\right)
$$
 加噪后的数据分布为： 
$$
p_{\sigma} \left(\overset{\sim}{x}\right) = \int p_{d a t a} \left(x\right) \mathcal{N} \left(\overset{\sim}{x} ; x , \sigma^{2} I\right) d x
$$
 这是原始分布与高斯核的卷积。〔对应教材见条末〕
$$
\nabla_{\overset{\sim}{x}} log p_{\sigma} \left(\overset{\sim}{x}\right) = \frac{\mathbb{E}_{p \left(x \left|\right. \overset{\sim}{x}\right)} \left[x\right] - \overset{\sim}{x}}{\sigma^{2}} = - \frac{\mathbb{E}_{p \left(\epsilon \left|\right. \overset{\sim}{x}\right)} \left[\epsilon\right]}{\sigma}
$$
因此，分数函数指向了去躁方向--期望位移，而估计噪声，就能计算分数

基于此，DSM（去躁分数匹配）的目标函数是

$$
\mathcal{L}_{D S M} = \mathbb{E}_{p_{d a t a} \left(x\right)} \mathbb{E}_{\epsilon} \left[\frac{1}{2} \left|\right. s_{\theta} \left(\overset{\sim}{x} , \sigma\right) + \frac{\epsilon}{\sigma} \left|\right.^{2}\right]
$$
 其中 $s_{\theta} \left(\overset{\sim}{x} , \sigma\right)$ 是我们要学习的分数函数模型
模型在学习预测的负方向，和DDPM一致

和原始数据分数的关系：
〔对应教材见条末〕

DSM的变体和拓展：
加权去躁、条件去躁、流形去躁

基于切片的分数匹配：另一种避免计算完整海森矩阵
核心：从高维到一维
通过一系列随机投影，将高维问题转变为一系列一维问题，海森矩阵的迹可以表示为随机方向导数的期望
本质：蒙特卡洛思维--抽样估计整体
但在这个过程会引入方差

$$
\text{Var} \left[\hat{\mathcal{L}}_{S S M}\right] \propto \frac{1}{K} \left|\right. \nabla_{x}^{2} log p \left(x\right) \left|\right._{F}^{2}
$$
 其中 $K$ 是使用的随机投影数量， $\left|\cdot\right|_{F}$ 是Frobenius范数。这意味着：

〔对应教材见条末〕

实现技巧：1.torch函数高效求解
2.批量投影--利用GPU
3.重要性采样：投影方向有侧重

两者各有优势

本条对应的教材段落：[L288](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L288)、[L296](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L296)、[L322](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L322)、[L381–383](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L381-L383)。

<a id="ann-8151e8880677274b"></a>

### 阅读记录 24

[当时圈出的原文（第 434 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L434)

多尺度去躁分数匹配（上节拓展）
引入多个噪声尺度--大噪声覆盖整个空间，小噪声提供细节

退火langevin动力学
使用退火策略进行采样：
对于每个噪声级别 σ_i:
    运行 T 步 Langevin 动力学
    逐渐减小步长

架构设计
采用带条件的U-net架构
输入：带噪声的数据+噪声级别
输出：该噪声级别下的分数估计

<a id="ann-4884d356a0f3ed08"></a>

### 阅读记录 25

[当时圈出的原文（第 494 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L494)

连续时间langevin动力学

$$
d X_{t} = \nabla log p \left(X_{t}\right) d t + \sqrt{2} d W_{t}
$$
 这个SDE的平稳分布正是 $p \left(x\right)$ 。

离散化与误差
转化为离散形式：

$$
x_{k + 1} = x_{k} + \epsilon s_{\theta} \left(x_{k}\right) + \sqrt{2 \epsilon} \xi_{k}
$$
关键：误差如何累计、怎么选择步长、什么时候停止迭代
理论缺口：非凸情况下收敛性分析仍不完整

加速采样技术：
标准的采样很慢
1.预条件动力学
拓展较多，看原文

<a id="ann-c5eda23ba39ae280"></a>

### 阅读记录 26

[当时圈出的原文（第 561 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter4.md#L561)

DDPM作为特殊的分数模型
因为其去躁目标等价于分数匹配
实际上是在学习缩放后的分数函数
DDPM学习： 
$$
\mathbb{E} \left[\left|\right. \epsilon - \epsilon_{\theta} \left(x_{t} , t\right) \left|\right.^{2}\right]
$$
 而加噪数据的分数函数： 
$$
\nabla_{x_{t}} log p_{t} \left(x_{t}\right) = - \frac{\epsilon}{\sqrt{1 - \bar{\alpha}_{t}}}
$$

连续时间框架
SDE

概率流ODE


高级主题与前沿研究
1.条件分数模型
2.流形上的分数模型
3.分数模型的理论基础

<a id="chapter-5"></a>

## 第5章：连续时间扩散模型 (PDE/SDE)

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md) · 5 条阅读记录

<a id="ann-2a13cfe4ab2bc83a"></a>

### 阅读记录 27

[当时圈出的原文（第 7 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L7)

第5章：之前的都是离散时间步定义，如果步数趋于无穷呢——随机微分方程

泰勒展开与连续：
当扩散系数很小时，进行泰勒展开
 $\sqrt{1 - \beta_{k}} \approx 1 - \frac{\beta_{k}}{2} - \frac{\beta_{k}^{2}}{8} + O \left(\beta_{k}^{3}\right)$

保留一阶项，更新步骤变为： $x_{k} - x_{k - 1} \approx - \frac{\beta_{k}}{2} x_{k - 1} + \sqrt{\beta_{k}} z_{k - 1}$

直觉：第一项是“回拉”的力，第二项是随机扰动
就像被橡皮筋拴着的粒子
误差：二阶接近没有，累计误差，经过N步后误差变大，所以要求扩散系数足够小

进行时间连续化，将区间[0,T]分成N份，令 $\Delta t = T / N$ ，并设 $\beta_{k} = b \left(t_{k}\right) \Delta t$ ，其中 $b \left(t\right)$ 是噪声调度函数。代入后： $\frac{x \left(t_{k}\right) - x \left(t_{k - 1}\right)}{\Delta t} \approx - \frac{b \left(t_{k - 1}\right)}{2} x \left(t_{k - 1}\right) + \sqrt{b \left(t_{k - 1}\right)} \frac{z_{k - 1}}{\sqrt{\Delta t}}$

当 $\Delta t \rightarrow 0$ 时
左边收敛为导数 dx/dt
右边第一项不变，第二项爆炸增长，但正是白噪声的正确缩放
解释：布朗运动——随机游走
定义： 
$$
W \left(t\right) = \sum_{i = 1}^{\lfloor t / \Delta t \rfloor} \sqrt{\Delta t} \cdot z_{i}
$$
〔对应教材见条末〕
而白噪声在数学上是布朗运动的导数——dWt/dt
因此，原等式第二项的极限是白噪声

由此推出随机微分方程（SDE）： $d x_{t} = - \frac{b \left(t\right)}{2} x_{t} d t + \sqrt{b \left(t\right)} d W_{t}$
此为DDPM在连续时间下的极限形式，称为方差保持SDE
数学上实际的推导会更严格

本条对应的教材段落：[L66](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L66)。

<a id="ann-34a98919b604c681"></a>

### 阅读记录 28

[当时圈出的原文（第 115 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L115)

因此，我们能够通过前向SDE描述扩散模型
 $d x_{t} = f \left(x_{t} , t\right) d t + g \left(t\right) d W_{t}$
第一项系数：漂移系数--确定性
第二项：扩散系数--随机性

三大SDE家族：
1.VP-SDE 方差保持型
对应DDPM（上文），避免数值爆炸或消失

2.VE-SDE 方差爆炸型
对应NCSN，其形式为： $d x_{t} = \sqrt{\frac{d \left[\sigma^{2} \left(t\right)\right]}{d t}} d W_{t}$
没有漂移项--纯粹扩散
方差单调增长
多尺度特性：通过选择方差，可以覆盖多个噪声尺度

3.sub-VP-SDE 次方差保持型
 $d x_{t} = - \frac{1}{2} \beta \left(t\right) x_{t} d t + \sqrt{\beta \left(t\right) \left(1 - e^{- 2 \int_{0}^{t} \beta \left(s\right) d s}\right)} d W_{t}$
〔对应教材见条末〕

怎么选择--考虑数据特性和计算效率
1.数据分布：方差是单位的还是分布在多个尺度
2.训练稳定性
3.采样效率：VP采样步数更少，VE更“曲”，探索空间更充分

实践：
图像--VP-SDE配合余弦
音频-VE
3D点云：数据分布不均衡，考虑自适应SDE

数值求解--实践中离散化SDE进行求解
例如：Euler-Maruyama方法

本条对应的教材段落：[L153–154](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L153-L154)。

<a id="ann-737320db65f88e5b"></a>

### 阅读记录 29

[当时圈出的原文（第 254 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L254)

怎么实现“反熵“——分数函数
定理：Anderson反向时间SDE (1982)**
> 
> 对于前向SDE： $d x = f \left(x , t\right) d t + g \left(t\right) d W_{t} , t \in \left[0 , T\right]$
> 
> 其对应的反向时间SDE（从时间 $T$ 到 $0$ ）为： $d x_{t} = \left[\right. f \left(x_{t} , t\right) - g \left(t \left.\right)^{2} \nabla_{x_{t}} log p_{t} \left(x_{t}\right)\right] d t + g \left(t\right) d \bar{W}_{t}$
> 
> 其中：
> 
〔对应教材见条末〕
> - $\nabla_{x_{t}} log p_{t} \left(x_{t}\right)$ 是时刻 $t$ 的分数函数
〔对应教材见条末〕

进行拆解：
反向漂移项= 原始漂移-分数修正项
如果只有第一项，时间反演仍会同一方向
第二项是真正反向的关键，分数函数指向概率密度增加最快的方向，系数确保修正强度和噪声强度匹配
直观：从顶滚回原处，要知道坡在哪里

该定理的本质：扩散模型其实是学习分数函数
统一了前面说的两种方法：

$$
s_{\theta} \left(x_{t} , t\right) = - \frac{\epsilon_{\theta} \left(x_{t} , t\right)}{\sqrt{1 - \bar{\alpha}_{t}}}
$$
推导这个关键关系

〔对应教材见条末〕

$$
p \left(x_{t} \left|\right. x_{0}\right) = \mathcal{N} \left(x_{t} ; \sqrt{\bar{\alpha}_{t}} x_{0} , \left(1 - \bar{\alpha}_{t}\right) I\right)
$$
 其对数和分数为： 
$$
log p \left(x_{t} \left|\right. x_{0}\right) = - \frac{\left|\left|\right. x_{t} - \sqrt{\bar{\alpha}_{t}} x_{0} \left|\right.\right|^{2}}{2 \left(1 - \bar{\alpha}_{t}\right)} + \text{const}
$$
 
$$
\nabla_{x_{t}} log p \left(x_{t} \left|\right. x_{0}\right) = - \frac{x_{t} - \sqrt{\bar{\alpha}_{t}} x_{0}}{1 - \bar{\alpha}_{t}} = - \frac{\epsilon}{\sqrt{1 - \bar{\alpha}_{t}}}
$$
〔对应教材见条末〕
$$
\nabla_{x_{t}} log p \left(x_{t}\right) = \nabla_{x_{t}} log \int p \left(x_{t} \left|\right. x_{0}\right) p \left(x_{0}\right) d x_{0}
$$
〔对应教材见条末〕
$$
\nabla_{x_{t}} log p \left(x_{t}\right) = \mathbb{E}_{x_{0} \sim p \left(x_{0} \left|\right. x_{t}\right)} \left[\nabla_{x_{t}} log p \left(x_{t} \left|\right. x_{0}\right)\right]
$$
〔对应教材见条末〕

分数函数的性质与挑战
理论性质：
1.Stein恒等式：上章推导，未知P（x）怎么求解
2.添加噪声防止分数无限大（分母为0）
3.时间步调整的多尺度噪声

实现调整
1.分数函数参数化--直接输出分数很困难，可以预测噪声然后转化，更稳定
2.时间编码：正弦、可学习嵌入、FiLM层
3.数值稳定性，开始和结束时需要合适的归一化和数值技巧

拓展：反向SDE的推导

本条对应的教材段落：[L273–275](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L273-L275)、[L305–308](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L305-L308)、[L315–316](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L315-L316)、[L319](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L319)、[L322](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L322)、[L330](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L330)。

<a id="ann-7397a4001f0e6666"></a>

### 阅读记录 30

[当时圈出的原文（第 446 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L446)

〔对应教材见条末〕

抽象：在河流中的叶子，怎么动--轨迹随机，但流动模式是确定的，ODE就是捕捉这种“平均流动”
定义：
对于SDE： $d x_{t} = f \left(x_{t} , t\right) d t + g \left(t\right) d W_{t}$
> 
〔对应教材见条末〕
> 
注意：没有随机项，漂移项=原始漂移-1/2*扩散强度*分数
怎么理解--两个视角
粒子视角（SDE）：跟踪单个粒子的随机轨迹
流体视角（ODE）：跟踪概率密度的演化--找规律

数学上，两种视角通过Fokker-Planck方程联系。
（用来描述统计/粒子群/概率密度在受到确定性力量和随机性碰撞双重作用下，随时间演化的微分方程）
推导直觉：
ODE中的修正项-1/2*扩散强度*分数，怎么来的

前向SDE对应的Fokker-Planck方程
\frac{\partial p_{t}}{\partial t} = - \nabla \cdot \left(f p_{t}\right) + \frac{1}{2} g \left(\right. t \left.\right)^{2} \Delta p_{t}
第一项描述确定速度场的引导，第二项（二阶导）在物理上代表“曲率”或不均匀度，代表“削峰平谷”

接下来对ODE$d x_{t} = v \left(x_{t} , t\right) d t$，满足同样方程
$$
\frac{\partial p_{t}}{\partial t} + \nabla \cdot \left(v p_{t}\right) = 0
$$
通过恒等式$\Delta p_{t} = \nabla \cdot \left(\nabla p_{t}\right) = \nabla \cdot \left(p_{t} \nabla log p_{t}\right)$ ，得到： 
$$
v p_{t} = f p_{t} - \frac{1}{2} g \left(\right. t \left.\right)^{2} p_{t} \nabla log p_{t}
$$
 因此： 
$$
v \left(x_{t} , t\right) = f \left(x_{t} , t\right) - \frac{1}{2} g \left(\right. t \left.\right)^{2} \nabla log p_{t} \left(x_{t}\right)
$$
即ODE的速度场

物理角度：扩散引起的漂移
SDE中，随机项引起两种效应
1.扩散：使分布变宽 2.漂移：扩散不均匀产生净流动
例如：一维高斯分布
分数函数= - x/ 方差
当x>0，x越靠近0，分数越大，即密度更高
扩散使粒子向两边随机移动，但由于左边密度更高，造成粒子向右的净流动--就是-1/2*扩散强度*分数

深层含义：随机性可以被确定性的向量场捕捉
不仅包括原始漂移，还包括随机扩散导致的净漂移

计算视角：提供了一种确定性的采样方法
1.可复现 2.速度更快（各类现成的高阶求解器）
3.精确的似然计算

和神经ODE的联系
概率流可以看作一种特殊的神经ODE
速度场由神经网络参数化，通过预测分数隐式定义速度场

本条对应的教材段落：[L448](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L448)、[L458](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L458)。

<a id="ann-ef39b7a817b503f8"></a>

### 阅读记录 31

[当时圈出的原文（第 617 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L617)

定义：粒子在流体中运动，怎么随时间演化定义：Fokker-Planck方程** 对于一个SDE $d x = f \left(x , t\right) d t + g \left(t\right) d W_{t}$ ，其概率密度 $p_{t} \left(x\right)$ 的演化遵循Fokker-Planck方程： 
> $$
> \frac{\partial p_{t} \left(x\right)}{\partial t} = - \nabla \cdot \left(f \left(x , t\right) p_{t} \left(x\right)\right) + \frac{1}{2} g \left(\right. t \left.\right)^{2} \Delta p_{t} \left(x\right)
> $$
〔对应教材见条末〕

第一项：漂移输运
描述由确定性漂移引起的概率流动
散度算子：净流出量，负号代表密度减少
例如：河流中的染料，染料浓度变化取决于出入净值

第二项：扩散平滑
拉普拉斯算子：衡量密度的“曲率”
效果：密度被磨平，密度峰值处，算子小于0，密度减少，反之
例如：墨水在静水扩散，从高浓度到低浓度，最终趋于平均

方程推导：粒子守恒
具体看原文

特殊情况与解析解
1.纯扩散
带入方程
得到前向过程
2.稳态分布
方程为0，得出
$$
\nabla \cdot \left(f p_{\infty}\right) = \frac{1}{2} g^{2} \Delta p_{\infty}
$$
 对于VP-SDE，稳态分布是标准正态分布 $p_{\infty} \left(x\right) = \mathcal{N} \left(0 , I\right)$ 。

PDE视角的深刻洞察：
方程揭示了扩散模型几个深刻性质
〔对应教材见条末〕
2.可逆性：知道分数函数后，可以时间反演
〔对应教材见条末〕

本条对应的教材段落：[L628](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L628)、[L710](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L710)、[L714](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter5.md#L714)。

<a id="chapter-6"></a>

## 第6章：流匹配 (Flow Matching)

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md) · 6 条阅读记录

<a id="ann-777c1a803b9bd65e"></a>

### 阅读记录 32

[当时圈出的原文（第 3 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L3)

〔对应教材见条末〕

本条对应的教材段落：[L5](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L5)。

<a id="ann-dd8ed0f0f6354b3c"></a>

### 阅读记录 33

[当时圈出的原文（第 34 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L34)

连续正则化流-continuous Normalizing Flows，CNF
〔对应教材见条末〕
例如：数据点像河流中的叶子，随时间推移被向量场推动
与之相对--离散正则化流，多层变换

具体定义：常微分方程


$$
\frac{d \mathbf{x}_{t}}{d t} = v_{t} \left(\mathbf{x}_{t}\right) , t \in \left[0 , 1\right]
$$

〔对应教材见条末〕

物理学中，向量场描述空间中每一点的某种矢量量
在这里，对应的就是概率质量的“流速”，我们能够得知概率分布在每个位置、每个时刻怎么流动
因此，给定初始分布，求解方程，我们能够得到任意时刻的分布，且双向可逆

数学严谨性：ODE的存在唯一性定理--只要向量场满足适当光滑性条件，解就是唯一的

关键优势--理论的优雅。变换的雅可比行列式


$$
log p_{1} \left(\mathbf{x}_{1}\right) = log p_{0} \left(\mathbf{x}_{0}\right) - \int_{0}^{1} \nabla \cdot v_{t} \left(\mathbf{x}_{t}\right) d t
$$

这里 $\nabla \cdot v_{t}$ 是向量场的散度
直观理解：如果向量场在某个区域发散（散度为正），那该区域概率密度会降低；反之
例如：二维情况，向量场在某个圆形区域向外发散，区域外则向内收敛，随着时间推移：
圆内概率质量下降，圆外概率上升。过程由散度衡量

本质上，是流体力学连续性方程的一个特例；在概率论中，描述了概率守恒
这种连续性有很大优势：灵活性、表达能力、数值稳定、内存效率
也可以和其他数学概念进行联系

但传统CNF计算挑战严峻
训练目标--最大化观测数据的对数似然

$$
\mathcal{L} \left(\theta\right) = \mathbb{E}_{\mathbf{x}_{1} \sim p_{d a t a}} \left[log p_{\theta} \left(\mathbf{x}_{1}\right)\right]
$$

其中 $p_{\theta}$ 是由参数化向量场 $v_{\theta}$ 定义的模型分布。
看似简单，但计算会异常复杂：
1.似然计算：
反向求解ODE时，需要按照时间步顺序依次计算
同时也要计算散度，而散度与ODE求解相关，因此是一个耦合的计算过程。
2.训练不稳定性
每一步的数值误差会随轨迹累积
反向传播梯度爆炸
步长选择权衡
3.散度计算的复杂度
精确计算的成本很高
迹估计计算成本下降，但会引入方差

怎么解决——流匹配--flow matching
与其通过似然优化间接学习向量场，不如直接学习向量场本身
方法：直接监督向量场的预测
例如：教机器人从a到b，CNF：尝试各种路径，根据到达b的概率来调整
流匹配：告诉每个位置往哪里走，走多快。在走的过程中就能评估
〔对应教材见条末〕

$$
\underset{\theta}{min} \mathbb{E}_{t \sim \mathcal{U} \left[0 , 1\right] , \mathbf{x}_{t} \sim p_{t}} \left|\right. v_{\theta} \left(t , \mathbf{x}_{t}\right) - u_{t} \left(\mathbf{x}_{t}\right) \left|\right.^{2}
$$

理论基础：如果我们能够准确学习向量场，通过ODE求解，得到的分布将近似于目标分布

优势：计算效率高（只需一次向前传播）、训练稳定、实现简单
关键挑战：怎么获得训练样本--鸡生蛋
因为不知道中间分布，怎么知道中间的概率，不知道真实向量场，如何获得监督信号

具体的：
1.中间分布未知：起点到终点有无数路径，怎么选
2.向量场隐式定义：即便选定一种路径，向量场也没有解析形式
3.采样困难：即便知道向量场，采样中间分布也要从起点的ODE出发

怎么解决--条件流匹配——CFM
将复杂全局问题分解成局部问题
三个步骤
1.定义条件路径
直接为每一对点构造简单点条件路径，通常是线性插值：
$$
\mathbf{x}_{t} = \left(1 - t\right) \mathbf{x}_{0} + t \mathbf{x}_{1}
$$
2.条件向量场
对于线性路径，向量场非常简单。粒子从x0到x1，速度恒定
$$
u_{t} \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0} , \mathbf{x}_{1}\right) = \frac{d \mathbf{x}_{t}}{d t} = \mathbf{x}_{1} - \mathbf{x}_{0}
$$
注意：向量场不依赖于时间t
3.边缘化魔法
〔对应教材见条末〕
即，虽然单独路径只连接一对点，但当考虑所有可能路径时，集体效应创造了一个变换分布的向量场

训练采样十分简单
注意：虽然简单，但可能不是最优的

本条对应的教材段落：[L38](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L38)、[L46](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L46)、[L201](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L201)、[L281](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L281)。

<a id="ann-1a742cfd62be0718"></a>

### 阅读记录 34

[当时圈出的原文（第 299 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L299)

最优传输视角看流匹配
怎么以最低成本完成分配任务--货物是“概率质量”，“运输”是分布的变换
〔对应教材见条末〕

1. **质量守恒** ：如果 $\mathbf{x}_{0} \sim p_{0}$ ，则 $T \left(\mathbf{x}_{0}\right) \sim p_{1}$ 。〔对应教材见条末〕
2. **成本最小** ：总的"运输成本"最小化：

$$
\underset{T}{inf} \int_{\mathbb{R}^{d}} c \left(\mathbf{x}_{0} , T \left(\mathbf{x}_{0}\right)\right) p_{0} \left(\mathbf{x}_{0}\right) d \mathbf{x}_{0}
$$

〔对应教材见条末〕

成本函数选择：欧式距离平方、欧式距离
然而，Monge问题有一个根本限制：要求每个源点必须整体映射到一个目标点，在某些情况无解，例如点和均匀分布
**Kantorovich的松弛** 解决了这个问题。〔对应教材见条末〕

$$
\underset{\pi}{inf} \int_{\mathbb{R}^{d} \times \mathbb{R}^{d}} c \left(\mathbf{x} , \mathbf{y}\right) d \pi \left(\mathbf{x} , \mathbf{y}\right)
$$

其中 $\pi$ 的边缘分布必须分别是 $p_{0}$ 和 $p_{1}$ 。
〔对应教材见条末〕

- $W_{p} \left(p_{0} , p_{1}\right) = \left(\underset{\pi}{inf} \int \left|\right. \mathbf{x} - \mathbf{y} \left|\right.^{p} d \pi \left(\mathbf{x} , \mathbf{y}\right)\right)^{1 / p}$

〔对应教材见条末〕

上述描述的是静态的最优配对方案，但没有告诉中间是怎么完成的——研究动力学
动态最优传输与Benamou-Brenier公式
在每个时刻 $t \in \left[0 , 1\right]$ ，我们有一个概率分布 $p_{t}$ ，它从 $p_{0}$ 开始，最终到达 $p_{1}$ 。〔对应教材见条末〕

$$
\frac{\partial p_{t}}{\partial t} + \nabla \cdot \left(p_{t} v_{t}\right) = 0
$$
〔对应教材见条末〕

$$
W_{2}^{2} \left(p_{0} , p_{1}\right) = \underset{p_{t} , v_{t}}{inf} \int_{0}^{1} \int_{\mathbb{R}^{d}} \left|\right. v_{t} \left(\mathbf{x}\right) \left|\right.^{2} p_{t} \left(\mathbf{x}\right) d \mathbf{x} d t
$$

物理直觉：被积函数可以理解为动能密度，整个积分是路径的总“动能”，最优的路径就代表总动能最小
洞察：
1.最短路径：最优传输路径是两个分布的“测地线”
〔对应教材见条末〕
3.速度场特性：最优传输的速度场是某个势函数的梯度

总之，最优传输的流动是“无旋”的

怎么和流匹配联系？
流匹配可以用于近似求解最优传输问题
理论联系：
流匹配的目标函数——最小化向量场之间的L2距离——与双B模型联系密切
1.如果条件流匹配中使用的概率路径恰好是最优的，那么向量场就是最优的
〔对应教材见条末〕

改进和实践意义看原文

本条对应的教材段落：[L307–308](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L307-L308)、[L313](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L313)、[L322](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L322)、[L328](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L328)、[L331](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L331)、[L337](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L337)、[L344–346](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L344-L346)、[L359](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L359)、[L381](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L381)。

<a id="ann-28dc86c966954c61"></a>

### 阅读记录 35

[当时圈出的原文（第 418 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L418)

之前提到，流匹配的有效性依赖于：
直接匹配条件向量场可以正确学习到边缘向量场
1.联合分布：定义一个源分布p0和目标分布p1的联合分布 q（x0，x1），最简单是独立耦合
2.条件概率路径：
给定一对样本 $\left(\mathbf{x}_{0} , \mathbf{x}_{1}\right) \sim q$ ，我们定义一个条件概率路径 $p_{t} \left(\mathbf{x} \left|\right. \mathbf{x}_{0} , \mathbf{x}_{1}\right)$ 。〔对应教材见条末〕
3.边缘概率路径：
通过对联合分布进行积分，可以得到边缘概率路径
 $p_{t} \left(\mathbf{x}\right) = \int p_{t} \left(\mathbf{x} \left|\right. \mathbf{x}_{0} , \mathbf{x}_{1}\right) q \left(\mathbf{x}_{0} , \mathbf{x}_{1}\right) d \mathbf{x}_{0} d \mathbf{x}_{1}$ 这个边缘路径 $p_{t}$ 描述了从 $p_{0}$ 到 $p_{1}$ 的连续变换。

向量场推导：
对应的，我们也可以有条件向量场和边缘向量场，边缘向量场就是条件向量场在后验分布下的期望

流匹配目标函数：
直接优化原始的目标函数比较困难（两个向量场的L2距离）--因为难以进行采样
通过数学变换，可以证明损失函数可等价于一个更易处理的条件流匹配损失：
$L_{C F M} \left(\theta\right) = \int_{0}^{1} \mathbb{E}_{q \left(\mathbf{x}_{0} , \mathbf{x}_{1}\right)} \mathbb{E}_{p_{t} \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0} , \mathbf{x}_{1}\right)} \left[\left|\right. v_{\theta} \left(t , \mathbf{x}_{t}\right) - u_{t} \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0} , \mathbf{x}_{1}\right) \left|\right.^{2}\right] d t$

此时，能够通过简单方式获得训练样本

本条对应的教材段落：[L426](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L426)。

<a id="ann-25a0a53b910db94b"></a>

### 阅读记录 36

[当时圈出的原文（第 455 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L455)

概率流ODE的统一视角
〔对应教材见条末〕
扩散模型通过学习分数函数简介定义这个向量场
流匹配则直接学习这个向量场

从分数匹配到流匹配
〔对应教材见条末〕

计算效率：流匹配更优
模拟免费：
路径灵活：扩散模型借助SDE，流匹配则更随意
一步到位：如分数函数对比DDPM一样，更加直接

本条对应的教材段落：[L463](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L463)、[L474](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L474)。

<a id="ann-4408d475ee10d3a7"></a>

### 阅读记录 37

[当时圈出的原文（第 483 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter6.md#L483)

路径选择：线性插值vs最优传输
线性：简单高效
最优传输：可提高生成质量
也可以尝试扩散路径

采样算法与ODE求解器选择
各类求解器

条件生成与引导技术
在流匹配里实现条件生成非常自然，将其错位额外输入提供给神经网络即可——训练目标变为条件期望
可用于文本-图像、类别生成等任务

<a id="chapter-7"></a>

## 第7章：扩散Transformer (DiT)

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md) · 5 条阅读记录

<a id="ann-c0dd03aa5a054bf3"></a>

### 阅读记录 38

[当时圈出的原文（第 34 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L34)

DiT：将vision transformer的经验迁移到扩散模型中
ViT基本原理：把图像分割成固定大小patches，投影成token，经过transformer处理

DiT继承这一思想，解决了以下挑战：
1.噪声级别条件化：需要知道时间步
2.类别条件：支持条件生成（特定类别图像）
3.保持空间结构：虽然使用序列模型，但要保留图像空间信息

核心组件：
1.Patchify层
将输入图像分割成patches
线性投影使用nn.Conv2d
研究线索：自适应patch大小

2.位置编码
2D网络使用正弦位置编码

3.时间和类别条件机制
几种方案，最有效：AdaLN-zero
将时间步和类别标签编码为向量
通过MLP预测每个DiT block的缩放和便偏移参数
初始化为零，确保训练初期行为稳定

DiT Block的设计
内部包含
1.多头自注意力
2.逐点前馈网络——GELU
3.AdaLN调制-每个子层前应用，残差连接前应用额外的缩放

各种变体与设计
DiT有多种模型规模，例如深度、注意力头数等

训练与推理优化
高效注意力计算
混合精度计算：对DiT尤其重要
1.前向传播使用FP16
2.损失保持FP32
3.梯度缩放防止下溢
4.主权重保持FP32

推理加速技巧：
最直接-更少去躁步骤，蒸馏与剪枝、KV-CACHE作用有限

<a id="ann-34cbb578347a3e64"></a>

### 阅读记录 39

[当时圈出的原文（第 166 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L166)

架构哲学根本差异
U-net：层次化的局部处理——天然归纳偏置
DiT：全局交互的并行处理——最小的归纳偏置

归纳偏置影响
卷积：
1.局部性
2.平移等变性
3.参数恭喜
小数据集是优势

transformer
任意空间关系，捕捉全局结构
大数据优势

计算复杂度
U：多分辨率处理降低总体计算量
T：计算在高维空间进行

特征表示的差异：
U：多尺度
高、中、低分辨率
T：更抽象的特征表示
隐藏式的多尺度关系

条件机制实现差异：
U：FiLM或交叉注意力
在多个分辨率注入条件信息
精细
T：AdaLN全局调制
所有layers接收相同的条件信号
简洁

训练动态差异：
U：收敛较快，学习率不太敏感，梯度更稳定
T：训练时间更长，学习率、初始化较重要

<a id="ann-b7d5824ae84c46ac"></a>

### 阅读记录 40

[当时圈出的原文（第 285 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L285)

缩放定律
〔对应教材见条末〕
在参数、数据、计算上，大小反倍，大约能将损失降低5.7%

模型规模和生成质量
FID分数随模型规模呈幂率下降
生成多样性和质量同步提升
〔对应教材见条末〕

启示：计算预算分配，20%增大模型，80%增加训练数据和步数

为什么transformer缩放更好
1.表达能力强
2.优化景观的优势
3.涌现能力

训练效率提升策略
1.渐进式训练
从低分辨率逐步提高，每阶段继承前一阶段参数
2.高效注意力实现
稀疏、flash等
3.模型并行

缩放的实际限制
1.内存墙
2.数据需求
3.模型增大，训练不稳定

未来
1.注意力架构创新
2.训练范式
3.硬件协同

本条对应的教材段落：[L289](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L289)、[L321](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L321)。

<a id="ann-3783bfd0593175c7"></a>

### 阅读记录 41

[当时圈出的原文（第 445 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L445)

AdaLN：自适应层归一化
〔对应教材见条末〕
将原来的$\gamma$ 和 $\beta$ 成为条件信息的函数： 
$$
\gamma , \beta = \text{MLP} \left(\text{condition}\right)
$$
细节：使用正弦位置编码来编码时间步

交叉注意力vs AdaLN-zero
不同条件注入方法
交叉：
〔对应教材见条末〕

缺点：参数变大，计算开销大，过度依赖条件信息

AdaLN-zero：引入零初始化
训练稳定、渐进式学习，避免早期过拟合

研究：混合？

多模态条件的统一处理：
可以在位置编码模块实现统一的多模态处理
dropout也可随时实现无条件生成
——为calssifier-free 奠定基础

条件机制的表达能力分析：
AdaLN的函数空间
通过归一化保证特征的相对关系、允许全局缩放和偏移

条件嵌入的学习动态
1.早期：主要学习时间步
2.中期：特异性增强，不同类别的嵌入开始分离
3.晚期：精确条件控制能力
避免过拟合，还可以增加轻微的L2正则化

高级条件技术：
1.多尺度条件注入
2.条件的层次分解：全局属性、对象属性、细节属性
3.自适应条件强度
根据去躁进程调整条件强度

本条对应的教材段落：[L451](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L451)、[L488](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L488)、[L492](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L492)。

<a id="ann-d2a6391bbbcddf7f"></a>

### 阅读记录 42

[当时圈出的原文（第 665 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter7.md#L665)

训练策略与超参数
1.学习率：warmup、余弦退火，关键参数参考
更大模型往往需要更小的学习率

批量大小的扩展策略
EMA

混合精度训练与分布式训练

推理优化技术
量化策略——特别友好
缓存优化
模型蒸馏

创新方向
1.高效注意力机制
2.多模态架构融合

后续可看原文

<a id="chapter-8"></a>

## 第8章：采样算法与加速技术

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md) · 5 条阅读记录

<a id="ann-aa9ac27171129b63"></a>

### 阅读记录 43

[当时圈出的原文（第 39 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L39)

改进DDPM的采样速度，并且还带来了新能力

DDPM局限性：
本质：去躁是高斯分布，均值由神经网络预测，每一步都要添加随机噪声
问题：采样随机性、步数依赖——要求足够多的步数、不可逆性——给定图像，无法重构初始噪声

这是由于前向过程的必然结果

核心创新：DDPM的马尔可夫性质并不是扩散模型的必要条件
从山顶到山谷，并不只有一条路
即：存在一族马尔可夫前向过程，具有相同的边缘分布，但对应的反向过程可以是确定的——
1.边缘分布相同：所有t时刻，数据污染程度都是一样
2.非马尔科夫性：新前向过程同时还依赖于初始数据
3.可控随机性：通过参数，可以在DDPM和完全确定性之间自由调节

$$
q_{\sigma} \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t} , \mathbf{x}_{0}\right) = \mathcal{N} \left(\mathbf{x}_{t - 1} ; \overset{\sim}{\mathbf{\mathit{\mu}}}_{t} \left(\mathbf{x}_{t} , \mathbf{x}_{0}\right) , \sigma_{t}^{2} \mathbf{I}\right)
$$
〔对应教材见条末〕均值的具体形式为： 

$$
\overset{\sim}{\mathbf{\mathit{\mu}}}_{t} \left(\mathbf{x}_{t} , \mathbf{x}_{0}\right) = \sqrt{\bar{\alpha}_{t - 1}} \mathbf{x}_{0} + \sqrt{1 - \bar{\alpha}_{t - 1} - \sigma_{t}^{2}} \cdot \frac{\mathbf{x}_{t} - \sqrt{\bar{\alpha}_{t}} \mathbf{x}_{0}}{\sqrt{1 - \bar{\alpha}_{t}}}
$$
第一项是x0的贡献，第二项是当前状态xt指向x0
的“方向”的贡献
当参数为0，过程完全变成确定性

采样算法

$$
\mathbf{x}_{t - 1} = \sqrt{\bar{\alpha}_{t - 1}} \underset{预测的\text{ } \mathbf{x}_{0}}{\underbrace{\left(\frac{\mathbf{x}_{t} - \sqrt{1 - \bar{\alpha}_{t}} \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right)}{\sqrt{\bar{\alpha}_{t}}}\right)}} + \underset{方向指向\text{ } \mathbf{x}_{t}}{\underbrace{\sqrt{1 - \bar{\alpha}_{t - 1} - \sigma_{t}^{2}} \cdot \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right)}} + \underset{随机噪声}{\underbrace{\sigma_{t} \mathbf{\mathit{\epsilon}}}}
$$
1.预测的x0:用当前图像和预测的噪声估计原始图像
〔对应教材见条末〕
3.随机噪声项：控制采样过程的随机性
〔对应教材见条末〕

带来的特性：加速能力，大胆跳过中间步骤
〔对应教材见条末〕

时间步选择策略：
1.均匀：时间轴均匀采样
2.非均匀：早期阶段大步长
3.自适应：根据去躁的“困难程度”动态调整
可实现20倍的加速，同时生成质量的下降也可控

数学视角解释
1.变分推断视角：
〔对应教材见条末〕
在分布里加入一个自由参数
——不强制反向过程精确匹配，而只要求在边缘分布上匹配

2.数值ODE求解器视角：
当参数为0时，DDIM可看作概率流ODE
本质上是ODE的一阶Euler离散化，启发了后续的开发

3.最优传输视角：
找到最短路径——流匹配

更多研究方向

本条对应的教材段落：[L77](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L77)、[L101](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L101)、[L105](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L105)、[L113](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L113)、[L160](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L160)。

<a id="ann-baef3c80c4d17831"></a>

### 阅读记录 44

[当时圈出的原文（第 204 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L204)

DDIM的成功代表离散的扩散可以看作连续过程的离散化，催生了SDE的统一框架

从离散到连续：扩散SDE
$$
d \mathbf{x} = - \frac{1}{2} \beta \left(t\right) \mathbf{x} d t + \sqrt{\beta \left(t\right)} d \mathbf{w}
$$
 这个方程揭示了DDPM的本质：

- 漂移项 $- \frac{1}{2} \beta \left(t\right) \mathbf{x}$ 将数据向原点拉拽，逐渐"褪色"
- 扩散项 $\sqrt{\beta \left(t\right)} d \mathbf{w}$ 添加噪声，使图像变得模糊
〔对应教材见条末〕

反向时间SDE
〔对应教材见条末〕
$$
d \mathbf{x} = \left[\right. \mathbf{f} \left(\mathbf{x} , t\right) - g \left(t \left.\right)^{2} \nabla_{\mathbf{x}} log p_{t} \left(\mathbf{x}\right)\right] d t + g \left(t\right) d \bar{\mathbf{w}}
$$
1.原始漂移项：前向过程的记忆
2.分数校正项：低概率到高概率
3.反向布朗运动：随机性

训练神经网络近似分数函数即可

概率流ODE：将上述随机过程的随机性去除
它与原始SDE具有相同的边缘分布： 
$$
\frac{d \mathbf{x}}{d t} = \mathbf{f} \left(\mathbf{x} , t\right) - \frac{1}{2} g \left(\right. t \left.\right)^{2} \nabla_{\mathbf{x}} log p_{t} \left(\mathbf{x}\right)
$$
〔对应教材见条末〕

1. 移除了随机项 $g \left(t\right) d \bar{\mathbf{w}}$
2. 分数项的系数从 $g \left(\right. t \left.\right)^{2}$ 变为 $\frac{1}{2} g \left(\right. t \left.\right)^{2}$

性质：
1.可逆性 2.确定性 3.保持分布
更重要，DDIM可以看作这个框架的一种形式——解释DDIM为什么可以确定性采样

数值求解器选择
1.Euler：一阶方法
使用当前点导数估计下一个点
DDIM
2.Heun：改进Euler
预测-校正策略提高精度
3.高阶-4阶
4.线性多部

预测-校正框架：提升采样质量
先用快速方法进行预测，然后用另一个方法进行校正
**预测-校正采样的工作流程：**

〔对应教材见条末〕
	$$
	\mathbf{x}_{t - \Delta t}^{p r e d} = \text{ODESolver} \left(\mathbf{x}_{t} , t , t - \Delta t\right)
	$$
〔对应教材见条末〕
	$$
	\mathbf{x}_{t - \Delta t}^{c o r r} = \mathbf{x}_{t - \Delta t}^{p r e d} + \epsilon \nabla_{\mathbf{x}} log p_{t - \Delta t} \left(\mathbf{x}_{t - \Delta t}^{p r e d}\right) + \sqrt{2 \epsilon} \mathbf{z}
	$$
校正步数：0步就是DDIM，一步通常效果已经不错，多步则可以进行质量提升

本条对应的教材段落：[L231](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L231)、[L247](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L247)、[L271](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L271)、[L389](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L389)、[L392](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L392)。

<a id="ann-33b1ffb896d4e175"></a>

### 阅读记录 45

[当时圈出的原文（第 409 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L409)

动机：扩散ODE的半线性结构
即线性部分有解析解

〔对应教材见条末〕
但怎么得到呢？

泰勒展开近似噪声预测
 
$$
\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{\tau} , \tau\right) = \sum_{n = 0}^{k - 1} \frac{\left(\right. \tau - t \left.\right)^{n}}{n !} \frac{d^{n} \mathbf{\mathit{\epsilon}}_{\theta}}{d \tau^{n}} \left|\right._{\tau = t} + O \left(\right. \left(\tau - t \left.\right)^{k}\right)
$$
不同阶数代表不同近似

DPM-Solver++的改进：
1.数据预测参数化：预测x0，而不是噪声
2.threholding：动态裁剪防止数值不稳定

实现步骤
1.初始化：储存历史预测值的缓冲区
2.迭代去躁过程：
每个时间步，执行以下操作
a 噪声预测
b 数据预测：反推原始数据
c 数据稳定性处理
d 高阶更新

3.自适应改进
4.多尺度处理（可选）

在保证计算效率的同时显著提升生成质量
固定步长可能不是最优的。〔对应教材见条末〕
$$
h_{n e w} = h_{o l d} \cdot \left(\frac{\text{tolerance}}{\text{error}}\right)^{1 / \left(p + 1\right)}
$$
 其中 $p$ 是求解器阶数。

本条对应的教材段落：[L421](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L421)、[L500](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L500)。

<a id="ann-094267e7b9f14ed8"></a>

### 阅读记录 46

[当时圈出的原文（第 531 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L531)

渐进式蒸馏
逐步减少采样步数
1.训练教室模型-N步
2.训练学生模型匹配教师输出-N/2步
3.重复直到达到目标步数

**损失函数** ： 
$$
\mathcal{L} = \mathbb{E}_{t , \mathbf{x}_{0} , \mathbf{\mathit{\epsilon}}} \left[\left|\right. f_{\theta} \left(\mathbf{x}_{t} , t\right) - \text{sg} \left[f_{\text{teacher}} \left(\mathbf{x}_{t} , t\right)\right] \left|\right.^{2}\right]
$$
 其中 `sg` 表示停止梯度。

一致性模型
学习映射函数，使统一轨迹的所有点映射到相同的起点
 
$$
f_{\theta} \left(\mathbf{x}_{t} , t\right) = f_{\theta} \left(\mathbf{x}_{s} , s\right) , \forall s , t \in \left[0 , T\right]
$$
 **自一致性损失** ： 
$$
\mathcal{L} = \mathbb{E} \left[\left|\right. f_{\theta} \left(\mathbf{x}_{t} , t\right) - f_{\theta^{-}} \left(\mathbf{x}_{s} , s\right) \left|\right.^{2}\right]
$$
 其中 $\theta^{-}$ 是EMA参数。

对抗蒸馏——GAN思路
使用判别器指导蒸馏
进一步提升采样质量

未来方向：是否存在理论最优的蒸馏策略——最优传输和信息论

<a id="ann-62c58f07fd57b81b"></a>

### 阅读记录 47

[当时圈出的原文（第 573 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter8.md#L573)

实践的到时候看原文即可

<a id="chapter-9"></a>

## 第9章：条件生成与引导技术

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md) · 5 条阅读记录

<a id="ann-55a3ddc4e493c4b7"></a>

### 阅读记录 48

[当时圈出的原文（第 39 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L39)

〔对应教材见条末〕

前向过程与条件无关，反向过程预测的噪声里包含条件c这一信息

条件信息注入方式
1.拼接
最直接，图像条件，在通道维度上拼接[xt,c_image].
向量条件，编码后变为嵌入向量，然后拓展到空间维度拼接

2.自适应归一化
条件信息调制归一化参数
核心思想是：

$$
\mathbf{h} = \gamma \left(\mathbf{c}\right) \bigodot \text{Normalize} \left(\mathbf{h}\right) + \beta \left(\mathbf{c}\right)
$$
〔对应教材见条末〕

3.交叉注意力
适合序列条件（文本）。查询Q来自图像特征，键和值来自文本编码

4.特征调制
〔对应教材见条末〕

$$
\mathbf{h}_{o u t} = \gamma \left(\mathbf{c}\right) \bigodot \mathbf{h}_{i n} + \beta \left(\mathbf{c}\right)
$$
〔对应教材见条末〕

架构设计原则
1.条件编码器设计
类别标签：嵌入层映射到高维，然后经过MLP进一步处理
文本：使用预训练语言模型提取语义特征
图像：预序列视觉模型（Resnet、ViT）或专门的卷积编码器
〔对应教材见条末〕

2.多尺度条件注入
〔对应教材见条末〕
每个上、下采样块都接受条件信息

3.时间-条件交互
时间步t和条件信息c交互建模，常见是联合编码——MLP
允许根据去躁阶段调整条件的影响方式

训练策略
1.条件dropout
〔对应教材见条末〕
是无分类器引导的基础

2.条件增强
对条件信息进行数据增强——提高泛化能力
〔对应教材见条末〕
图像条件：几何变换、颜色扰动、随机裁剪
类别条件：标签平滑、mixup

3.多任务学习
〔对应教材见条末〕

条件一致性的理论保证
**变分下界的条件版本** ： 
$$
log p_{\theta} \left(\mathbf{x}_{0} \left|\right. \mathbf{c}\right) \geq \mathbb{E}_{q} \left[log p_{\theta} \left(\mathbf{x}_{0} \left|\right. \mathbf{x}_{1} , \mathbf{c}\right) - \sum_{t = 2}^{T} D_{K L} \left(q \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t} , \mathbf{x}_{0}\right) \left|\right. p_{\theta} \left(\mathbf{x}_{t - 1} \left|\right. \mathbf{x}_{t} , \mathbf{c}\right)\right)\right]
$$
〔对应教材见条末〕

**条件独立性假设** ：

在许多实现中，我们假设： 
$$
q \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0} , \mathbf{c}\right) = q \left(\mathbf{x}_{t} \left|\right. \mathbf{x}_{0}\right)
$$
 即前向过程与条件无关。〔对应教材见条末〕

实现细节与优化
内存、计算、数值稳定

本条对应的教材段落：[L43](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L43)、[L63](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L63)、[L75](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L75)、[L79](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L79)、[L92](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L92)、[L96](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L96)、[L115](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L115)、[L135](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L135)、[L141](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L141)、[L185](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L185)、[L193](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L193)。

<a id="ann-a56b1c3d0e471969"></a>

### 阅读记录 49

[当时圈出的原文（第 215 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L215)

理论推导
〔对应教材见条末〕

$$
\nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t} \left|\right. \mathbf{c}\right) = \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t}\right) + \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)
$$
〔对应教材见条末〕这给出了条件采样的更新规则： 
$$
\overset{\sim}{\mathbf{\mathit{\epsilon}}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}\right) = \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right) - \sqrt{1 - \bar{\alpha}_{t}} \nabla_{\mathbf{x}_{t}} log p_{\phi} \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)
$$
 其中 $p_{\phi} \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)$ 是在噪声数据上训练的分类器。

噪声条件分类器
挑战：训练一个能够在所有噪声水平t上工作的分类器
训练目标** ： 
$$
\mathcal{L}_{c l a s s i f i e r} = \mathbb{E}_{t \sim \mathcal{U} \left[1 , T\right] , \mathbf{x}_{0} \sim p_{d a t a} , \mathbf{\mathit{\epsilon}} \sim \mathcal{N} \left(0 , \mathbf{I}\right)} \left[- log p_{\phi} \left(\mathbf{c} \left|\right. \mathbf{x}_{t} , t\right)\right]
$$
 其中 $\mathbf{x}_{t} = \sqrt{\bar{\alpha}_{t}} \mathbf{x}_{0} + \sqrt{1 - \bar{\alpha}_{t}} \mathbf{\mathit{\epsilon}}$ 是加噪后的样本。

分类器要求：
1.时间条件 2.鲁棒性 3.梯度质量
设计原则：
和扩散模型类似的骨干网络
多个尺度提取特征
〔对应教材见条末〕

引导强度和采样
可用引导强度s控制条件的影响程度
$$
\overset{\sim}{\mathbf{\mathit{\epsilon}}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}\right) = \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t\right) - s \sqrt{1 - \bar{\alpha}_{t}} \nabla_{\mathbf{x}_{t}} log p_{\phi} \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)
$$
s=0，无条件，s=1，标准条件，s>1,强化条件，可能降低多样性，s<0,负向引导，远离条件

采样流程：
1.从标准高斯分布采样初始噪声
2.每个时间步，扩散模型预测无条件噪声，计算分类器梯度，组合引导后的噪声预测，执行去躁步骤得到xt-1

梯度计算的时间考虑
1.梯度缩放：不同时间步梯度量级相差很大，需要根据噪声水平自适应缩放

2.梯度裁剪
〔对应教材见条末〕
$$
\nabla_{c l i p p e d} = \frac{\nabla}{max \left(1 , \left|\right. \nabla \left|\right._{2} / \lambda\right)}
$$
 其中 $\lambda$ 是梯度范数的阈值。

3.多步梯度累计
〔对应教材见条末〕

局限性分析：
1.额外分类器--训练成本
2.梯度质量--高噪声下梯度可能无意义
3.模式崩溃风险
4.计算开销

改进与变体
1.截断引导
只在特定时间内进行引导，避免噪声过大或过小时的不良影响
2.局部引导
运用空间掩码，只在特定区域应用引导
3.多分类器集成
组合多个分类器——加权相加

与其他方法联系：
1.GAN判别器类似--训练不稳定
2.能量模型
3.强化学习

本条对应的教材段落：[L219](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L219)、[L225](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L225)、[L249](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L249)、[L290](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L290)、[L298](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L298)。

<a id="ann-e2868af8322a212f"></a>

### 阅读记录 50

[当时圈出的原文（第 406 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L406)

CFG——不训练额外分类器
〔对应教材见条末〕
基本原理基于： 
$$
\nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t} \left|\right. \mathbf{c}\right) = \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t}\right) + \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)
$$
 CFG通过隐式估计 $\nabla_{\mathbf{x}_{t}} log p \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right)$ ： 
$$
\nabla_{\mathbf{x}_{t}} log p \left(\mathbf{c} \left|\right. \mathbf{x}_{t}\right) \approx \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t} \left|\right. \mathbf{c}\right) - \nabla_{\mathbf{x}_{t}} log p \left(\mathbf{x}_{t}\right)
$$
训练策略：条件dropout
训练时随机丢弃条件
1.每个训练样本，有概率p替换为空条件
2.训练标准扩散模型
3.损失函数不变
这样，模型能够学习条件分布和边缘分布

空条件表示：
文本：空字符串或特殊token，类别：无条件类别
图像：零张量的空嵌入

采样公式
$$
\overset{\sim}{\mathbf{\mathit{\epsilon}}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}\right) = \left(1 + w\right) \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}\right) - w \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \emptyset\right)
$$
 其中：

- $w$ ：引导权重（guidance weight）
- $\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}\right)$ ：条件预测
- $\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \emptyset\right)$ ：无条件预测

实现细节
高效采样策略：
批量处理条件和无条件预测--批量复制输入xt即可

内存优化：原文

引导权重选择
表格见原文
动态引导调度：
〔对应教材见条末〕
早期较强，后期减弱

理论分析：
1.为什么有效
隐式增强了条件的对数似然

2.变分推断
视作重要性加权

3.几何解释
噪声预测空间中，执行外推：
从无条件预测出发，沿着条件预测的方向移动

高级技巧
1.负向提示
避免特定内容的生成
$$
\overset{\sim}{\mathbf{\mathit{\epsilon}}} = \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \emptyset\right) + w_{p o s} \left[\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}_{p o s}\right) - \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \emptyset\right)\right] - w_{n e g} \left[\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \mathbf{c}_{n e g}\right) - \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{x}_{t} , t , \emptyset\right)\right]
$$
〔对应教材见条末〕

2.多尺度引导
〔对应教材见条末〕
3.自适应
根据预测的不确定性引导强度，预测差异较大，需较小引导权重

优势与局限
1.简洁、灵活、通用、效果好
2.计算开销（两次前向）、训练要求、可能分布偏移、模式丢失

对比来看，较好

本条对应的教材段落：[L410](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L410)、[L496](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L496)、[L563](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L563)、[L567](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L567)。

<a id="ann-e03996d510f7352a"></a>

### 阅读记录 51

[当时圈出的原文（第 610 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L610)

现实中，通常需要满足多个条件
1.线性组合
最简单--线性加权

2.层次化
分为全局条件和局部条件
早期应用全局，后期应用局部

3.条件图结构
定义条件之间的依赖关系，每个条件节点可以有父节点

负向提示技术
避免特定内容
1.基础
结合正向和负向条件

2.多负向条件
线性加权

3.自适应
〔对应教材见条末〕

动态引导强度
1.时间相关
余弦调度的引导权重
早后期较弱，中期较强
2.内容相关
〔对应教材见条末〕
3.不确定性相关的引导
不确定性高时减小引导，避免放大误差

controlNet与适配器
提供精确空间控制
1.基础架构
〔对应教材见条末〕
2.多控制组合
〔对应教材见条末〕
3.适配器方法
轻量级条件注入，使用下投影-激活-上投影结构
 
$$
\mathbf{h} = \mathbf{x} + \text{UP} \left(\text{GELU} \left(\text{DOWN} \left(\mathbf{c}\right)\right)\right)
$$
 其中：

- $\text{DOWN}$ ：降维投影， $\mathbb{R}^{d} \rightarrow \mathbb{R}^{d^{'}}$ ， $d^{'} < d$
- $\text{UP}$ ：升维投影， $\mathbb{R}^{d^{'}} \rightarrow \mathbb{R}^{d}$ ，零初始化
- $\text{GELU}$ ：非线性激活函数

〔对应教材见条末〕

引导技术的组合策略
1.级联引导
逐步应用不同条件。〔对应教材见条末〕
$$
\mathbf{x}^{\left(i + 1\right)} = \text{ApplyGuidance} \left(\mathbf{x}^{\left(i\right)} , t , \mathbf{c}_{i} , w_{i}\right)
$$
〔对应教材见条末〕
2.注意力引导的引导
使用模型的注意力图来调制引导强度
注意力集中的使用更强引导
步骤：
计算无条件噪声，提取注意力图，高注意力区域更高权重，条件和无条件加权组合

3.元引导
使用学习的模型预测最佳引导参数
引导预测器：神经网络--预测最佳引导参数
上下文意识：根据不同上下文，调整策略
动态适应
〔对应教材见条末〕

实际应用权衡：
质量vs多样性、计算成本、用户体验

本条对应的教材段落：[L660](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L660)、[L667](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L667)、[L685](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L685)、[L713](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L713)、[L720](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L720)、[L737](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L737)、[L770](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L770)、[L776](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L776)、[L798](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L798)。

<a id="ann-917e0213c035ad9a"></a>

### 阅读记录 52

[当时圈出的原文（第 828 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L828)

条件一致性度量
怎么评估生成内容和条件的匹配程度
1.分类准确率
使用预训练的分类器评估
2.CLIP Score
文本条件，计算对齐度
3.结构相似度
空间控制的，可以使用结构相似性指标或边缘检测
4.语义一致性
预训练模型评估语义对齐——特征

多样性与质量权衡
1.多样性度量
多种指标：
特征空间多样性：方差
成对距离：平均距离
覆盖度：对参考分布的覆盖程度
2.质量-多样性前沿
帕累托做图，找最佳点
3.自动权衡选择
〔对应教材见条末〕
$$
w^{*} = arg \underset{w}{min} \left|\right. Q \left(w\right) - Q_{t a r g e t} \left|\right. + \left|\right. D \left(w\right) - D_{t a r g e t} \left|\right.
$$

〔对应教材见条末〕

引导失效的诊断
1.常见失效模式
过度引导、引导不足、模式崩塌-结果趋同、语义偏移-偏离原始条件
可以设计诊断系统来自动检测
2.过度引导检测
指标：饱和度异常、多样性下降、细节丢失
3.语义漂移
轨迹分析：每个时间步提取语义特征并计算距离，看距离随时间是否会增加
一致性分数：
早期干预策略：检测到漂移，可以增强引导强度
或者退回之前状态、重新初始化

实际应用案例：
1.文本到图像生成，包含以下步骤
文本编码阶段：
预训练编码器转换文本为嵌入向量
长文本需要分词、截断或滑动窗口
〔对应教材见条末〕

条件注入策略：
〔对应教材见条末〕
时间嵌入和文本嵌入联合处理
使用层归一化和dropout防止过拟合

采样过程优化：
CFG权重默认值
可以动态调度，早期权重较高
DDIM采样器通常用于加速

质量增强技术：
负向提示--避免常见质量问题
多阶段生成
后处理步骤进一步提升质量

2.图像编辑
关键组件
控制信号提取、编辑指令编码、局部/全局编辑、条件生成

3.多模态生成
核心要素：
模态编码器、跨模态融合--统一表示、权重分配--不同模态影响权重、一致性保持--多模态不会冲突

优化策略总结

训练阶段优化：
1.合理条件dropout率-0.1
2.多任务学习平衡
3.数据增强策略
3.课程学习

推理阶段优化
1.引导权重自适应调整
2.提前停止策略
3.批处理优化
4.结果缓存

系统级优化

未来方向：
〔对应教材见条末〕
2.统一框架-多种引导方法统一理论-模块化-标准化评估体系
3.效率提升

本条对应的教材段落：[L884](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L884)、[L888](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L888)、[L941](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L941)、[L944](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L944)、[L1029–1030](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter9.md#L1029-L1030)。

<a id="chapter-10"></a>

## 第10章：潜在扩散模型 (LDM)

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md) · 6 条阅读记录

<a id="ann-6a30f29163a7143b"></a>

### 阅读记录 53

[当时圈出的原文（第 3 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L3)

LDM--革命性进展，在压缩性空间进行扩散，极大提高了计算效率

<a id="ann-e5cdc26d2f04c19e"></a>

### 阅读记录 54

[当时圈出的原文（第 39 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L39)

高分辨率图像的计算挑战：复杂度、维数太高
对内存要求太大

潜在空间的优势：
1.计算效率 2.语义压缩：更接近语义信息 3.更好的归纳偏置：自然图像的低维流形假设 4.模块化设计：分离压缩和生成任务

〔对应教材见条末〕

对这个流形有效学习，可以：
减少冗余、提高泛化、加速训练、改善条件控制

压缩率vs质量权衡：8倍下采样被广泛采用

感知压缩vs信息压缩：
LDM关键是区分两种压缩
信息压缩（传统）：要完美重建每个像素，熵编码或预测编码，保留了感知不重要的细节

感知压缩（LDM）：目标保留感知重要的特征，采用学习的编码器+感知损失，更高压缩率，更语义化的表示

〔对应教材见条末〕传统的技术追求信息论的最优——最少比特完美重建原始信号

因此，感知压缩实现了更高效的表示：结构、纹理（模式）、语义聚焦
关键：组合不同类型的损失函数
1.像素级损失：保证基本重建
2.感知损失：预训练网络的特征空间距离
3.损失权重：平衡上述两种质量

可理解为保留重要的空间结构、特征、模式（指纹）

整体架构：
1.自编码器--编码器：压缩图像，解码器：重建图像
2.扩散模型--在潜在空间操作-U-net或DiT
3.条件模型-处理文本、类别，通过交叉注意力注入

模块化设计的优势：
1.解耦训练--可以训练通用自编码器，再训练特定的扩散模型
2.组件复用--自编码器可以共享
3.渐进式改进：每个组件可以独立升级

两阶段训练策略--分离压缩和生成
1.训练自编码器：


- **编码-解码流程** ： $\mathbf{x} \rightarrow \mathbf{z} = \mathcal{E} \left(\mathbf{x}\right) \rightarrow \mathbf{x}_{r e c o n} = \mathcal{D} \left(\mathbf{z}\right)$
- **重建损失** ： $\mathcal{L}_{r e c o n} = \left|\right. \left|\right. \mathbf{x} - \mathbf{x}_{r e c o n} \left|\right. \left|\right._{1}$
- **感知损失** ： $\mathcal{L}_{p e r c e p} = \left|\right. \left|\right. \phi \left(\mathbf{x}\right) - \phi \left(\mathbf{x}_{r e c o n}\right) \left|\right. \left|\right._{2}$ ，其中 $\phi$ 是感知网络
- **KL正则化** （VAE情况）： $\mathcal{L}_{K L} = \text{KL} \left(q \left(\mathbf{z} \left|\right. \mathbf{x}\right) \left|\right. \left|\right. p \left(\mathbf{z}\right)\right)$
- **总损失** ： $\mathcal{L} = \mathcal{L}_{r e c o n} + \lambda_{1} \mathcal{L}_{p e r c e p} + \lambda_{2} \mathcal{L}_{K L}$
损失函数：第一项-确保基本保真度，第二项-维护视觉质量 第三项-约束潜在空间分布
权重非常重要，实践中KL权重较小

2.训练扩散模型
和之前学习的一样

策略：大规模数据训练通用编码器，特定领域微调

潜在空间特性：
理想下：
1.平滑性 2.语义性 3.紧凑性 4.正态性
〔对应教材见条末〕

平滑：确保潜在空间的连续性--使去躁过程连贯
语义：潜在表示具有可解释性
紧凑：每个维度都携带有用信息--适当正则化和架构设计
正态：扩散模型技术要求--适当编码器设计和正则化

怎么分析--原文

本条对应的教材段落：[L65](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L65)、[L97](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L97)、[L219](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L219)。

<a id="ann-8f1e9df6729ad1b6"></a>

### 阅读记录 55

[当时圈出的原文（第 443 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L443)

VQ-VAE vs KL-VAE
两种自编码器结构
1. Vector Quantized VAE
〔对应教材见条末〕

- **编码器输出** ：均值 $\mathbf{\mathit{\mu}}$ 和对数方差 $log \mathbf{\mathit{\sigma}}^{2}$
- **重参数化技巧** ： $\mathbf{z} = \mathbf{\mathit{\mu}} + \mathbf{\mathit{\sigma}} \bigodot \mathbf{\mathit{\epsilon}}$ ，其中 $\mathbf{\mathit{\epsilon}} \sim \mathcal{N} \left(0 , \mathbf{I}\right)$
- **KL损失** ： $\mathcal{L}_{K L} = \text{KL} \left(q \left(\mathbf{z} \left|\right. \mathbf{x}\right) \left|\right. \left|\right. p \left(\mathbf{z}\right)\right)$ ，促使潜在分布接近标准正态
〔对应教材见条末〕

技术挑战：码本崩塌--模型只使用码本中的少数向量，浪费了表示容量；同时，量化操作的不可微性需要特殊训练技巧-直通估计器

2.KL正则化的 VAE
保持了连续的潜在表示

- **编码器** ：将图像编码为连续特征 $\mathbf{z}_{e} = \text{Encoder} \left(\mathbf{x}\right)$
〔对应教材见条末〕
- **码本（Codebook）** ：包含 $K$ 个可学习的向量，通常 $K = 8192$
- **承诺损失** ： $\mathcal{L}_{c o m m i t} = \left|\right. \left|\right. \mathbf{z}_{e} - \text{sg} \left[\mathbf{z}_{q}\right] \left|\right. \left|\right.^{2}$ ，鼓励编码器输出接近码本
- **优点** ：离散表示、压缩率高
- **缺点** ：码本崩塌、重建质量受限

基于变分推断原理（变分下界）。编码器输出分布的参数，通过重参数化技巧，从分布中采样，KL散度作为正则化，鼓励后验分布接近先验（通常是标准正态）
实践中，KL权重设置的很小

〔对应教材见条末〕
而扩散模型，KL使其成为自然选择

感知损失与对抗训练
单纯的像素重建会损失质量--因此使用组合损失
why？L1或L2计算平均值，因此虽然像素平均了，但视觉看上去会非常模糊

总损失** ： $\mathcal{L}_{t o t a l} = \mathcal{L}_{r e c} + \lambda_{1} \mathcal{L}_{p e r c e p} + \lambda_{2} \mathcal{L}_{K L} + \lambda_{3} \mathcal{L}_{a d v}$
〔对应教材见条末〕

- 感知损失（ `p_loss` ）：乘以感知权重（ `perceptual_weight` ），通常为0.1-1.0
- KL损失（ `kl_loss` ）：乘以极小的KL权重（ `kl_weight` ），通常为1e-6
〔对应教材见条末〕

权重需要根据具体情况调整，好的起点是先只用感知和重建损失训练，再逐步加入其他损失

判别器设计：
〔对应教材见条末〕

感受野大小通常是70*70

潜在空间的归一化——确保空间适合扩散建模
平衡：足够的表示能力和空间良好的结构
1.KL正则化
防止空间探索，鼓励接近标准高斯分布
有闭式解
$$
\mathcal{L}_{K L} = - \frac{1}{2} \sum_{i = 1}^{d} \left(1 + log \sigma_{i}^{2} - \mu_{i}^{2} - \sigma_{i}^{2}\right)
$$
〔对应教材见条末〕但因为权重小，所以作用轻微

2.谱归一化
〔对应教材见条末〕
提高GAN的训练稳定，限制函数的Lipschitz常数

3.梯度惩罚
比谱归一化更灵活的稳定方式

编码器-解码器架构细节
编码器：
1.初始卷积：3*3卷积映射
2.下采样：多个分辨率级别、通道数逐级增加，每个级别包含多个ResNet块，级别之间使用2倍下采样
3.中间处理：ResN块+注意力+ResN块
4.输出层：GroupNorm+SiLU激活-输出2*Z_channel通道（均值和方差）

残差块可看原文

训练技巧与稳定性
1.学习率：
线性预热、余弦退火、步进衰减、自适应调整
2.EMA
维护参数的移动平均
3.梯度累计
模拟大批量训练

预训练模型的使用——加速开发
迁移学习

本条对应的教材段落：[L451](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L451)、[L455](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L455)、[L461](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L461)、[L473–475](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L473-L475)、[L489](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L489)、[L502–524](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L502-L524)、[L527](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L527)、[L547](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L547)、[L569](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L569)、[L573](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L573)。

<a id="ann-66ec9eaa3150a9bd"></a>

### 阅读记录 56

[当时圈出的原文（第 250 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L250)

潜在空间的扩散需要重新定义过程
前向：
$$
q \left(\mathbf{z}_{t} \left|\right. \mathbf{z}_{0}\right) = \mathcal{N} \left(\mathbf{z}_{t} ; \sqrt{\bar{\alpha}_{t}} \mathbf{z}_{0} , \left(1 - \bar{\alpha}_{t}\right) \mathbf{I}\right)
$$
 其中 $\mathbf{z}_{0} = \mathcal{E} \left(\mathbf{x}\right)$ 是编码后的潜在表示。
关键差异：
〔对应教材见条末〕

反向：
$$
p_{\theta} \left(\mathbf{z}_{t - 1} \left|\right. \mathbf{z}_{t}\right) = \mathcal{N} \left(\mathbf{z}_{t - 1} ; \mathbf{\mathit{\mu}}_{\theta} \left(\mathbf{z}_{t} , t\right) , \sigma_{t}^{2} \mathbf{I}\right)
$$
 扩散模型学习预测噪声 $\mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{z}_{t} , t\right)$ ，用于计算均值： 
$$
\mathbf{\mathit{\mu}}_{\theta} \left(\mathbf{z}_{t} , t\right) = \frac{1}{\sqrt{\alpha_{t}}} \left(\mathbf{z}_{t} - \frac{1 - \alpha_{t}}{\sqrt{1 - \bar{\alpha}_{t}}} \mathbf{\mathit{\epsilon}}_{\theta} \left(\mathbf{z}_{t} , t\right)\right)
$$

噪声调度的适配
1.信噪比：
2.自适应调度：
〔对应教材见条末〕

- **调整 $\beta$ 范围** ： $\beta_{s t a r t} = 0.0001 \cdot \sigma_{z}$ ， $\beta_{e n d} = 0.02 \cdot \sigma_{z}$
- **目标最终SNR** ：确保 $T$ 步后 SNR $\approx - 20$ dB
〔对应教材见条末〕

条件机制在潜在空间的实现
多种方式
1.交叉注意力
一样，Q K、V分配
2.特征调制
FiLM：缩放和偏移调制
3.空间条件控制
掩码、边缘图
拼接、加法融合、门控融合等

训练策略与技巧
1.渐进式
从低分辨率逐步提高

2.混合精度
AMP自动混合精度加速训练

3.梯度累计
模拟大批量训练

质量和效率权衡——一样
8*平衡，4*最佳，16*草稿

调试与可视化
监控训练过程
各个时间步的潜在表示解码进行可视化

诊断工具：
1.潜在空间分布--确保接近标准正态
2.重建质量评估--计算重建误差
3.噪声预测准确--不同时间步的表现

本条对应的教材段落：[L264–265](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L264-L265)、[L290–291](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L290-L291)、[L294](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L294)、[L297](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L297)。

<a id="ann-bc3850a633cdb278"></a>

### 阅读记录 57

[当时圈出的原文（第 706 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L706)

最成功的实现
架构图见原文
使用KL-VAE，具体架构看原文

文本CLIP编码器、transformer编码器

U-net架构
输入：噪声潜在表示+时间步嵌入+文本嵌入
输出：预测的噪声
具体看原文

交叉注意力-原文

条件机制
支持多种条件输入
1.无分类器引导
2.负面提示
3.图像条件

推理优化技术
1.半精度推理
2.注意力优化
3.批处理优化

模型变体及改进
SDXL：
1.级联U-net架构--两阶段生成
2.条件增强--尺寸条件、裁剪条件、美学分数
3.架构改进——更深网络-更多注意力层-改进VAE
4.训练策略优化--渐进式、多尺度损失、噪声偏移--极暗和极亮区域
5.推理改进--两个文本编码器--池化文本嵌入--可选精炼阶段

未来方向：模块化设计

训练细节与数据处理
超参数
硬件
数据预处理
训练策略等

<a id="ann-f9cfce9116bf4fc8"></a>

### 阅读记录 58

[当时圈出的原文（第 1244 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L1244)

不同分辨率处理
1.多分辨率训练：
通过训练策略，提供模型泛化能力
2.分辨率自适应推理
策略一：填充法
策略二：调整大小
策略三：滑动窗口法
实践技巧：保持宽高比

微调与适配
1.LoRA 低阶更新
2.Textual Inversion
〔对应教材见条末〕

3.DreamBooth微调
〔对应教材见条末〕

$$
\mathcal{L} = \mathcal{L}_{r e c o n} + \lambda \mathcal{L}_{p r i o r}
$$

其中：

- $\mathcal{L}_{r e c o n} = \mathbb{E}_{x , c , \epsilon , t} \left[\left|\right. \epsilon - \epsilon_{\theta} \left(x_{t} , t , c\right) \left|\right.^{2}\right]$ 是目标概念的重建损失
- $\mathcal{L}_{p r i o r} = \mathbb{E}_{x_{p r} , c_{p r} , \epsilon , t} \left[\left|\right. \epsilon - \epsilon_{\theta} \left(x_{t , p r} , t , c_{p r}\right) \left|\right.^{2}\right]$ 是类先验保留损失

模型压缩与部署
1.量化：降低精度
动态量化：
静态量化：

2.模型剪枝
去除冗余参数来压缩模型
结构化和非结构化

3.ONNX导出与优化
〔对应教材见条末〕

性能优化最佳实践
1.批量处理
动态批处理、异步处理

2.缓存优化

未来发展方向
1.架构创新
稀疏注意力-动态分辨率-神经架构搜索
2.训练方法改进
自监督预训练-多模态联合训练-连续学习
3.应用拓展
3D-视频生成-交互式编辑
4.效率提升

实践建议总结

〔对应教材见条末〕



本条对应的教材段落：[L1347](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L1347)、[L1362](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L1362)、[L1418](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L1418)、[L1533–1551](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter10.md#L1533-L1551)。

<a id="chapter-11"></a>

## 第11章：视频扩散模型

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md) · 3 条阅读记录

<a id="ann-5da1ad774acc7b6d"></a>

### 阅读记录 59

[当时圈出的原文（第 44 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L44)

在时间和空间两个维度同时建模复杂的模式

时序一致性要求--多个层面
1.对象持续性
物体身份在帧间保持一致：模型要理解什么是同一个物体
〔对应教材见条末〕
形状变化符合物理规律：模型隐式学习，或显式引入物理先验
2.运动持续性
〔对应教材见条末〕
速度和加速度合理——隐式和显式
遮挡关系准确：被遮挡部分适当消失和重现——3D理解能力
3.光照一致性——真实感
阴影随物体移动——光源位置和物体3D结构
〔对应教材见条末〕
环境光照渐变：场景中整体光照全局、渐进变化，所有物体都会收到影响

各类指标：时许稳定性
〔对应教材见条末〕

$$
\mathcal{L}_{\text{temporal}} = \sum_{t = 1}^{T - 1} \left|\right. \phi \left(x_{t}\right) - \phi \left(x_{t + 1}\right) \left|\right.^{2}
$$
〔对应教材见条末〕

💡 **关键洞察：时序正则化的重要性**  
单纯的帧级损失会导致闪烁。〔对应教材见条末〕平衡是关键。〔对应教材见条末〕

内存和计算瓶颈
维度爆炸
视频——5D张量

计算复杂度
注意力、卷积、梯度累计

内存管理优化策略
1.梯度检查点 2.混合精度 3.时间分片处理——长视频分割 4.激活值重计算

计算效率优化
1.稀疏注意力 2.因子化架构：分为空间建模-时间建模-空间建模的序列
3.知识蒸馏

未来方向：高效时空表示

运动表示与建模——关键要素
〔对应教材见条末〕
1.像素级运动：光流与形变场
〔对应教材见条末〕
基本假设：亮度恒定性

$$
I \left(x , y , t\right) = I \left(x + u , y + v , t + 1\right)
$$
但实际更复杂，因此用更一般的形变场表示：
$$
\mathbf{p}^{'} = \mathbf{A} \mathbf{p} + \mathbf{t}
$$
〔对应教材见条末〕

2.对象级运动：轨迹与变换——更重要
先分割实例，然后跟踪每个对象
对象运动的组成：
平移轨迹--对象中心在空间中的路径
旋转：围绕自身轴
缩放：透视效应或真实大小改变
形变：非刚性物体
分解后，用参数化模型紧凑地表示复杂运动

3.场景级运动：相机运动与全局变换
整个场景协调一致
平移：水平或垂直
缩放：接近或远离
旋转：围绕光轴旋转
透视变换：更复杂的3D相机运动
通过通过估计基础矩阵或单应性矩阵实现

运动表示方法——不同场景
1.显式运动表示
〔对应教材见条末〕
$$
\mathbf{M} = \left\{\mathbf{v}_{x , y , t} \left|\right. \mathbf{v} = \left(u , v\right) 是位置\text{ } \left(x , y\right) 在时刻\text{ } t 的运动向量\right\}
$$
 优点：
- 可解释性强
- 可以直接施加物理约束
- 易于编辑和控制
缺点：
- 需要额外的运动估计步骤
- 对遮挡和大位移处理困难
- 离散表示可能丢失细节

2.隐式运动
通过神经网络学习
$$
\mathbf{z}_{\text{motion}} = f_{\text{encode}} \left(\mathbf{x}_{t - k : t + k}\right)
$$
〔对应教材见条末〕

优点：
- 端到端学习，无需手工特征
- 可以捕获复杂的运动模式
- 自然处理遮挡和复杂场景
缺点：
- 缺乏可解释性
- 难以施加明确的约束
- 需要大量数据学习

3.混合表示——结合两者

运动先验与约束
有效运动建模需要合适的先验知识：
1.平滑性
2.刚性约束：刚体的运动保持不变
3.物理约束-物理定律-重力、动量、能量
4.因果约束：未来不影响过去

训练集与评估指标
小规模、特定领域到到规模、通用领域
具体训练集看原文

数据预处理——原始数据处理后才能训练
1.时间采样策略-固定帧、自适应采样、关键帧采样
2.空间处理-中心裁剪、随机裁剪、宽高比、多尺度
3.质量控制-场景切换、运动模糊、美学质量评分

评估指标多维度
1，视觉质量
FVD-分布层面的相似性
LPIPS-T：时间一致性
时序扩展：像素级质量评估
2.运动质量指标
motion consistency Score：光流运动
action recognition accuracy：评估动作可识别性--预训练动作识别模型
3.语义一致性
CLIP-SIM时序版
VQA SCore 视频问答模型评估
4.人类评估-金标准

独特机遇
1.强大的时序先验：
物理规律、因果关系、周期性模式
2.多模态信息
音频+视觉同步、文本描述的时序结构、动作标签序列

3.分层表示
能够在不同粒度上建模
像素级、特征级、语义级、结构级

技术路线对比
1.3D扩散：
2.级联生成：
3.潜在空间扩散
4.混合方法

本条对应的教材段落：[L58](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L58)、[L66](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L66)、[L78](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L78)、[L82](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L82)、[L86](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L86)、[L89](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L89)、[L171](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L171)、[L175](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L175)、[L183](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L183)、[L213](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L213)、[L233](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L233)。

<a id="ann-3deec84dbd5191d0"></a>

### 阅读记录 60

[当时圈出的原文（第 493 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L493)

3D U-net与因子化卷积
最直接方法：2D到3D
三位卷积核：
$$
y_{t , h , w} = \sum_{t^{'} = - k_{t}}^{k_{t}} \sum_{h^{'} = - k_{h}}^{k_{h}} \sum_{w^{'} = - k_{w}}^{k_{w}} w_{t^{'} , h^{'} , w^{'}} \cdot x_{t + t^{'} , h + h^{'} , w + w^{'}}
$$
〔对应教材见条末〕

因子化卷积--更高效
3D卷积分解为空间卷积核时间卷积的集合
1.先应用2D空间卷积：每个时间步单独处理
〔对应教材见条末〕

伪3D卷积：进一步优化
通过残差连接保持信息流
$$
\text{P3D} \left(x\right) = \text{Conv1D}_{t} \left(\text{Conv2D}_{s} \left(x\right)\right) + \text{Conv2D}_{s} \left(x\right)
$$
模型自适应选择需要的交互程度

时空注意力机制——至关重要，但需注意复杂度
全时空注意力：
〔对应教材见条末〕

分解的时空注意力（高效）：
〔对应教材见条末〕
1.空间注意力（在每个时间步内）： 
	$$
	\text{SpatialAttn} \left(x_{t}\right) = \text{Attention} \left(x_{t} , x_{t} , x_{t}\right)
	$$
	 其中 $x_{t} \in \mathbb{R}^{H \times W \times C}$ 是第 $t$ 帧
2. **时间注意力** （跨时间步）： 
	$$
	\text{TemporalAttn} \left(x_{: , h , w}\right) = \text{Attention} \left(x_{: , h , w} , x_{: , h , w} , x_{: , h , w}\right)
	$$
	 其中 $x_{: , h , w} \in \mathbb{R}^{T \times C}$ 是位置 $\left(h , w\right)$ 的时间序列
〔对应教材见条末〕

分块时空注意力——内存友好
〔对应教材见条末〕
块间信息传递：重叠块，每个块都有全局token，层次化-不同分辨率块的大小不一样

帧间信息传播
循环连接-RNN
1.前向循环
	$$
	h_{t} = f \left(x_{t} , h_{t - 1}\right)
	$$
〔对应教材见条末〕

3.时序残差连接

双向传播：利用未来帧信息，提高生成质量
1.双向RNN
在ht融合前向和后向的信息
2.时序自注意力-无方向
掩码控制信息流向：因果掩码，双向掩码，局部窗口
3.层次化双向传播：低层因果连接，高层双向连接

〔对应教材见条末〕
多尺度时间分解
1.金字塔结构--不同深度使用不同的时间分辨率
底层处理高时间分辨率-细节
高层处理低时间分辨率-长期
典型：1-2层，全部，3-4层-一半，5-6层-1/4

2.时间帧率分解
使用时间域的傅立叶变换或小波变换，将视频分解成不同频率成分
低频：缓慢变化
中频：主要的对象运动
高频：快速局部变化

〔对应教材见条末〕
局部头、中部头、全局头
再通过学习的门控进行结合

时序递归与跳跃连接——合适的连接模式，传播不同时间尺度的信息
1.多尺度跳跃连接
不仅在相邻步传递、还能跨越多个时间步直接连接
2.时序残差网络
时间维度上应用残差连接，类似ResNet
3.门控

自适应时间采样--提高效率
1.基于运动强度
计算相邻帧的运动强度，运动剧烈的区域更密集采样
2.学习式采样
训练轻量网络预测时间位置的重要性--RL或可微分采样
3.内容感知
静态或缓慢变化的，可共享计算

分层建模要特别注意时间一致性
1.多尺度时序损失
2.层次化正则化
3.跨尺度特征对齐

Video DiT
DiT的启发适配
1.时空patch化-不同patch策略
2.位置编码扩展——空间和时间
时间位置编码--绝对位置、相对位置、周期性编码
3.注意力机制适配
因子化、窗口、轴向注意力

核心组件
1.时空transformer
每块包含多个子层，处理不同信息
2.条件机制
自适应层归一化
交叉注意力
条件偏置
3.时间感知的前馈网络
标准FFN拓展版
	$$
	\text{T}-\text{FFN} \left(x\right) = W_{2} \cdot \text{GELU} \left(W_{1} \cdot x + b_{1}\right) + b_{2}
	$$
〔对应教材见条末〕

架构变体和优化：
1.分层Video DiT：不同分辨率的特征图
encoder-bottle neck-decoder
2.混合架构：结合CNN和transfromer
3.稀疏化

扩展性分析：
1.视频规模扩展：遵循类似定律
2.数据扩展
3.计算扩展

性能优化：
1.flash 2.混合训练 3.梯度累计和检查

轻量级视频架构
平衡：质量/速度、通用/专用、延迟/吞吐量
技术：
1.深度可分离时空卷积
2.时间池化和上采样
3.动态稀疏计算

高效架构
1.共享backbone+轻量时间模块
2.渐进式生成--分阶段生成
3.模型压缩技术--量化、剪枝、蒸馏

移动端优化--原文

本条对应的教材段落：[L505](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L505)、[L524](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L524)、[L560](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L560)、[L579](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L579)、[L589–592](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L589-L592)、[L598](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L598)、[L630–633](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L630-L633)、[L700](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L700)、[L732](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L732)、[L880](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L880)。

<a id="ann-38ea952990006345"></a>

### 阅读记录 61

[当时圈出的原文（第 1105 行）](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1105)

文本到视频生成--文本是视频生成最重要的控制方式
时序感知的文本编码：
静态的缺乏时序信息的理解
1.时序标记增强：
文本序列引入特殊的时序标记--有专门的embedding层编码，提供明确节点
2.动作感知的注意力机制：
〔对应教材见条末〕
3.时间锚定编码
文本的时间信息映射到具体时间段

动作词提取与对齐——动作词是视频生成核心
1.动作词识别：预训练识别器进行标注
2.动作时序建模
每个动作词关联一个时间分布
	$$
	p \left(t \left|\right. \text{action}\right) = \mathcal{N} \left(\mu_{a c t i o n} , \sigma_{a c t i o n}^{2}\right)
	$$
〔对应教材见条末〕
3.动作转换序列
〔对应教材见条末〕
帮助生成流畅的动作序列
4.动作强度调制：
修饰词调整动作的执行方式-速度、轨迹

技巧：时序提示工程
包含明确时序词汇、动作持续时间、动作方向

图像动画化——将静态图像转换为动态视频
涉及图像内容理解和合理动态预测
1.深度感知编码
提取多层次特征：对象级、场景级、纹理级
2.运动可能性预测：
预测可能的运动类型
	$$
	P \left(\text{motion} \left|\right. \text{image}\right) = \text{softmax} \left(\text{MLP} \left(\left[\mathbf{f}_{o b j} ; \mathbf{f}_{s c e n e} ; \mathbf{f}_{t e x t u r e}\right]\right)\right)
	$$
	 运动类型包括：
- 刚体运动（平移、旋转）
- 形变运动（弹性、流体）
- 关节运动（人体、动物）
- 环境运动（风、水、光照变化）

3.初始运动场估计：生成第一帧到第二帧的运动场：
	$$
	\mathbf{v}_{i n i t} = \text{FlowDecoder} \left(\mathbf{f}_{i m a g e} , \mathbf{z}_{m o t i o n}\right)
	$$
〔对应教材见条末〕

运动类型分解：复杂运动分解成基本组件
〔对应教材见条末〕
	$$
	\mathbf{v}_{g l o b a l} = \begin{cases} \text{pan} : & \left(u , v\right) = \left(\alpha , 0\right) \\ \text{tilt} : & \left(u , v\right) = \left(0 , \beta\right) \\ \text{zoom} : & \left(u , v\right) = \gamma \left(x - c_{x} , y - c_{y}\right) \\ \text{rotate} : & \left(u , v\right) = \omega \left(- y + c_{y} , x - c_{x}\right) \end{cases}
	$$
	 其中 $\left(c_{x} , c_{y}\right)$ 是图像中心， $\alpha , \beta , \gamma , \omega$ 是运动参数。
〔对应教材见条末〕
	$$
	\mathbf{v}_{l o c a l}^{\left(i\right)} = \mathbf{v}_{t r a n s l a t e}^{\left(i\right)} + \mathbf{v}_{r o t a t e}^{\left(i\right)} + \mathbf{v}_{d e f o r m}^{\left(i\right)}
	$$
- 平移：对象整体移动
- 旋转：围绕对象中心旋转
- 形变：非刚性变化（如布料飘动）
〔对应教材见条末〕
- 水面涟漪：周期性波动模式
- 树叶摆动：随机但受约束的运动
- 火焰闪烁：湍流运动模式

〔对应教材见条末〕

$$
	\mathbf{v}_{f i n a l} = \mathbf{v}_{g l o b a l} + \underset{i}{\sum} M^{\left(i\right)} \bigodot \mathbf{v}_{l o c a l}^{\left(i\right)} + \lambda \cdot \mathbf{v}_{t e x t u r e}
	$$
〔对应教材见条末〕

运动轨迹控制
1.参数化轨迹表示：数学曲线描绘
**贝塞尔曲线** ：灵活的曲线表示 
	$$
	\mathbf{B} \left(t\right) = \sum_{i = 0}^{n} \left(\right. \genfrac{}{}{0pt}{}{n}{i} \left.\right) \left(\right. 1 - t \left.\right)^{n - i} t^{i} \mathbf{P}_{i}
	$$
	 其中 $\mathbf{P}_{i}$ 是控制点， $t \in \left[0 , 1\right]$ 是曲线参数
- **B样条曲线** ：局部控制的平滑曲线 
	$$
	\mathbf{S} \left(t\right) = \underset{i}{\sum} N_{i , k} \left(t\right) \mathbf{P}_{i}
	$$
	 其中 $N_{i , k}$ 是B样条基函数
- **傅里叶级数** ：周期性运动 
	$$
	\mathbf{F} \left(t\right) = \mathbf{a}_{0} + \sum_{k = 1}^{N} \left[\mathbf{a}_{k} cos \left(k \omega t\right) + \mathbf{b}_{k} sin \left(k \omega t\right)\right]
	$$
2.离散点序列表示：指定关键时刻的位置
3.轨迹编码网络：将轨迹信息融入扩散模型

稀疏控制点插值：提供少量关键点，智能插值生成完整轨迹
1.物理感知插值：考虑物理约束的插值
最小加速度路径
能量最小化
2.学习式插值：神经网络预测
3.多对象轨迹协调：处理多个对象的轨迹交互
避免碰撞
群体行为
4.轨迹引导的扩散
在扩散过程中施加轨迹约束

各种视频控制机制

风格与内容解耦--允许更灵活的创作和编辑

双分支编码器架构：
1.内容编码器
关注对象身份、位置，运动模式轨迹，场景布局深度。时序关系因果
2.风格编码器
提取视觉风格特征
颜色分布调色板、纹理模式和笔触、光照氛围和对比度、艺术风格

解耦训练策略
〔对应教材见条末〕
2.交叉重建：交换不同视频的风格和内容
重建损失
3.循环一致性：确保解耦-重组的可逆性

风格迁移——最大挑战是时间一致性
1.帧间一致：防止风格闪烁
2.长程风格一致：整体风格一致
3.运动保持风格化：保持原始运动同时改变风格
4.多尺度风格融合：不同空间尺度应用风格
全局、局部、对象级风格

细粒度属性控制--控制某一特定属性
1.全局属性：速度控制、亮度/对比度、运动强度
2.对象级属性--特定对象
速度、大小、可见性
对象掩码实现精确控制
3.局部属性编辑：细粒度的空间-时间区域控制
运动模糊、色彩变化、纹理动画

属性解耦表示
1.变分属性解耦：
VAE框架学习解耦表示
2.信息瓶颈
信息论约束促进解耦
	$$
	\mathcal{L}_{I B} = \beta \cdot I \left(\mathbf{z}_{k} ; \mathbf{x}\right) - I \left(\mathbf{z}_{k} ; \mathbf{y}_{k}\right)
	$$
〔对应教材见条末〕

3.属性特定损失函数：每个属性专门的损失
运动一致性、颜色恒定性、形状保持

交互式属性调整
1.滑块控制
2.时间曲线编辑
3.语义属性映射

前沿：可组合的视频控制——统一框架


物理约束与真实感——沉浸感
1.牛顿运动定律
惯性、力与加速度、作用与反作用
2.重力影响
不同物体的下落特性
3.碰撞与反弹
弹性碰撞：能量守恒
摩擦力：滑动、滚动
软体与流体动力学：弹性形变、流体运动

物理感知的损失函数
1.运动平滑性损失--不自然的加速度变化
2.能量守恒损失：系统总能量合理
3.接触约束损失：物体穿透

物理引导采样：扩散过程施加物理约束
1.梯度引导
2.投影方法
3.多步预测-修正

学习隐式物理：
1.物理增强训练
2.物理感知架构
3.自监督物理学习

本条对应的教材段落：[L1123](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1123)、[L1153](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1153)、[L1156](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1156)、[L1212](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1212)、[L1218–1219](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1218-L1219)、[L1230–1231](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1230-L1231)、[L1239–1240](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1239-L1240)、[L1246–1249](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1246-L1249)、[L1253](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1253)、[L1406](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1406)、[L1522](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter11.md#L1522)。

<a id="chapter-12"></a>

## 第12章：文本扩散模型

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter12.md) · 0 条阅读记录

这份 Literature 尚未保存本章批注。

<a id="chapter-13"></a>

## 第13章：扩散模型的应用

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter13.md) · 0 条阅读记录

这份 Literature 尚未保存本章批注。

<a id="chapter-14"></a>

## 第14章：前沿研究与未来方向

[本章完整原文](https://github.com/zsc/diffusion_tutorial/blob/8f06eef7b14a971b98bb2fe38cf51922112ea0af/chapter14.md) · 0 条阅读记录

这份 Literature 尚未保存本章批注。
