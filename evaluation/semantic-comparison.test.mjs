import assert from 'node:assert/strict';
import test from 'node:test';
import {comparisonDocument,comparisonPrompt,parseComparison} from '../learning-agent/semantic-comparison.mjs';

const rows=[{text:'我以为标签越多，东西就越容易找到。',quotes:['标签管理']},
  {text:'',quotes:['在同一只盒子上贴四类标签后，小李翻找所花时间更长。']}];
const documents=rows.map(row=>comparisonDocument(row));
const coverage=documents.map((doc,i)=>({id:'R'+(i+1),ranges:[[0,doc.text.length]],complete:true}));
const answer={relation:'可能反例',ground:[{id:'R2',role:'原文摘录',quote:'小李翻找所花时间更长'},
  {id:'R1',role:'我的记录',quote:'标签越多，东西就越容易找到'}],focus:'标签越多'};

test('a valid pair shows verified authorship and never displays free model prose',()=>{
  assert.match(comparisonPrompt(rows),/learnin[g]_evidence/);
  const text=parseComparison(JSON.stringify({...answer,reason:'原书已经证明该观点'}),documents,coverage);
  assert.match(text,/R1 · 我的记录/);assert.match(text,/R2 · 原文摘录/);assert.match(text,/关于「标签越多」/);
  assert.doesNotMatch(text,/原书已经证明/);
});

test('wrong side, invented quotation, mistaken authorship and missing second read fail closed',()=>{
  const ground=answer.ground;
  for(const edit of [[{...ground[0],role:'我的记录'},ground[1]],[{...ground[0],id:'R1'},ground[1]],
    [ground[0],{...ground[1],quote:'四类标签降低效率'}],[ground[0],{...ground[1],role:'原文摘录'}]])
    assert.throws(()=>parseComparison(JSON.stringify({...answer,ground:edit}),documents,coverage));
  assert.throws(()=>parseComparison('模型改成了直接撰写报告',documents,coverage));
  assert.doesNotMatch(parseComparison(JSON.stringify({...answer,focus:'编造主题'}),documents,coverage),/编造主题/);
});


test('identical words under locations or verified metadata cannot substitute for the unread author field',()=>{
  const extended=[documents[0],comparisonDocument(rows[1],['小李翻找所花时间更长'],['小李翻找所花时间更长'])];
  const afterQuote=extended[1].spans[0].end;
  const metadataOnly=[coverage[0],{id:'R2',ranges:[[afterQuote,extended[1].text.length]],complete:false}];
  assert.throws(()=>parseComparison(JSON.stringify(answer),extended,metadataOnly),/R2.*本轮已读/);
  const start=extended[1].text.indexOf('小李翻找所花时间更长');
  const gap=[coverage[0],{id:'R2',ranges:[[start,start+3],[start+4,afterQuote]],complete:false}];
  assert.throws(()=>parseComparison(JSON.stringify(answer),extended,gap),/R2.*本轮已读/);
  assert.throws(()=>parseComparison(JSON.stringify(answer),documents,undefined),/本轮已读/);
});
