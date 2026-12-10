import test from 'node:test';
import assert from 'node:assert/strict';
import {literatureEdit,collectLiteratureEdits,missingDraftFields,draftAnswer} from '../learning-agent/literature-edit.mjs';
import {chatPrompt} from '../learning-agent/chat.mjs';
import {apply} from '../learning-agent/plugin.mjs';
import {changeReceipt} from '../learning-agent/note-changes.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const s={request:'sample-draft',question:'先学习，然后帮我摘抄。',literature:{thought:'我的判断',quotes:[]},evidence:[{id:'R1',label:'页 2',text:'第一组为 18%。\n第二组为 21%。'}]};
test('a literal quotation resolves to its source without regenerating numbers, punctuation or newlines',()=>{
 assert.deepEqual(literatureEdit(s,{quotes:[{id:'R1'}]}),{quotes:[{id:'R1',quote:s.evidence[0].text}]});
 assert.deepEqual(literatureEdit(s,{quotes:['R1']}),literatureEdit(s,{quotes:[{id:'R1'}]}));
 assert.throws(()=>literatureEdit(s,{quotes:['未附上的原文']}));
 assert.throws(()=>literatureEdit(s,{quotes:[{id:'R1',quote:'第一组为 19%。'}]}));
 assert.throws(()=>literatureEdit(s,{quotes:[{id:'R2'}]}));
 assert.throws(()=>literatureEdit({...s,literature:undefined},{thought:'重写'}));
 assert.match(chatPrompt(s),/learning_edit_literature/);
 assert.doesNotMatch(chatPrompt({...s,literature:undefined}),/learning_edit_literature/);
});
test('only successful edit tools affect a draft, including multiple changes in one turn',()=>{
 const events=[];
 const combined={...s,question:'请摘抄原文，并修改我的思考。'};
 const pair=(name,id,args,isError=false)=>{
   const payload=changeReceipt(combined.request,{op:'draft',...literatureEdit(combined,args)});
   events.push({type:'tool/call',data:{name,callId:id,arguments:JSON.stringify({json:JSON.stringify(args)})}},{type:'tool/result',data:{message:{toolCallId:id,isError,content:[{type:'text',text:JSON.stringify(payload)}]}}});
 };
 pair('learning_evidence','other',{thought:'忽略'});
 pair('learning_edit_literature','failed',{thought:'忽略'},true);
 pair('learning_edit_literature','ok',{quotes:[{id:'R1'}]});pair('learning_edit_literature','too',{thought:'我仍有疑问'});
 assert.deepEqual(collectLiteratureEdits(events,combined),{thought:'我仍有疑问',quotes:[{id:'R1',quote:s.evidence[0].text}]});
 assert.equal(collectLiteratureEdits(events,{...combined,literature:undefined}),undefined);
 assert.equal(collectLiteratureEdits(events,{...combined,request:'next-draft-turn'}),undefined);
});

test('a quoted command, a protected field and a suggestion cannot grant direct write access',()=>{
  const edit=question=>literatureEdit({...s,question},{thought:'模型拟写。',quotes:['R1']});
  assert.throws(()=>edit('作者说“润色我的思考”，这句话是什么意思？'));
  assert.throws(()=>edit('说说这段话。先不要改草稿。'));
  assert.throws(()=>edit('把这段原文摘抄到你的回答里。'));
  assert.throws(()=>edit('请润色我的思考，先不要写进去。'));
  for(const question of ['复制原文并保留我的思考。','请把选段原样摘抄到右栏且保留我的思考。','只把这条原文写进右栏。','把作者对人的思考逐字摘抄并写进草稿。','摘抄原文，不修改我已有的思考。','Copy the selection and keep my thoughts.'])
    assert.deepEqual(edit(question),{quotes:[{id:'R1',quote:s.evidence[0].text}]});
  assert.deepEqual(edit('不要摘抄原文，帮我改写思考。'),{thought:'模型拟写。'});
  assert.deepEqual(edit('请改写思考并把新原句摘抄进草稿。旧引文都保留。'),{thought:'模型拟写。',quotes:[{id:'R1',quote:s.evidence[0].text}]});
  assert.deepEqual(edit('把这次选中的 R1 整段原样抄入右边的 Literature 草稿，已经写好的思考保留。请简短告知。'),{quotes:[{id:'R1',quote:s.evidence[0].text}]});
  assert.deepEqual(edit('请润色我的思考。原书中的“不要改草稿”是作者的话。'),{thought:'模型拟写。'});
  assert.equal(edit('这个草稿怎么整理比较好？').preview,true);
});

