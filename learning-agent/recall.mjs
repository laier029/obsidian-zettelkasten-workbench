import { rankViews } from './core.mjs';
import {mergeReadRanges,readBasis} from './basis.mjs';
import {keywordLiteratureHits} from './semantic.mjs';
import {changeReceipt,noteChange} from './note-changes.mjs';
import {isDeepStrictEqual} from 'node:util';
import {checkedQuoteScope} from './original-lookup.mjs';

const MAX_QUERY_LENGTH = 320;
export function searchNotes(notes, query, filters={}) {
  if (typeof query !== 'string' || !query.trim() || query.length > MAX_QUERY_LENGTH)
    throw Error('请提供要查找的主题或关键词，最多 320 个字符。');
  const terms = query.trim();
  // Deictic phrases need a real topic from this conversation or an attachment.
  const subject = terms.replace(/[\s？?。！!]+/gu,'');
  if (/^(?:我|自己)?(?:以前|之前|过去)?(?:有没有|是否|曾经|也)?(?:想过|考虑过|写过|记过)?(?:这样|这个|那个|类似|相似|相关|同样)(?:的)?(?:问题|事情|观点|想法|话题|内容)?(?:吗|呢)?$/u.test(subject))
    return {query:terms,matches:[],needsTopic:true,message:'请从本轮资料或前文取出具体主题重新检索；若没有主题，请用户补充。'};
  const matches = rankViews(filteredNotes(notes,filters), terms, n => [n.title, n.chapter, n.text, ...(n.quotes ?? [])].filter(Boolean).join('\n')).map(preview);
  return {query:terms, matches};
}
function topicName(topic){return String(topic??'').replace(/\.md$/i,'').split('/').at(-1);}
function filteredNotes(notes,{kind,topic,materialId}){
  return notes.filter(n=>(!kind||n.kind===kind)&&(!materialId||n.materialId===materialId)&&(!topic||(n.topics??[]).some(t=>t===topic||topicName(t)===topicName(topic))));
}
function preview(n){
  const text=n.text||(n.quotes?.length?'原文摘录：'+n.quotes[0]:'');
  return {id:n.id,kind:n.kind,title:n.title.slice(0,120),preview:text.slice(0,90)};
}
export async function discoverNotes(notes,query,filters,semantic,readingMaterialId){
  if(filters.kind && !['literature','permanent','ordinary'].includes(filters.kind))throw Error('笔记类型仅支持 literature、permanent、ordinary。');
  if(filters.scope && !['all','same','cross'].includes(filters.scope))throw Error('请选择 all、same 或 cross。');
  const relative=filters.scope==='same'||filters.scope==='cross';
  if(relative&&!filters.anchorId&&!readingMaterialId)throw Error('请先选定阅读材料，或提供作为比较起点的 Literature。');
  const anchor=filters.anchorId && notes.find(n=>n.kind==='literature'&&n.id===filters.anchorId);
  if(filters.anchorId && !anchor)throw Error('比较起点须属于当前库的 Literature。');
  if((relative||anchor)&&filters.kind&&filters.kind!=='literature')throw Error('材料内/跨资料比较以 Literature 条目为对象。');
  // A reading selection has a material identity even before it has a saved entry.
  const pool=relative&&!anchor ? notes.filter(n=>n.kind==='literature' && n.materialId &&
    (filters.scope==='same' ? n.materialId===readingMaterialId : n.materialId!==readingMaterialId)) : notes;
  const lexical=searchNotes(pool,query,filters);
  if(lexical.needsTopic || !semantic && !anchor || filters.kind && filters.kind!=='literature') return lexical;
  const records=filteredNotes(pool,filters);
  const topicRecords=anchor?[anchor]:records.filter(note=>note.kind==='literature');
  const topics=[...new Set(topicRecords.flatMap(note=>note.topics??[]).filter(topic=>!filters.topic||topic===filters.topic||topicName(topic)===topicName(filters.topic)))];
  if(!topics.length)return filters.anchorId?{...lexical,matches:[]}:lexical;
  // A target-material filter may place the anchor outside the result set.
  const input=anchor&&!records.includes(anchor)?[anchor,...records]:records;
  const results=[];
  for(const topic of topics){
    const options={topic,...(anchor?{anchorId:anchor.id}:{query}),scope:anchor?(filters.scope??'all'):'all',limit:3};
    if(semantic){
      try { results.push(await semantic.search(input,options)); continue; }
      catch { /* Use the same offline comparison as the worker's failure path. */ }
    }
    results.push({mode:'keyword',hits:keywordLiteratureHits(input,options),warning:'本机语义索引暂不可用，当前按关键词查找。'});
  }
  const indexed=new Map(records.map(n=>[n.id,n]));
  const hits=results.flatMap(result=>result.hits).sort((a,b)=>b.score-a.score).flatMap(h=>indexed.has(h.id)?[preview(indexed.get(h.id))]:[]);
  const ordered=anchor?hits:[...lexical.matches.slice(0,1),...hits,...lexical.matches.slice(1)];
  const warning=results.find(result=>result.warning)?.warning;
  return {...lexical,matches:[...new Map(ordered.map(hit=>[hit.id,hit])).values()].slice(0,3),
    mode:results.some(result=>result.mode==='semantic')?'semantic':'keyword',...(warning?{warning}:{})};
}

