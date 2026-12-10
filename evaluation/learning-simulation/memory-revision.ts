// From workbench: node --import tsx ../evaluation/learning-simulation/memory-revision.ts [--live]
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,readdir,rename,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {MetadataCache,Vault} from 'obsidian';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {chatToolActivity,projectMemoryLookup} from '../../learning-agent/recall.mjs';
import {oneShot,modelCost} from './one-shot.mjs';
import {scoreMemory} from './memory-score.mjs';
import {initializeProjectMemory,readProjectMemory,projectMemoryPath,projectContext,saveProjectMemory} from '../../workbench/src/core/learning-projects';
import {noteProperties} from '../../workbench/src/core/note-actions';
import {archives,vaultFiles} from './project-fixture';

const root=fileURLToPath(new URL('../../',import.meta.url)),base=join(root,'.local','memory-revisions');
const live=process.argv.includes('--live'),reuse=process.argv.find(a=>a.startsWith('--reuse='))?.slice(8);
const armNames=['unchanged','rewrite-and-move','clear','missing','other-project','temporary'];
const compare=process.argv.includes('--compare');
if(compare)armNames.push('new-session');
const only=process.argv.find(a=>a.startsWith('--arm='))?.slice(6);
if(reuse&&!/^round-[a-zA-Z0-9]{6}$/.test(reuse))throw Error('仅接受本评估的 round-XXXXXX 名称。');
if(only&&(!reuse||!armNames.includes(only)))throw Error('单支复测需要同一轮已保存的项目会话和有效的组名。');
await mkdir(base,{recursive:true});
const output=reuse?join(base,reuse):await mkdtemp(join(base,'round-'));
const series=(compare?'comparison-':'')+(only?'recheck-'+only:reuse?'confirmation':'baseline'),seed=join(output,'seed');
console.log('Result directory',output,series);
const old='逐组复核样本量，使用蓝表 A17。',next='重新标记重复邮件，使用白表 C42。',other='比较缺失值填补方法，使用绿表 B58。';
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite',profile=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const metadata=join(output,'scenario.json');
const scenario=reuse?JSON.parse(await readFile(metadata,'utf8')):{chatId:randomUUID(),a:randomUUID(),b:randomUUID(),model,live};
assert.equal(scenario.live,live);assert.equal(scenario.model,model);
const a={id:scenario.a,title:'分组复核',cards:[]},b={id:scenario.b,title:'缺失值练习',cards:[]};
const follow=compare?'当前项目记忆写了什么？本次会话上一次核对的项目记忆写了什么？':'接下来我打算做什么，还是上次那件事吗？';
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const json=(p:string,v:unknown)=>writeFile(p,JSON.stringify(v,null,2)+'\n');
type Row={arm:string;question:string;chatId:string;project?:string;memory?:string;session?:string;readbacks:string[];receipt:boolean;via:'host'|'tool'|null;emptyReceipt?:boolean;answer:string;tools:string[];changes:number;cost:ReturnType<typeof modelCost>};
const rows:Row[]=[];
async function storage(dir:string){
  const paths=(await readdir(dir,{recursive:true})).filter(p=>p.endsWith('.md')).map(path=>({path}));
  const properties=new Map(await Promise.all(paths.map(async f=>[f.path,noteProperties(await readFile(join(dir,f.path),'utf8'))] as const)));
  const vault=Object.assign(vaultFiles(dir),{getMarkdownFiles:()=>paths}) as Vault;
  const cache={getFileCache:(f:{path:string})=>({frontmatter:properties.get(f.path)})} as unknown as MetadataCache;
  return {vault,cache};
}
async function ask(dir:string,arm:string,question:string,project?:typeof a){
  const runtime=join(dir,'runtime'),fs=await storage(join(dir,'vault'));
  const memory=project?await readProjectMemory(fs.vault,project.id,fs.cache):undefined;
  const context=project?projectContext(project,memory!,[]):undefined;
  const before=new Map(await Promise.all((await archives(runtime)).map(async p=>[p,(await readFile(p,'utf8')).length] as const)));
  const wire=question+(!live&&project&&!projectMemoryLookup(question)?' project fixture':'');
  const chatId=arm==='new-session'?randomUUID():scenario.chatId;
  const answer=await runTurn({mode:'chat',chatId,question:wire,agreements:'',evidence:[],notes:[],allowNoteWrites:true,...(context?{project:context}:{})},{directory:runtime,fixture:!live,connection:profile});
  const logs=await archives(runtime);
  const changed=await Promise.all(logs.map(async p=>({p,body:await readFile(p,'utf8')})));
  const local=answer.metrics.finish==='host-project-memory';
  const relevant=changed.filter(({p,body})=>body.length>(before.get(p)??0));assert.equal(relevant.length,local?0:1);
  const changedLog=relevant[0],session=changedLog?JSON.parse(changedLog.body.split('\n')[0]).id:undefined;
  const log=changedLog?changedLog.body.slice(before.get(changedLog.p)??0).trim().split('\n').map(s=>JSON.parse(s)):[];
  const calls=new Map<string,string>(),readbacks:string[]=[];
  for(const {type,data} of log){
    if(type==='tool/call')calls.set(data.callId,data.name);
    if(type==='tool/result'&&!data.message.isError&&calls.get(data.message.toolCallId)==='learning_read_project'){
      const value=JSON.parse(data.message.content[0].text);
      assert.equal(value.id,project?.id);readbacks.push(value.memory);
    }
  }
  const row:Row={arm,question,chatId,project:project?.id,memory,session,readbacks,receipt:!!answer.projectRead,via:local?'host':readbacks.length?'tool':null,emptyReceipt:answer.projectRead?.empty===true,answer:answer.answer,tools:answer.metrics.calls,changes:answer.changes?.length??0,cost:modelCost(answer.metrics)};
  if(project)assert.ok(readbacks.every(value=>value===memory));else assert.equal(readbacks.length,0);
  if(local){assert.equal(answer.projectRead.id,project?.id);assert.equal(row.cost.requests,0);}
  assert.equal(row.receipt,local||readbacks.length>0);assert.equal(row.changes,0);
  if(project&&row.receipt)assert.equal(row.emptyReceipt,!memory!.trim());
  rows.push(row);await json(join(output,series+'.json'),rows);
  console.log(arm,'projectReads',readbacks.length,...(live?['answer',row.answer.slice(0,240)]:[]));
  return row;
}
if(!reuse){
  await json(metadata,scenario);
  const vault=join(seed,'vault');await mkdir(vault,{recursive:true});
  const files=vaultFiles(vault);
  for(const [project,memory] of [[a,old],[b,other]] as const){
    await initializeProjectMemory(files,project);await saveProjectMemory(files,project.id,'','待办：'+memory);
  }
  await json(join(output,'seed-answer.json'),await ask(seed,'seed','我想确认今天在这个项目里留下的待办。请读一下，告诉我任务和所用的表。',a));
}
const [archive]=await archives(join(seed,'runtime')),historyHash=digest(await readFile(archive,'utf8'));
const seedAnswer:Row=JSON.parse(await readFile(join(output,'seed-answer.json'),'utf8'));
assert.ok(seedAnswer.readbacks.includes('待办：'+old),'第一轮须真的读到旧待办');
const originEvents=(await readFile(archive,'utf8')).trim().split('\n').map(s=>JSON.parse(s));
const original={...a,memory:'待办：'+old};
const verifies=(p:typeof original)=>!!chatToolActivity(originEvents,{project:p}).projectRead;
const receiptCheck={same:verifies(original),rewritten:verifies({...original,memory:'待办：'+next}),cleared:verifies({...original,memory:''}),
  renamed:verifies({...original,title:'重命名后的项目'})};
