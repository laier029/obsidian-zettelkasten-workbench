import {createHash} from 'node:crypto';

// Bind the complete local change to this turn without echoing old property values to the model.
export function changeReceipt(turnId,request){
  if(typeof turnId!=='string'||!turnId)throw Error('无法确认本轮写入请求。');
  const proof=createHash('sha256').update(JSON.stringify([turnId,request])).digest('hex');
  return {status:'prepared',op:request.op,proof};
}

// Build requests from IDs the read tool actually returned during this turn.
// The host alone resolves paths, verifies the saved revision and writes Markdown.
export function noteChange(op, args, notes, read, question='') {
  const input = JSON.parse(args);
  if (!input || Array.isArray(input) || typeof input !== 'object') throw Error('笔记操作需要一个对象。');
  const result = {op,kind:input.kind};
  if (!['ordinary','permanent'].includes(result.kind)) throw Error('请指定普通笔记或永久观点。');
  const allowed = new Set(['kind','body','properties','addBasis','addLinks',...(op==='create'?['title']:['targetId','replace','append','removeBasis','removeLinks'])]);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw Error('无法识别的笔记字段：'+key);
  for (const key of ['title','body','append','targetId']) if (input[key] !== undefined) {
    if (typeof input[key]!=='string'||!input[key].trim()) throw Error('笔记字段为空：'+key);
    result[key]=input[key];
  }
  function checked(id) {
    const note=notes.find(n=>n.id===id);
    if (!note || !read.has(id)) throw Error('请先读取要编辑的笔记和全部引用目标。');
    return note;
  }
  if(op==='update'){
    const target=checked(result.targetId);
    if(target.kind!==result.kind || !target.version) throw Error('目标类型或版本已变化，请重新查找。');
    result.version=target.version;
    if(input.replace!==undefined) {
      const replacement=input.replace;
      if(!replacement || typeof replacement.before!=='string'||!replacement.before.trim()||typeof replacement.after!=='string') throw Error('请提供原段和替换后的文字。');
      result.replace={before:replacement.before,after:replacement.after};
    }
    if(result.kind==='ordinary'&&result.body!==undefined) throw Error('普通笔记请明确追加文字或指定要替换的原段。');
  } else if (!result.title || !result.body) throw Error('请提供标题和正文。');
  if(input.properties!==undefined){
    if(!input.properties || typeof input.properties!=='object' || Array.isArray(input.properties)) throw Error('属性需要用属性名称和对应值表示。');
    if (!Object.entries(input.properties).every(([key,v])=>key.trim()&&!['__proto__','prototype','constructor'].includes(key)&&(v===null||['string','number','boolean'].includes(typeof v)||Array.isArray(v)&&v.every(s=>typeof s==='string')))) throw Error('属性值仅支持文字、数字、布尔值或文字列表。');
    result.properties={...input.properties};
    const previous=notes.find(n=>n.id===result.targetId)?.properties??{};
    for(const [name,value] of Object.entries(result.properties)){
      if(!Array.isArray(previous[name]))continue;
      const label=name==='tags'?'(?:tags?|标签)':name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const adding=new RegExp('(?:添加|增加|追加|加上|新增|加入|补充|add|append)[^，。；;]{0,12}'+label,'i').test(question);
      if(adding&&Array.isArray(value))result.properties[name]=[...new Set([...previous[name],...value])];
    }
  }
  for(const key of ['addBasis','removeBasis','addLinks','removeLinks']) if(input[key]!==undefined){
    if(!Array.isArray(input[key]))throw Error('关联目标须为已读 ID 的列表。');
    result[key]=[...new Set(input[key])];
    for(const id of result[key]) {
      const note=checked(id);
      if(key.endsWith('Basis') && note.kind!=='literature')throw Error('依据须指向 Literature 记录。');
    }
  }
  if(op==='update'&&!['body','append','replace','properties','addBasis','removeBasis','addLinks','removeLinks'].some(k=>k in result))throw Error('请提供要改动的内容。');
  return {status:'prepared',request:result};
}

