import { createHash } from 'node:crypto';

export function stableId(prefix, value) {
  return prefix + '-' + createHash('sha256').update(value).digest('hex').slice(0, 16);
}

export function parseViews(content, materialId, path) {
  const views = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = i;
    const entry = /^<!-- learning-entry:([\w-]+) -->$/.exec(lines[i]);
    if (entry && lines[i+1] === '') {
      let end=i+2;
      while (end<lines.length && lines[end] !== '^'+entry[1] && !lines[end].startsWith('<!-- learning-entry:') && !lines[end].startsWith('> [!quote]-')) end++;
      if (lines[end] === '^'+entry[1]) {
        const text=lines.slice(i+2,end).join('\n').trim();
        if(text) views.push({id:entry[1],text,materialId,path,line:i+2,anchored:true});
        i=end;
        continue;
      }
    }
    const match = /^- \*\*(我的理解 \/ 问题|我的观点)\*\*[：:] *(.*)$/.exec(lines[i]);
    if (!match) continue;
    const anchor = / \^([\w-]+)$/.exec(match[2]);
    const pieces = [match[2].replace(/ \^[\w-]+$/, '').trim()];
    let id = anchor?.[1];
    if (match[1] === '我的理解 / 问题') {
      let j = i + 1;
      while (j < lines.length && !/^(?:<details>|## |<!--|- \*\*(?:我的理解 \/ 问题|我的观点)\*\*)/.test(lines[j])) pieces.push(lines[j++].trim());
      if (lines[j] === '<details>') {
        const end = lines.indexOf('</details>', j + 1);
        if (end < 0) continue;
        const closing = lines.slice(j + 1, end).findLast(row=>/^<!-- \/learning-workbench:annotation:[\w-]+ -->$/.test(row));
        if (!id && closing) id = stableId('ann', closing.slice('<!-- /learning-workbench:annotation:'.length, -4));
        i = end;
      }
    }
    const text = pieces.filter(Boolean).join(' ');
    if (id && text) views.push({id, text, materialId, path, line, anchored:Boolean(anchor)});
  }
  return views;
}

const segmenter = new Intl.Segmenter('zh', {granularity:'word'});

function words(text) {
  const normalized = text.normalize('NFKC').toLowerCase();
  const segments = segmenter.segment(normalized);
  const terms = new Set([...segments].filter(s => s.isWordLike && s.segment.length > 1).map(s => s.segment));
  for (const run of normalized.match(/\p{Script=Han}+/gu) ?? [])
    for (let i=1; i<run.length; i++) terms.add(run.slice(i-1,i+1));
  for (const word of ['这个','可以','我们','之前','观点','一个','材料','判断','什么','是否','相关','中的']) terms.delete(word);
  return terms;
}

export function findViews(snapshot, query) {
  return rankViews(snapshot.views.filter(v => v.materialId !== snapshot.materialId), query, v => v.text);
}

export function rankViews(documents, query, searchableText, limit = 3) {
  const terms = words(query);
  const indexed = documents.map(view => ({view, terms:words(searchableText(view))}));
  const weights = new Map();
  for (const term of terms) {
    const count = indexed.filter(doc => doc.terms.has(term)).length;
    weights.set(term, Math.log(1 + (indexed.length + 1) / (count + 1)));
  }
  return indexed.map(doc => {
    let score = 0;
    for (const [term, weight] of weights) if (doc.terms.has(term)) score += weight;
    return {view:doc.view, score:score / Math.sqrt(Math.max(1,doc.terms.size))};
  }).filter(d => d.score > 0).sort((a,b)=>b.score-a.score || a.view.id.localeCompare(b.view.id)).slice(0,limit).map(d=>d.view);
}

export function verifyFact(snapshot, fact) {
  if (!fact || !['sourceId','quote','value','unit','subject','period'].every(k => typeof fact[k] === 'string')) return false;
  const evidence = snapshot.evidence.find(item=>item.id===fact.sourceId);
  const {quote, value, unit, subject, period} = fact;
  if (!evidence || !quote.trim() || !value.trim() || !subject.trim() || !evidence.text.includes(quote)) return false;
  if (quote.length > 600 || !quote.includes(subject) || !quote.includes(period)) return false;
  if (quote.replace(/[。！？.!?]+$/, '').match(/[。！？\n]|[!?](?:\s|$)/u)) return false;
  // A number must belong to the field and clause that the learner will see. Work
  // against full-source numeric tokens so a clipped quote cannot turn 12% into 1.
  const number=/[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?/gu;
  const fullNumbers=new Map(Array.from(evidence.text.matchAll(number),t=>[t.index,t[0]]));
  const clauses=[...quote.matchAll(/(?:[^，；;,]|,(?=\d{3}(?:[^\d]|$)))+/gu)];
  for(let start=evidence.text.indexOf(quote);start>=0;start=evidence.text.indexOf(quote,start+1)){
    for(const [i,part] of clauses.entries()){
      const clause=part[0],at=start+part.index;
      if(!clause.includes(subject)||(period&&!clause.includes(period)&&clauses[i-1]?.[0].trim()!==period))continue;
      const fieldStart=clause.indexOf(subject),timeStart=period?clause.indexOf(period):-1;
      const measures=[...clause.matchAll(number)].filter(t=>
        !(t.index>=fieldStart&&t.index<fieldStart+subject.length) &&
        !(timeStart>=0&&t.index>=timeStart&&t.index<timeStart+period.length));
      if(measures.length!==1||measures[0][0]!==value||fullNumbers.get(at+measures[0].index)!==value)continue;
      const end=at+measures[0].index+value.length;
      if(end+unit.length>at+clause.length || !evidence.text.startsWith(unit,end))continue;
      const percent=/^(?:个百分点|百分点|[%％‰])/u.exec(evidence.text.slice(end));
      if(!percent||percent[0]===unit)return true;
    }
  }
  return false;
}

export function checkProposal(snapshot, candidate) {
  if (!candidate || typeof candidate.text !== 'string' || !candidate.text.trim()) throw Error('建议缺少正文');
  if (!Array.isArray(candidate.refs) || !Array.isArray(candidate.facts)) throw Error('建议缺少出处字段');
  const allowed = new Set([...snapshot.evidence, ...snapshot.views].map(s => s.id));
  if (candidate.refs.some(id => !allowed.has(id))) throw Error('引用不存在');
  if (candidate.facts.some(f => !verifyFact(snapshot,f))) throw Error('数字、单位或引文与原文不一致');
  if (candidate.kind !== snapshot.mode) throw Error('建议类型与本轮任务不一致');
  if (candidate.kind === 'facts' && !candidate.facts.length) throw Error('没有可核验的事实');
  if (candidate.kind === 'explain' && candidate.refs.some(id=>!snapshot.evidence.some(e=>e.id===id))) throw Error('请引用本轮原文');
  if (candidate.kind === 'link' && candidate.refs.length>3) throw Error('请保留至多三条关联');
  if (candidate.kind === 'link' && candidate.refs.some(id => !snapshot.views.some(v=>v.id===id && v.materialId!==snapshot.materialId))) throw Error('关联必须来自其他材料的本人批注');
  if (candidate.kind === 'draft' && (!snapshot.reply?.trim() || !candidate.refs.length || candidate.refs.some(id=>!snapshot.selectedRefs?.includes(id)))) throw Error('形成草稿需要本人的回应及已选出处');
  return {kind:candidate.kind,text:candidate.text.trim(),refs:[...new Set(candidate.refs)],facts:candidate.facts};
}
