import {test} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
import {completeGroups,readWikiGroups} from "../src/views/wiki-groups";

test("Wiki maps only genuine attachment reads in this batch to their original permanent cards",()=>{
  const json=JSON.stringify([{question:'分组',ids:['R1','R2','R3','R4','N-private']},{question:'重复',ids:['R2']}]);
  assert.deepEqual(readWikiGroups(json,['N-a','N-b','N-c'],[{id:'R2',ranges:[[0,10]],complete:true}]),[{question:'分组',ids:['N-b']}]);
  assert.deepEqual(readWikiGroups(json,['N-other'],[{id:'R1',ranges:[[0,10]],complete:true}]),[{question:'分组',ids:['N-other']}]);
});

test("a wiki can never invent, duplicate or omit a current viewpoint",()=>{
  assert.deepEqual(completeGroups(["a","b","c"],[
    {question:"共同问题",ids:["a","x","b"]},
    {question:"重复的小节",ids:["a"]},
    {question:" ",ids:["c"]},
  ]),[{question:"共同问题",ids:["a","b"]},{question:"尚未归组",ids:["c"]}]);
});


test('a real DSH receipt with one character of a second permanent card leaves that card ungrouped',async t=>{
  const {runTurn}=await import(new URL('../../learning-agent/runtime.mjs',import.meta.url).href);
  const {readEvidence}=await import(new URL('../../learning-agent/evidence.mjs',import.meta.url).href);
  const directory=await mkdtemp(join(tmpdir(),'learning-wiki-coverage-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const evidence=[{id:'R1',label:'甲',text:''},{id:'R2',label:'乙',text:'第二张卡片和自己的判断。'.repeat(600)}];
  for(let length=3800;length<=4096;length++){
    evidence[0].text='a'.repeat(length);
    if(readEvidence(evidence).records?.[1]?.text.length===1)break;
  }
  assert.equal(readEvidence(evidence).records?.[1]?.text.length,1);
  const reply=await runTurn({mode:'chat',chatId:'wiki',question:'wiki coverage fixture',evidence},{directory,fixture:true});
  assert.deepEqual(reply.read,['R1','R2']);
  assert.deepEqual(reply.evidenceCoverage[1],{id:'R2',ranges:[[0,1]],complete:false});
  const groups=readWikiGroups(reply.answer,['N-first','N-second'],reply.evidenceCoverage);
  assert.deepEqual(completeGroups(['N-first','N-second'],groups),[
    {question:'证据覆盖',ids:['N-first']},{question:'尚未归组',ids:['N-second']}
  ]);
  assert.deepEqual(reply.metrics.calls,['learning_evidence']);
});