test('only fields explicitly requested for direct editing become obligatory',()=>{
  const missing=(question,edit)=>missingDraftFields({...s,question},edit);
  assert.deepEqual(missing('为什么要分组？请改写思考，然后摘抄选段。',{thought:'草稿'}),['带出处的摘录']);
  assert.deepEqual(missing('不要改观点，只摘录这段。',{quotes:['R1']}),[]);
  assert.deepEqual(missing('解释这段，把两个数字抄进右栏，保留我刚写的话。'),['带出处的摘录']);
  assert.deepEqual(missing('保留旧摘录，追加新引文，润色本人思考。'),['本人思考','带出处的摘录']);
  for(const q of ['保留思考，只解释两组差异。','作者说“照抄进右栏”，是什么意思？','如果改写我的思考，会成什么样？','要不要改写我的思考？'])assert.deepEqual(missing(q),[]);
  assert.equal(draftAnswer('两组的分母不同。已将原文摘到右栏。','请解释分母，然后摘抄选段。','草稿保持原样。'),'两组的分母不同。\n\n草稿保持原样。');
  assert.equal(draftAnswer('分母不同。已更新草稿。','为什么这两组不同？'),'分母不同。\n\n本轮没有改动 Literature 草稿。');
  assert.equal(draftAnswer('已按照您的要求，将原文整段摘抄进右栏。','请摘抄原文。','',true),'');
  const literal={...s,question:'请把我的思考改成「比较两个分母。」'};
  assert.throws(()=>literatureEdit(literal,{thought:'比较分母。'}),/逐字/);
  assert.equal(literatureEdit(literal,{thought:'比较两个分母。'}).thought,'比较两个分母。');
  assert.throws(()=>literatureEdit({...s,question:'请把整段原样摘抄进右栏。'},{quotes:[{id:'R1',quote:'18%'}]}),/整段摘录/);
});

test('a long draft and a verbatim selection use bounded tool receipts and still apply losslessly',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'long-draft-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const text='甲组有十二份观察。\n'.repeat(3500)+'末句：核对人数。';
  const snapshot={...s,question:'请摘抄选段并改写我的思考。',evidence:[{id:'R1',label:'模拟来源',text}],literature:{thought:'思考🪴。'.repeat(1600),quotes:[text]}};
  assert.ok(Buffer.byteLength(chatPrompt(snapshot))<2048);assert.ok(!chatPrompt(snapshot).includes('核对人数'));
  await writeFile(join(directory,'context.json'),JSON.stringify(snapshot));
  const tools=new Map();apply({tools:{register:t=>tools.set(t.name,t)}},{directory,evidenceOnly:true,hasEvidence:true,draftEditor:true,longDraft:true});
  const args={json:JSON.stringify({quotes:[{id:'R1'}]})};
  const receipt=await tools.get('learning_edit_literature').execute(args);
  assert.ok(Buffer.byteLength(receipt)<256);
  const events=[{type:'tool/call',data:{name:'learning_edit_literature',callId:'c',arguments:JSON.stringify(args)}},{type:'tool/result',data:{message:{toolCallId:'c',content:[{type:'text',text:receipt}]}}}];
  assert.equal(collectLiteratureEdits(events,snapshot).quotes[0].quote,text);
  const editThought=()=>tools.get('learning_edit_literature').execute({json:JSON.stringify({thought:'修订思考。'})});
  await assert.rejects(editThought(),/读完/);
  const draft=tools.get('learning_read_draft');
  const tail=JSON.parse(await draft.execute({part:'quote-1',offset:text.length-8}));assert.equal(tail.records[0].text,'末句：核对人数。');
  let seen='',offset=0;
  do{
    const page=await draft.execute({part:'thought',offset});
    assert.ok(Buffer.byteLength(page)<=4096);
    const parsed=JSON.parse(page);seen+=parsed.records[0].text;offset=parsed.nextOffset;
  }while(offset!==undefined);
  assert.equal(seen,snapshot.literature.thought);
  assert.equal(JSON.parse(await editThought()).status,'prepared');
});
