import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readBasis,basisTarget,refreshBasisPages,requestsSavedBasis,basisNeedsVerification,basisSummary,verifiedManualBasis} from '../learning-agent/basis.mjs';
import {chatToolActivity} from '../learning-agent/recall.mjs';
import {runTurn} from '../learning-agent/runtime.mjs';

const a={id:'N-a01',kind:'literature',materialId:'source-a',title:'第一条',text:'我的观察。',quotes:['第一段原话。'],version:'a:2'};
const b={id:'N-a02',kind:'literature',materialId:'source-b',title:'另一条',text:'',quotes:['第二段原话。'],version:'b:1'};
const ref=n=>({id:n.id,label:n.title});
const card={id:'N-c00',kind:'permanent',title:'我的结论',text:'保留两种可能。',basis:[ref(a),ref(b)],version:'card:1'};
const other={...card,id:'N-d00',title:'另一张卡片',basis:[]};
const notes=[card,a,b,other];

test('a basis traversal follows only the selected permanent card and reports broken, duplicate and wrong-kind edges',()=>{
  const broken={...card,basis:[ref(a),ref(a),ref(b),{label:'旧链接'},ref(other),{label:'同名块',id:'N-bad'}]};
  const duplicate={...a,id:'N-bad'};
  const vault=[broken,a,b,other,duplicate,{...duplicate,text:'另一条记录'}];
  const first=readBasis(vault,card.id),second=readBasis(vault,card.id,first.nextOffset);
  assert.equal(first.total,5);assert.equal(first.cardVersion,card.version);
  assert.deepEqual(first.records.map(r=>[r.id,r.text]),[[a.id,a.text],[b.id,b.text]]);
  assert.deepEqual(first.records.map(r=>r.materialId),['source-a','source-b']);
  assert.match(first.records[1].attribution,/仅原文摘录/);
  assert.equal(first.unresolved.length,2);assert.match(first.unresolved[1].reason,/类型/);
  assert.equal(second.records.length,0);assert.match(second.unresolved[0].reason,/不唯一/);
  assert.throws(()=>readBasis(vault,a.id));assert.throws(()=>readBasis(vault,card.id,3));
  assert.throws(()=>readBasis([...vault,card],card.id));
  assert.equal(readBasis(vault,other.id).total,0);
});

test('basis receipts verify the exact returned page, parent read, call ID, and version before exposing child links',()=>{
  const result=readBasis(notes,card.id), enc=(toolCallId,value)=>({type:'tool/result',data:{message:{toolCallId,content:[{type:'text',text:JSON.stringify(value)}]}}});
  const call=(name,callId,params)=>({type:'tool/call',data:{name,callId,arguments:JSON.stringify(params)}});
  const parent=[call('learning_read_note','p',{id:card.id}),enc('p',card)];
  const basisCall=call('learning_read_basis','s',{id:card.id});
  for(const stream of [
    [basisCall,enc('s',result)],
    [...parent,basisCall,enc('other',result)],
    [...parent,basisCall,enc('s',{...result,cardVersion:'old'})],
    [...parent,basisCall,enc('s',{...result,records:[other]})],
    [...parent,call('learning_read_basis','s',{id:other.id}),enc('s',result)]
  ]) assert.equal(chatToolActivity(stream,{notes}).recall?.basis,undefined);
  const trace=chatToolActivity([...parent,basisCall,enc('s',result),enc('s',result)],{notes}).recall;
  assert.deepEqual(trace.read,[card.id,a.id,b.id]);
  assert.deepEqual(trace.basis,[{cardId:card.id,read:[a.id,b.id],unresolved:0,total:2,remaining:0}]);
  assert.ok(basisNeedsVerification('卡片 [N-c00] 和 [N-d00]',trace,true));
  assert.ok(!basisNeedsVerification('两条记录 [N-a01] 和 [N-a02]',trace,true));
  assert.ok(!basisNeedsVerification('父卡 [N-c00] 采用 [N-a01] 和 [N-a02]',trace,true));
  assert.ok(basisNeedsVerification('依据 [N-a01]、[N-a02] 和 [N-d00]',{...trace,read:[...trace.read,other.id]},true));
  assert.match(basisSummary(trace,notes),/第一条 \[N-a01\]/);
  const legacy={searches:[],read:[card.id,a.id,b.id]};
  verifiedManualBasis({notes},legacy,{id:card.id});
  assert.deepEqual(legacy.basis,trace.basis);
  const partial={read:legacy.read,partial:[{id:a.id,ranges:[[0,1]],quoteLengths:[]}]};
  verifiedManualBasis({notes,question:'请逐字列出这条观点采用的记录。'},partial,{id:card.id});
  assert.equal(partial.basis,undefined);
});

