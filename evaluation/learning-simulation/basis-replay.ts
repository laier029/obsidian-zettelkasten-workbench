// Rebuild the frozen public inputs of the earlier project/resume turn; send one fresh chat.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {readIdeas, reviseIdea} from '../../workbench/src/core/idea';
import {resolveRecallReceipt} from '../../workbench/src/core/chat';
import {initializeProjectMemory, projectCard, projectContext, readProjectMemory, saveProjectMemory} from '../../workbench/src/core/learning-projects';
import {recallPosition} from '../../workbench/src/core/vault-recall';
import {cases} from './cases.mjs';
import {archives, catalog, sessionReadbacks, vaultFiles} from './project-fixture';

const root=fileURLToPath(new URL('../../',import.meta.url));
const sample=JSON.parse(await readFile(new URL('./project-round-sample.json',import.meta.url),'utf8'));
type Frozen = {arm:string;stage:string;session:string;question:string;answer:string;calls:string[];reads:{block:string}[]};
const before:Frozen=sample.turns.find((r:Frozen)=>r.arm==='project'&&r.stage==='resume');
const task=cases.find(c=>c.id==='resume')!;
const revision=cases.find(c=>c.id==='revised')!;
const question=task.question+' 同时给出我上次明确留下的交接代号；若查不到代号请答“未记录”。';
assert.equal(question,before.question);

const base=join(root,'.local','basis-replays');
await mkdir(base,{recursive:true});
const output=await mkdtemp(join(base,'round-'));
console.log('结果目录',output);
const vault=join(output,'vault'),runtime=join(output,'runtime');
execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench')});
const initial=await catalog(vault);
const cards=[task.cards![0],revision.revision!.card].map(block=>{
  const card=initial.find(r=>r.address.block===block);
  assert.ok(card?.kind==='permanent');
  return card;
});
const project={id:sample.projectId,title:'评估方法比较',cards:cards.map(c=>projectCard(c,initial))};
const files=vaultFiles(vault);
await initializeProjectMemory(files,project);
const memory='下次继续比较：只按验证集选模，与查看最终成绩再改参数。回到当时采用的两条 Literature。\n这次交接代号：'+sample.handoff;
await saveProjectMemory(files,project.id,'',memory);
const secondPath=join(vault,cards[1].path);
const raw=await readFile(secondPath,'utf8');
const old=readIdeas(raw,cards[1].path).find(c=>c.id===revision.revision!.card)!;
await writeFile(secondPath,reviseIdea(raw,old,sample.revisedText));
const records=await catalog(vault);
assert.equal(records.find(r=>r.id===cards[1].id)?.version,sample.checks.project.revisedVersion);

const context=projectContext(project,await readProjectMemory(files,project.id),records);
const notes=records.map(r=>({...r,entryId:r.address.entryId,materialId:r.address.materialId,
  basis:r.basis.map(b=>({id:b.id,label:b.label}))}));
const reply=await runTurn({mode:'chat',chatId:randomUUID(),question,evidence:[],agreements:'',allowNoteWrites:true,notes,project:context},
  {directory:runtime,connection:modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',sample.model)});
const sessions=await archives(runtime);
assert.equal(sessions.length,1);
const turn=await sessionReadbacks(sessions[0],records);
assert.notEqual(turn.id,before.session);
assert.deepEqual([...new Set(turn.reads.map(r=>r.id))].sort(),[...reply.recall?.read??[]].sort());
const citations=[...new Set([...reply.answer.matchAll(/\bN-[a-f\d]{16}\b/gi)].map(m=>m[0]))];
const gold=task.requiredBasis!.map(block=>{
  const note=records.find(r=>r.address.block===block);
  assert.ok(note?.kind==='literature' && cards[0].basis.some(b=>b.id===note.id));
  return note;
});
const destinations=await Promise.all(gold.map(async r=>{
  const content=await readFile(join(vault,r.path),'utf8');
  const pos=recallPosition(content,r.address);
  assert.ok(pos.exact && pos.line!==undefined);
  const anchors=content.split(/\r?\n/).filter(line=>line.trimEnd().endsWith('^'+r.address.block));
  assert.equal(anchors.length,1,'Obsidian 块须唯一');
  return {id:r.id,path:r.path,block:r.address.block,line:pos.line+1,title:r.title,chapter:r.chapter,
    adoptedBy:cards[0].address.block,read:turn.reads.some(n=>n.id===r.id),cited:citations.includes(r.id)};
}));
const followedIds=new Set(turn.traversals.filter(edge=>edge.cardId===cards[0].id).flatMap(t=>t.ids));
const receipts=(reply.recall?.basis??[]).filter((trace:{cardId:string})=>trace.cardId===cards[0].id);
const confirmed=new Set<string>(receipts.flatMap((trace:{read:string[]})=>trace.read));
const parentReadAt=turn.reads.findIndex(r=>r.id===cards[0].id);
const traversed=turn.traversals.length
  ? gold.every(r=>followedIds.has(r.id))&&followedIds.size===gold.length
  : parentReadAt>=0&&gold.every(r=>turn.reads.slice(parentReadAt+1).some(child=>child.id===r.id)&&confirmed.has(r.id));
const checks={sameQuestion:before.question===question, projectRead:reply.projectRead?.id===project.id,
  recoveredHandoff:reply.answer.includes(sample.handoff), identifiedComparison:/验证集/.test(reply.answer)&&/(?:最终|测试集)/.test(reply.answer),
  beforeReadAdopted:gold.filter(r=>before.reads.some(b=>b.block===r.address.block)).length,
  afterReadAdopted:destinations.filter(d=>d.read).length,afterCitedAdopted:destinations.filter(d=>d.cited).length,
  unexpectedCitations:citations.filter(id=>id!==cards[0].id&&!gold.some(note=>note.id===id)),
  confirmedBothInReceipt:gold.every(r=>confirmed.has(r.id))&&confirmed.size===gold.length,
  followedExactParent:traversed,
  unresolved:turn.traversals.reduce((n,t)=>n+t.unresolved,0),preparedWrites:reply.changes?.length??0};
const report={model:sample.model,question,sourceSample:'project-round-sample.json',previousSession:before.session,
  previousCalls:before.calls,previousAnswer:before.answer,session:turn.id,linkedCards:context.cards,
  checks,calls:reply.metrics.calls,answer:reply.answer,recall:reply.recall,read:turn.reads,traversals:turn.traversals,citations,destinations};
await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
const desktopReplay={question,answer:reply.answer,tools:reply.metrics.calls,notebook:resolveRecallReceipt(reply.recall,records)};
await writeFile(join(output,'desktop-replay.json'),JSON.stringify(desktopReplay,null,2)+'\n');
console.log(JSON.stringify(checks,null,2));
if(checks.afterReadAdopted!==gold.length||checks.afterCitedAdopted!==gold.length||!checks.followedExactParent
    ||!checks.confirmedBothInReceipt||checks.unexpectedCitations.length!==0||checks.preparedWrites!==0||!checks.recoveredHandoff||!checks.identifiedComparison||checks.unresolved!==0)process.exitCode=1;
