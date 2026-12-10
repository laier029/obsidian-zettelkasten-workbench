// Sections are teaching adaptations. One short quotation from the pinned chapter
// is marked inline and identified by upstreamQuote in its simulated reading note.
const revision = '3edee269d4c99153a1f57f263381df90e814c713';
const sourceRoot = 'https://github.com/d2l-ai/d2l-zh/blob/' + revision;

export default {
  id: 'd2l',
  title: '模型选择与泛化（教学改写）',
  author: '《动手学深度学习》原著：张阿斯顿、扎卡里·C. 利普顿、李沐、亚历山大·J. 斯莫拉；本地段落为本项目教学改写',
  url: sourceRoot + '/chapter_multilayer-perceptrons/underfit-overfit.md',
  license: 'Apache-2.0（所引 v2.0.0 仓库 LICENSE）',
  licenseUrl: sourceRoot + '/LICENSE',
  version: 'd2l-zh v2.0.0，第 4.4 节，' + revision,
  sections: [
    {
      id: 'd2l-s1', title: '误差来自哪批样本',
      text: '训练损失回答的是模型在参与拟合的样本上做得怎样。要了解未来表现，需要另外抽取同分布的独立样本。即使拿到了这批样本，测出来的平均损失也只是对泛化误差的一次估计。'
    },
    {
      id: 'd2l-s2', title: '一枚公平硬币',
      text: '教材用六次独立投掷作例子，其中同一面出现四次。只猜样本中更常见的那一面，这六次会猜错两次。下一次投掷依然独立，无论继续猜哪一面，猜错的概率都是二分之一。'
    },
    {
      id: 'd2l-s3', title: '样本量和模型的灵活度',
      text: '样本很少时，简单的模型也可能刚好迎合偶然波动。能够调节的系数越多，允许这些系数变化的范围越宽，模型通常越容易贴合观测到的细节。判断过拟合风险需要把自由度和样本量放在一起看。'
    },
    {
      id: 'd2l-s4', title: '为选择模型留一份验证数据',
      text: '比较候选模型时，可以用一份验证数据来选择隐藏层数等设置。如果开发者反复依据最终测试成绩修改模型，那么测试样本也参与了选择过程。最后一次成绩便难以独立评估选出的方案。'
    },
    {
      id: 'd2l-s5', title: '小数据上的轮换验证',
      text: '教材在介绍 K 折时写道：“这里，原始训练数据被分成$K$个不重叠的子集。”每一轮单独留出一份验证，其余各份合在一起拟合。轮换 K 次后，每一份都做过一次验证；汇总各轮的验证误差可用于比较候选方案。'
    },
    {
      id: 'd2l-s6', title: '抽样条件也需要核对',
      text: '用一批数据估计另一批上的表现，常用前提包括样本独立和分布一致。即使样本单位相同，换了人群，变量的分布也可能改变。新闻报道的时序则提供了另一种情况：同一事件会使相邻时刻的观测相互关联。'
    }
  ],
  notes: [
    {
      id: 'ann-d2l-01', section: 'd2l-s1',
      thought: '训练曲线降得真漂亮。先补一句，这张图只画了拿来拟合的那批。',
      excerpt: '训练损失回答的是模型在参与拟合的样本上做得怎样。'
    },
    {
      id: 'ann-d2l-02', section: 'd2l-s1',
      thought: '我原来把一次测到的误差当成固定属性了。如果重抽一套题，分数也会变吧。',
      excerpt: '测出来的平均损失也只是对泛化误差的一次估计。'
    },
    {
      id: 'ann-d2l-03', section: 'd2l-s2', thought: '',
      excerpt: '六次独立投掷作例子，其中同一面出现四次。'
    },
    {
      id: 'ann-d2l-04', section: 'd2l-s2',
      thought: '猜样本里的多数面能得四分。换成第七次，前六次提供了什么？这个例子适合解释我说的“碰巧赢一次”。',
      excerpt: '下一次投掷依然独立，无论继续猜哪一面，猜错的概率都是二分之一。'
    },
    {
      id: 'ann-d2l-05', section: 'd2l-s3',
      thought: '上周说线性模型很安全，现在想补上“数据多少”这件事。',
      excerpt: '样本很少时，简单的模型也可能刚好迎合偶然波动。'
    },
    {
      id: 'ann-d2l-06', section: 'd2l-s3',
      thought: '先记一个以后想试的改动：固定同一批样本和参数个数，只把权重能取的范围收窄。',
      excerpt: '允许这些系数变化的范围越宽，模型通常越容易贴合观测到的细节。'
    },
    {
      id: 'ann-d2l-07', section: 'd2l-s4',
      thought: '我在笔记上给选层数的那张表标“开发用”。以后别拿它作最终成绩。',
      excerpt: '可以用一份验证数据来选择隐藏层数等设置。'
    },
    {
      id: 'ann-d2l-08', section: 'd2l-s4',
      thought: '如果看完最终榜单又回去调了一次，榜单其实给过我提示了。得追一下哪个版本是在看分之前定下的。',
      excerpt: '测试样本也参与了选择过程。'
    },
    {
      id: 'ann-d2l-09', section: 'd2l-s5', thought: '', upstreamQuote: true,
      excerpt: '这里，原始训练数据被分成$K$个不重叠的子集。'
    },
    {
      id: 'ann-d2l-10', section: 'd2l-s5',
      thought: '平均五轮，是拿来选设置的。展示最终效果那一栏我先留白。',
      excerpt: '汇总各轮的验证误差可用于比较候选方案。'
    },
    {
      id: 'ann-d2l-11', section: 'd2l-s6',
      thought: '我的练习如果下个月换成另一群人来做，今天这张分数表还能代表他们吗？',
      excerpt: '换了人群，变量的分布也可能改变。'
    },
    {
      id: 'ann-d2l-12', section: 'd2l-s6',
      thought: '同一条新闻后面跟了十条转发，数行数是十一。算证据的时候我想另记它们来自几件事。',
      excerpt: '同一事件会使相邻时刻的观测相互关联。'
    }
  ]
};