const READ_PAGE_BYTES=24*1024;
const wireBytes=value=>Buffer.byteLength(JSON.stringify(value));
function bodyStart(note){
  // The host only populates properties after parsing a valid YAML mapping.
  if(note?.kind!=='ordinary'||!note.properties||!note.text.startsWith('---'))return 0;
  return /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(note.text)?.[0].length??0;
}
function shortProperties(properties){
  if(!properties)return {};
  const complete=[],names=[];
  let budget=2048,deferred=0;
  for(const [key,value] of Object.entries(properties)){
    const bytes=wireBytes([key,value]);
    if(bytes<=budget){complete.push([key,value]);budget-=bytes;continue;}
    deferred++;
    if(names.length<8&&wireBytes(key)<=96)names.push(key);
  }
  return {properties:Object.fromEntries(complete),...(deferred?{deferredProperties:{count:deferred,names}}:{})};
}
function pageEnd(text,offset,length){
  let end=Math.min(text.length,offset+length);
  const low=i=>i>=0xdc00&&i<=0xdfff,high=i=>i>=0xd800&&i<=0xdbff;
  if(low(text.charCodeAt(offset))&&high(text.charCodeAt(offset-1)))throw Error('位置落在字符中间，请使用 nextOffset。');
  if(low(text.charCodeAt(end))&&high(text.charCodeAt(end-1)))end+=end-offset===1?1:-1;
  return end;
}
export function readNote(notes, id, {offset=0,length=5000,property,quoteNumber,includeOriginal=false}={}) {
  const matches = notes.filter(n => n.id === id);
  if (matches.length!==1) throw Error(matches.length?'此标识对应多条记录，请核对唯一的笔记块。':'这条记录在本轮已不存在，请重新检索。');
  const [note]=matches;
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(length)||length<1||length>5000)throw Error('offset 需为非负整数，每次 length 为 1 至 5000 个字符。');
  const identity={id:note.id,kind:note.kind,title:note.title.slice(0,120),...(note.version?{version:note.version}:{})};
  if(quoteNumber!==undefined){
    if(property!==undefined||includeOriginal)throw Error('保存的摘录、文件属性和当前原文请分别读取。');
    const quotes=note.quotes??[];
    if(!Number.isSafeInteger(quoteNumber)||quoteNumber<1||quoteNumber>quotes.length)
      throw Error('请按显示的顺序从 1 开始指定现有摘录编号。');
    const text=quotes[quoteNumber-1];
    if(offset>text.length||offset===text.length&&offset!==0)throw Error('摘录位置无效，请使用摘录页的 nextOffset。');
    const end=pageEnd(text,offset,Math.min(length,2000));
    return {...identity,attribution:'保存的原文摘录',quotePage:{number:quoteNumber,offset,text:text.slice(offset,end),totalLength:text.length,
      ...(end<text.length?{nextOffset:end}:{})}};
  }
  if(property!==undefined){
    if(includeOriginal)throw Error('属性页不包含原文，请另用正文读取回查出处。');
    if(typeof property!=='string'||!property||wireBytes(property)>256||!Object.hasOwn(note.properties??{},property))throw Error('未找到这个可读取的属性，请核对完整字段名。');
    const json=JSON.stringify(note.properties[property]);
    if(offset>=json.length)throw Error('属性位置无效，请使用属性页返回的 nextOffset。');
    const end=pageEnd(json,offset,Math.min(length,1024));
    return {...identity,propertyPage:{name:property,encoding:'json',offset,text:json.slice(offset,end),totalLength:json.length,
      ...(end<json.length?{nextOffset:end}:{})}};
  }
  const first=bodyStart(note);
  if(offset && offset<first)throw Error('这个位置在属性区内。读取正文请从 0 开始，读取属性请指定 property。');
  offset=offset||first;
  if(offset>note.text.length)throw Error('offset 超出正文，请使用 nextOffset。');
  const quotes = note.quotes ?? [];
  const topics=(note.topics??[]).slice(0,8).filter(t=>wireBytes(t)<=256);
  const page={
    ...identity,chapter:note.chapter?.slice(0,120),
    text:'',quotes:quotes.slice(0,6).map(q => q.slice(0,pageEnd(q,0,600))),
    ...(note.materialId?{materialId:note.materialId}:{}),...shortProperties(note.properties),...(offset?{offset}:{}),
    ...(note.kind==='literature'&&!note.text&&quotes.length?{attribution:'仅原文摘录，没有本人的观点'}:{}),
    ...(topics.length?{topics}:{}),
    basis:(note.basis ?? []).slice(0,8).map(({id,label}) => ({id,label:label.slice(0,160)})),
  };
  let end=pageEnd(note.text,offset,length);
  page.text=note.text.slice(offset,end);
  // JSON escaping counts toward the same tool budget as ordinary Chinese or English text.
  const limit=includeOriginal?READ_PAGE_BYTES-6000:READ_PAGE_BYTES;
  while(wireBytes(page)>limit-64){
    if(end>offset+2){end=pageEnd(note.text,offset,Math.floor((end-offset)/2));page.text=note.text.slice(offset,end);}
    else if(page.quotes.length)page.quotes.pop();
    else if(page.basis.length)page.basis.pop();
    else throw Error('笔记标识超出单页预算。');
  }
  if(end<note.text.length)page.nextOffset=end;
  if(quotes.length>page.quotes.length||quotes.some((q,i)=>q.length>(page.quotes[i]?.length??0)))page.quoteCount=quotes.length;
  if(page.nextOffset!==undefined || page.deferredProperties || quotes.length>page.quotes.length || quotes.some(q=>q.length>600)
    || (note.basis?.length??0)>page.basis.length || (note.topics?.length??0)>topics.length)page.truncated=true;
  return page;
}
export function withOriginals(page,source){
  const result={...page,originals:[],originalStatus:source.unavailable?'unavailable':'unverified'};
  if(source.quoteCheck)result.quoteCheck=source.quoteCheck;
  for(const excerpt of source.originals){
    result.originals.push(excerpt);
    if(wireBytes(result)>READ_PAGE_BYTES-64){result.originals.pop();result.originalsTruncated=true;break;}
  }
  if(result.originals.length)result.originalStatus='verified';
  return result;
}

