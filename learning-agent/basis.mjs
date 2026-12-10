// Traverse the saved Literature links of one permanent card in this turn's vault snapshot.
const PAGE_SIZE = 4;

function basisRecord(note) {
  const text=note.text??'', quotes=note.quotes??[];
  return {
    id:note.id, kind:'literature', title:note.title, chapter:note.chapter, version:note.version,
    ...(note.materialId?{materialId:note.materialId}:{}),
    text:text.slice(0,1200), quotes:quotes.slice(0,3).map(quote=>quote.slice(0,400)),
    ...(text.length>1200 || quotes.length>3 || quotes.some(q=>q.length>400)?{truncated:true}:{}),
    ...(!text && quotes.length?{attribution:'仅原文摘录，没有本人的观点'}:{})
  };
}

export function readBasis(notes, id, offset = 0) {
  const cards = notes.filter(note => note.id === id);
  if (cards.length !== 1 || cards[0].kind !== 'permanent')
    throw Error('请先定位到唯一的一条永久观点。');
  const card = cards[0], seen = new Set();
  const links = (card.basis ?? []).filter(link => {
    if (!link.id) return true;
    if (seen.has(link.id)) return false;
    seen.add(link.id);
    return true;
  });
  if (!Number.isInteger(offset) || offset < 0 || offset % PAGE_SIZE || (offset && offset >= links.length))
    throw Error('请使用返回的 nextOffset 继续查阅依据。');

  const records = [], unresolved = [];
  for (const link of links.slice(offset, offset + PAGE_SIZE)) {
    const targets = link.id ? notes.filter(note => note.id === link.id) : [];
    if (targets.length !== 1 || targets[0].kind !== 'literature') {
      unresolved.push({label:link.label, reason:targets.length > 1 ? '目标不唯一' : targets.length ? '目标类型不是 Literature' : '未定位到 Literature 条目'});
      continue;
    }
    records.push(basisRecord(targets[0]));
  }
  const end = offset + PAGE_SIZE;
  return {cardId:id,cardTitle:card.title,cardVersion:card.version,total:links.length,offset,
    ...(end < links.length ? {nextOffset:end} : {}),records,unresolved};
}

// A narrow guard for explicit saved-evidence requests, including paraphrases.
// Tool selection for other wordings remains available in the agent's normal routing.
const pairReference=/[这那](?:两|2)[张条个](?:永久)?(?:卡|观点|判断|结论)|(?:刚才|刚刚|上轮|上一轮|上面|前面).{0,6}(?:两[张条个]|二者|两者|它们)|\b(?:these|those|previous) two (?:cards|claims)\b/i;
const discoveryOrEdit=/推荐|候选|潜在|尚未采用|值得引用|可(?:以)?作为|能否用作|可否用作|补充|添加|移除|删除|替换|写入|新增|修改|加[为入到进]|补[为入进上]|\b(?:add|remove|recommend|suggest|replace|update)\b/i;

// A prior pair identifies the objects only. An imperative still has to ask
// to inspect saved evidence, rather than discover a new connection or edit it.
export function requestsPairRefresh(question,previousPair) {
  return Array.isArray(previousPair) && previousPair.length===2 && new Set(previousPair).size===2 &&
    pairReference.test(question) && !discoveryOrEdit.test(question) &&
    /依据|出处|(?:采用|采纳|引用)的?(?:记录|Literature)|\b(?:sources?|evidence)\b/i.test(question) &&
    /复[查核]|核[对实]|对照|重读|回[查顾看]|列[举出明]|再[看读查]|照录|抄[录写]|给[出我]|查[看阅证]|逐[条字]|\b(?:recheck|compare|show|list|reread)\b/i.test(question);
}

