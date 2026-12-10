import test from 'node:test';
import assert from 'node:assert/strict';
import {readNote,withOriginals,chatToolActivity} from '../learning-agent/recall.mjs';
import {noteChange} from '../learning-agent/note-changes.mjs';
import {apply} from '../learning-agent/plugin.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const tags=Array.from({length:3000},(_,i)=>'实验自由标签'+i);
const details='观'.repeat(16000),body='这才是要读的正文。'.repeat(20);
const yaml='---\r\n细节: '+details+'\r\ntags: ['+tags.join(', ')+']\r\n---\r\n';
const note={id:'N-aabb',kind:'ordinary',title:'合成普通笔记',version:'v1',text:yaml+body,
  properties:{细节:details,tags,完成:true,次数:3,审阅:['作者','校对'],说明:null}};
const events=(args,payload)=>[{type:'tool/call',data:{name:'learning_read_note',callId:'r',arguments:JSON.stringify(args)}},
  {type:'tool/result',data:{message:{toolCallId:'r',content:[{type:'text',text:JSON.stringify(payload)}]}}}];
test('bounded read_note skips validated ordinary frontmatter; its receipt uses actual source coordinates',()=>{
  const args={id:note.id,length:80},page=readNote([note],note.id,args);
  assert.ok(Buffer.byteLength(JSON.stringify(page))<4096);
  assert.equal(page.text,body.slice(0,80));assert.equal(page.offset,yaml.length);
  assert.equal(page.version,note.version);
  assert.deepEqual(page.properties,{完成:true,次数:3,审阅:['作者','校对'],说明:null});
  assert.deepEqual(page.deferredProperties.names,['细节','tags']);
  assert.deepEqual(chatToolActivity(events(args,page),{notes:[note]}).recall.partial[0].ranges,[[yaml.length,yaml.length+80]]);
  assert.throws(()=>readNote([note],note.id,{offset:3}),/属性区/);
  const hr={...note,text:'---\n段落一\n---\n段落二',properties:undefined};
  assert.equal(readNote([hr],hr.id).text,hr.text);
  assert.equal(readNote([note],note.id,{offset:page.nextOffset,length:20}).text,body.slice(80,100));
});
test('a named property pages exact JSON, is audited separately and cannot stand in for a checked body or a complete tag list',()=>{
  const args={id:note.id,property:'tags',length:257},snapshots=[];
  let offset=0,serialized='';
  do{
    const page=readNote([note],note.id,{...args,offset});
    assert.equal(page.text,undefined);assert.equal(page.quotes,undefined);assert.equal(page.properties,undefined);
    assert.ok(Buffer.byteLength(JSON.stringify(page))<4096);
    snapshots.push(page);serialized+=page.propertyPage.text;
    offset=page.propertyPage.nextOffset;
  }while(offset!==undefined);
  assert.deepEqual(JSON.parse(serialized),tags);
  const receipt=chatToolActivity(events(args,snapshots[0]),{notes:[note]}).recall;
  assert.deepEqual(receipt.read,[]);
  assert.deepEqual(receipt.propertyReads,[{id:note.id,name:'tags',start:0,end:257,totalLength:serialized.length,version:'v1'}]);
  assert.equal(chatToolActivity(events({...args,property:'细节'},snapshots[0]),{notes:[note]}).recall,undefined);
  const req=noteChange('update',JSON.stringify({kind:'ordinary',targetId:note.id,properties:{tags:['新标签']}}),[note],new Set([note.id]),'请在合成普通笔记添加标签“新标签”。').request;
  assert.equal(req.version,'v1');assert.deepEqual(req.properties.tags,[...tags,'新标签']);
});

test('property names, escaped text, source excerpts and topic lists share a finite tool budget',()=>{
  const escaped='\u0000'.repeat(10000),wide={...note,text:escaped,quotes:Array(6).fill(escaped),
    topics:Array.from({length:80},(_,i)=>'题'.repeat(40)+i),
    properties:Object.fromEntries(Array.from({length:80},(_,i)=>['很长的字段名'.repeat(40)+i,escaped]))};
  const normal=readNote([wide],wide.id,{length:5000});
  assert.ok(Buffer.byteLength(JSON.stringify(normal))<=24*1024);assert.ok(normal.text.length>0);
  assert.equal(normal.nextOffset,normal.text.length);assert.equal(normal.deferredProperties.count,80);
  assert.equal(normal.deferredProperties.names.length,0);
  const withSource=withOriginals(readNote([wide],wide.id,{includeOriginal:true}),{originals:Array(5).fill(escaped.slice(0,800))});
  assert.ok(Buffer.byteLength(JSON.stringify(withSource))<=24*1024);
  assert.ok(withSource.originals.length);assert.equal(withSource.originalsTruncated,true);
});

test('registered read and write tools return bounded receipts; only matched successful changes are reconstructed for the host',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-props-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const source=join(directory,'notes.json'),turn={request:'test-request-1',question:'请在合成普通笔记添加标签“新标签”。',allowNoteWrites:true,notes:[note]};
  await writeFile(join(directory,'context.json'),JSON.stringify({request:turn.request,question:turn.question}));
  await writeFile(source,JSON.stringify([note]));
  const registered=new Map(),stream=[];
  apply({tools:{register:tool=>registered.set(tool.name,tool)}},{directory,noteFile:source,evidenceOnly:true,allowNoteWrites:true});
  async function run(name,args,id){
    stream.push({type:'tool/call',data:{name,callId:id,arguments:JSON.stringify(args)}});
    try{
      const text=await registered.get(name).execute(args);
      stream.push({type:'tool/result',data:{message:{toolCallId:id,content:[{type:'text',text}]}}});
      return JSON.parse(text);
    }catch(error){
      stream.push({type:'tool/result',data:{message:{toolCallId:id,isError:true,content:[{type:'text',text:String(error)}]}}});
      throw error;
    }
  }
  const operation='learning_update_note',args={json:JSON.stringify({targetId:note.id,kind:'ordinary',properties:{tags:['新标签']}})};
  const only=await run('learning_read_note',{id:note.id,property:'tags',length:5},'p');
  assert.ok(only.propertyPage);await assert.rejects(run(operation,args,'early'),/先读取/);
  const bodyPage=await run('learning_read_note',{id:note.id,length:80},'n');assert.equal(bodyPage.text,body.slice(0,80));
  const receipt=await run(operation,args,'first');assert.ok(Buffer.byteLength(JSON.stringify(receipt))<300);
  await run(operation,args,'retry');
  await run(operation,{json:JSON.stringify({kind:'ordinary',targetId:note.id,append:'继续记录。'})},'second');
  const accepted=chatToolActivity(stream,turn).changes;
  assert.equal(accepted.length,2);assert.deepEqual(accepted[0].properties.tags,[...tags,'新标签']);
  assert.equal(accepted[0].version,note.version);assert.equal(accepted[1].append,'继续记录。');
  const changedArgs=structuredClone(stream);
  for(const e of changedArgs)if(e.type==='tool/call'&&['first','retry'].includes(e.data.callId))e.data.arguments=JSON.stringify({json:JSON.stringify({kind:'ordinary',targetId:note.id,append:'伪造追加。'})});
  assert.deepEqual(chatToolActivity(changedArgs,turn).changes,[accepted[1]]);
  assert.equal(chatToolActivity(stream,{...turn,request:'different-run'}).changes,undefined);
});