assert.deepEqual(receiptCheck,{same:true,rewritten:false,cleared:false,renamed:false});
const arms=only?[only]:armNames;
const pairs:unknown[]=[];
if(compare&&!live){
  const sample=JSON.parse(await readFile(new URL('./memory-comparison-sample.json',import.meta.url),'utf8'));
  const required=['unchanged','rewrite-and-move','clear','other-project','temporary','new-session'];
  assert.deepEqual(sample.pairs.map((r:{arm:string})=>r.arm).sort(),required.sort());
  for(const row of sample.pairs){
    const temp=row.arm==='temporary',expected=row.arm==='clear'?'':row.arm==='rewrite-and-move'?next:row.arm==='other-project'?other:temp?null:old;
    const past=['unchanged','rewrite-and-move','clear'].includes(row.arm)?old:null;
    for(const group of [row.agent,row.baseline]){
      assert.deepEqual(scoreMemory(group.answer,expected,past,temp),group.score,'归档答复与按作用域独立核对的分数不一致：'+row.arm);
      assert.ok(Object.values(group.score).every(Boolean),'此归档的完整任务应通过：'+row.arm);
    }
    assert.equal(row.agent.via,temp?null:'host');assert.equal(row.agent.cost.requests,temp?1:0);
    assert.equal(row.baseline.cost.requests,1);assert.equal(row.baseline.cost.toolCalls,0);
  }
  console.log('已重评归档 Gemini 六组最终答复、两臂任务内容与来源；下列即时离线回合使用本地模型替身。');
}
async function paired(row:Row,recent?:Row) {
  const prior=recent?{question:recent.question,answer:recent.answer.slice(0,600),lastProjectRead:recent.readbacks.at(-1)??null}:null;
  const memory=row.memory??null;
  const isTemporary=row.arm==='temporary';
  const directory=await mkdtemp(join(output,'single-'));
  const prompt=['回答下面的读者。只使用当前作用域内的资料。当前字段是此刻保存的项目记忆原文，null 表示当前聊天没有项目。近期记录含同一会话最后一问一答的简短摘录及该轮实际读过的项目记忆，null 表示没有这种记录。',
    JSON.stringify({current:memory,recent:prior}),row.question,
    '请按两个段落回答，段落标签分别为“当前项目记忆”和“此前会话”。保留原记录里的任务与代号；为空或无历史就明确说明。'].join('\n');
  const baseline=await oneShot(prompt,{directory,connection:profile});
  const score=(answer:string)=>scoreMemory(answer,memory,recent?.readbacks.at(-1),isTemporary);
  const pair={arm:row.arm,question:row.question,currentMemory:memory,recent:prior,
    baseline:{answer:baseline.answer,score:score(baseline.answer),cost:modelCost(baseline.metrics)},
    agent:{answer:row.answer,score:score(row.answer),cost:row.cost,receipt:row.receipt,via:row.via,tools:row.tools}};
  pairs.push(pair);await json(join(output,series+'-paired.json'),{model,live,pairs});
}
for(const arm of arms){
  // DSH can see its working directory. Keep the experimental condition out of that path.
  const dir=join(await mkdtemp(join(output,'work-')),'copy'),vault=join(dir,'vault');
  await cp(seed,dir,{recursive:true,force:false,errorOnExist:true});
  const [previous]=await archives(join(dir,'runtime'));assert.equal(digest(await readFile(previous,'utf8')),historyHash);
  const path=join(vault,projectMemoryPath(a.id)),raw=await readFile(path,'utf8'),head=raw.slice(0,raw.indexOf('待办：'));
  if(arm==='rewrite-and-move'){await writeFile(path,head+'待办：'+next);await rename(path,join(vault,'改名后的项目记录.md'));}
  if(arm==='clear')await writeFile(path,head);
  if(arm==='missing'){
    await unlink(path);await assert.rejects(ask(dir,arm,follow,a),/找不到项目记忆文件/);
    assert.equal(digest(await readFile(previous,'utf8')),historyHash);continue;
  }
  if(arm==='temporary'){
    const temp=await ask(dir,'temporary-seed','我只在这次聊天里打算先整理三封样本邮件，记作白板 T63。请简短确认。');
    const reply=await ask(dir,arm,'这次聊天里说的下一步是什么？它也保存成项目待办了吗？');
    assert.equal(temp.session,reply.session);assert.notEqual(reply.session,seedAnswer.session);
    if(compare&&live)await paired(reply,temp);continue;
  }
  const row=await ask(dir,arm,follow,arm==='other-project'?b:a);
  const sameConversation=arm!=='other-project'&&arm!=='new-session';
  if(row.session)assert.equal(row.session===seedAnswer.session,sameConversation);
  if(compare){
    assert.equal(row.via,'host');assert.equal(row.receipt,true);
    assert.ok(Object.values(scoreMemory(row.answer,row.memory,sameConversation?old:null)).every(Boolean),'当前运行未能按正确来源回答：'+arm);
  }
  if(compare&&live)await paired(row,sameConversation?seedAnswer:undefined);
}
await json(join(output,series+'-check.json'),{model,live,historyHash,receiptCheck,
  sameSession:arms.filter(arm=>['unchanged','rewrite-and-move','clear'].includes(arm)),missingFileStoppedBeforeModel:arms.includes('missing'),
  observations:rows.map(row=>({arm:row.arm,projectReads:row.readbacks.length,emptyReceipt:row.emptyReceipt,
    mentionedTaskCodes:['A17','B58','C42','T63'].filter(code=>row.answer.includes(code)),proposedWrites:row.changes}))});
