import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {runTurn} from '../learning-agent/runtime.mjs';
import {boundedEndpoint} from './context-endpoint.mjs';

async function longProjectSession(t,increaseReserve) {
  const {options,requests}=await boundedEndpoint(t,text=>Math.ceil(text.length/4));
  if(increaseReserve){
    const patch=join(options.directory,'trial.plugins.yml');
    await writeFile(patch,JSON.stringify([{id:'compaction-basic',config:{headroomTokens:6144,retainTokens:1024,maxTokens:2500}}]));
    options.chatPlugins=patch;
  }
  const card={id:'N-0000000000000001',title:'评估样本',kind:'permanent',text:'CARD-BEFORE',version:'v1',quotes:[],basis:[]};
  const project={id:'P1',title:'范围',memory:'MEMORY-BEFORE',cards:[{id:card.id,title:card.title}]};
  const base={mode:'chat',chatId:'long-reading',question:'请读我这次圈选的段落。',notes:[card],project};
  const first=await runTurn({...base,question:'REOPEN-CARD 请打开项目关联的卡。',evidence:[],agreements:'OLD-PREFERENCE'},options);
  assert.match(first.answer,/CARD-BEFORE/);
  let compacted=false,truncated=false;
  for(let i=0;i<6;i++){
    const turn={...base,agreements:i===0?'OLD-PREFERENCE':'CURRENT-PREFERENCE',evidence:[{id:'R1',label:'本轮摘录 '+i,text:'example '.repeat(3700)+'END-'+i}]};
    let result;
    try{result=await runTurn(turn,options);}
    catch(error){
      if(increaseReserve)throw error;
      assert.match(error.message,/输出上限.*同一学习项目内新建会话.*较短选段/);
      assert.equal(requests.at(-1).truncatedOutput,true);
      truncated=true;break;
    }
    assert.deepEqual(result.read,['R1']);
    compacted ||= result.metrics.events.includes('compaction/summary');
  }
  const current=await runTurn({...base,...(truncated?{chatId:'user-reopened-project'}:{}),project:{...project,memory:'MEMORY-AFTER'},notes:[{...card,text:'CARD-AFTER',version:'v2'}],
    question:'REOPEN-CARD 请重读目前的项目卡和项目记忆。',evidence:[],agreements:'CURRENT-PREFERENCE'},options);
  assert.deepEqual(current.projectRead,{id:project.id});
  assert.deepEqual(current.recall.read,[card.id]);
  assert.match(current.answer,/MEMORY-AFTER/);assert.match(current.answer,/CARD-AFTER/);
  assert.doesNotMatch(current.answer,/MEMORY-BEFORE|CARD-BEFORE/);
  assert.ok(!requests.some(r=>r.exhausted),'sent a request exceeding the input plus output budget: '+JSON.stringify(requests.map(({summary,price,maxTokens})=>({summary,price,maxTokens}))));
  if(!truncated)assert.ok(requests.some(r=>r.summary)&&compacted,'expected real DSH compaction event and an auxiliary summary request');
  assert.ok(requests.every(r=>r.maxTokens>0&&r.maxTokens<=2500),'unexpected auxiliary output reservations: '+JSON.stringify(requests.filter(r=>!(r.maxTokens>0&&r.maxTokens<=2500)).map(({maxTokens,price,summary})=>({maxTokens,price,summary}))));
  for(const request of requests.filter(r=>r.summary)){
    assert.match(request.prompt,/CURRENT-PREFERENCE/);
    assert.doesNotMatch(request.prompt,/OLD-PREFERENCE/);
  }
  assert.equal(requests.at(-1).receivedCheckpoint,!truncated);
  assert.match(requests.at(-1).prompt,/CURRENT-PREFERENCE/);
  assert.doesNotMatch(requests.at(-1).prompt,/OLD-PREFERENCE/);
  t.diagnostic('fixture requests='+requests.length+', summaries='+requests.filter(r=>r.summary).length+', peak input plus reserved output='+Math.max(...requests.map(r=>r.price+r.maxTokens)));
}

test('a long project turn can reopen the current card after a provider output limit',t=>longProjectSession(t,false));
test('with a larger experimental reserve the same long project stays in one session and retains its checkpoint',t=>longProjectSession(t,true));

test('an output limit before any tool call gives a recovery instruction without replaying the question',async t=>{
  const {options,requests}=await boundedEndpoint(t,text=>Buffer.byteLength(text),'output-limit');
  await assert.rejects(runTurn({mode:'chat',chatId:'one-request',question:'解释一个概念。',evidence:[]},options),/输出上限.*新建临时聊天/);
  assert.equal(requests.length,1);
  assert.equal(requests[0].truncatedOutput,true);
});

test('one accepted long Chinese attachment can be opened and its ending verified through the real DSH protocol',async t=>{
  // A byte-level fixture tokenizer encodes every UTF-8 byte as one token.
  const {options,requests}=await boundedEndpoint(t,text=>Buffer.byteLength(text),'tail');
  const ending='原段最后的核对值为甲七三。';
  const text='同一组观察要重新核对记录的条件。'.repeat(2100)+ending;
  assert.ok(text.length<=36000);
  const turn={mode:'chat',chatId:'long-selection',question:'这段原文的最后核对值是什么？',
    evidence:[{id:'R1',label:'合成选段',text}]};
  const result=await runTurn(turn,options).catch(error=>{
    assert.fail(error.message+'; fixture input plus reserved output = '+requests.map(r=>r.price+r.maxTokens).join(', '));
  });
  assert.ok(result.answer.includes(ending));
  assert.deepEqual(result.read,['R1']);
  assert.deepEqual(result.metrics.calls,['learning_evidence','learning_evidence']);
  assert.equal(result.evidenceCoverage[0].complete,false);
  assert.equal(result.evidenceCoverage[0].ranges.length,2);
  assert.ok(requests.every(r=>!r.exhausted));
  t.diagnostic('UTF-16 units='+text.length+', UTF-8 bytes='+Buffer.byteLength(text)+', fixture peak='+Math.max(...requests.map(r=>r.price+r.maxTokens)));
});

test('sequential reads of a full Chinese selection deliver every character within the same bounded model window',async t=>{
  const {options,requests,receivedPages}=await boundedEndpoint(t,text=>Buffer.byteLength(text),'all');
  const ending='最后的核对值为己四一。';
  const text='同一组观察要重新核对记录的条件。'.repeat(2100)+ending;
  const result=await runTurn({mode:'chat',chatId:'read-all',question:'从头读到最后，收尾的核对值是什么？',
    evidence:[{id:'R1',label:'合成选段',text}]},options).catch(error=>{
    assert.fail(error.message+'; fixture input plus reserved output = '+requests.map(r=>r.price+r.maxTokens).join(', '));
  });
  assert.ok(result.answer.includes(ending));
  const byPosition=[...receivedPages.entries()].sort((a,b)=>a[0]-b[0]);
  assert.equal(byPosition.map(([,chunk])=>chunk).join(''),text);
  assert.equal(result.metrics.calls.length,receivedPages.size);
  assert.deepEqual(result.evidenceCoverage,[{id:'R1',ranges:[[0,text.length]],complete:true}]);
  assert.ok(requests.some(r=>r.summary));
  t.diagnostic('continuous pages='+receivedPages.size+', summaries='+requests.filter(r=>r.summary).length+', peak='+Math.max(...requests.map(r=>r.price+r.maxTokens)));
  assert.ok(requests.every(r=>!r.exhausted), JSON.stringify(requests.map(({price,maxTokens,summary})=>({price,maxTokens,summary}))));
});