test('a clear attachment or named question resolves the card; a bare first-turn reference among multiple cards asks for its title',()=>{
  const question='这条观点的依据是什么？';
  const turn={question,notes,project:{cards:[card,other]},evidence:[]};
  assert.deepEqual(basisTarget(turn,false),{ambiguous:true});
  assert.deepEqual(basisTarget({...turn,focusedCardId:card.id},false),{id:card.id});
  assert.deepEqual(basisTarget({...turn,focusedCardId:card.id,question:'请打开《另一张卡片》这条观点的依据。'},false),{id:other.id});
  assert.deepEqual(basisTarget({...turn,project:{cards:[card]}},false),{id:card.id});
  assert.deepEqual(basisTarget({...turn,project:{cards:[card],unavailableCards:['另一张暂时失联的卡']}},false),{ambiguous:true});
  assert.ok(requestsSavedBasis('回到我当时采纳的那些批注，打开看看。'));
  assert.ok(!requestsSavedBasis('能否推荐一些可以补充到这条观点的依据？'));
  assert.ok(!requestsSavedBasis('可以帮我把记录加为这条观点的依据吗？'));
  assert.ok(!requestsSavedBasis('可以移除这条观点采用的第一条记录吗？'));
  assert.ok(!requestsSavedBasis('判断一个理论的依据是什么？',true));
  assert.ok(!requestsSavedBasis('我在一本书里看到有人引用某篇论文，这个理论的依据是什么？'));
  assert.ok(requestsSavedBasis('请把这条观点的依据列出，再把卡片标签改成复核。'));
});

test('each card owns its cited records; host-rendered originals and reader text come from the verified pages',()=>{
  const second={...other,basis:[ref(b)]},vault=[card,a,b,second],target={ids:[card.id,other.id]};
  const traces={basis:[card,second].map(c=>{
    const p=readBasis(vault,c.id);
    return {cardId:c.id,total:p.total,remaining:0,unresolved:0,read:p.records.map(r=>r.id)};
  })};
  const grouped='### [N-c00]\n[N-a01] [N-a02]\n解读：先核对范围。\n### [N-d00]\n[N-a02]';
  assert.equal(basisNeedsVerification(grouped,traces,true,target),false);
  for(const bad of [
    grouped.replace('[N-a01] [N-a02]','[N-a02]').replace(/\[N-a02\]$/,'[N-a01] [N-a02]'),
    grouped.replace('[N-a01] [N-a02]','[N-a01]'), // a shared child must be present for each parent
    grouped.replace('### [N-d00]','### [N-c00]'),grouped.replace('### [N-c00]',''),
    grouped+'\n[N-f00]'
  ])assert.equal(basisNeedsVerification(bad,traces,true,target),true);
  const rendered=basisSummary(traces,vault,target,grouped.replace('[N-a01] [N-a02]','原句：伪造\n[N-a01] [N-a02]'));
  const sections=rendered.split('### ').slice(1);
  assert.equal(sections.length,2);assert.match(sections[0],/第一段原话。/);
  assert.match(sections[0],/本人记录：我的观察。/);assert.match(sections[0],/解读：先核对范围。/);
  assert.match(sections[1],/仅原文摘录/);assert.doesNotMatch(sections[1],/N-a01|我的观察/);
  assert.doesNotMatch(rendered,/伪造/);
  const partial={basis:[{...traces.basis[0],read:[a.id],remaining:1}]};
  const incomplete=basisSummary(partial,vault,target);
  assert.doesNotMatch(incomplete,/第二段原话/);
  assert.match(incomplete,/1 条链接本轮尚未查阅/);assert.match(incomplete,/尚未核实/);
  const plain='依据 [N-a01] [N-a02]。\n解读：比较时留意分组条件。';
  const current={...a,text:'我写下“新的复核号”。'};
  const single=basisSummary({basis:[traces.basis[0]]},[card,current,b],{id:card.id},plain,true);
  assert.ok(single.includes(current.text));assert.match(single,/解读：比较时留意分组条件/);
  assert.doesNotMatch(single,/我的观察。/);
  const long={...a,text:'甲'.repeat(1500),quotes:['乙'.repeat(500)]};
  const host=refreshBasisPages([card,long,b,second],[card.id,second.id]);
  assert.deepEqual(host.partial.find(p=>p.id===a.id),{id:a.id,ranges:[[0,1200]],quoteLengths:[400]});
  assert.deepEqual(host.partial.find(p=>p.id===card.id),{id:card.id,ranges:[],quoteLengths:[]});
});

