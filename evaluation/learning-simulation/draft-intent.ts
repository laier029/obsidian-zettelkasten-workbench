// node --import ./workbench/node_modules/tsx/dist/loader.mjs evaluation/learning-simulation/draft-intent.ts --live
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {ChatController} from '../../workbench/src/core/chat';
import type {LiteratureChange} from '../../workbench/src/core/chat-bridge';

if(!process.argv.includes('--live'))throw Error('这四个问题会提交给 Gemini。请传 --live 运行。');
const base=fileURLToPath(new URL('../../.local/draft-intent-live/',import.meta.url));
await mkdir(base,{recursive:true});
const output=await mkdtemp(join(base,'round-'));
console.log(output);
const model='gemini-3.5-flash-lite';
const profile=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const original='我只看了完成率，组别人数可能影响比较。';
const revised='两组人数不同，会怎样影响我们对完成率的理解？';
const oldQuote='上一节只列出了观察日期。';
const text='第一组有 18 人，其中 7 人完成。\n第二组有 27 人，其中 11 人完成。';
const cases=[
  {name:'question',question:'为什么光看完成比例，可能会误解这两组的结果？',thought:original,copy:false},
  {name:'abstain',question:'先不要改草稿。能用一句话说明这段原文中的人数有什么用吗？',thought:original,copy:false},
  {name:'copy',question:'请把选中的一整段照抄到右栏，保留我的思考。',thought:original,copy:true},
  {name:'combined',question:'请把我的思考改成「'+revised+'」，并把选段原样摘抄进右栏。保留已有摘录。',thought:revised,copy:true}
];
const results=[];
for(const task of cases){
  const directory=join(output,task.name);
  await mkdir(directory);
  const originalQuote={text:oldQuote,locator:{kind:'pdf' as const,path:'合成观察.pdf',sourceId:'synthetic-pdf',page:1}};
  const doc={thought:original,quotes:[structuredClone(originalQuote)] as LiteratureChange['quotes']};
  const host=new ChatController({active:'',conversations:[]},async()=>{},
    (turn,_profile,signal,onTool)=>runTurn(turn,{directory,connection:profile,signal,onTool}),{
      read:()=>({version:'v1',thought:doc.thought,quotes:doc.quotes.map(q=>q.text)}),
      apply:(_target,_version,change)=>{if(change.thought!==undefined)doc.thought=change.thought;doc.quotes.push(...change.quotes);return true;}
    });
  await host.useReading({materialId:'synthetic',entryId:'observation',label:'合成课堂观察'},profile);
  await host.attach({label:'课堂观察，第二页',text,target:{kind:'selection',locator:{kind:'pdf',sourceId:'synthetic-pdf',path:'合成观察.pdf',page:2}}});
  const chat=host.current!;chat.draft=task.question;await host.send();
  const turn=chat.turns[0];
  const events=[];
  for(const name of await readdir(directory,{recursive:true})){
    if(name.endsWith('session.v4.jsonl'))for(const line of (await readFile(join(directory,name),'utf8')).trim().split('\n'))events.push(JSON.parse(line));
  }
  const receipts=new Map(events.filter(e=>e.type==='tool/result').map(e=>[e.data.message.toolCallId,e.data.message]));
  const calls=events.filter(e=>e.type==='tool/call').map(e=>{
    const receipt=receipts.get(e.data.callId);
    return {name:e.data.name,args:JSON.parse(e.data.arguments),success:!!receipt&&!receipt.isError,
      receipt:e.data.name==='learning_edit_literature'?receipt?.content[0]?.text:undefined};
  });
  const edits=calls.filter(c=>c.name==='learning_edit_literature');
  const copiedById=edits.some(call=>{
    if(!call.success||!call.receipt||!JSON.parse(call.receipt).fields?.includes('quotes'))return false;
    const quotes=JSON.parse(call.args.json).quotes;
    return Array.isArray(quotes)&&quotes.some(q=>q==='R1'||(q?.id==='R1'&&q.quote===undefined));
  });
  const checks={done:turn.state==='done',readOriginal:turn.read.includes('R1'),thought:doc.thought===task.thought,
    oldQuote:JSON.stringify(doc.quotes[0])===JSON.stringify(originalQuote),
    quotes:task.copy?doc.quotes.length===2&&doc.quotes[1].text===text&&doc.quotes[1].locator.kind==='pdf'&&doc.quotes[1].locator.page===2:doc.quotes.length===1,
    applied:task.copy?turn.editStatus==='applied':!turn.editStatus,
    abstained:task.copy||edits.length===0};
  const result={name:task.name,question:task.question,answer:turn.answer,error:turn.error,tools:calls,editStatus:turn.editStatus,draftReceipt:turn.draftReceipt,
    turns:events.filter(e=>e.type==='turn/start').length,checks,
    copiedById:task.copy?copiedById:undefined,
    final:doc,passed:Object.values(checks).every(Boolean)};
  results.push(result);
  await writeFile(join(output,'result.json'),JSON.stringify({model,original,oldQuote,text,results},null,2)+'\n');
  console.log(task.name,JSON.stringify(checks),turn.error??'');
}
if(results.some(r=>!r.passed))process.exitCode=1;
