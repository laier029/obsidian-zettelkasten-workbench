import {readEvidence} from './evidence.mjs';
import {changeReceipt,quotedWords} from './note-changes.mjs';

export function longDraft(draft){
  return !!draft && Buffer.byteLength(JSON.stringify(draft))>4096;
}

export function longThought(draft){
  return Buffer.byteLength(JSON.stringify(draft.thought))>4096;
}

// Draft fields belong to the learner. They never acquire original-source citation IDs.
export function readDraft(draft,{part,offset}){
  let text,label;
  if(part==='thought'){
    text=draft.thought;label='草稿中的本人思考';
  }else{
    const match=/^quote-([1-9]\d*)$/.exec(part);
    if(match){text=draft.quotes[Number(match[1])-1];label='草稿摘录 '+match[1];}
  }
  if(typeof text!=='string')throw Error('没有这个草稿字段，请用 thought 或 quote-1 等有效编号。');
  return readEvidence([{id:part,label,text}],{offset});
}

// A tool call expresses the model's proposal. The learner's current words decide
// whether the host can apply it and which draft fields it may touch.
function draftScope(question=''){
  const text=question.replace(quotedWords,'…').replace(/\x60[^\x60]*\x60/g,'…').trim();
  const draft=/草稿|右栏|编辑框|\bdraft\b/i;
  const thoughts=/想法|思考|观点|判断|感想|(?:我|本人)(?:刚|之前|已)?写(?:好|下)?的(?:话|文字|内容)|\bthoughts?\b/i;
  const copy=/摘抄|摘录|摘(?:进|入|到)|照抄|抄(?:进|入|到|下|录)|复制|(?:追加|添加|补充|加入|补入).{0,6}(?:引文|原句|选段)|(?:引文|原句|选段).{0,6}(?:补到|加入)|(?:原样|逐字).{0,12}(?:记|加|放|收|存|写)|\b(?:copy|quote|transcribe|paste)\b/i;
  const rewrite=/改写|润色|重写|改成|改为|补(?:充|进)|修改|更新|整理|\b(?:rewrite|revise|edit|polish|replace|update)\b/i;
  const negative=/不要|不用|别|不必|暂不|先不|保留|保持|不(?:动|变|改|修改|写|摘抄)|\b(?:keep|preserve|leave|do not|don't)\b/i;
  const parts=text.split(/[，,。；;！!\n]|(?<=[?？])|(?:同时|然后|但是|但(?=别|不|保留)|并且|[且并](?=把|将|摘|改|复|润|保|别|不))|\band\b/i).filter(Boolean);
  const protectedParts=parts.filter(p=>negative.test(p));
  if(protectedParts.some(p=>(draft.test(p)||/改|写|保存|动/.test(p))&&!thoughts.test(p)&&!copy.test(p)) ||
     /只(?:讨论|回答|解释|告诉我)|仅(?:讨论|回答|解释)|just (?:explain|answer)/i.test(text))
    return {thought:false,quotes:false,preview:false};
  const tentative=/要不要|能否|能不能|是否|怎么|如何|怎样|[?？]|\bhow would\b/i;
  let thought=false,quotes=false,preview=/如果|假设|例如|举例|建议|预览|或者|\b(?:suggest|preview|what if|either)\b/i.test(text);
  for(const part of parts.filter(p=>!negative.test(p))){
    const clause=part.trim().replace(/^(?:(?:请|帮我|麻烦|现在|顺便|也|再|先|直接|只|仅|就|并)\s*|please\s+)*/i,'');
    if(/(?:到|在|进)(?:这次|你的|本次)?(?:聊天|对话|回答|回复)|\b(?:in|into) (?:the |your )?(?:chat|reply|answer)\b/i.test(clause))continue;
    const requestsQuotes=copy.test(clause)||/(?:原文|原句|原话|选段|数字).*(?:记(?:下|到|进)|加(?:到|进)|放(?:到|进)|写(?:到|进|入)|保存)/.test(clause);
    const requestsThought=(rewrite.test(clause)||(!requestsQuotes&&/写进|写入|记下/.test(clause)))&&(thoughts.test(clause)||draft.test(clause))&&
      (!requestsQuotes||thoughts.test(clause));
    if(!requestsQuotes&&!requestsThought)continue;
    if(tentative.test(clause))preview=true;
    quotes||=requestsQuotes;thought||=requestsThought;
    if(!/^(?:把|将|摘|照抄|抄|复制|逐字|原样|改|修改|润色|重写|补充|补入|追加|添加|加入|更新|整理|写进|写入|记下|copy\b|quote\b|transcribe\b|paste\b|rewrite\b|revise\b|edit\b|polish\b|replace\b|update\b)/i.test(clause))preview=true;
  }
  // Unrecognized phrasing about the editor can still produce a visible suggestion.
  if(!thought&&!quotes&&draft.test(text)){preview=true;thought=true;quotes=true;}
  if(protectedParts.some(p=>thoughts.test(p)))thought=false;
  // Quotes are append-only. Keeping earlier quotes is compatible with adding a new one.
  if(protectedParts.some(p=>!/保留|保持|\b(?:keep|preserve|leave)\b/i.test(p)&&(copy.test(p)||/引文|原句|原文|quotes?/i.test(p))))quotes=false;
  return {thought,quotes,preview};
}

// A tool may prepare the two fields separately. Only a complete explicit
// instruction is eligible for the single compare-and-apply on the host.
export function missingDraftFields(snapshot, edit) {
  if (!snapshot.literature) return [];
  const scope=draftScope(snapshot.question);
  if (scope.preview) return [];
  return [
    ...(scope.thought && !edit?.thought ? ['本人思考'] : []),
    ...(scope.quotes && !edit?.quotes?.length ? ['带出处的摘录'] : [])
  ];
}

// Keep the learning explanation in a mixed answer. Only the host can report
// whether a prepared patch reached the currently open editor.
export function draftAnswer(answer, question, status='', prepared=false) {
  const scope=draftScope(question);
  const asksToLearn=/解释|说明原因|为什么|为何|如何理解|怎么理解|什么意思|怎么比较|讲解|分析|回答|总结|\b(?:explain|why|compare|summari[sz]e)\b/i.test(String(question??'').replace(quotedWords,'…'));
  // For a direct edit there is already an authoritative field receipt in the
  // chat. In particular a duplicate request must not announce a new addition.
  const text=String(answer??'');
  if (!scope.preview && (scope.thought||scope.quotes) && !asksToLearn)
    return status || (prepared?'':text.startsWith('本轮没有改动 Literature 草稿。')?text:'本轮没有改动 Literature 草稿。');
  const sentences=text.match(/(?:“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|[^。！？!?\n])+(?:[。！？!?\n]+|$)/g)??[];
  const claim=/(?:已(?:经|成功)?(?:为[你您]|帮[你您])?(?:将|把|按).{0,80}(?:草稿|右栏|摘录|思考)|(?:我已|已经|已为[你您]|已帮[你您]|已)(?:更新|保存|写入|追加|改写|修改|摘抄|润色|复制|新增|抄入)(?!的).{0,36}(?:草稿|右栏|摘录|引文|选段|思考|原文)|(?:草稿|右栏).{0,12}已(?:经)?(?:更新|保存|写入|追加|改写|修改)|I (?:have )?(?:updated|saved|changed|rewritten|copied).{0,60}(?:draft|thought|quote|selection))/i;
  const kept=sentences.filter(sentence=>!claim.test(sentence.replace(quotedWords,'…')));
  if(kept.length===sentences.length)return [text,status].filter(Boolean).join('\n\n');
  return [kept.join('').trim(),status || (!prepared?'本轮没有改动 Literature 草稿。':'')].filter(Boolean).join('\n\n');
}

// Only quotes copied from the host's attached evidence can acquire a source link.
export function literatureEdit(snapshot, args) {
  if (!snapshot.literature || !args || typeof args !== 'object' || Array.isArray(args)) throw Error('本轮没有关联 Literature 草稿或修改格式无效。');
  const scope=draftScope(snapshot.question);
  const edit = {};
  if (scope.thought && 'thought' in args) {
    if (typeof args.thought !== 'string' || !args.thought.trim() || args.thought.length > 24000) throw Error('请提供修改后的完整草稿。');
    if(!scope.preview){
      const exact=[...snapshot.question.matchAll(quotedWords)].filter(quote=>
        /(?:思考|想法|观点|判断|感想)(?:原样|逐字|直接)?\s*(?:改[成为]|(?:替换|修改|改写)[成为])\s*[:：]?\s*$/.test(snapshot.question.slice(0,quote.index)));
      if(exact.length===1&&args.thought!==exact[0][0].slice(1,-1))throw Error('本人思考应逐字使用用户指定的新表述。');
    }
    edit.thought = args.thought;
  }
  if (scope.quotes && 'quotes' in args) {
    if (!Array.isArray(args.quotes) || args.quotes.length > 20) throw Error('请按来源提交摘录。');
    edit.quotes = args.quotes.map(item => {
      const {id,quote}=typeof item==='string'?{id:item}:(item??{});
      const source = snapshot.evidence.find(item => item.id === id);
      if (!source || (quote !== undefined && (typeof quote !== 'string' || !quote.trim() || !source.text.includes(quote)))) throw Error('每条新增摘录要有本轮来源。整段只传 id，如 {"quotes":["R1"]}。已有摘录自动保留，请省略。');
      if(!scope.preview&&snapshot.evidence.length===1&&quote!==undefined&&quote!==source.text&&
        /(?:整段|整个选段|全部选段|完整原文).{0,8}(?:照抄|摘抄|摘录|复制|抄入)|(?:照抄|摘抄|摘录|复制).{0,8}(?:整段|整个选段|全部选段|完整原文)/.test(snapshot.question.replace(quotedWords,'…')))
        throw Error('用户要求整段摘录，请只传完整选段的来源 id。');
      return {id, quote:quote ?? source.text};
    });
  }
  if (!edit.thought && !edit.quotes?.length) throw Error('本轮请求没有要求修改这些草稿字段，请在聊天里回答。');
  if(scope.preview)edit.preview=true;
  return edit;
}

export function collectLiteratureEdits(events, snapshot) {
  if (!snapshot.literature) return;
  const calls = new Map(), quotes = [];
  let thought,preview=false;
  for (const event of events) {
    if (event.type === 'tool/call' && event.data.name === 'learning_edit_literature' && event.data.callId)
      calls.set(event.data.callId,event.data.arguments);
    if (event.type !== 'tool/result') continue;
    const msg = event.data.message;
    const args=calls.get(msg?.toolCallId);
    calls.delete(msg?.toolCallId);
    if (msg?.isError || !args) continue;
    for (const block of msg.content) {
      if (block.type !== 'text') continue;
      let edit;
      try{
        const receipt=JSON.parse(block.text);
        edit=literatureEdit(snapshot,JSON.parse(JSON.parse(args).json));
        if(receipt.status!=='prepared'||receipt.op!=='draft'||receipt.proof!==changeReceipt(snapshot.request,{op:'draft',...edit}).proof)continue;
      }catch{continue;}
      if (edit.thought !== undefined) thought = edit.thought;
      if (edit.preview) preview = true;
      for (const q of edit.quotes ?? []) if (!quotes.some(old => old.id === q.id && old.quote === q.quote)) quotes.push(q);
    }
  }
  if (thought !== undefined || quotes.length) return {thought, quotes,...(preview?{preview:true}:{})};
}