test('normal DSH tools actually deliver parent and adopted Literature bodies and cite only the accepted IDs',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-basis-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const turn={mode:'chat',chatId:'basis-test',question:'basis fixture 请打开这条观点的依据。',focusedCardId:card.id,evidence:[],notes};
  const reply=await runTurn(turn,{directory,fixture:true});
  assert.deepEqual(reply.metrics.calls,['learning_read_note','learning_read_basis']);
  assert.deepEqual(reply.recall.read,[card.id,a.id,b.id]);
  assert.deepEqual(reply.recall.basis[0].read,[a.id,b.id]);
  assert.match(reply.answer,/\[N-a01\].*\[N-a02\]/);

  const wrong=await runTurn({...turn,question:'basis fixture extra card fixture 打开这条观点采用的记录。'},{directory,fixture:true});
  assert.ok(wrong.recall.read.includes(other.id));
  assert.deepEqual(wrong.recall.basis[0].read,[a.id,b.id]);
  assert.doesNotMatch(wrong.answer,/N-d00/);
  assert.match(wrong.answer,/\[N-a02\]/);

  const child={...a,version:'a:3',text:'新的本人思考带有“中文引号”。'};
  const quoted=await runTurn({...turn,notes:[card,child,b,other],question:'basis fixture 请打开这条观点的依据，逐字列出本人思考和摘录。'},{directory,fixture:true});
  assert.ok(quoted.answer.includes(child.text));assert.ok(quoted.answer.includes(a.quotes[0]));
  assert.match(quoted.answer,/仅原文摘录/);assert.doesNotMatch(quoted.answer,/我的观察。/);

  const missing=await runTurn({mode:'chat',chatId:'new-project-session',question:'这条观点的依据是什么？',evidence:[],notes,
    project:{id:'P1',title:'两张卡',memory:'',cards:[{id:card.id,title:card.title}],unavailableCards:['已移出的观点']}},
    {directory,fixture:true});
  assert.match(missing.answer,/1 张关联卡暂时无法定位/);
  assert.equal(missing.recall?.basis,undefined);
});

test('a reference to the just-saved card resolves through the host receipt or stays ambiguous',()=>{
  const turn={question:'刚才存下的那张卡片采用了哪些记录？',notes};
  const previousActions=[{status:'saved',id:card.id,title:card.title,receiptId:'op-c'}];
  assert.deepEqual(basisTarget({...turn,previousActions},true),{id:card.id});
  for(const status of ['dismissed','preview','undone','failed','unverified'])
    assert.deepEqual(basisTarget({...turn,previousActions:[{status,title:card.title}]},true),{ambiguous:true});
  assert.deepEqual(basisTarget({...turn,previousActions:[...previousActions,{status:'saved',id:other.id,title:other.title}]},true),{ambiguous:true});
});

test('explicit card titles and IDs preserve exact boundaries and distinguish multiple requested cards from duplicate titles',()=>{
  const short={...card,id:'N-f00',title:'抽样'},long={...other,title:'抽样误差'},twin={...card,title:long.title};
  const select=(question,rows,focusedCardId)=>basisTarget({question,notes:rows,focusedCardId},false);
  assert.deepEqual(select('《抽样误差》的依据是什么？',[short,long]),{id:long.id});
  assert.deepEqual(select('《抽样》的依据是什么？',[short,long]),{id:short.id});
  assert.deepEqual(select('分别打开《抽样》和《抽样误差》的依据。',[short,long]),{ids:[short.id,long.id]});
  assert.ok(select('《抽样误差》[N-f00] 这张卡的依据是什么？',[twin,long,short],long.id).ambiguous);
  assert.ok(select('抽样误差的依据是什么？',[twin,long,short]).ambiguous);
  assert.ok(select('《抽样误差》的依据是什么？',[twin,long,short],short.id).ambiguous);
  assert.deepEqual(select('《抽样误差》的依据是什么？',[twin,long,short],long.id),{id:long.id});
  assert.deepEqual(select('《抽样误差》[N-d00] 的依据是什么？',[twin,long,short],twin.id),{id:long.id});
  assert.deepEqual(select('查 [N-d00] 这张抽样误差观点的依据。',[twin,long,short],twin.id),{id:long.id});
  assert.deepEqual(select('请查 [N-d00] 的依据。',[{...short,id:'N-d0'},long]),{id:long.id});
  assert.ok(select('请查 [N-d000] 的依据。',[long]).ambiguous);
  assert.ok(select('《抽样误差分解》的依据是什么？',[short,long]).ambiguous);
  const followup={notes:[short,long],question:'刚才这两张卡的依据分别是什么？'};
  assert.deepEqual(basisTarget(followup,true,[short.id,long.id]),{ids:[short.id,long.id]});
  assert.ok(basisTarget(followup,false,[short.id,long.id]).ambiguous);
  assert.ok(basisTarget({...followup,notes:[short]},true,[short.id,long.id]).ambiguous);
});

