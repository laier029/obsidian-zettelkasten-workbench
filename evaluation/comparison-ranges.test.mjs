import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runTurn} from '../learning-agent/runtime.mjs';
import {comparisonDocument,parseComparison} from '../learning-agent/semantic-comparison.mjs';

test('two genuine attachment IDs do not validate a quote on a page which never reached the model',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-pair-ranges-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  const fill='观察条件与时间记录。'.repeat(900);
  const rows=[{text:'VISIBLE-ONE 分组时要核对基数。'+fill,quotes:[]},{text:'',quotes:['VISIBLE-TWO 两组使用不同基数。'+fill+'末段才写出复核后的基数。']}];
  const documents=rows.map(row=>comparisonDocument(row));
  const evidence=documents.map((doc,i)=>({id:'R'+(i+1),label:'记录',text:doc.text}));
  const turn={mode:'chat',chatId:'unseen',requireAllEvidence:true,question:'range pair fixture report tail',evidence};
  const result=await runTurn(turn,{directory,fixture:true});
  assert.deepEqual(result.read,['R1','R2']);
  assert.deepEqual(result.metrics.calls,['learning_evidence','learning_evidence']);
  assert.ok(result.evidenceCoverage.every(read=>!read.complete));
  assert.throws(()=>parseComparison(result.answer,documents,result.evidenceCoverage),/R2.*本轮已读/);
  const prefix=await runTurn({...turn,chatId:'seen',question:'range pair fixture report prefix'},{directory,fixture:true});
  const view=parseComparison(prefix.answer,documents,prefix.evidenceCoverage);
  assert.match(view,/我的记录「分组时要核对基数」/);
  assert.match(view,/原文摘录「两组使用不同基数」/);
  assert.match(view,/本轮查阅了部分文字/);
  assert.equal(prefix.metrics.calls.length,2);

  const duplicate=comparisonDocument({text:'VISIBLE-TWO 两组使用不同基数。'+fill,quotes:['两组使用不同基数']});
  const wrong=await runTurn({...turn,chatId:'wrong-role',question:'range pair fixture report prefix',
    evidence:[evidence[0],{...evidence[1],text:duplicate.text}]},{directory,fixture:true});
  assert.throws(()=>parseComparison(wrong.answer,[documents[0],duplicate],wrong.evidenceCoverage),/R2.*本轮已读/);
});
