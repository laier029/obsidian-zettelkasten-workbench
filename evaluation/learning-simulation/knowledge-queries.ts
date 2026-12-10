// Run the frozen transfer questions through the same read/search tools used by desktop chat.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {projectCard,projectContext} from '../../workbench/src/core/learning-projects';
import {archives,catalog,sessionReadbacks} from './project-fixture';
import {cases} from './cases.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const chosen=['recall-with-different-words','cross-source','no-measurement','ambiguous'];
const requested=process.argv.slice(2);
if(requested.some(id=>!chosen.includes(id)))throw Error('可选题目为 '+chosen.join('、'));
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const connection=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const directory=join(root,'.local','knowledge-queries');
await mkdir(directory,{recursive:true});
const output=await mkdtemp(join(directory,'round-'));
console.log(output);
const vault=join(output,'vault');
execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench')});
const records=await catalog(vault);
const notes=records.map(record=>({...record,materialId:record.address.materialId,entryId:record.address.entryId}));
const project={id:randomUUID(),title:'机器学习评估',cards:records.filter(r=>r.kind==='permanent').map(r=>projectCard(r,records))};
const results=[];
for(const id of requested.length?requested:chosen){
  const task=cases.find(t=>t.id===id)!;
  const runtime=join(output,id);
  const result=await runTurn({mode:'chat',chatId:randomUUID(),question:task.question,notes,evidence:[],agreements:'',
    project:projectContext(project,'',records),allowNoteWrites:true},{directory:runtime,connection,semanticCache:join(output,'semantic')});
  const sessions=await archives(runtime);
  assert.equal(sessions.length,1);
  const observed=await sessionReadbacks(sessions[0],records);
  const readBlocks=observed.reads.map(r=>r.block);
  const citedIds=[...new Set(Array.from(result.answer.matchAll(/\bN-[a-f\d]{16}\b/gi),(m:RegExpMatchArray)=>m[0]))];
  const eligible=task.anyEvidence??[];
  const cited=citedIds.map(id=>records.find(n=>n.id===id)?.address.block);
  const answer={id,question:task.question,answer:result.answer,session:observed.id,calls:result.metrics.calls,
    readBlocks,citedBlocks:cited,search:result.recall?.searches??[],preparedWrites:result.changes?.length??0,
    ...(eligible.length?{readGold:eligible.some(block=>readBlocks.includes(block)),citedGold:eligible.some(block=>cited.includes(block))}:{})};
  results.push(answer);
  await writeFile(join(output,'result.json'),JSON.stringify({model,project:'四张模拟卡、空共享记忆，每题独立聊天',results},null,2)+'\n');
  console.log(JSON.stringify({id,readBlocks,cited,readGold:answer.readGold,citedGold:answer.citedGold,preparedWrites:answer.preparedWrites}));
}