test('a DSH model deliberately tracing a shorter or duplicate-title card cannot return its links as the named card’s basis',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'basis-title-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  // The controlled model always opens N-c00 and attempts to trace its two links.
  // The actual longer card and its different basis are present in the same vault.
  const requested={...other,title:'抽样误差',basis:[ref(b)]};
  const turn={mode:'chat',evidence:[],question:'basis fixture 请打开《抽样误差》这张永久卡的依据。'};
  const query=(chatId,first,more={})=>runTurn({...turn,chatId,notes:[{...card,title:first},requested,a,b],...more},{directory,fixture:true});
  const shorter=await query('shorter','抽样');
  assert.ok(shorter.metrics.calls.includes('learning_read_basis'));
  assert.equal(shorter.recall?.basis,undefined);
  assert.doesNotMatch(shorter.answer,/\[N-a01\]/);
  const ambiguous=await query('ambiguous','抽样误差');
  assert.ok(ambiguous.metrics.calls.includes('learning_read_basis'));
  assert.equal(ambiguous.recall?.basis,undefined);
  assert.match(ambiguous.answer,/同名/);
  assert.match(ambiguous.answer,/N-c00/);assert.match(ambiguous.answer,/N-d00/);
  assert.doesNotMatch(ambiguous.answer,/\[N-a01\]/);
  const attached=await query('selected','抽样误差',{focusedCardId:card.id});
  assert.deepEqual(attached.recall?.basis?.map(trace=>trace.cardId),[card.id]);
  assert.deepEqual(attached.recall.basis[0].read,[a.id,b.id]);
  const explicit=await query('specified','抽样误差',{focusedCardId:requested.id,question:'basis fixture 请打开《抽样误差》[N-c00] 的依据。'});
  assert.deepEqual(explicit.recall?.basis?.map(trace=>trace.cardId),[card.id]);
  const pair=await query('pair','抽样',{question:'two basis fixture 请分别查阅《抽样》和《抽样误差》采用的记录。'});
  assert.deepEqual(pair.recall?.basis?.map(trace=>[trace.cardId,trace.read]),[[card.id,[a.id,b.id]],[requested.id,[b.id]]]);
  const continued=await query('pair','抽样',{question:'two basis fixture 刚才这两张卡的依据分别是什么？'});
  assert.deepEqual(continued.recall?.basis?.map(trace=>trace.cardId),[card.id,requested.id]);
  assert.match(continued.answer,/### 《抽样误差》的已采用依据/);
  const changed={...b,text:'我重新听了一遍。',quotes:['录音的新原句。'],version:'b:2'};
  const updated=await query('pair','抽样',{question:'basis fixture 请复核上轮两张卡的依据。逐字照录读者原话和资料摘录。',notes:[card,requested,a,changed]});
  assert.ok(updated.answer.includes(changed.text));assert.ok(updated.answer.includes(changed.quotes[0]));
  assert.doesNotMatch(updated.answer,/第二段原话/);
  assert.ok(updated.recall.basis.some(t=>t.cardId===requested.id && t.via==='host'));
  assert.ok(updated.recall.basisVersions.every(v=>v.children.find(c=>c.id===b.id)?.version===changed.version));
  for(const q of ['上轮两张卡有哪些线索值得进一步比较','请给刚才那两张卡推荐新的依据','请修改刚才那两张卡的依据'])
    assert.ok(!requestsSavedBasis(q,false,notes,[card.id,requested.id]));
});

test('multi-card basis verification reports each named but untraced card and rejects the links of an unrequested third card',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'basis-missing-card-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const first={...card,title:'抽样'},second={...other,title:'抽样误差',basis:[ref(b)]};
  const third={...first,id:'N-f00',title:'问卷设计'};
  const turn={mode:'chat',evidence:[],notes:[first,second,third,a,b]};
  const pair=(chatId,titles)=>runTurn({...turn,chatId,question:'basis fixture 请分别查阅'+titles+'采用的记录。'},{directory,fixture:true});
  // The fixture insists on N-c00 even after a correction, so the first run reads
  // only one requested card; the next run reads an unrelated card with real links.
  const partly=await pair('one-of-two','《抽样》和《抽样误差》');
  const wrong=await pair('neither-of-two','《问卷设计》和《抽样误差》');
  assert.ok(wrong.metrics.calls.includes('learning_read_basis'));
  assert.equal(wrong.recall?.basis,undefined);
  assert.match(wrong.answer,/《问卷设计》[^\n。]*尚未/);
  assert.match(wrong.answer,/《抽样误差》[^\n。]*尚未/);
  assert.doesNotMatch(wrong.answer,/\[N-a01\]|\[N-a02\]/);
  assert.deepEqual(partly.recall?.basis?.map(trace=>trace.cardId),[first.id]);
  assert.match(partly.answer,/《抽样》的已采用依据/);
  assert.match(partly.answer,/《抽样误差》[^\n。]*尚未/);
});
