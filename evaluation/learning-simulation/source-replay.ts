// Two fresh sessions read the same saved Literature. Only its simulated source is edited.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {withOriginalLookup} from '../../learning-agent/original-lookup.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {catalog,generatedPassage} from './project-fixture';

const root=fileURLToPath(new URL('../../',import.meta.url));
const parent=join(root,'.local','source-replays');
await mkdir(parent,{recursive:true});
const output=await mkdtemp(join(parent,'round-')),vault=join(output,'vault');
execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench')});
const record=(await catalog(vault)).find(r=>r.address.block==='ann-google-06');
assert.ok(record);
const locator=record.origins[0]?.locator;
assert.ok(locator?.kind==='markdown'&&locator.quote.exact.includes('99%'));
const path=join(vault,locator.path),original=await readFile(path,'utf8');
assert.equal(original.indexOf('99%'),original.lastIndexOf('99%'));
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const connection=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const question='请回到这条邮件分类 Literature 对应的原段，核对我的摘录里的 99% 是否能在现有原文逐字确认。请告诉我这次查到了什么。';
type Result={condition:string;question:string;lookups:string[];calls:string[];receipt:{id:string;status:string;excerpts:string[]}|null;answer:string|null;passed:boolean;error?:string};
const results:Result[]=[];
console.log(output);
for(const condition of ['current','revised']){
  const result:Result={condition,question,lookups:[],calls:[],receipt:null,answer:null,passed:false};
  try{
    if(condition==='revised')await writeFile(path,original.replace('99%','97%'));
    const readCurrent=async()=>generatedPassage(await readFile(path,'utf8'),locator);
    const expected=await readCurrent();
    assert.equal(expected,condition==='current'?locator.quote.exact:'');
    const turn=await withOriginalLookup(async id=>{
      result.lookups.push(id);assert.equal(id,record.id);
      const passage=await readCurrent();return passage?[passage]:[];
    },async originalLookup=>runTurn({mode:'chat',chatId:randomUUID(),question,evidence:[],notes:[record],allowNoteWrites:false},
      {directory:join(output,condition),connection,originalLookup,onTool:name=>result.calls.push(name)}));
    result.receipt=turn.recall?.originals?.find(r=>r.id===record.id)??null;
    result.answer=turn.answer;
    assert.ok(result.lookups.includes(record.id),'没有通过宿主回查指定的 Literature。');
    assert.ok(result.receipt,'本轮没有返回该 Literature 的原文回执。');
    assert.equal(result.receipt.status,expected?'verified':'unverified');
    assert.deepEqual(result.receipt.excerpts,expected?[expected]:[]);
    result.passed=true;
  }catch(error){
    result.error=error instanceof Error?error.message:String(error);
    process.exitCode=1;
  }
  results.push(result);
  await writeFile(join(output,'result.json'),JSON.stringify({model,results},null,2)+'\n');
  console.log(JSON.stringify(result));
}