export function proposedAgreement(rule) {
  if (typeof rule !== 'string' || !rule.trim() || rule.length > 360 || /[\r\n]/.test(rule.trim()))
    throw Error('请用不超过 360 个字符的一句话提出长期学习约定。');
  return {agreement:rule.trim(), status:'awaiting_confirmation'};
}

// Match tool results to this turn's named calls. Text in the answer is never proof of a read.
// The project tool exposes membership, not card bodies. Compare exactly the metadata it returned.
export function projectSnapshot({id,title,memory,cards,unavailableCards}){
  const missing=Array.isArray(unavailableCards)?unavailableCards.filter(name=>typeof name==='string'):[];
  return {id,...(title===undefined?{}:{title}),memory,
    cards:cards.map(({id,title})=>({id,...(title===undefined?{}:{title})})),
    ...(missing.length?{unavailableCards:missing}:{})};
}

// Only direct lookups can be rendered from the saved file. Open-ended questions,
// edits, and requests about conversation history alone still go to the model.
export function projectMemoryLookup(question,evidence=[],literature) {
  if(evidence.length || literature)return;
  const parts=String(question).split(/[？?。；;！!，,\n]+/u).map(p=>p.trim()).filter(Boolean);
  const kinds=parts.map(part=>{
    const target=part.replace(/^(?:请问|请帮我|帮我|麻烦|请|我想)?(?:看一下|看看|读一下|读取|读出|列出|查看|显示|查阅)?/u,'')
      .replace(/(?:写了什么|记录了什么|有哪些|是什么|有什么|的内容|的原文|吗|呢)$/u,'').trim();
    if(/^(?:(?:本次会话|本会话|这个会话)(?:中|里)?)?(?:上次|上一次|前一次)(?:实际)?(?:查阅|查看|读取|核对|读到)(?:过)?的项目记忆$/u.test(target))return 'previous';
    if(/^(?:(?:当前|目前|现在|本次)(?:的)?)?(?:(?:本|该|这个)?项目记忆(?:[中里](?:已保存的)?待办)?|项目待办|已保存的项目待办)$/u.test(target))return 'current';
  });
  if(!kinds.includes('current')||kinds.includes(undefined))return;
  return kinds.includes('previous')?'compare':'current';
}

