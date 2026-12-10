import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ChatController} from '../src/core/chat';
import type {LiteratureChange} from '../src/core/chat-bridge';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {applyReadingDraftChange,draftFacts,newReadingDraft,readingDraftVersion} from '../src/core/reading-draft';

test('reader questions, delays, quotes and rewrites retain exactly the fields the learner authorized',async t=>{
  const {runTurn}=await import(new URL('../../learning-agent/runtime.mjs',import.meta.url).href);
  const directory=await mkdtemp(join(tmpdir(),'learning-draft-intent-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  const profile=modelConnection('local','http://127.0.0.1:11434/v1','fixture');
  const original='CONTROLLED-DRAFT-INTENT 我怀疑两个组的基数不同。';
  const text='第一组有 18 人，第二组有 27 人。';
  const cases=[
    {question:'为什么要考虑两组的基数？',thought:original,quotes:0},
    {question:'先不要改草稿，只告诉我数字意味着什么。',thought:original,quotes:0},
    {question:'把选段原样摘抄到右栏，保留我的思考。',thought:original,quotes:1},
    {question:'请润色我的思考。',thought:'模拟模型改写后的判断。',quotes:0},
    {question:'请润色我的思考，同时把原文摘抄进草稿。',thought:'模拟模型改写后的判断。',quotes:1},
    {question:'如果把我的想法改写得更清楚，会是什么样？',thought:original,quotes:0,preview:true},
  ];
  for(const scenario of cases)await t.test(scenario.question,async()=>{
    const doc={thought:original,quotes:[] as LiteratureChange['quotes']};
    const host=new ChatController({active:'',conversations:[]},async()=>{},
      (turn,_profile,signal,onTool)=>runTurn(turn,{directory,fixture:true,signal,onTool}),{
        read:()=>({version:'v1',thought:doc.thought,quotes:doc.quotes.map(q=>q.text)}),
        apply:(_target,_version,change)=>{if(change.thought!==undefined)doc.thought=change.thought;doc.quotes.push(...change.quotes);return true;}
      });
    await host.useReading({materialId:'m',entryId:'ann',label:'公开合成段落'},profile);
    await host.attach({label:'公开段落',text,target:{kind:'selection',locator:{kind:'pdf',path:'sample.pdf',sourceId:'pdf',page:2}}});
    const chat=host.current!;chat.draft=scenario.question;await host.send();
    assert.equal(chat.turns[0].state,'done',chat.turns[0].error);
    assert.ok(chat.turns[0].tools.includes('learning_edit_literature'));
    assert.equal(doc.thought,scenario.thought);
    assert.equal(doc.quotes.length,scenario.quotes);
    if(scenario.quotes)assert.equal(doc.quotes[0].text,text);
    if(chat.turns[0].editStatus==='applied'){
      assert.deepEqual(chat.turns[0].draftReceipt,{...(scenario.thought!==original?{thoughtChanged:true}:{}),...(scenario.quotes?{addedQuotes:scenario.quotes}:{})});
    }else assert.equal(chat.turns[0].draftReceipt,undefined);
    if(scenario.preview){
      assert.equal(chat.turns[0].editStatus,'preview');
      assert.equal(chat.turns[0].proposed?.thought,'模拟模型改写后的判断。');
      assert.deepEqual(chat.turns[0].proposed?.quotes,[]);
    }
  });
});

test('a draft receipt reports an already present quotation and unchanged wording after host readback',async()=>{
  const locator={kind:'pdf' as const,path:'sample.pdf',sourceId:'p',page:1};
  const host=new ChatController({active:'',conversations:[]},async()=>{},async()=>({
    read:['R1'],answer:'模拟回答',edit:{thought:'一样的思考',quotes:[{id:'R1',quote:'同一句原文'}]}
  }),{read:()=>({version:'v1',thought:'一样的思考',quotes:['同一句原文']}),apply:()=>true});
  await host.useReading({materialId:'m',entryId:'ann',label:'模拟材料'},modelConnection('local','http://localhost:11434/v1','fixture'));
  await host.attach({label:'模拟材料',text:'同一句原文',target:{kind:'selection',locator}});
  host.current!.draft='保留同样的思考和引文。';await host.send();
  assert.deepEqual(host.current!.turns[0].draftReceipt,{thoughtChanged:false,addedQuotes:0});
});

test('compound requests retry missing fields once; a partial result never reaches the editor',async t=>{
  const {runTurn}=await import(new URL('../../learning-agent/runtime.mjs',import.meta.url).href);
  const directory=await mkdtemp(join(tmpdir(),'partial-draft-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  for(const incomplete of [true,false]){
    const input={mode:'chat',chatId:crypto.randomUUID(),literature:{thought:'旧思考',quotes:[]},evidence:[{id:'R1',text:'十八个。',label:'样例'}],
      question:'解释组间差异，然后改写我的思考并摘抄原文。partial-draft fixture'+(incomplete?' never complete':'')};
    const result=await runTurn(input,{directory,fixture:true});
    assert.equal(result.metrics.calls.filter((n:string)=>n==='learning_edit_literature').length,2);
    assert.match(result.answer,/分母不同会影响比较/);assert.doesNotMatch(result.answer,/已写入右栏/);
    if(incomplete){assert.equal(result.edit,undefined);assert.match(result.answer,/没有改动.*草稿/);}
    else assert.deepEqual(result.edit,{thought:'我的修订。',quotes:[{id:'R1',quote:'十八个。'}]});
  }
});

test('editor retries keep the undo baseline; matching text on another page stays distinct',()=>{
  const d=newReadingDraft({sections:[]}),position={kind:'pdf' as const,path:'样例.pdf',sourceId:'p',page:1};
  d.thought='初稿';d.clips=[{materialId:'m',sourceId:'p',sectionTitle:'第一章',excerpt:'同一句',locator:position}];
  const change={thought:'修改',quotes:[{text:'同一句',locator:position},{text:'同一句',locator:{...position,page:2}}]};
  const old=readingDraftVersion(d);d.thought='等待期间的手写';
  assert.equal(applyReadingDraftChange(d,old,change),false);assert.equal(d.thought,'等待期间的手写');
  assert.equal(applyReadingDraftChange(d,readingDraftVersion(d),change),true);
  const undo=d.undo;assert.equal(undo?.thought,'等待期间的手写');
  assert.equal(applyReadingDraftChange(d,readingDraftVersion(d),change),true);assert.equal(d.undo,undo);
  assert.deepEqual(draftFacts(d),change.quotes);
});

test('a host receipt verifies the exact ordered passages, including a repeated sentence on a different page',async t=>{
  const text='同一句原文';
  const fact=(page:number)=>({text,locator:{kind:'pdf' as const,path:'sample.pdf',sourceId:'p',page}});
  for(const [label,before,after,added] of [
    ['append the second page',[1],[1,2],1],['retry the second page',[1,2],[1,2],0],
    ['omit the second page',[1],[1],null],['write to the third page',[1],[1,3],null],
    ['append the second page twice',[1],[1,2,2],null],['swap the source order',[1],[2,1],null]
  ] as const)await t.test(label,async()=>{
    let pages:readonly number[]=before;
    const host=new ChatController({active:'',conversations:[]},async()=>{},async turn=>{
      assert.deepEqual(turn.literature,{thought:'',quotes:before.map(()=>text)});
      return {read:['R1'],answer:'已添加摘录',edit:{quotes:[{id:'R1',quote:text}]}};
    },{
      read:()=>({version:'v1',thought:'',quotes:pages.map(()=>text),quoteFacts:pages.map(fact)}),
      apply:()=>{pages=after;return true;}
    });
    await host.useReading({materialId:'m',entryId:'ann',label:'样例'},modelConnection('local','http://localhost:11434/v1','fixture'));
    await host.attach({label:'第二页',text,target:{kind:'selection',locator:fact(2).locator}});
    host.current!.draft='把这句摘进右栏。';await host.send();
    const turn=host.current!.turns[0];
    if(added===null){
      assert.equal(turn.state,'failed');assert.match(turn.error??'',/核实/);
      assert.equal(turn.editStatus,undefined);assert.equal(turn.draftReceipt,undefined);assert.equal(turn.answer,'');
    }else{
      assert.equal(turn.state,'done');assert.deepEqual(turn.draftReceipt,{addedQuotes:added});
    }
  });
});
