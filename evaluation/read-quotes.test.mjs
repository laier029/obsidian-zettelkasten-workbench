import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {apply} from '../learning-agent/plugin.mjs';
import {chatToolActivity,readNote,recallNeedsVerification} from '../learning-agent/recall.mjs';

const target='少数类需要分层，以免一折里面完全没有阳性病例。';
const quote='仅为重复的合成材料。'.repeat(100)+'📗'+target;
const note={id:'N-1234567812345678',kind:'literature',title:'合成章末摘记',version:'v1',
  text:'这是读者留下的另一段私人思考。',quotes:['另一条同题摘录。',quote],basis:[]};

test('the registered DSH tool reads a requested quotation page without logging an authored or verified-source read',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'learning-quote-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'notes.json');
  await writeFile(file,JSON.stringify([note]));await writeFile(join(dir,'context.json'),'{}');
  const registered=new Map();
  apply({tools:{register:tool=>registered.set(tool.name,tool)}},{directory:dir,noteFile:file,evidenceOnly:true,allowNoteWrites:true});
  assert.equal(registered.get('learning_read_note').parameters.properties.quoteNumber?.type,'number');
  const run=async(args)=>JSON.parse(await registered.get('learning_read_note').execute(args));
  const first=await run({id:note.id});
  assert.ok(!first.quotes[1].includes(target));assert.equal(first.quoteCount,2);
  const args={id:note.id,quoteNumber:2,offset:quote.indexOf(target),length:target.length};
  const page=await run(args);
  assert.equal(page.quotePage.text,target);assert.equal(page.text,undefined);assert.equal(page.originals,undefined);
  const events=(args,page)=>[{type:'tool/call',data:{name:'learning_read_note',callId:'q',arguments:JSON.stringify(args)}},
    {type:'tool/result',data:{message:{toolCallId:'q',content:[{type:'text',text:JSON.stringify(page)}]}}}];
  const activity=chatToolActivity(events(args,page),{notes:[note]}).recall;
  assert.deepEqual(activity.read,[]);assert.equal(activity.originals,undefined);
  assert.deepEqual(activity.quoteReads,[{id:note.id,number:2,start:args.offset,end:quote.length,totalLength:quote.length,version:'v1'}]);
  assert.equal(recallNeedsVerification('作者写道。 ['+note.id+']',activity),false);
  for(const mismatched of [{...args,quoteNumber:1},{...args,offset:args.offset-1}]){
    assert.equal(chatToolActivity(events(mismatched,page),{notes:[note]}).recall,undefined);
  }
  assert.equal(chatToolActivity(events(args,page),{notes:[{...note,version:'v2'}]}).recall,undefined);
  for(const bad of [{quoteNumber:3},{quoteNumber:0},{quoteNumber:2,property:'tags'},
    {quoteNumber:2,includeOriginal:true},{quoteNumber:2,offset:quote.indexOf('📗')+1}]){
    await assert.rejects(run({id:note.id,...bad}));
  }
});
test('all numbered saved quotes including the seventh can be reconstructed in bounded UTF-16 pages',()=>{
  const long='📗\u0000\n'.repeat(2000),ordinary={...note,text:'',quotes:['短一','短二','短三','短四','短五','短六',long]};
  const overview=readNote([ordinary],ordinary.id);
  assert.equal(overview.quotes.length,6);assert.equal(overview.quoteCount,7);
  let offset=0,actual='';
  do{
    const result=readNote([ordinary],ordinary.id,{quoteNumber:7,offset,length:5000});
    assert.ok(Buffer.byteLength(JSON.stringify(result))<24*1024);
    assert.equal(result.attribution,'保存的原文摘录');assert.equal(result.quotePage.number,7);
    actual+=result.quotePage.text;offset=result.quotePage.nextOffset;
  }while(offset!==undefined);
  assert.equal(actual,long);
});

test('an actual DSH session finds a note then requests the first and last page of its second excerpt',async t=>{
  const {runTurn}=await import('../learning-agent/runtime.mjs');
  const directory=await mkdtemp(join(tmpdir(),'learning-quote-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const pure={...note,title:'类别分层的摘记',text:'',path:'合成摘记.md',address:{path:'合成摘记.md',block:'saved-quote'},origins:[]};
  const options={directory,fixture:true};
  const r=await runTurn({mode:'chat',chatId:'saved-quote',question:'saved quote tail fixture 找到类别分层的记录，并读第2条摘录的结尾。',
    notes:[pure],evidence:[]},options);
  assert.match(r.answer,/第二条已保存摘录/);
  assert.deepEqual(r.metrics.calls,['learning_search_notes','learning_read_note','learning_read_note']);
  assert.deepEqual(r.recall.read,[]);assert.equal(r.recall.originals,undefined);
  assert.deepEqual(r.recall.quoteReads.map(({number,start,end})=>[number,start,end]),[[2,0,1],[2,quote.length-64,quote.length]]);
  const workbench=new URL('../workbench/package.json',import.meta.url);
  const {resolveRecallReceipt}=createRequire(workbench)('tsx/cjs/api').require('./src/core/chat.ts',workbench);
  const notebook=resolveRecallReceipt(r.recall,[pure]);
  assert.deepEqual(notebook.read,[]);
  assert.deepEqual(notebook.quoteReads.map(q=>q.text),[quote.slice(0,1),quote.slice(-64)]);
  for(const changed of [{...pure,version:'v2'},{...pure,quotes:[...pure.quotes.slice(0,1),'replaced']}]){
    const stale=resolveRecallReceipt({...r.recall,searches:[]},[changed]);
    assert.equal(stale,undefined);
  }
  if(process.env.LEARNING_TRIAL_CLI){
    const snapshot=join(directory,'synthetic-quote.json');
    await writeFile(snapshot,JSON.stringify({note:pure,notebook}));
    const program=await readFile(new URL('./learning-simulation/quote-ui.cjs',import.meta.url),'utf8');
    const output=execFileSync(process.env.LEARNING_TRIAL_CLI,['vault=trial-vault','eval','code='+program.replace('__QUOTE_FIXTURE__',JSON.stringify(snapshot))],
      {encoding:'utf8',timeout:30000});
    const ui=JSON.parse(output.split('=>').at(-1));
    assert.ok(ui.preciseSlices&&ui.preservedAttribution&&ui.openedExpectedNote);
  }
});