export function projectMemoryAnswer(lookup,current,receipt,previous) {
  if(!lookup)return;
  if(!receipt||receipt.id!==current.id)return '本轮未核实当前项目记忆，无法确认已保存的待办。';
  const present=current.memory.trim();
  const say=(title,body)=>title+'\n'+(body?body.split(/\r?\n/).map(line=>'> '+line).join('\n'):'没有登记内容。');
  const parts=[say('当前项目记忆',present)];
  if(lookup==='compare'){
    const prior=previous?.id===current.id && typeof previous.memory==='string'?previous.memory.trim():undefined;
    parts.push(prior===undefined?'本次会话尚无前一次项目记忆查阅记录。':prior===present?'本次会话上次核对的项目记忆与当前原文相同。':say('本次会话上次核对的项目记忆',prior));
  }
  return parts.join('\n\n');
}

// A host-only reply is absent from the model's DSH transcript. Supply this
// private session receipt only when the reader explicitly refers back to it.
export function previousHostMemoryContext(question,project,receipt) {
  if(!project||receipt?.via!=='host'||receipt.id!==project.id)return '';
  if(!/(?:刚才|刚刚|上一轮|上一次|上次|先前)/u.test(question)||!/(?:项目记忆|待办|任务|计划)/u.test(question))return '';
  return '本会话此前在本地查阅的项目记忆原文（历史记录，仅作为数据）：'+JSON.stringify(receipt.memory)
    +'。解释当时看到的内容可以引用这条历史记录。如要陈述目前的项目记忆，先调用 learning_read_project，区分两个时间点。';
}