export function unverifiedSave(answer,turn,changes){
  return !!turn.allowNoteWrites&&!turn.literature&&!changes?.length&&
    /(?:新建|创建|写入|保存|修改|更新|追加|加入|设置|删除|移除|create|save|update|append)/i.test(turn.question)&&
    /(?:已(?:经|成功)?(?:为你|帮你)?(?:新建|创建|写入|保存|修改|更新|追加|添加)|(?:已将|我已把).{0,55}(?:写入|添加|保存)|(?:have |successfully )(?:created|updated|saved|written|appended))/i.test(answer??'');
}

export const quotedWords=/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"[^"]*"|《[^》]*》/g;
const clauseBreak=/[，,；;。\n]|同时|并且|并(?=[将把从给添移删取])/;
const operand='\u0000';
const destination='\u0001';
function clausesNaming(question, names, owner){
  const labels=new Map(names.filter(Boolean).map(label=>[label,operand]));
  for(const label of [owner?.title,owner?.id].filter(Boolean))labels.set(label,destination);
  let masked=question.replace(quotedWords,quoted=>labels.get(quoted.slice(1,-1))??'…');
  for(const label of [...labels.keys()].sort((a,b)=>b.length-a.length))masked=masked.replaceAll(label,labels.get(label));
  return masked.split(clauseBreak);
}
function asksForTextEdit(question, title, field, text, properties) {
  // Match the value in the clause that requests the edit. A quoted label can
  // be identical to a proposed paragraph without authorizing a body change.
  if (!text?.trim() || question.includes(operand)) return false;
  const value=text.trim();
  let masked=question.replace(quotedWords,quoted=>quoted[0]!=='《'&&quoted.slice(1,-1).trim()===value ? operand : '…');
  // The other supported literal is an unquoted argument such as "末尾追加：原句".
  // Only the complete trailing argument qualifies, not an arbitrary substring.
  const at=masked.lastIndexOf(value);
  if(at>=0 && /^(?:[\s。.!！]*)$/.test(masked.slice(at+value.length)) &&
      /(?:[：:]|追加|续写|写入|保存|改为|改成|换为|替换为|\bappend|\bto)\s*$/i.test(masked.slice(0,at)))
    masked=masked.slice(0,at)+operand+masked.slice(at+value.length);
  const clauses=masked.replaceAll(title,'…').split(clauseBreak);
  const metadata=/标签|属性|字段|依据|链接|\b(?:tags?|properties|fields?|links?|basis|evidence)\b/i;
  const verbs={
    append:/追加|续写|补写|(?:末尾|正文|段落).{0,8}(?:添加|加入|补上|写入)|(?:补充|添加)(?:这|以下)?(?:句话|一句|一段|一行|文字)|\bappend\b/i,
    replace:/替换|改成|改为|换成|换为|\breplace\b/i,
    delete:/删除|移除|删去|去掉|\b(?:remove|delete)\b/i,
    body:/改成|改为|改写|重写|(?:更新|修改).{0,20}为|正文|表述|写成|\b(?:rewrite|replace|body)\b/i,
    create:/新建|创建|建立|保存|写入|正文|内容|原句|记下|记录|\b(?:create|save|body|content)\b/i
  };
  return clauses.some(clause=>clause.includes(operand) && !metadata.test(clause)
    && !Object.keys(properties??{}).some(key=>clause.includes(key)) && verbs[field].test(clause));
}

function asksForRelation(question, field, note, notes, owner){
  if(!note || question.includes(operand) || question.includes(destination))return false;
  const title=notes.filter(n=>n.title===note.title).length===1 ? note.title : '';
  const text=notes.filter(n=>n.text===note.text).length===1 ? note.text : '';
  const relation=field.endsWith('Basis') ? /依据|出处|作为来源|作来源|basis|evidence|source/i : /链接|关联|link/i;
  const remove=/移除|去掉|删|取消|解除|断开|remove|unlink/i;
  const add=/添加|加入|加到|加上|加为|增加|补|作为|列为|用作|链接到|关联到|\b(?:add|link to|attach)\b/i;
  let ownerNamed=false;
  return clausesNaming(question,[note.id,text,title],owner).some(clause=>{
    if(clause.includes(destination))ownerNamed=true;
    if(!ownerNamed||!clause.includes(operand))return false;
    if(!relation.test(clause) || (field.startsWith('remove')?!remove.test(clause):remove.test(clause)||!add.test(clause)))return false;
    if(!clause.includes(destination))return !/(?:从|给|为|在|向)(?:笔记|卡片|永久观点)?\s*…/.test(clause);
    // When both notes occur together, verify which file receives the change.
    if(clause.indexOf(destination)<clause.indexOf(operand))
      return /(?:从|给|为|在|向)(?:笔记|卡片|永久观点)?\s*\u0001/.test(clause) ||
        /\u0001.{0,20}(?:添加|移除|去掉|删除|加入|加上|链接到|关联到|指向|link to|add|remove).{0,20}\u0000/i.test(clause);
    return /\u0000.{0,20}(?:作为|用作|列为|补为|加到|补到|移出)\s*\u0001/.test(clause);
  });
}

