import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot} from '../example/corpus.mjs';
import {findViews,verifyFact,checkProposal,parseViews} from '../learning-agent/core.mjs';
import {links,facts} from './cases.mjs';
test('12 gold tuples can be traced to literal source sentences',()=>{
 for(const [id,line,period,subject,value,unit] of facts){
  const f={sourceId:id+'-'+line,period,subject,value,unit,quote:period+'，'+subject+'为'+value+unit+'。'};
  const s=snapshot(id,'facts','');
  assert.ok(verifyFact(s,f));assert.equal(verifyFact(s,{...f,unit:'千克'}),false);
  assert.equal(verifyFact(s,{...f,value:'400'}),false);
 }
});
test('retrieval and source IDs, including unanswerable questions',()=>{
 for(const [query,gold] of links){
  const views=findViews(snapshot('inventory','link',query),query).map(v=>v.id);
  if(gold)assert.ok(views.includes(gold));else assert.deepEqual(views,[]);
 }
});
test('AI and source text cannot become the learner author',()=>{
 assert.deepEqual(parseViews('- **我的观点**：观测期只有两周 ^ann-abc\n- **原文事实**：12%。\n> AI 解释','M','L').map(v=>v.text),['观测期只有两周']);
});
test('drafts require a response and references from the selected set',()=>{
 const s=snapshot('inventory','draft','');
 const p={kind:'draft',text:'draft',refs:['ann-cost'],facts:[]};
 assert.throws(()=>checkProposal(s,p));assert.throws(()=>checkProposal({...s,reply:'yes',selectedRefs:[]},p));
 assert.equal(checkProposal({...s,reply:'yes',selectedRefs:['ann-cost']},p).text,'draft');
});

test('verified numeric facts bind the written measure, period and value without cutting a number or percent sign',()=>{
  const check=(source,quote,subject,value,unit,period='')=>verifyFact({evidence:[{id:'r',text:source}]},{sourceId:'r',quote,subject,value,unit,period});
  const both='甲组缺货率为12%，乙组缺货率为18%。';
  assert.ok(check(both,both,'甲组缺货率','12','%'));
  assert.ok(check(both,both,'乙组缺货率','18','%'));
  assert.equal(check(both,both,'甲组缺货率','18','%'),false);
  assert.equal(check(both,both,'乙组缺货率','18',''),false);
  assert.equal(check(both,'甲组缺货率为1','甲组缺货率','1',''),false);
  assert.equal(check(both,'甲组缺货率为12','甲组缺货率','12',''),false);
  const periods='首轮甲组缺货率为12%，次轮甲组缺货率为18%。';
  assert.equal(check(periods,periods,'甲组缺货率','18','%','首轮'),false);
  assert.ok(check(periods,periods,'甲组缺货率','18','%','次轮'));
  const negatives='样本差值为−2.5个百分点，第二组成本为1,200元。';
  assert.ok(check(negatives,negatives,'样本差值','−2.5','个百分点'));
  assert.equal(check(negatives,negatives,'样本差值','2.5','个百分点'),false);
  assert.ok(check(negatives,negatives,'第二组成本','1,200','元'));
  const paired='甲乙组的增长率分别为12%和18%。';
  assert.equal(check(paired,paired,'甲乙组的增长率','12','%'),false);
});