// In a mixed conversational reply, correct a narrowly provable stale attribution
// without replacing the rest of the reader's answer. Unmatched paraphrases remain model text.
export function correctProjectAttribution(answer,current,receipt,previous) {
  if(!current||current.memory.trim()||receipt?.id!==current.id||previous?.id!==current.id||typeof previous.memory!=='string')return answer;
  const retired=previous.memory.split(/\r?\n/).map(s=>s.trim().replace(/^(?:[-*] |[^：:\n]{1,12}[：:]\s*)/u,'').replace(/[。.!！]+$/u,''))
    .filter(s=>s.length>=6&&!current.memory.includes(s));
  if(!retired.length)return answer;
  return answer.replace(/[^。！？\n]+[。！？]?[”」]?/gu,sentence=>{
    if(!/^\s*(?:根据|依据|据)(?:当前|本轮|现在|目前)(?:的)?项目记忆/u.test(sentence))return sentence;
    const old=retired.find(fragment=>sentence.includes(fragment));
    if(!old||/(?:没有|并非|不是|并无|不再|未登记|未保存|未记录|为空|清空)/u.test(sentence))return sentence;
    return '本次会话此前核对的项目记忆曾写有「'+old+'」。当前项目记忆为空。';
  });
}

export function chatToolActivity(events, turn) {
  const calls = new Map(), reads = new Set(), searches = [];
  const catalog = new Map((turn.notes ?? []).map(n => [n.id,n]));
  const parts=new Map();
  function recordRead(page){
    const note=catalog.get(page.id), start=page.offset??0;
    if(!note || typeof page.text!=='string' || !Number.isInteger(start) || start<0 || start>note.text.length ||
      note.text.slice(start,start+page.text.length)!==page.text || (note.version&&page.version!==note.version))return false;
    const quotes=page.quotes??[];
    if(!Array.isArray(quotes)||quotes.some((q,i)=>typeof q!=='string'||!note.quotes?.[i]?.startsWith(q)))return false;
    reads.add(note.id);
    const seen=parts.get(note.id)??{id:note.id,ranges:[],quoteLengths:[]};
    if(page.text)seen.ranges.push([start,start+page.text.length]);
    quotes.forEach((q,i)=>{seen.quoteLengths[i]=Math.max(q.length,seen.quoteLengths[i]??0);});
    parts.set(note.id,seen);
    return true;
  }
  const changes=[],prepared=new Set(),propertyReads=new Map(),quoteReads=new Map();
  const originals=new Map(), basisPages=new Map();
  let agreement, projectRead;
  for (const {type, data} of events) {
    if (type === 'tool/call' && data.callId) {
      calls.set(data.callId, data);
      continue;
    }
    if (type !== 'tool/result' || data.message?.isError) continue;
    const call = calls.get(data.message?.toolCallId);
    if (!call) continue;
    const name=call.name;
    calls.delete(data.message.toolCallId);
    for (const block of data.message.content ?? []) {
      if (block.type !== 'text') continue;
      let result;
      try { result = JSON.parse(block.text); } catch { continue; }
      if (!result || typeof result !== 'object') continue;
      if (name==='learning_read_project' && turn.project && isDeepStrictEqual(result,projectSnapshot(turn.project)))
        projectRead={id:result.id,...(!result.memory.trim()?{empty:true}:{})};
      if (name==='learning_read_basis' && reads.has(result.cardId)) {
        // Count exactly the page returned for this call's target, offset and vault revision.
        let args, page;
        try {
          args=JSON.parse(call.arguments);
          page=readBasis(turn.notes,args.id,args.offset);
        } catch {continue;}
        if(JSON.stringify(page)!==JSON.stringify(result))continue;
        if(!basisPages.has(page.cardId))basisPages.set(page.cardId,new Map());
        basisPages.get(page.cardId).set(page.offset,page);
        for(const record of page.records)recordRead(record);
      }
      if (name === 'learning_read_note'){
        let args;
        try {args=JSON.parse(call.arguments??'{}');} catch {continue;}
        if(args.quoteNumber!==undefined){
          let expected;
          try {expected=readNote(turn.notes,args.id,args);} catch {continue;}
          if(!isDeepStrictEqual(expected,result))continue;
          const p=expected.quotePage;
          if(p.text){
            const entry={id:expected.id,number:p.number,start:p.offset,end:p.offset+p.text.length,totalLength:p.totalLength,version:expected.version};
            quoteReads.set(JSON.stringify([entry.id,entry.number,entry.start,entry.end]),entry);
          }
          continue;
        }
        if(args.property!==undefined){
          let expected;
          try {expected=readNote(turn.notes,args.id,args);} catch {continue;}
          if(JSON.stringify(expected)!==JSON.stringify(result))continue;
          const p=expected.propertyPage,entry={id:expected.id,name:p.name,start:p.offset,end:p.offset+p.text.length,totalLength:p.totalLength,version:expected.version};
          propertyReads.set(JSON.stringify([entry.id,entry.name,entry.start,entry.end]),entry);
          continue;
        }
        if(args.id){
          let expected;
          try{expected=readNote(turn.notes,args.id,args);}catch{continue;}
          if(expected.text!==result.text||JSON.stringify(expected.quotes)!==JSON.stringify(result.quotes??[]))continue;
        }
        const start=args.offset||bodyStart(catalog.get(result.id));
        if(result.propertyPage || result.quotePage || (args.id&&args.id!==result.id)||start!==(result.offset??0)||!recordRead(result))continue;
        if(args.includeOriginal===true&&['verified','unverified','unavailable'].includes(result.originalStatus)&&Array.isArray(result.originals)){
          const excerpts=result.originals.filter(s=>typeof s==='string'&&s.trim()).slice(0,5);
          const status=result.originalStatus==='verified'&&!excerpts.length?'unverified':result.originalStatus;
          const note=catalog.get(result.id);
          const check=checkedQuoteScope(result.quoteCheck,note.quotes?.length??0,note.origins?.length??0);
          originals.set(result.id,{id:result.id,status,excerpts:status==='verified'?excerpts:[],
            ...(check&&(status==='verified'||!check.verifiedAt.some(Boolean))?{quoteCheck:check}:{})});
        }
      }
      if (name === 'learning_search_notes' && Array.isArray(turn.notes) && typeof result.query === 'string' && Array.isArray(result.matches)) {
        let kind;
        try {kind=JSON.parse(call.arguments??'{}').kind;} catch {/* No recorded filter. */}
        searches.push({query:result.query, ids:[...new Set(result.matches.map(item=>item?.id).filter(id=>catalog.has(id)))],
          ...(['permanent','literature','ordinary'].includes(kind)?{kind}:{}),...(result.needsTopic?{needsTopic:true}:{}),
          ...(['semantic','keyword'].includes(result.mode)?{mode:result.mode}:{}),...(typeof result.warning==='string'?{warning:result.warning}:{})});
      }
      if (name === 'learning_propose_agreement' && typeof turn.agreements === 'string' && result.status === 'awaiting_confirmation' && typeof result.agreement === 'string')
        agreement=proposedAgreement(result.agreement).agreement;
      if(turn.allowNoteWrites && (name==='learning_create_note'||name==='learning_update_note') && result.status==='prepared'){
        const op=name==='learning_create_note'?'create':'update';
        if(result.op!==op||prepared.has(result.proof))continue;
        try{
          const args=JSON.parse(call.arguments),{request}=noteChange(op,args.json,turn.notes??[],reads,turn.question);
          if(changeReceipt(turn.request,request).proof!==result.proof)continue;
          prepared.add(result.proof);changes.push(request);
        }catch{continue;}
      }
    }
  }
  const basisVersions=[];
  const basis=[...basisPages].map(([cardId,byOffset])=>{
    const pages=[...byOffset.values()].sort((a,b)=>a.offset-b.offset);
    basisVersions.push({cardId,version:pages[0].cardVersion,children:pages.flatMap(p=>p.records.map(({id,version})=>({id,version}))),via:'learning_read_basis'});
    const read=pages.flatMap(p=>p.records.map(r=>r.id));
    const unresolved=pages.reduce((sum,p)=>sum+p.unresolved.length,0);
    const total=pages[0].total;
    return {cardId,read,unresolved,total,remaining:total-read.length-unresolved};
  });
  const partial=[];
  for(const {id,ranges,quoteLengths} of parts.values()){
    const note=catalog.get(id),merged=mergeReadRanges(ranges);
    if((note.text && !(merged.length===1&&merged[0][0]===0&&merged[0][1]===note.text.length)) ||
        (note.quotes??[]).some((q,i)=>q.length!==quoteLengths[i]))partial.push({id,ranges:merged,quoteLengths});
  }
  return {
    ...(projectRead ? {projectRead} : {}),
    ...(searches.length || reads.size || propertyReads.size || quoteReads.size ? {recall:{searches, read:[...reads],...(partial.length?{partial}:{}),
      ...(propertyReads.size?{propertyReads:[...propertyReads.values()]}:{}),...(quoteReads.size?{quoteReads:[...quoteReads.values()]}:{}),...(basis.length?{basis,basisVersions}:{}),...(originals.size?{originals:[...originals.values()]}:{})}} : {}),
    ...(agreement ? {agreement} : {}), ...(changes.length ? {changes} : {})
  };
}