export function requestsSavedBasis(question, focused = false, notes = [], previousPair) {
  if(requestsPairRefresh(question,previousPair))return true;
  const clauses=String(question).split(/[，,\n]|(?<=[。！？?；;])/);
  return clauses.some(text=>{
    const lookup=/[?？]|哪些|什么|哪里|哪[一两几条篇]|打开|查[看阅找证]|查(?=\s*(?:\[?N-|《))|回[到查顾]|追溯|列出|找到|从哪|找出|what|which|show|open|trace/i.test(text);
    const newOrChanged=/推荐|潜在的|尚未采用|值得引用|可(?:以)?作为|加[为入到进]|补[为入进上]|设[为成]|添[为入]|添加|补充|移除|删[除掉]|去掉|替换|写入|新增|修改|能否用作|可否用作|\b(?:add|remove|recommend|suggest|replace|update|possible sources)\b/i.test(text);
    if(!lookup || newOrChanged)return false;
    const savedLinks=/(?:采用|采纳|援引|引用|选作|选为|作为依据).{0,14}(?:记录|笔记|批注|材料|文献|Literature|依据)|(?:adopted|cited|linked)\s+(?:notes?|records?|literature|sources?)/i.test(text);
    const card=/永久(?:笔记|卡片?|观点)|[这该此那](?:两|2)?[条张个项](?:卡|观点|判断|结论)|我(?:之?前|自己)?的(?:判断|观点)|\bN-[a-f0-9]+\b|(?:this|the|my|permanent|these two|those two)\s+(?:claim|card|note)/i.test(text);
    const attachment=focused && /所选|选中|附件|附上|^\s*(?:请问)?(?:依据|出处|来源)/.test(text);
    const mentionsBasis=/依据|出处|来源|根据什么|根据哪|based on|sources?|evidence|basis/i.test(text);
    return savedLinks || mentionsBasis && (card || attachment || notes.some(n=>n.kind==='permanent' && n.title && text.includes(n.title)));
  });
}

export function basisTarget(turn, hasHistory, previousPair) {
  const question=turn.question;
  if (!requestsSavedBasis(question, !!turn.focusedCardId,turn.notes,previousPair)) return {};
  const cards=(turn.notes ?? []).filter(n=>n.kind==='permanent');
  const ids=new Set(Array.from(question.matchAll(/\bN-[a-f0-9]+\b/gi),m=>m[0].toLowerCase()));
  const quoted=new Set(Array.from(question.matchAll(/《([^《》]+)》/g),m=>m[1].trim()));
  const outside=question.replace(/《[^《》]+》/g,' ');
  for(const [,title,id] of question.matchAll(/《([^《》]+)》\s*\[(N-[a-f0-9]+)\]/gi)){
    if(!cards.some(c=>c.id.toLowerCase()===id.toLowerCase() && c.title===title.trim()))return {ambiguous:true};
  }
  const named=cards.filter(c=>ids.has(c.id.toLowerCase()));
  const explicit=named.length>0 || cards.some(c=>quoted.has(c.title));
  const titles=new Map();
  for(const card of cards){
    if(!card.title || !(explicit?quoted.has(card.title):outside.includes(card.title)))continue;
    const group=titles.get(card.title)??[];
    group.push(card);
    titles.set(card.title,group);
  }
  for(const [title,group] of titles){
    if(group.some(c=>named.includes(c)))continue;
    const selected=group.length===1?group[0]:group.find(c=>c.id===turn.focusedCardId);
    if(selected)named.push(selected);
    else return {ambiguous:true,title,candidates:group.map(c=>c.id)};
  }
  if(named.length===1)return {id:named[0].id};
  if(explicit && named.length>1)return {ids:named.map(c=>c.id)};
  if(!named.length && ids.size)return {ambiguous:true};
  if(!named.length && pairReference.test(question)){
    if(!quoted.size && !turn.evidence?.length && !turn.focusedCardId && hasHistory && Array.isArray(previousPair) &&
      previousPair.length===2 && new Set(previousPair).size===2 && previousPair.every(id=>cards.filter(c=>c.id===id).length===1))
      return {ids:previousPair};
    return {ambiguous:true,pair:true};
  }
  const refersToSelection=/[这该此那][条张个篇]|所[选附]|附上|选中|\bthis (?:card|claim|note)\b/i.test(question);
  if(named.length===0 && refersToSelection && turn.focusedCardId && cards.some(c=>c.id===turn.focusedCardId))
    return {id:turn.focusedCardId};
  if(!named.length && quoted.size)return {ambiguous:true};
  if(!named.length && /(?:刚才|刚刚|刚|上次).{0,6}(?:保存|存下|写入|新建|建好|改过|修订)/u.test(question) && turn.previousActions?.length){
    const saved=turn.previousActions.filter(action=>action.status==='saved');
    const [last]=saved;
    return saved.length===1 && last.id && cards.some(card=>card.id===last.id)?{id:last.id}:{ambiguous:true};
  }
  const bareReference=!question.replace(/请|我想知道|帮我|查一下|看看|打开|列出|追溯|查查|[这该此那][条张个篇]|观点|判断|卡片|永久笔记|永久卡|的|采用[的了]?|依据|出处|来源|有哪些|什么|是哪|哪[几两]条|哪些|是|记录|笔记|来自|哪里|Literature|呢|[\s？?。！!]/gi,'');
  if(!named.length && !hasHistory && !turn.evidence?.length && bareReference){
    const only=turn.project?.cards.length===1 && !turn.project.unavailableCards?.length && turn.project.cards[0];
    return only?{id:only.id}:{ambiguous:true};
  }
  return {};
}

export function basisCardIds(target) {
  return target?.ids ?? (target?.id ? [target.id] : undefined);
}

export function requestsBasisText(question) {
  return /逐字|原样|一字不差|照录|照抄|verbatim|word.for.word/i.test(question) &&
    /思考|记录|摘录|引文|原[话句]|想法|literature|quotes?|reader.?s? notes?/i.test(question);
}

export function mergeReadRanges(ranges) {
  const merged=[];
  for(const [start,end] of [...ranges].sort((a,b)=>a[0]-b[0])){
    const last=merged.at(-1);
    if(last && start<=last[1])last[1]=Math.max(last[1],end);
    else merged.push([start,end]);
  }
  return merged;
}

// A verbatim follow-up about a confirmed pair can be completed by the host
// if DSH skipped a card. Read current pages; never reuse last turn's children.
export function refreshBasisPages(notes,ids,recall={searches:[],read:[]}) {
  const basis=[...(recall.basis??[])],versions=[...(recall.basisVersions??[])],read=new Set(recall.read);
  const partial=new Map((recall.partial??[]).map(p=>[p.id,p]));
  for(const id of ids){
    if(basis.some(t=>t.cardId===id && !t.remaining))continue;
    const pages=[];
    let offset=0;
    do {
      const page=readBasis(notes,id,offset);
      pages.push(page);
      offset=page.nextOffset;
    } while(offset!==undefined);
    const records=pages.flatMap(page=>page.records),children=records.map(r=>r.id);
    const trace={cardId:id,read:children,unresolved:pages.reduce((sum,page)=>sum+page.unresolved.length,0),
      total:pages[0].total,remaining:0,via:'host'};
    const version={cardId:id,version:pages[0].cardVersion,children:records.map(({id,version})=>({id,version})),via:'host'};
    for(const [array,item] of [[basis,trace],[versions,version]]){
      const index=array.findIndex(entry=>entry.cardId===id);
      if(index<0)array.push(item);else array[index]=item;
    }
    // Opening a card's link list does not read the rest of its body. Bound
    // the viewer's receipts to the prefixes actually delivered for each child.
    if(!read.has(id))partial.set(id,{id,ranges:[],quoteLengths:[]});
    read.add(id);
    for(const record of records){
      const old=partial.get(record.id);
      if(record.truncated && (!read.has(record.id) || old)){
        const ranges=[...old?.ranges??[]];
        if(record.text)ranges.push([0,record.text.length]);
        const lengths=[...old?.quoteLengths??[]];
        record.quotes.forEach((q,i)=>lengths[i]=Math.max(lengths[i]??0,q.length));
        partial.set(record.id,{id:record.id,ranges:mergeReadRanges(ranges),quoteLengths:lengths});
      }else if(!record.truncated)partial.delete(record.id);
      read.add(record.id);
    }
  }
  return {...recall,read:[...read],partial:[...partial.values()],basis,basisVersions:versions};
}

// A citation in a multi-card answer belongs to its own card heading. A shared
// Literature must appear under both headings if both cards have adopted it.
function answerGroups(answer, traces) {
  const parents=new Map(traces.map(trace=>[trace.cardId,trace]));
  const groups=new Map();
  let group;
  for(const line of String(answer).split(/\r?\n/)){
    const ids=line.match(/\bN-[a-f0-9]+\b/gi)??[];
    const headings=ids.filter(id=>parents.has(id));
    if(/^ {0,3}#{1,6}\s/.test(line) && headings.length){
      const [id]=headings;
      if(ids.length!==1 || groups.has(id))return;
      group={trace:parents.get(id),seen:new Set(),interpretation:''};
      groups.set(id,group);
      continue;
    }
    if(ids.some(id=>!group?.trace.read.includes(id)))return;
    for(const id of ids)group.seen.add(id);
    const interpretation=/^解读[：:]\s*(.+)$/.exec(line);
    if(group && interpretation)group.interpretation=interpretation[1];
  }
  if(groups.size!==parents.size || [...groups.values()].some(g=>g.trace.read.some(id=>!g.seen.has(id))))return;
  return groups;
}

export function basisNeedsVerification(answer, recall, requested, target = {}) {
  const traces = recall?.basis ?? [];
  if (target.ambiguous) return traces.length > 0;
  const ids=basisCardIds(target);
  if (ids && (traces.some(trace=>!ids.includes(trace.cardId)) || ids.some(id=>!traces.some(trace=>trace.cardId===id))))return true;
  if (!traces.length) return requested;
  if(traces.length>1 && !answerGroups(answer,traces))return true;
  const cited = new Set(String(answer).match(/\bN-[a-f0-9]+\b/gi) ?? []);
  if(requested) {
    const eligible=new Set(traces.flatMap(trace=>[trace.cardId,...trace.read]));
    if([...cited].some(id=>!eligible.has(id)))return true;
  }
  return traces.some(trace => trace.remaining || trace.read.some(id => !cited.has(id)));
}

export function verifiedManualBasis(turn, recall, target) {
  if (!recall || recall.basis?.length || target.ambiguous) return;
  const seen = new Set(recall.read);
  const ids=basisCardIds(target);
  const parents = turn.notes.filter(n => n.kind==='permanent' && seen.has(n.id) && (!ids || ids.includes(n.id)));
  if (parents.length !== 1) return;
  const id = parents[0].id, children = [];
  const laterReads = new Set(recall.read.slice(recall.read.indexOf(id)+1));
  let offset = 0, total;
  do {
    const page = readBasis(turn.notes,id,offset);
    total=page.total;
    if (!total || page.unresolved.length || page.records.some(r=>!laterReads.has(r.id))) return;
    if(requestsBasisText(turn.question) && page.records.some(record=>{
      const parts=recall.partial?.find(p=>p.id===record.id);
      if(!parts)return false;
      const sawText=!record.text || parts.ranges.some(([start,end])=>start===0 && end>=record.text.length);
      return !sawText || record.quotes.some((q,i)=>(parts.quoteLengths[i]??0)<q.length);
    }))return;
    children.push(...page.records.map(({id,version})=>({id,version})));
    offset=page.nextOffset;
  } while(offset!==undefined);
  recall.basis=[{cardId:id,read:children.map(r=>r.id),unresolved:0,remaining:0,total}];
  recall.basisVersions=[{cardId:id,version:parents[0].version,children,via:'learning_read_note'}];
}

// On an incomplete or unsupported model answer, report only the confirmed traversal.
export function basisSummary(recall, notes, target, answer, verbatim=false) {
  const traces=new Map((recall?.basis??[]).map(trace=>[trace.cardId,trace]));
  const ids=basisCardIds(target)??[...traces.keys()];
  if (!ids.length) return '本轮尚未核实要追溯的永久观点及其依据。请提供卡片标题或选中这条观点。';
  const catalog = new Map(notes.map(note=>[note.id,note]));
  const multiple=ids.length>1;
  const groups=multiple && answer ? answerGroups(answer,[...traces.values()]) : undefined;
  return ids.map(id => {
    const heading = '《'+catalog.get(id).title+'》的已采用依据';
    const trace=traces.get(id);
    if(!trace)return heading+'本轮尚未核实。';
    const label=multiple?'### '+heading+' ['+id+']':heading;
    if (!trace.total) return label+'为空。';
    const lines = [label+'：'];
    // Show exactly the receipt's excerpts (including readBasis truncation),
    // never an unread tail or a quote supplied in the model's prose.
    if(multiple || verbatim){
      for(const child of trace.read){
        const record=basisRecord(catalog.get(child));
        lines.push('- ['+record.id+'] '+record.title);
        if(record.text)lines.push('  本人记录：'+record.text.replace(/\n/g,'\n  '));
        for(const quote of record.quotes)lines.push('  已存摘录：'+quote.replace(/\n/g,'\n  '));
        if(record.attribution)lines.push('  '+record.attribution);
        if(record.truncated)lines.push('  本次查阅只返回了部分文字。');
      }
      const interpretation=multiple ? groups?.get(id)?.interpretation :
        String(answer??'').split(/\r?\n/).find(line=>/^解读[：:]/.test(line))?.slice(3).trim();
      if(interpretation)lines.push('解读：'+interpretation);
    }else for(const child of trace.read)lines.push('- '+catalog.get(child).title+' ['+child+']');
    if (trace.unresolved) lines.push(trace.unresolved+' 条已保存的链接未能定位到唯一的 Literature。');
    if (trace.remaining) lines.push('另有 '+trace.remaining+' 条链接本轮尚未查阅。');
    if(trace.via==='host')lines.push('本轮由工作台直接核对了这张卡的链接。');
    return lines.join('\n');
  }).join('\n\n');
}
