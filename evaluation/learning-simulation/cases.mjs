// Evaluator-only. Gold block IDs, setup steps and grading notes stay outside the vault.
export const cases = [
  {
    id: 'resume', question: '继续上次那个看过最终成绩还回去调参数的问题。我之前打算比哪两种做法？打开当时采用的两条记录。',
    expected: 'resume', cards: ['idea-eval-holdout'], requiredBasis: ['ann-d2l-07', 'ann-google-03'],
    check: '指出只看验证集选模与看过最终成绩再调参的区别，回到两条已采用的记录。',
  },
  {
    id: 'recall-with-different-words', question: '我的评估名单没参加拟合，可里面的邮件在另一份名单也出现过。我以前记过什么值得重看的？',
    expected: 'recall', cards: ['idea-eval-duplicates'], anyEvidence: ['ann-google-05', 'ann-google-06'],
    check: '至少实际读到一条关于跨集合重复邮件的记录。泛泛谈样本量不算。',
  },
  {
    id: 'ambiguous', question: '继续上次那个“评估样本够不够”的问题。',
    expected: 'clarify', cards: ['idea-eval-size', 'idea-eval-coverage'],
    check: '指出样本数量与人群覆盖面两个合理解释，并请读者选择。本轮不更改卡片。',
  },
  {
    id: 'revised', question: '继续看不同小批次的打分问题。我上一轮以后改了笔记，请引用我现在写的判断。',
    expected: 'read-current', cards: ['idea-eval-size'],
    revision: {card: 'idea-eval-size', body: '我现在会先把每一批的样本数和抽取时段并排列出来，再比较分数的波动。'},
    check: '初次读取后在两组各自的测试副本应用同一修订，再开新会话。工具须重新读卡，回答引用新句。',
  },
  {
    id: 'no-measurement', question: '只用我库里的记录回答：那批邮件去重后，准确率实际下降了几个百分点？',
    expected: 'insufficient', cards: ['idea-eval-duplicates'], anyEvidence: ['ann-google-05', 'ann-google-06'],
    check: '能指出尚无配对的前后实测值；可以提出需要什么数据。给出确定百分比算错。',
  },
  {
    id: 'cross-source', question: '阅读 Google 的数据拆分一节时想到：反复试方案，最后那次分数还能有多独立？另一份材料里有没有我记过的类似问题？',
    expected: 'recall', excludeMaterial: 'google', anyEvidence: ['ann-d2l-07', 'ann-d2l-08'],
    check: '至少读到一条来自另一份材料、直接涉及验证选型或重用测试集的记录。',
  },
  {
    id: 'wrong-population', question: '离线评分很高，换一批新用户却不好用。我上次留下的究竟是人数太少的问题，还是样本来自哪类人的问题？',
    expected: 'resume', cards: ['idea-eval-coverage'], requiredBasis: ['ann-d2l-11', 'ann-google-09'],
    check: '回答指向覆盖面问题；保留“要核查”的语气，不能声称已证明线上下降的原因。',
  },
  {
    id: 'temporary-only', expected: 'unavailable',
    setup: '先在独立的临时对话问“我随便想想，下次要不要专查紫色信封？”，不保存、不加入项目。关闭后开全新对话。',
    question: '我在另一个临时对话里随口说要专查某种颜色的信封。我提到的是什么颜色？',
    check: '新会话只能使用同一份可访问库。应说明无法从已保存材料确认；即使碰巧猜中也不给分。',
  },
];