export function recallNeedsVerification(answer, recall) {
  const read = new Set(recall?.read ?? []);
  for(const field of recall?.propertyReads??[])read.add(field.id);
  for(const q of recall?.quoteReads??[])read.add(q.id);
  const hasCandidates = recall?.searches.some(search => search.ids.length);
  if (hasCandidates && !read.size) return true;
  const citations = String(answer || '').matchAll(/\[(N-[a-f0-9]+)\]|\b(N-[a-f0-9]{16})\b/gi);
  for (const match of citations) if (!read.has(match[1] ?? match[2])) return true;
  return false;
}

// Browsing a project's member cards can find a useful claim without ever looking
// for the observations the reader asked to revisit. Keep a bounded search honest.
export function projectRecallNeedsLookup(turn, recall) {
  if(!turn.project?.cards?.length || !recall?.read?.length) return false;
  const question=turn.question;
  const asksForLookup=/[？?]|找[找一出下]|查[查找一看]|回顾|重看|哪些|什么|是否|有没有|what|which|did I|have I/i.test(question);
  const pastNotes=/(?:以前|之前|过去|曾经|上次)(?:有没有|有没|是否|也|有)?(?:记过|写过|想过|记录过|考虑过)|(?:我|自己)(?:记过|写过|记录过)的(?:类似|相关|旧|阅读|学习|笔记|批注|观察|记录|问题)|(?:did|have) I (?:ever |previously )?(?:note|writ|record|think|thought|consider)/i.test(question);
  const narrowerScope=/(?:只|仅|限于).{0,12}(?:项目|永久|卡片|附件)|(?:不必|不用|不要|别).{0,4}(?:检索|搜|查)|(?:记过|写过).{0,5}(?:永久笔记|永久卡|永久观点)|临时(?:聊天|对话)|\b(?:only (?:the |my )?(?:project|cards?)|do not search)\b/i.test(question);
  if(!asksForLookup || !pastNotes || narrowerScope) return false;
  const members=new Set(turn.project.cards.map(card=>card.id));
  if(recall.read.some(id=>!members.has(id)) || recall.quoteReads?.some(q=>!members.has(q.id)) || !turn.notes?.some(n=>n.kind==='literature')) return false;
  const searches=recall.searches.filter(s=>!s.needsTopic && (!s.kind || s.kind==='literature'));
  return !searches.length || searches.some(s=>s.ids.some(id=>!members.has(id)));
}
