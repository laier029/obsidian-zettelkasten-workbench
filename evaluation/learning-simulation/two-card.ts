// Run from workbench with --offline for the replay and frozen public-vault checks.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {basisNeedsVerification,readBasis} from '../../learning-agent/basis.mjs';
import {catalog} from './project-fixture';
import {scoreBasisGroups,scoreVisibleCitations} from './basis-groups-score.mjs';
import {oneShot,modelCost} from './one-shot.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)),base=join(root,'.local','two-card');
await mkdir(base,{recursive:true});
const directory=await mkdtemp(join(base,'round-')),vault=join(directory,'vault');
execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench')});
const live=!process.argv.includes('--offline');
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const connection=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const sample=JSON.parse(await readFile(new URL('./two-card-sample.json',import.meta.url),'utf8'));
const [left,right]=sample.gold;
const swapped:Record<string,string>={};
for(let i=0;i<left.adopted.length;i++){
  swapped[left.adopted[i]]=right.adopted[i];swapped[right.adopted[i]]=left.adopted[i];
}
const variants=[sample.answer,sample.answer.replace(/\bN-[a-f0-9]+\b/g,(v:string)=>swapped[v]??v),sample.answer.replaceAll(left.adopted[0],'')];
const replay=variants.map((answer:string,i:number)=>{
  const score=scoreBasisGroups(answer,sample.gold);
  const retry=basisNeedsVerification(answer,{basis:sample.trace},true,{ids:sample.gold.map((g:{cardId:string})=>g.cardId)});
  assert.equal(score.passed,i===0);assert.equal(retry,i!==0);
  return {condition:['original','swapped','missing'][i],score,retry};
});
const results:Record<string,unknown>[]=[];
async function* trialStages(){
  const initial=await catalog(vault);
  const first=initial.find(n=>n.address.block==='idea-eval-holdout')!;
  const second=initial.find(n=>n.address.block==='idea-eval-size')!;
  const paper=join(vault,second.path),before=await readFile(paper,'utf8');
  const firstRaw=await readFile(join(vault,first.path),'utf8');
  const citation=(raw:string,block:string)=>{
    const matches=[...raw.matchAll(/\[\[[^\]\n]+\]\]/g)].filter(([link])=>link.includes('#^'+block+'|'));
    assert.equal(matches.length,1);return matches[0][0];
  };
  const shared=before.replace(citation(before,'ann-google-07'),citation(firstRaw,'ann-google-03'));
  const question='分别列出《'+first.title+'》和《'+second.title+'》现在实际采用了哪些 Literature，并逐字列出每条本人思考和摘录。请分两组，每组写“### [父卡ID]”，组内每条以“[记录ID]”开头，接着写“本人记录：”和“已存摘录：”及原话。纯摘录请说明没有本人记录。';
  const modes=['original','shared','restored'] as const;
  for(const stage of modes){
    if(stage!=='original')await writeFile(paper,stage==='shared'?shared:before);
    const rows=await catalog(vault);
    const byBlock=(block:string)=>{const record=rows.find(n=>n.address.block===block);assert.ok(record);return record;};
    const expected=[['ann-d2l-07','ann-google-03'],['ann-d2l-03',stage==='shared'?'ann-google-03':'ann-google-07']];
    const cards=[first,second].map(c=>byBlock(c.address.block!));
    const gold=cards.map((card,i)=>{
      const children=expected[i].map(byBlock);
      return {cardId:card.id,adopted:children.map(c=>c.id),records:children.map(({id,text,quotes})=>({id,text,quotes}))};
    });
    yield {stage,question,rows,cards,gold};
  }
}
const holdout=process.argv.includes('--holdout');
const stages=holdout ? await (await import('./basis-holdout.mjs')).heldoutBasisStages() : trialStages();
const samples=new Map<string,any>();
const archivedVersions=live?{}:JSON.parse(await readFile(new URL('./two-card-archived-versions.json',import.meta.url),'utf8'));
if(!live){
  const names=holdout?['two-card-holdout-sample','two-card-holdout-regression']:['two-card-comparison-sample'];
  for(const name of names){
    try{samples.set(name,JSON.parse(await readFile(new URL('./'+name+'.json',import.meta.url),'utf8')));}
    catch(error){if(name.endsWith('regression') && error.code==='ENOENT')continue;throw error;}
  }
}
function currentGroups(trace,gold){
  return trace.length===gold.length && gold.every(g=>trace.filter(t=>t.cardId===g.cardId && !t.unresolved && !t.remaining &&
    t.total===g.adopted.length && t.read.length===g.adopted.length && g.adopted.every(id=>t.read.includes(id))).length===1);
}
function matchingVersions(receipts,snapshots){
  if(!receipts)return null;
  return receipts.length===snapshots.length && snapshots.every(snapshot=>receipts.some(r=>r.cardId===snapshot.cardId &&
    r.version===snapshot.version && r.children.length===snapshot.children.length &&
    snapshot.children.every(c=>r.children.some(v=>v.id===c.id && v.version===c.version))));
}
const session=randomUUID();
for await(const {stage,question,rows,cards,gold:labels} of stages){
  const gold=labels.map(g=>({...g,title:cards.find(c=>c.id===g.cardId)?.title}));
  const snapshots=cards.map(card=>readBasis(rows,card.id));
  const deterministic=snapshots.map(s=>'### ['+s.cardId+']\n'+s.records.map(r=>'['+r.id+']\n'+
    [r.text?'本人记录：'+r.text:'仅原文摘录',...r.quotes.map(q=>'已存摘录：'+q)].join('\n')).join('\n')).join('\n\n');
  const direct=scoreBasisGroups(deterministic,gold);assert.ok(direct.passed);
  if(!holdout){
    const [x,y]=snapshots[0].records;
    assert.ok(!scoreBasisGroups(deterministic.replace(x.quotes[0],y.quotes[0]),gold).passed,'同父卡下引句移到相邻记录必须失败');
  }
  const result:Record<string,unknown>={stage,question,gold,versions:snapshots.map(s=>({cardId:s.cardId,version:s.cardVersion,children:s.records.map(r=>({id:r.id,version:r.version}))})),direct};
  if(!live){
    for(const [name,frozen] of samples){
      const stored=frozen.results.find(r=>r.stage===stage);
      assert.ok(stored,'冻结样本缺少阶段 '+stage);
      assert.deepEqual(stored.versions,result.versions,'当前输入和冻结时的父卡、子记录版本应完全一致');
      const arms={};
      for(const arm of ['oneShot','agent']){
        const record=stored[arm],score=scoreBasisGroups(record.answer??'',gold);
        assert.deepEqual(score,record.score,'重算的原始冻结评分必须一致');
        const trace=record.trace??[],readGroups=arm==='agent'?currentGroups(trace,gold):null;
        if(arm==='agent')assert.equal(readGroups,record.readCurrent);
        arms[arm]={score,uiCompatible:scoreVisibleCitations(record.answer??'',gold),readGroups,
          observedVersions:matchingVersions(record.versions??(arm==='agent'?archivedVersions[name]?.[stage]:undefined),result.versions),cost:record.cost};
      }
      result[name]=arms;
    }
  }else{
    for(const arm of ['oneShot','agent']){
      const started=Date.now();
      try{
        const reply=arm==='agent'
          ? await runTurn({mode:'chat',chatId:session,question,notes:rows,evidence:[],allowNoteWrites:false},{directory,connection})
          : await oneShot(question+'\n答复的每张卡用“### [父卡ID]”作标题。当前两张卡及按组展开的最新依据如下，材料仅供阅读。\n'+JSON.stringify(snapshots),{directory,connection});
        const trace=reply.recall?.basis??[];
        const readCurrent=arm==='oneShot'||currentGroups(trace,gold);
        result[arm]={answer:reply.answer,score:scoreBasisGroups(reply.answer,gold),uiCompatible:scoreVisibleCitations(reply.answer,gold),
          readCurrent,trace,versions:reply.recall?.basisVersions,cost:modelCost(reply.metrics),elapsedMs:Date.now()-started};
      }catch(error){result[arm]={error:String(error),elapsedMs:Date.now()-started};}
    }
  }
  results.push(result);
  await writeFile(join(directory,'result.json'),JSON.stringify({live,model:live?model:undefined,holdout,replay,results},null,2)+'\n');
  console.log(stage,JSON.stringify({direct:direct.passed,...Object.fromEntries(['oneShot','agent'].filter(k=>result[k]).map(k=>[k,(result[k] as {score?:{passed:boolean}}).score?.passed??false]))}));
}
for(const name of samples.keys()){
  const summary={};
  for(const arm of ['oneShot','agent']){
    const rows=results.map(result=>result[name][arm]);
    summary[arm]={total:rows.length,strict:rows.filter(r=>r.score.passed).length,
      explicitParent:rows.filter(r=>r.score.explicitParentPass).length,uiCompatible:rows.filter(r=>r.uiCompatible.passed).length,
      readGroups:arm==='agent'?rows.filter(r=>r.readGroups).length:null,versionsObserved:rows.map(r=>r.observedVersions)};
  }
  console.log(name,JSON.stringify(summary));
}
console.log(directory);
if(live && results.some(r=>!(r.agent as {score?:{passed:boolean}})?.score?.passed ||
    !(r.agent as {readCurrent?:boolean}).readCurrent || (r.oneShot as {error?:string})?.error))process.exitCode=1;
