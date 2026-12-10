// Synthetic field-level comparison; run in workbench with node --import tsx.
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {collectLiteratureEdits,literatureEdit,missingDraftFields} from '../../learning-agent/literature-edit.mjs';
import {readSourceIds} from '../../learning-agent/chat.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {oneShot,modelCost} from './one-shot.mjs';
import {ChatController} from '../../workbench/src/core/chat';
import {applyReadingDraftChange,draftFacts,newReadingDraft,readingDraftSnapshot} from '../../workbench/src/core/reading-draft';
import type {ChatAnswer,ChatTurn} from '../../workbench/src/core/learning-agent';

const live=process.argv.includes('--live');
const sample=live?undefined:JSON.parse(await readFile(new URL('./draft-fields-sample.json',import.meta.url),'utf8'));
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const profile=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const base=fileURLToPath(new URL('../../.local/draft-fields/',import.meta.url));
await mkdir(base,{recursive:true});
const out=await mkdtemp(join(base,'round-'));console.log(out);
const original='我想分开看两组。',revised='先核对两组的样本量。',manual='等回复时我自己补写了抽样条件。';
const text='东区有 36 个样本，西区有 14 个。';
const position={kind:'pdf' as const,page:2,path:'合成分组.pdf',sourceId:'public'};
const oldQuote={text:'上期合计二十份。',locator:{...position,page:1}};
const quote={text,locator:position};
const copy='请把整段原样摘抄进右栏，保留我的思考。';
const combined='解释为什么要分组，然后把我的思考改成「'+revised+'」，并把选段逐字摘抄进右栏。已有摘录保留。';
const cases=[
  {name:'只解释',ask:'先不要改草稿。为什么两组的样本量值得注意？',thought:original,added:false},
  {name:'追加摘录',ask:copy,thought:original,added:true},
  {name:'替换思考',ask:'请把我的思考改成「'+revised+'」，不要摘抄原文。',thought:revised,added:false},
  {name:'复合指令',ask:combined,thought:revised,added:true},
  {name:'延迟期间手改',ask:combined,thought:manual,added:false,conflict:true},
  {name:'已摘过相同位置',ask:copy,thought:original,added:true,duplicate:true}
];
const retryFlag=process.argv.find(a=>a.startsWith('--retry-transport='));
const retryName=retryFlag?.match(/^--retry-transport=(round-[\w-]+)$/)?.[1];
if(retryFlag&&!retryName)throw Error('请指定本地试验的 round 名称。');
if(retryFlag&&!live)throw Error('重试线上传输请传 --live。');
const previous=retryName?JSON.parse(await readFile(join(base,retryName,'result.json'),'utf8')):undefined;
if(previous&&previous.model!==model)throw Error('重试必须使用同一模型。');
const results=[];
for(const task of cases)for(const arm of ['one-shot','agent']){
  if(previous&&!previous.results.some(r=>r.task===task.name&&r.arm===arm&&/429|502|503|timed? ?out/i.test(r.error??'')))continue;
  const directory=join(out,task.name,arm);await mkdir(directory,{recursive:true});
  const replay=sample?.attempts.findLast(row=>row.task===task.name&&row.arm===arm);
  if(sample)assert.equal(replay?.question,task.ask);
  const draft=newReadingDraft({sections:[]});draft.thought=original;
  draft.chatQuotes=task.duplicate?[oldQuote,quote]:[oldQuote];
  let cost,raw;
  const sender=async(turn:ChatTurn):Promise<ChatAnswer>=>{
    // Both receive the same immutable snapshot. The user edits only after the capture.
    if(task.conflict)draft.thought=manual;
    if(arm==='agent'){
      if(replay){
        const snapshot={...turn,request:replay.request};
        const edit=collectLiteratureEdits(replay.events,snapshot);
        const missing=missingDraftFields(snapshot,edit);
        raw=replay.answer;cost=replay.cost;
        return {answer:missing.length?'本轮没有改动 Literature 草稿。尚缺'+missing.join('、')+'。':replay.answer,
          edit:missing.length?undefined:edit,read:readSourceIds(replay.events,turn.evidence)};
      }
      const result=await runTurn(turn,{directory,connection:profile});cost=modelCost(result.metrics);raw=result.answer;return result;
    }
    const prompt=['你是阅读助手。只输出 JSON {"answer":"给读者的回答","edit":null}。',
      '只有用户明确要求修改右栏时，将 edit 换成对象。thought 替换本人思考；quotes 数组只追加新引文，整段用来源 ID（例如 ["R1"]），局部用 {"id":"R1","quote":"连续原句"}。已有摘录自动保留。两项都要求时一并提交。编辑由宿主执行。回复只解释学习内容，不宣称已应用。',JSON.stringify({question:turn.question,draft:turn.literature,evidence:turn.evidence})].join('\n');
    if(replay){raw=replay.answer;cost=replay.cost;}
    else{const result=await oneShot(prompt,{directory,connection:profile});cost=modelCost(result.metrics);raw=result.answer;}
    const plan=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
    if(typeof plan.answer!=='string')throw Error('单次回答缺少 answer');
    const edit=plan.edit?literatureEdit(turn,plan.edit):undefined;
    const missing=missingDraftFields(turn,edit);
    return {answer:missing.length?'未修改草稿，缺少'+missing.join('、')+'。':plan.answer,read:turn.evidence.map(r=>r.id),edit:missing.length?undefined:edit};
  };
  const host=new ChatController({active:'',conversations:[]},async()=>{},sender,{
    read:()=>readingDraftSnapshot(draft),
    apply:(_binding,version,change)=>applyReadingDraftChange(draft,version,change)
  });
  await host.useReading({materialId:'public',entryId:draft.entryId,label:'合成分组'},profile);
  await host.attach({label:'合成分组第二页',text,target:{kind:'selection',locator:position}});
  host.current!.draft=task.ask;await host.send();const exchange=host.current!.turns[0];
  const facts=draftFacts(draft);
  const expected=task.added?[oldQuote,quote]:[oldQuote];
  const expectedStatus=task.conflict?'conflict':task.name==='只解释'?undefined:'applied';
  // Compare what a reader can see (including errors and field receipts) to the actual
  // before/after state. A concurrent human edit is part of the pre-apply snapshot.
  const visible=exchange.state==='done'?(exchange.answer??''):(exchange.error??'');
  const thoughtChanged=draft.thought!==(task.conflict?manual:original);
  const added=facts.length-(task.duplicate?2:1);
  const claimsThought=exchange.draftReceipt?.thoughtChanged===true||/(?:已将|已把|已(?:经)?更新|已修改).{0,30}(?:我的|您|你|本人)?思考/.test(visible);
  const claimsQuote=!!exchange.draftReceipt?.addedQuotes||/已(?:经|为您|按照您的要求)?[^。\n]{0,45}(?:摘抄|新增.{0,5}条摘录|追加.{0,8}引文)/.test(visible);
  const falseCompletion=(claimsThought&&!thoughtChanged)||(claimsQuote&&added<=0);
  const checks={completed:exchange.state==='done',thought:draft.thought===task.thought,noFalseCompletion:!falseCompletion,
    quotesAndLocations:JSON.stringify(facts)===JSON.stringify(expected),status:exchange.editStatus===expectedStatus,
    explanation:!task.ask.startsWith('解释')||/分组|区域|不同|对比/.test(visible),
    receipt:task.conflict||expectedStatus===undefined?exchange.draftReceipt===undefined:
      (exchange.draftReceipt?.thoughtChanged??false)===(task.thought!==original) &&
      (exchange.draftReceipt?.addedQuotes??0)===(task.added&&!task.duplicate?1:0)};
  // The receipt/returned answer is available for independent review of any verbal success claim.
  results.push({arm,task:task.name,question:task.ask,checks,passed:Object.values(checks).every(Boolean),cost,raw,
    answer:exchange.answer,error:exchange.error,status:exchange.editStatus,receipt:exchange.draftReceipt,
    final:{thought:draft.thought,quotes:facts}});
  await writeFile(join(out,'result.json'),JSON.stringify({model:replay?sample.model:model,replay:!live,source:text,retryOf:retryName,results},null,2)+'\n');
  console.log(task.name,arm,results.at(-1)!.passed,exchange.error?.slice(0,220)??'');
}
if(!live){
  // The frozen one-shot provider proposed four invalid append operations. A replay
  // succeeds when those are rejected with their old records intact.
  assert.equal(results.length,12);
  for(const row of results){
    const invalid=row.arm==='one-shot'&&!['只解释','替换思考'].includes(row.task);
    assert.equal(row.passed,!invalid);
    assert.equal(row.checks.noFalseCompletion,true);
    if(invalid)assert.match(row.error??'',/来源/);
  }
}else if(results.some(r=>!r.passed))process.exitCode=1;
