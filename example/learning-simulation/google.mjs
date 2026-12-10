export default {
  id: 'google',
  title: '数据集：拆分原始数据集',
  author: 'Google（机器学习速成课程）',
  url: 'https://developers.google.com/machine-learning/crash-course/overfitting/dividing-datasets?hl=zh-cn',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  version: '中文版网页更新于 2025-01-03 UTC',
  sections: [
    {
      id: 'google-s1',
      title: '在什么时候使用哪一组数据',
      text: '训练数据用来拟合模型。开发者可以借助验证数据选择候选方案，例如比较两种学习率。在验证数据上选定方案后，再拿测试数据核对一次。课程原文写道：“您应使用与训练模型所用示例不同的示例来测试模型。”',
    },
    {
      id: 'google-s2',
      title: '反复依据评估结果改模型',
      text: '如果每次看完测试成绩就修改特征或超参数，测试样本的特点也会影响最终方案。验证集和测试集反复参与开发决策，都可能逐渐失去评估新数据表现的能力。此时可以另外收集数据来更新它们。',
    },
    {
      id: 'google-s3',
      title: '同一封邮件出现在两个集合',
      text: '课程举了一个垃圾邮件分类的例子：训练与测试准确率都到了 99%，后来才发现同一封邮件被重复收录。随机打乱能改变行的顺序，却不能消除数据库里的副本。拆分后要检查验证集和测试集，移除其中与训练样本重复的示例。',
    },
    {
      id: 'google-s4',
      title: '测试集留多少',
      text: '原始数据条数固定时，给测试集多分一条，就少一条可用于训练的样本。示意图给测试集分了 15%，但要让评价有统计意义，究竟需要多少条还得通过实验判断。',
    },
    {
      id: 'google-s5',
      title: '评估数据与实际使用场景',
      text: '挑选评估样本时，既要看它们能否代表原来的数据，也要看它们能否代表模型实际接收的输入。历史数据只记录了一个时期的情形。即便留出的样本测得很好，实际使用的对象或条件也可能已经改变。',
    },
    {
      id: 'google-s6',
      title: '保持输入转换一致',
      text: '开发过程中可以调整特征，观察验证结果，再决定保留哪些调整。选定处理方法后，来自训练集、验证集、测试集以及真实场景的数据，都应按同一方法转换相应特征。',
    },
  ],
  notes: [
    {
      id: 'ann-google-01', section: 'google-s1',
      thought: '看哪套方案留下，用的是验证成绩。以后读到“模型表现最好”，先找作者写没写是在哪套数据上比出来的。',
      excerpt: '开发者可以借助验证数据选择候选方案，例如比较两种学习率。',
    },
    {
      id: 'ann-google-02', section: 'google-s1',
      thought: '',
      excerpt: '您应使用与训练模型所用示例不同的示例来测试模型。',
      upstreamQuote: true,
      upstreamSection: '训练集、验证集和测试集',
    },
    {
      id: 'ann-google-03', section: 'google-s2',
      thought: '我没用考题训练，但我看了成绩又回去改参数。这样考题也间接帮我选了方案。',
      excerpt: '如果每次看完测试成绩就修改特征或超参数，测试样本的特点也会影响最终方案。',
    },
    {
      id: 'ann-google-04', section: 'google-s2',
      thought: '想给下次作业留一批一直没看的材料。到底看多少次才算“用旧了”？这段没给次数。',
      excerpt: '此时可以另外收集数据来更新它们。',
    },
    {
      id: 'ann-google-05', section: 'google-s3',
      thought: '行号不同也可能是同一封信。复现时要跨集合比对内容，同一张表里去重还不够。',
      excerpt: '移除其中与训练样本重复的示例。',
    },
    {
      id: 'ann-google-06', section: 'google-s3',
      thought: '99% 和 99%。我第一眼还以为这就叫泛化得好。原来打乱过也会有见过的邮件。',
      excerpt: '训练与测试准确率都到了 99%，后来才发现同一封邮件被重复收录。',
    },
    {
      id: 'ann-google-07', section: 'google-s4',
      thought: '同样留一成，五十条里只有五条，五万条里有五千条。光看比例我判断不了分数有多稳。',
      excerpt: '究竟需要多少条还得通过实验判断。',
    },
    {
      id: 'ann-google-08', section: 'google-s4',
      thought: '图里的 15% 是例子。拿这张图当划分比例的统一标准，感觉读过头了。',
      excerpt: '示意图给测试集分了 15%',
    },
    {
      id: 'ann-google-09', section: 'google-s5',
      thought: '抽样前先问实际会有谁来用。再认真留一批同学的数据，也未必能拿来替其他人回答。',
      excerpt: '也要看它们能否代表模型实际接收的输入。',
    },
    {
      id: 'ann-google-10', section: 'google-s5',
      thought: '如果旧卷子上分数很好、放到现在就差，第一步我想看看两批数据分别是什么时候、从哪里收的。',
      excerpt: '历史数据只记录了一个时期的情形。',
    },
    {
      id: 'ann-google-11', section: 'google-s6',
      thought: '预处理也算实验的一部分。要是训练表填 0.15、上线表却填 15，模型看到的东西已经变了。',
      excerpt: '都应按同一方法转换相应特征。',
    },
    {
      id: 'ann-google-12', section: 'google-s6',
      thought: '我比较两个版本时改过输入列吗？去翻下实验日志，光看最终分数回想不起来。',
      excerpt: '开发过程中可以调整特征，观察验证结果，再决定保留哪些调整。',
    },
  ],
};
