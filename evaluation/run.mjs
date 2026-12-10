import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import {runTurn} from '../learning-agent/runtime.mjs';
import {verifyFact} from '../learning-agent/core.mjs';
import {facts,links} from './cases.mjs';
import {snapshot,publicFiles} from '../example/corpus.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const runName=process.argv.includes('--fresh')?'gemini-trial-'+new Date().toISOString().replace(/[:.]/g,'-'):'gemini-trial';
const output=join(root,'outputs',runName);
const protocol='trial-v2';
function json(text){try{return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));}catch{return null;}}
function score(f,gold) {return Boolean(f && ['sourceId','subject','value','unit','period'].every(k=>f[k]===gold[k])&&gold.quote===f.quote);}
async function measured(s,opts){
  const model=process.env.LEARNING_MODEL||'gemini-3.1-flash-lite';
  const checkpoint=join(opts.directory,'measurement.json');
  try {const previous=JSON.parse(await readFile(checkpoint,'utf8'));if(previous.model===model)return previous.result;}catch(e){if(e.code!=='ENOENT')throw e;}
  for(let attempt=0;;attempt++){
    const start=performance.now();
    try {
      const result=await runTurn(s,opts);
      const row={answer:result.answer,proposal:result.proposal,metrics:result.metrics,seconds:(performance.now()-start)/1000};
      await writeFile(checkpoint+'.tmp',JSON.stringify({model,result:row}));await rename(checkpoint+'.tmp',checkpoint);
      return row;
    } catch(e) {
      if(attempt>=2 || !/429|50[0234]|timed? ?out|超时|时限|ECONNRESET/i.test(e.message))throw e;
      if(/per day|per_day|quota.{0,20}zero|limit: 0/i.test(e.message))throw e;
      const retrySeconds=Number(/retry in ([\d.]+)s/i.exec(e.message)?.[1]);
      await delay(retrySeconds?(retrySeconds+2)*1000:2000*(attempt+1));
    }
  }
}
function chooseVerified(candidates,s){
  const verified=candidates.map(c=>c.fact).filter(f=>verifyFact(s,f));
  const count=(f)=>verified.filter(v=>v.sourceId===f.sourceId&&v.quote===f.quote).length;
  return verified.sort((a,b)=>{
    const relevance=f=>Number(s.question.includes(f.subject))+Number(!!f.period&&s.question.includes(f.period));
    return relevance(b)-relevance(a)||count(b)-count(a);
  })[0];
}
async function factsCase(i,dir){
  const [material,line,period,subject,value,unit]=facts[i];
  const s=snapshot(material,'facts','请提取'+period+'的'+subject+'。');
  const prompt=s.question+' 输出单条 JSON 对象，包含 sourceId,quote,value,unit,subject,period 字符串。quote 为支持答案的完整原句，subject 与 period 使用原文字词。以下是来源：\n'+JSON.stringify(s.evidence);
  const candidates=[];
  for(let n=0;n<3;n++){
    const result=await measured(s,{directory:join(dir,'candidate-'+n),fresh:true,rawPrompt:prompt});
    candidates.push({...result,fact:json(result.answer)});
  }
  const gold={sourceId:material+'-'+line,period,subject,value,unit,quote:period+'，'+subject+'为'+value+unit+'。'};
  return {kind:'facts',case:i+1,candidates,arms:[candidates[0].fact,verifyFact(s,candidates[0].fact)?candidates[0].fact:null,chooseVerified(candidates,s)??null].map(f=>({correct:score(f,gold),abstained:!f})),gold};
}
async function linkCase(i,dir){
  const [question,gold]=links[i];
  const s=snapshot('inventory','link',question);
  const files=publicFiles();
  const baseline=await measured(s,{directory:join(dir,'ordinary'),fresh:true,baseline:true,files,
    rawPrompt:'你正在学习库存试点。请查其他材料的本人观点，以实际文件内容为依据；返回最相关的最多三条批注 ID，若无相关返回空列表。请只输出 JSON 字符串数组。文件名：'+Object.keys(files).join(', ')+'。问题：'+question});
  const specialized=await measured(s,{directory:join(dir,'learning'),fresh:true});
  const ids=json(baseline.answer);
  const assess=items=>{const valid=Array.isArray(items)&&items.length<=3&&items.every(id=>s.views.some(v=>v.id===id&&v.materialId!==s.materialId));return {items,valid,correct:valid&&(gold===null?items.length===0:items.includes(gold))};};
  return {kind:'link',case:i+1,gold,baseline,specialized,arms:[assess(ids),assess(specialized.proposal.refs)]};
}
export async function evaluate(){
  await mkdir(output,{recursive:true});
  const tasks=[...facts.map((_,i)=>['facts',i]),...links.map((_,i)=>['link',i])];
  const results=[];
  async function worker(){
    while(tasks.length){
      const [kind,i]=tasks.shift();
      const file=join(output,kind+'-'+(i+1)+'.json');
      try{const record=JSON.parse(await readFile(file,'utf8'));if(record.protocol===protocol&&record.model===(process.env.LEARNING_MODEL||'gemini-3.1-flash-lite')){results.push(record);continue;}}catch(e){if(e.code!=='ENOENT')throw e;}
      const dir=join(root,'.local','evaluation',runName==='gemini-trial'?protocol:runName,kind+'-'+i);
      const row=await (kind==='facts'?factsCase:linkCase)(i,dir);
      row.protocol=protocol;row.model=process.env.LEARNING_MODEL||'gemini-3.1-flash-lite';
      await writeFile(file+'.tmp',JSON.stringify(row,null,2));await rename(file+'.tmp',file);
      results.push(row);console.log(kind,i+1,'complete');
    }
  }
  await worker();
  const usage=rows=>({
    modelCalls:rows.reduce((n,r)=>n+r.metrics.usage.length,0),
    tokens:rows.reduce((n,r)=>n+r.metrics.usage.reduce((m,u)=>m+(u.totalTokens??0),0),0),
    toolCalls:rows.reduce((n,r)=>n+r.metrics.calls.length,0),
    seconds:Math.round(rows.reduce((n,r)=>n+r.seconds,0))
  });
  const fr=results.filter(r=>r.kind==='facts'),lr=results.filter(r=>r.kind==='link');
  const deliveredFacts=(row,i)=>{
    if(i===0)return row.candidates[0].fact;
    if(i===1)return row.arms[1].abstained?null:row.candidates[0].fact;
    const s=snapshot(facts[row.case-1][0],'facts','请提取'+row.gold.period+'的'+row.gold.subject+'。');
    return chooseVerified(row.candidates,s)??null;
  };
  const factArms=['single','singleWithVerifier','bestOfThreeWithVerifier'].map((name,i)=>({name,correct:fr.filter(r=>r.arms[i].correct).length,
    sourceAndQuote:fr.filter(r=>{const f=deliveredFacts(r,i);return f?.sourceId===r.gold.sourceId&&f.quote===r.gold.quote;}).length,
    numberUnitAndPeriod:fr.filter(r=>{const f=deliveredFacts(r,i);return f&&['sourceId','value','unit','period'].every(k=>f[k]===r.gold[k]);}).length,
    abstained:fr.filter(r=>r.arms[i].abstained).length,...usage(fr.flatMap(r=>r.candidates.slice(0,i===2?3:1)))}));
  const linkArms=['genericFileRead','learningTools'].map((name,i)=>({name,correct:lr.filter(r=>r.arms[i].correct).length,valid:lr.filter(r=>r.arms[i].valid).length,top1:lr.filter(r=>r.gold&&r.arms[i].items?.[0]===r.gold).length,correctEmpty:lr.filter(r=>r.gold===null&&r.arms[i].correct).length,...usage(lr.map(r=>i?r.specialized:r.baseline))}));
  const summary={protocol,model:process.env.LEARNING_MODEL||'gemini-3.1-flash-lite',facts:{n:fr.length,arms:factArms},links:{n:lr.length,arms:linkArms}};
  await writeFile(join(output,'summary.json'),JSON.stringify(summary,null,2));
  return summary;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(await evaluate());