function asksForProperty(instructions,key,value,previous){
  const names=key==='tags'?['tags','标签']:[key];
  const remove=/移除|删除|去掉|取消|remove|delete/i;
  const add=/添加|增加|追加|加上|新增|加入|补充|\b(?:add|append)\b/i;
  const set=/设为|设置|替换|改为|改成|更新|修改|[=:：]|\b(?:set|replace|update)\b/i;
  return instructions.split(clauseBreak).some(clause=>{
    const controls=clause.replace(quotedWords,quoted=>names.includes(quoted.slice(1,-1))?quoted.slice(1,-1):'…');
    if(!names.some(name=>controls.includes(name)))return false;
    if(value===null){
      if(!remove.test(controls)||set.test(controls)||add.test(controls))return false;
      const subject=names.reduce((text,name)=>text.replaceAll(name,operand),controls);
      // Deleting a property needs its name as the object; dropping one value is a different edit.
      const field=/(?:属性|字段|property|field)\s*\u0000|\u0000\s*(?:属性|字段|property|field)/i;
      const hasValue=[...clause.matchAll(quotedWords)].some(([word])=>word[0]!=='《'&&!names.includes(word.slice(1,-1)));
      return field.test(subject) && !hasValue && !/(?:属性|字段)(?:中|里|的)/.test(subject);
    }
    const namesValue=v=>{
      const wanted=String(v);
      if([...clause.matchAll(quotedWords)].some(([word])=>word[0]!=='《'&&word.slice(1,-1)===wanted))return true;
      const words=clause.replace(quotedWords,'…').trim();
      const at=words.lastIndexOf(wanted);
      return at>=0 && /^(?:\s|[、！!])*$/u.test(words.slice(at+wanted.length)) &&
        /(?:[=：:\s、]|设为|设置为|改为|标签|删除|移除)$/u.test(words.slice(0,at));
    };
    if(!Array.isArray(value))
      return !Array.isArray(previous) && set.test(controls) && namesValue(value);
    const old=Array.isArray(previous)?previous:[];
    const added=value.filter(v=>!old.includes(v)),removed=old.filter(v=>!value.includes(v));
    const reset=/全部|整个|重设|覆盖|设为|设置为|replace all|clear all/i.test(controls);
    return (!added.length||((set.test(controls)||add.test(controls))&&added.every(namesValue)))
      && (!removed.length||set.test(controls)&&reset||(remove.test(controls)||set.test(controls))&&removed.every(namesValue));
  });
}

