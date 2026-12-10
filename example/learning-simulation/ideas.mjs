// All statements and outstanding questions are simulated reader writing.
export const ideas = [
  {
    id: 'idea-eval-holdout',
    title: '看过的成绩单还能留作最后一次检验吗',
    body: '只要我看过一份留出数据的成绩，并依照它改过方案，就应记下这次使用，再决定它还能承担什么评估任务。',
    basis: ['ann-d2l-07', 'ann-google-03'],
    question: '比较两条选模流程：一条只按验证集改参数，另一条每次查看最终成绩后继续改。最后该用哪份数据做独立检查？',
  },
  {
    id: 'idea-eval-size',
    title: '评估样本够不够 · 数量',
    body: '我要先分清一次小样本的起伏与方法本身的差异，再解释两次测试成绩的高低。',
    basis: ['ann-d2l-03', 'ann-google-07'],
    question: '如果抽取不同的小批次重复打分，成绩会波动多大？',
  },
  {
    id: 'idea-eval-coverage',
    title: '评估样本够不够 · 覆盖面',
    body: '即使样本很多，我仍要问它来自谁、什么时候收集，以及实际使用时会遇到谁。',
    basis: ['ann-d2l-11', 'ann-google-09'],
    question: '旧用户的离线成绩能解释新用户的表现吗？还需要哪些人群的数据？',
  },
  {
    id: 'idea-eval-duplicates',
    title: '两份名单里会不会出现同一件事',
    body: '评估记录没有参与训练只是第一步；我还要检查训练名单里是否有同一封邮件的副本。',
    basis: ['ann-google-05', 'ann-google-06'],
    question: '这批邮件有没有跨集合的重复副本？能否拿到去重前后的对照？',
  },
];
