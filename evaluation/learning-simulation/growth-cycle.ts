// One learner, one permanent card, one chat. Compare the live sources before adoption, after adoption and after undo.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {readBasis} from '../../learning-agent/basis.mjs';
import {withOriginalLookup} from '../../learning-agent/original-lookup.mjs';
import {appendEntry} from '../../workbench/src/core/learning-notes';
import {planNoteChange} from '../../workbench/src/core/note-actions';
import {NoteJournal} from '../../workbench/src/core/note-journal';
import {recallPosition,type RecallRecord} from '../../workbench/src/core/vault-recall';
import {archives,catalog,generatedPassage} from './project-fixture';

const root=fileURLToPath(new URL('../../',import.meta.url)),parent=join(root,'.local','growth-cycles');
await mkdir(parent,{recursive:true});
const output=await mkdtemp(join(parent,'round-')),vault=join(output,'vault'),directory=join(output,'session');
execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench')});
const live=process.argv.includes('--live'),chatId=randomUUID(),model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const files={
  async read(path:string){try{return await readFile(join(vault,path),'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}},
  async swap(path:string,before:string|null,after:string|null){
    assert.equal(await this.read(path),before);assert.notEqual(after,null);
    await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),after!);
  }
};
const journal=new NoteJournal(join(output,'journal'),files),first=await catalog(vault);
const expectBlock=(rows:RecallRecord[],block:string)=>{
  const match=rows.filter(r=>r.address.block===block);assert.equal(match.length,1);return match[0];
};
const original=expectBlock(first,'idea-eval-holdout'),source=expectBlock(first,'ann-google-05');
const prior=await files.read(original.path);
const oldBlock='ann-google-03',newBlock='ann-evaluation-followup';
const question='《'+original.title+'》现在实际采用了哪些 Literature？列出这张卡当前的两条依据，给我能打开的引用。';
const results=[];
async function observe(stage:string,blocks:string[],literatureCount:number,requireThoughts=false){
  const asked=question+(requireThoughts?' 同时请逐字列出两条记录当前的本人思考。':'');
  const rows=await catalog(vault,literatureCount),card=expectBlock(rows,'idea-eval-holdout');
  const gold=blocks.map(b=>expectBlock(rows,b));
  const expected=gold.map(n=>n.id).sort();
  const relation=readBasis(rows,card.id);
  assert.deepEqual(relation.records.map((r:{id:string})=>r.id).sort(),expected);
  const links=await Promise.all(gold.map(async r=>{
    const position=recallPosition((await files.read(r.path))!,r.address);assert.ok(position.exact&&position.line!==undefined);
    return {id:r.id,block:r.address.block,path:r.path,line:position.line+1};
  }));
  const originalLookupFor=async(id:string)=>{
    const record=rows.find(r=>r.id===id);
    assert.ok(record);
    const verifiedAt=record.quotes.map(()=>0),originals:string[]=[];
    for(const [i,{locator,quoteIndexes}] of record.origins.entries()){
      if(locator.kind!=='markdown')continue;
      const current=generatedPassage((await files.read(locator.path))!,locator);
      if(!current)continue;
      originals.push(current);
      for(const q of quoteIndexes??[]){
        if(record.quotes[q]===current)verifiedAt[q]=i+1;
      }
    }
    return {originals,quoteCheck:{total:record.quotes.length,verifiedAt}};
  };
  for(const r of gold)assert.ok((await originalLookupFor(r.id)).originals.length,'模拟依据的原段必须可回读');
  let reply:Awaited<ReturnType<typeof runTurn>>|undefined;
  if(live){
    try{
      reply=await withOriginalLookup(originalLookupFor,originalLookup=>runTurn({mode:'chat',chatId,question:asked,evidence:[],notes:rows,allowNoteWrites:false},
        {directory,originalLookup,connection:modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model)}));
    }catch(error){
      results.push({stage,cardVersion:card.version,links,passed:false,error:String(error)});
      await writeFile(join(output,'result.json'),JSON.stringify({live,model,question,results},null,2)+'\n');
      console.error(output);throw error;
    }
  }
  const trace=reply?.recall?.basis?.find(t=>t.cardId===card.id);
  const cited=[...new Set<string>((reply?.answer.match(/\bN-[a-f\d]{16}\b/gi)??[]).filter(id=>id!==card.id))].sort();
  const thoughtsMatch=!requireThoughts||gold.every(row=>reply?.answer.includes(row.text));
  const passed=!live||thoughtsMatch&&!!trace&&trace.total===2&&!trace.remaining&&!trace.unresolved&&
    JSON.stringify([...trace.read].sort())===JSON.stringify(expected)&&JSON.stringify(cited)===JSON.stringify(expected)&&!reply?.changes?.length;
  const result={stage,cardVersion:card.version,links,answer:reply?.answer,calls:reply?.metrics.calls,trace,cited,passed,
    ...(requireThoughts?{question:asked,expectedThoughts:gold.map(r=>r.text),thoughtsMatch:live?thoughtsMatch:undefined}:{})};
  results.push(result);await writeFile(join(output,'result.json'),JSON.stringify({live,model:live?model:undefined,question,results},null,2)+'\n');
  console.log(stage,passed?'通过':'未通过',blocks.join(' + '));
}
await observe('记录新想法之前',['ann-d2l-07',oldBlock],24);
const memo=(await files.read(source.path))!,selected=source.origins[0].locator;
await files.swap(source.path,memo,appendEntry(memo,{id:newBlock,materialId:source.address.materialId!,chapter:source.chapter!,
  thought:'我打算重新核对重复邮件是否跨过了最终检验的边界，再决定哪些成绩可以支持这个判断。',
  facts:[{text:source.quotes[0],locator:selected}]}));
const now=await catalog(vault,25),newNote=expectBlock(now,newBlock),retired=expectBlock(now,oldBlock);
const req={op:'update' as const,kind:'permanent' as const,targetId:original.id,version:original.version,
  operationId:randomUUID(),addBasis:[newNote.id],removeBasis:[retired.id],
  versions:{[newNote.id]:newNote.version!,[retired.id]:retired.version!}};
const paths=[...new Set(now.map(r=>r.path))];
const plan=await planNoteChange(req,now,files.read,name=>paths.find(p=>p===name||p===name+'.md'),()=>paths);
const receipt=await journal.apply(journal.stage(plan));
await observe('采纳新记录并移除一条旧依据',['ann-d2l-07',newBlock],25);
await journal.undo(receipt.id);assert.equal(await files.read(original.path),prior);
assert.ok(expectBlock(await catalog(vault,25),newBlock),'撤销关系修改后，本人的 Literature 仍应存在。');
await observe('撤销关系修改后',['ann-d2l-07',oldBlock],25);
if(process.argv.includes('--child-edit')){
  const row=expectBlock(await catalog(vault,25),oldBlock),raw=(await files.read(row.path))!;
  assert.equal(raw.split(row.text).length,2);
  const thought='我改用独立的一组样本核对，复核号为 '+randomUUID().slice(0,8)+'。';
  await files.swap(row.path,raw,raw.replace(row.text,thought));
  assert.equal(await files.read(original.path),prior);
  await observe('只修订已采用的 Literature，卡片文件未变',['ann-d2l-07',oldBlock],25,true);
}
if(live)assert.equal((await archives(directory)).length,1);
console.log(output);if(!results.every(r=>r.passed))process.exitCode=1;