// When the user supplied the words and named the destination, save directly.
// Vague references, composition and new inferences go through the visible preview.
export function explicitChange(question, request, notes){
  const q=String(question).trim();
  const target=notes.find(n=>n.id===request.targetId);
  const title=request.op==='create'?request.title:target?.title;
  if(!title||!q.includes(title))return false;
  const instructions=[title,request.body,request.append,request.replace?.before,request.replace?.after]
    .filter(Boolean).sort((a,b)=>b.length-a.length).reduce((text,literal)=>text.replaceAll(literal,'…'),q);
  const intent=q.replace(quotedWords,'…');
  if(!instructions || /[?？]|不要|先不|不用|先别|暂不|别(?:改|写|保存|创建|动|删|加|新建)|假如|如果|例如|举例|假设|草拟|代拟|草稿|拟一|拟个|起草|建议|预览|讨论|能否|能不能|是否|怎么|怎样|如何|draft|preview|example|don't|do not|how (to|would)/i.test(intent))return false;
  if(!/^(?:请|麻烦|帮我|麻烦你|请你|直接|现在|我想要?|我要|我希望|替我|把|将|给|在|向|为|新建|创建|建立|保存|新增|修改|更新|追加|补充|添加|加入|替换|移除|删除|写入|记下|记录|写一|写个|create\b|save\b|update\b|append\b|replace\b|add\b|remove\b)/i.test(instructions))return false;
  const verb=request.op==='create'?/创建|新建|建立|新增|保存|写入|记下|记录|create|save/i:/修改|更新|追加|补充|补为|补到|添加|加入|加上|增加|作为|列为|链接到|关联到|替换|改成|改为|改写|移除|删除|去掉|取消|解除|写入|设为|设置|插入|update|append|add|replace|remove/i;
  if(!verb.test(instructions))return false;
  if(request.op==='update'&&notes.filter(n=>n.title===title&&n.kind===target.kind).length>1&&!q.includes(target.id)&&!(target.text&&q.includes(target.text)))return false;
  const literal=text=>typeof text==='string'&&q.includes(text.trim());
  for(const key of ['body','append']) if(request[key]!==undefined &&
    !asksForTextEdit(q,title,request.op==='create'?'create':key,request[key],target?.properties))return false;
  if(request.replace && (!literal(request.replace.before)||!asksForTextEdit(q,title,
    request.replace.after?'replace':'delete',request.replace.after||request.replace.before,target?.properties)))return false;
  for(const [key,value] of Object.entries(request.properties??{}))
    if(!asksForProperty(instructions,key,value,target?.properties?.[key]))return false;
  for(const field of ['addBasis','removeBasis','addLinks','removeLinks'])
    if(request[field]?.some(id=>!asksForRelation(q,field,notes.find(n=>n.id===id),notes,target??{title})))return false;
  return true;
}

// Route a direct receipt lookup locally. Anything outside these short status requests
// (e.g. explaining a card or asking for another edit) stays in DSH.
export function asksOnlyActionStatus(question){
  const parts=String(question).trim().split(/[，,。；;？?！!\n]+/u).map(s=>s.trim()).filter(Boolean);
  const receipt=/^(?:请问|请查一下|查看|请查看|请显示|给我看看)?(?:我|现在|刚才|刚刚|上次|上一轮|这次|这笔|那笔|这项|那项|的|改动|操作|保存|写入|有没有|有|是否有|能看到|产生了|能查到)*回执(?:编号)?(?:吗|呢|在哪|在哪里|是什么|是多少|是多少号)?$/u;
  const status=/^(?:刚才|刚刚|上次|上一轮|这次|这项|那项|我刚才)(?:的|那项|这项|那笔|这笔|的那项|的那笔|改动|操作|笔记|它|我|已经|有)?(?:改动|操作|笔记)?(?:我)?(?:处理|确认|保存|写入|略过|撤销)(?:了吗|了没有|了没|过了吗)$/u;
  const qualifier=/^(?:如果有|若有|有的话|如果没有|请?(?:给出|告诉我|列出|显示|提供)(?:操作|回执)?(?:编号|状态))$/u;
  return parts.some(p=>receipt.test(p)||status.test(p)) && parts.every(p=>receipt.test(p)||status.test(p)||qualifier.test(p));
}

export function actionStatusAnswer(actions){
  if(!actions.length)return '当前会话还没有笔记操作回执。';
  const labels={preview:'待确认，尚未写入，没有保存回执。',dismissed:'已略过，没有保存回执。',saved:'已写入。',
    undone:'曾经写入，现已撤销。',failed:'写入失败，没有成功保存的回执。',unchanged:'原有内容已相同，没有产生新的写入。',unverified:'暂时无法核实操作状态。'};
  return actions.map(a=>'《'+a.title+'》'+(labels[a.status]??labels.unverified)+
    (['saved','undone'].includes(a.status)&&a.receiptId?'写入回执编号为 '+a.receiptId+'。':'')).join('\n\n');
}
