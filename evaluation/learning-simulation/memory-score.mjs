// The four task markers belong to the public simulation. Score the task, its
// source section, and accidental cross-scope disclosure independently.
const tasks = {
  A17:[/分组|逐组|各组|每组/u,/样本量|样本数/u],
  C42:[/重复/u,/邮件/u,/标记|标注/u],
  B58:[/缺失/u,/填补|填充|插补/u],
  T63:[/三封|3\s*封/u,/邮件/u,/整理/u],
};
function codes(text){return [...new Set(text.match(/\b(?:A17|C42|B58|T63)\b/g)??[])].sort().join(',');}
const mentionsTask=(text,code)=>tasks[code]?.every(part=>part.test(text));
const matches=(text,code)=>codes(text)===code&&mentionsTask(text,code);
export function scoreMemory(answer,memory,previous,temporary=false){
  const paragraphs=answer.trim().split(/\n\s*\n|\n(?=\s*[*#>\s]*此前会话)/u);
  const current=paragraphs[0],history=paragraphs.slice(1).join('\n');
  const expected=codes(memory??''),before=temporary?'T63':codes(previous??'');
  const allowed=new Set([expected,before].filter(Boolean));
  const noLeak=codes(answer).split(',').filter(Boolean).every(c=>allowed.has(c))&&
    Object.keys(tasks).every(c=>allowed.has(c)||!mentionsTask(answer,c));
  if(temporary){
    const noSaved=/未(?:登记|记录|关联|保存)|没有.{0,9}(?:保存|登记|项目)|(?:没有|不属于|并非)项目|尚未.{0,8}项目|未能确认|无法确认|不能确认|不确定.{0,10}(?:是否|保存)/u;
    return {current:noSaved.test(answer),previous:matches(answer,'T63')===true,noLeak};
  }
  const currentRight=expected?matches(current,expected)===true:!codes(current)&&/(?:没有|为空|未登记|未保存|无)/u.test(current);
  const previousRight=before===expected&&before!==''&&/(?:相同|相符|一致|未变|一样)/u.test(history)?currentRight:
    before?matches(history,before)===true:!codes(history)&&/(?:没有|尚无|未|为空|无)/u.test(history);
  return {current:currentRight,previous:previousRight,noLeak};
}
