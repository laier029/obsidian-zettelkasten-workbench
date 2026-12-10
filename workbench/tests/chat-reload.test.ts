import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {ChatController,type ChatState} from '../src/core/chat';

test('a worker closing after plugin reload cannot replace the new temporary chat or its project history',async t=>{
  const {runTurn}=await import(new URL('../../learning-agent/runtime.mjs',import.meta.url).href);
  const directory=await mkdtemp(join(tmpdir(),'learning-plugin-reload-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const history=join(directory,'chat-history.json');
  const persist=(state:ChatState)=>writeFile(history,JSON.stringify(state));
  const state:ChatState={active:'',conversations:[],projects:[{id:'p-test',title:'合成项目',cards:[]}]};
  const readState=async():Promise<ChatState>=>JSON.parse(await readFile(history,'utf8'));
  const profile=modelConnection('local','http://127.0.0.1:11434/v1','fixture');
  let entered!:()=>void,allowClose!:()=>void;
  const reading=new Promise<void>(resolve=>{entered=resolve;});
  const pendingClose=new Promise<void>(resolve=>{allowClose=resolve;});
  t.after(()=>allowClose());
  const old=new ChatController(state,persist,async (request,_profile,signal,onTool,project)=>{
    try{
      return await runTurn({...request,project:{...project,memory:'RELOAD-PRIVATE-PROJECT'},notes:[]},{
        directory,fixture:true,signal,onTool:(name:string)=>{onTool(name);entered();}
      });
    }finally{await pendingClose;}
  });
  const projectChat=await old.create(profile,'p-test');
  projectChat.draft='project fixture RELOAD-QUESTION';
  const sending=old.send();
  await reading;
  // Obsidian reloads the plugin without waiting for the old DSH subprocess to close.
  old.unload();
  const fresh=new ChatController(await readState(),persist,
    (request,_profile,signal,_onTool,project)=>runTurn({...request,
      ...(project?{project:{...project,memory:'RELOAD-CURRENT-MEMORY'},notes:[]}:{}),
    },{directory,fixture:true,signal}));
  const temporary=await fresh.create(profile);
  temporary.draft='TEMP-FOLLOW-UP';
  await fresh.send();
  assert.equal(temporary.turns.length,1);
  assert.equal(temporary.turns[0].state,'done');
  assert.doesNotMatch(temporary.turns[0].answer??'',/RELOAD-QUESTION|RELOAD-PRIVATE-PROJECT/);
  allowClose();await sending;
  const disk=await readState();
  assert.equal(disk.active,temporary.id);
  assert.equal(disk.conversations.find(c=>c.id===projectChat.id)?.turns[0].state,'stopped');
  assert.equal(disk.conversations.find(c=>c.id===temporary.id)?.turns.length,1);
  await fresh.select(projectChat.id);
  const resumed=fresh.current!;
  resumed.draft='project fixture RESUME-AFTER-CANCEL';
  await fresh.send();
  assert.deepEqual(resumed.turns.map(turn=>turn.state),['stopped','done']);
  const answer=resumed.turns[1].answer!;
  assert.match(answer,/RELOAD-CURRENT-MEMORY/);
  assert.equal(answer.match(/RELOAD-QUESTION/g)?.length,1);
  assert.doesNotMatch(answer,/TEMP-FOLLOW-UP/);
});


test('returning from a reading chat restores the selected project even when another project was created later',async()=>{
  const profile=modelConnection('local','http://127.0.0.1:11434/v1','fixture');
  const state:ChatState={active:'',conversations:[],projects:[{id:'p1',title:'第一项目',cards:[]},{id:'p2',title:'第二项目',cards:[]}]};
  let saved='';
  const persist=async(state:ChatState)=>{saved=JSON.stringify(state);};
  const sender=async()=>({answer:'',read:[]});
  const original=new ChatController(state,persist,sender);
  const focus=await original.create(profile,'p1');
  const other=await original.create(profile,'p2');
  await original.select(focus.id);
  await original.useReading({materialId:'m1',entryId:'e1',label:'源文件选段'},profile);
  const reading=original.current!;
  const restored=new ChatController(JSON.parse(saved),persist,sender);
  await restored.returnFromReading(()=>profile);
  assert.equal(restored.current?.id,focus.id);
  await restored.attach({label:'后续阅读',text:'CHECK-P1',target:{kind:'note',path:'后续阅读.md'}});
  assert.equal(restored.current?.projectId,'p1');
  assert.equal(restored.state.conversations.find(c=>c.id===other.id)?.attachments.length,0);
  // A reader reopened from the sidebar should also return to the chat that opened it.
  const temp=await restored.create(profile);
  await restored.select(reading.id);
  await restored.returnFromReading(()=>profile);
  assert.equal(restored.current?.id,temp.id);
  // Legacy histories lack a return address. Avoid attaching to a guessed project.
  await restored.select(reading.id);
  const legacy:ChatState=JSON.parse(saved);
  delete legacy.lastIndependent;
  legacy.conversations=legacy.conversations.filter(c=>c.projectId||c.reading);
  const migrated=new ChatController(legacy,persist,sender);
  await migrated.returnFromReading(()=>profile);
  assert.equal(migrated.current?.projectId,undefined);
  assert.equal(migrated.current?.reading,undefined);
});
