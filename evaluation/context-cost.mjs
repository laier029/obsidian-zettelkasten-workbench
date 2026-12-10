// Run against synthetic local endpoints, after the existing semantic-worker setup:
// node evaluation/context-cost.mjs [policy-name ...]
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {access,cp,mkdtemp,readdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {boundedEndpoint} from './context-endpoint.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
// The controls vary the first page, continuation page, compaction reserve and retained history.
const policies=[
  {name:'4k',first:4096,continued:4096,headroom:4096,retain:1024},
  {name:'4k-reserve-6k',first:4096,continued:4096,headroom:6144,retain:1024},
  {name:'4k-reserve-8k',first:4096,continued:4096,headroom:8192,retain:1024},
  {name:'4k-reduced-tail',first:4096,continued:4096,headroom:4096,retain:512},
  {name:'8k',first:8192,continued:8192,headroom:8192,retain:1024},
  {name:'4k-then-8k',first:4096,continued:8192,headroom:8192,retain:1024},
  {name:'4k-then-8k-same-reserve',first:4096,continued:8192,headroom:4096,retain:1024},
  {name:'4k-then-8k-reduced-tail',first:4096,continued:8192,headroom:8192,retain:512},
  {name:'4k-then-6k',first:4096,continued:6144,headroom:6144,retain:1024},
  {name:'4k-then-6k-same-reserve',first:4096,continued:6144,headroom:4096,retain:1024},
  {name:'4k-then-6k-reduced-tail',first:4096,continued:6144,headroom:4096,retain:512}
];
const wanted=process.argv.slice(2);
const selected=wanted.length ? policies.filter(policy=>wanted.includes(policy.name)) : policies;
if(wanted.some(name=>!policies.some(policy=>policy.name===name)))throw Error('未知策略，可选 '+policies.map(p=>p.name).join(', '));
const ending='收尾核对值是己四一。';
const text='同一组观察要重新核对记录的条件。'.repeat(2100)+ending;
const observations=['某些邮件在训练集与测试集同时出现。','先确定预测时点，再决定哪些变量可用。','报告平均误差时也要核对极端样本。','两个成功率的分母不同，直接比较会遗漏构成变化。'];
const varied=Array.from({length:280},(_,i)=>`第 ${i+1} 次复盘，样本 S-${1200+i}，记录日期为 2024-06-${String(i%28+1).padStart(2,'0')}。本轮样本数 ${60+i%70}，平均耗时 ${(i%36/10).toFixed(1)} 秒。我想核实的条件是「${observations[i%observations.length]}」
`).join('')+ending;
const warm='之前我们讨论过这些合成读书记录。\n'+varied.slice(0,10850)+' SYNTHETIC-PREVIOUS-DETAIL';
const checkpoint='ARCHIVED READING CHECKPOINT。读者要求逐页核对合成材料的收尾值。已打开的页码和记录只是已观察到的资料，继续沿最近一次工具回执给出的下一处起点读取。';
const tasks=[
  {name:'short',mode:'normal',question:'如何比较两条阅读笔记？',evidence:[]},
  {name:'tail',mode:'tail',question:'最后的核对值是什么？',evidence:[{id:'R1',label:'合成选段',text}]},
  {name:'all',mode:'all',question:'逐页读完，给出最后的核对值。',evidence:[{id:'R1',label:'合成选段',text}]},
  {name:'warm-short',warm:true,mode:'normal',question:'如何比较两条阅读笔记？',evidence:[]},
  {name:'warm-tail',warm:true,mode:'tail',question:'最后的核对值是什么？',evidence:[{id:'R1',label:'合成复盘',text:varied}]},
  {name:'warm-all',warm:true,mode:'all',question:'继续逐页读完，给出最后的核对值。',evidence:[{id:'R1',label:'合成复盘',text:varied}]}
];

const python=join(root,'.local/semantic/venv/bin/python'), tokenizerPath=join(root,'.local/semantic/model/tokenizer.json');
await Promise.all([access(python),access(tokenizerPath)]).catch(()=>{throw Error('先运行 python3 scripts/semantic-setup.py 取得固定版本的本地分词器。');});
const temporary=await mkdtemp(join(tmpdir(),'learning-cost-comparison-'));
const prices={byte:text=>Buffer.byteLength(text)};
const tokenizer=spawn(python,['-u','-c',`
import json,sys
from tokenizers import Tokenizer
tokenizer=Tokenizer.from_file(sys.argv[1])
tokenizer.no_truncation()
tokenizer.no_padding()
for line in sys.stdin:
    print(len(tokenizer.encode(json.loads(line),add_special_tokens=False).ids),flush=True)
`,tokenizerPath],{stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:tokenizer.stdout})[Symbol.asyncIterator]();
prices.e5=async text=>{
  tokenizer.stdin.write(JSON.stringify(text)+'\n');
  const line=await lines.next();
  if(line.done)throw Error('本地分词器不可用。先运行 python3 scripts/semantic-setup.py。');
  return Number(line.value);
};

try{
  await symlink(join(root,'node_modules'),join(temporary,'node_modules'),'dir');
  const reference=join(temporary,'reference');
  await cp(join(root,'learning-agent'),reference,{recursive:true});
  const hash=createHash('sha256');
  for(const filename of (await readdir(reference)).sort()){
    hash.update(filename+'\0');hash.update(await readFile(join(reference,filename)));
  }
  const sourceDigest=hash.digest('hex');
  const rows=[];
  for(const policy of selected){
    const source=join(temporary,policy.name);
    await cp(reference,source,{recursive:true});
    const evidence=join(source,'evidence.mjs');
    const original=await readFile(evidence,'utf8');
    assert.match(original,/  const rows = evidence.filter/);
    const parameter=/const PAGE_BYTES = \d+;\n/;
    assert.match(original,parameter);
    await writeFile(evidence,original.replace(parameter,'').replace(
      '  const rows = evidence.filter',
      '  const PAGE_BYTES = offset ? '+policy.continued+' : '+policy.first+';\n  const rows = evidence.filter'
    ));
    // Stage only the selected settings. No installed workbench or vault settings are edited.
    const patch=join(source,'cost.plugins.yml');
    await writeFile(patch,JSON.stringify([{id:'compaction-basic',config:{headroomTokens:policy.headroom,retainTokens:policy.retain,maxTokens:2500}}]));
    const {runTurn}=await import(pathToFileURL(join(source,'runtime.mjs')));
    for(const [tokenizerName,price] of Object.entries(prices))for(const task of tasks){
      const close=[];
      const {options,requests,receivedPages}=await boundedEndpoint({after:fn=>close.push(fn)},price,task.mode,checkpoint);
      try{
        let error;
        if(task.warm){
          await runTurn({mode:'chat',chatId:'cost-test',question:warm,evidence:[]},{...options,chatPlugins:patch});
          requests.length=0;
        }
        try{
          const result=await runTurn({mode:'chat',chatId:'cost-test',question:task.question,evidence:task.evidence},{...options,chatPlugins:patch});
          if(task.mode!=='normal'){
            assert.ok(result.answer.includes(ending));
            assert.deepEqual(result.read,['R1']);
          }
          if(task.mode==='all')assert.equal([...receivedPages].sort((a,b)=>a[0]-b[0]).map(([,chunk])=>chunk).join(''),task.evidence[0].text);
        }catch(cause){error=cause.message.split('\n')[0];}
        assert.ok(requests.every(r=>r.maxTokens===2500),'all ordinary and compaction requests must reserve exactly 2,500 output tokens');
        const successful=requests.filter(r=>!r.exhausted);
        assert.ok(successful.every(r=>r.outputPrice<=r.maxTokens),'fixture reply exceeded the reserved output');
        rows.push({policy:policy.name,tokenizer:tokenizerName,task:task.name,complete:!error,calls:requests.length,
          summaries:requests.filter(r=>r.summary).length,overflows:requests.filter(r=>r.exhausted).length,
          peak:Math.max(...requests.map(r=>r.price+r.maxTokens)),input:successful.reduce((n,r)=>n+r.price,0),
          output:successful.reduce((n,r)=>n+r.outputPrice,0),largestOutput:Math.max(0,...successful.map(r=>r.outputPrice)),
          ...(task.warm?{previousDetailVisibleAtAnswer:error?null:successful.findLast(r=>!r.summary)?.retainedDetail??false}:{}),outputCaps:[...new Set(requests.map(r=>r.maxTokens))],...(error?{error}:{})});
      }finally{for(const fn of close.reverse())await fn();}
    }
  }
  console.log(JSON.stringify({sourceDigest,pricing:{byte:'One token per UTF-8 byte',e5:'Existing multilingual-e5-small tokenizer over serialized prompts, without padding or truncation; proxy only'},modelWindow:32768,utf16Units:text.length,utf8Bytes:Buffer.byteLength(text),variedUnits:varied.length,variedBytes:Buffer.byteLength(varied),warmupBytes:Buffer.byteLength(warm),policies:selected,rows},null,2));
}finally{
  tokenizer.stdin.end();tokenizer.kill();
  await rm(temporary,{recursive:true,force:true});
}
