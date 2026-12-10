import assert from 'node:assert/strict';
import test from 'node:test';
import type {Vault,MetadataCache} from 'obsidian';
import {noteProperties} from '../src/core/note-actions';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {ChatController,type ChatState,type Sender} from '../src/core/chat';
import {initializeProjectMemory,isProjectMemoryFile,isProjectMemoryPath,projectCard,projectContext,projectMemoryPath,readProjectMemory,resolveProjectCard,saveProjectMemory,type ProjectBridge} from '../src/core/learning-projects';
import type {RecallRecord} from '../src/core/vault-recall';

function memoryVault(){
  const files=new Map<string,string>(), folders=new Set<string>();
  const vault={
    getFolderByPath:(path:string)=>folders.has(path)?{path}:null,
    getMarkdownFiles:()=>[...files.keys()].map(path=>({path})),
    createFolder:async(path:string)=>{folders.add(path);},
    getFileByPath:(path:string)=>files.has(path)?{path}:null,
    create:async(path:string,raw:string)=>{if(files.has(path))throw Error('duplicate');files.set(path,raw);},
    read:async(file:{path:string})=>files.get(file.path),
    process:async(file:{path:string},apply:(raw:string)=>string)=>{files.set(file.path,apply(files.get(file.path)!));}
  } as unknown as Vault;
  const metadata={getFileCache:(file:{path:string})=>({frontmatter:noteProperties(files.get(file.path)!)})} as unknown as MetadataCache;
  return {vault,files,metadata};
}
const profile=modelConnection('local','http://127.0.0.1:1234/v1','test-model');
function card(id:string):RecallRecord{
  const path='永久笔记/'+id+'.md';
  return {id,title:id,path,kind:'permanent',text:'最初内容',address:{path,block:'idea-'+id},basis:[],origins:[],quotes:[]};
}

test('a revised handwritten section is matched only while the original and current targets are unique',()=>{
  const original=card('old');
  original.address={path:original.path,chapter:'分组'};
  const stored=projectCard(original,[original]),revised={...original,id:'new',text:'修订过的表述'};
  const other={...revised,id:'other'};
  assert.equal(resolveProjectCard(stored,[revised]),revised);
  assert.equal(resolveProjectCard(stored,[revised,other]),undefined);
  assert.equal(resolveProjectCard(projectCard(original,[original,other]),[revised]),undefined);
});

test('project memory stays in a vault Markdown file, rejects stale edits and preserves front matter',async()=>{
  const {vault,files}=memoryVault(),id=crypto.randomUUID(),path=projectMemoryPath(id);
  await initializeProjectMemory(vault,{id:id,title:'疑问“二”',cards:[]});
  assert.equal(isProjectMemoryPath(path),true);assert.equal(isProjectMemoryFile(files.get(path)!),true);
  assert.equal(isProjectMemoryPath('学习项目/其他笔记.md'),false);
  assert.throws(()=>projectMemoryPath('../other'));
  assert.equal(await readProjectMemory(vault,id),'');
  await saveProjectMemory(vault,id,'','下一步读 A。');
  await assert.rejects(saveProjectMemory(vault,id,'','旧草稿覆盖'),/已在别处修改/);
  assert.equal(await readProjectMemory(vault,id),'下一步读 A。');
  assert.ok(isProjectMemoryFile(files.get(path)!));
  await assert.rejects(saveProjectMemory(vault,id,'下一步读 A。','a'.repeat(6001)),/6000/);
});

test('renamed project memory is found by identity after restart; duplicates and stale metadata cannot redirect writes',async()=>{
  const {vault,files,metadata}=memoryVault(),id=crypto.randomUUID(),otherId=crypto.randomUUID();
  const initial=projectMemoryPath(id), moved='复习/评估待办.md', copy='暂存/评估副本.md';
  await initializeProjectMemory(vault,{id,title:'同名项目',cards:[]});
  await initializeProjectMemory(vault,{id:otherId,title:'同名项目',cards:[]});
  await saveProjectMemory(vault,id,'','项目自己的问题');
  await saveProjectMemory(vault,otherId,'','另一个项目的内容');
  const contents=files.get(initial)!.replace('type: dsh-project-memory','type: "dsh-project-memory"').replace('project_id: '+id,'project_id: "'+id+'"');
  files.set(moved,contents); files.delete(initial);
  assert.equal(await readProjectMemory(vault,id,metadata),'项目自己的问题');
  assert.ok(isProjectMemoryFile(contents));
  await saveProjectMemory(vault,id,'项目自己的问题','已重新找到记录',metadata);
  assert.equal(await readProjectMemory(vault,otherId,metadata),'另一个项目的内容');
  assert.equal(files.has(initial),false);
  await assert.rejects(saveProjectMemory(vault,id,'旧版本','不可覆盖',metadata),/别处修改/);
  files.set(copy,files.get(moved)!);
  await assert.rejects(readProjectMemory(vault,id,metadata),/多个/);
  await assert.rejects(saveProjectMemory(vault,id,'已重新找到记录','不可覆盖',metadata),/多个/);
  files.delete(copy);
  const stale={getFileCache:()=>({frontmatter:{type:'dsh-project-memory',project_id:id}})} as unknown as MetadataCache;
  files.delete(moved);
  await assert.rejects(saveProjectMemory(vault,id,'另一个项目的内容','不可覆盖',stale),/标识|找不到/);
  assert.equal(await readProjectMemory(vault,otherId,metadata),'另一个项目的内容');
});

test('the project tool retains a visible gap when one of two associated cards has disappeared',()=>{
  const a=card('A'),b=card('B'),p={id:'project',title:'模拟项目',cards:[projectCard(a,[a,b]),projectCard(b,[a,b])]};
  const snapshot=projectContext(p,'上次查这两个问题。',[a]);
  assert.deepEqual(snapshot.cards,[{id:'A',title:'A'}]);
  assert.deepEqual(snapshot.unavailableCards,['B']);
});

test('resumed projects use current card IDs and separate memory, while fresh temporary chats have no project',async()=>{
  const {vault}=memoryVault(),a=card('A'),b=card('B'),catalog=[a,b];
  let state:ChatState={active:'',conversations:[]};
  const persist=async(s:ChatState)=>{state=structuredClone(s);};
  const bridge:ProjectBridge={listCards:async()=>catalog,initialize:p=>initializeProjectMemory(vault,p),readMemory:id=>readProjectMemory(vault,id),saveMemory:(id,prev,next)=>saveProjectMemory(vault,id,prev,next)};
  const visited:(ReturnType<typeof projectContext>|undefined)[]=[];
  const send:Sender=async(_turn,_profile,_signal,_tool,p)=>{
    visited.push(p?projectContext(p,await bridge.readMemory(p.id),catalog):undefined);
    return {answer:'已核对',read:[],...(p?{projectRead:{id:p.id,...(!visited.at(-1)!.memory?{empty:true}:{})}}:{})};
  };
  const legacy=new ChatController(state,persist,send,undefined,undefined,bridge);
  await legacy.create(profile);
  const p=await legacy.createProject('第一个项目',profile);
  await legacy.setProjectCards(p.id,['A','B','A']);
  await legacy.saveProjectMemory(p.id,'','待检查两个时间窗口。');
  const q=await legacy.createProject('另一个项目',profile);
  await legacy.setProjectCards(q.id,['A']);
  const ctl=new ChatController(state,persist,send,undefined,undefined,bridge);
  ctl.current!.draft='接着说';await ctl.send();
  assert.deepEqual(ctl.current!.turns[0].projectRead,{id:q.id,empty:true});
  await ctl.create(profile,p.id);const path='永久笔记/A2.md';
  await ctl.remapSources(a.path,path);a.path=path;a.address.path=path;a.id='A2';a.text='已修订';
  ctl.current!.draft='上个会话的事情';await ctl.send();
  assert.equal(ctl.current!.turns[0].projectRead?.id,p.id);
  await ctl.create(profile);ctl.current!.draft='临时查找';await ctl.send();
  assert.equal(ctl.current!.turns[0].projectRead,undefined);
  assert.deepEqual(visited,[{id:q.id,title:q.title,memory:'',cards:[{id:'A',title:'A'}]},
    {id:p.id,title:p.title,memory:'待检查两个时间窗口。',cards:[{id:'A2',title:'A'},{id:'B',title:'B'}]},undefined]);
  assert.ok(!JSON.stringify(state.projects).includes('最初内容'));
  assert.ok(!JSON.stringify(state.projects).includes('待检查两个时间窗口'));
  await assert.rejects(ctl.attach({label:'项目',text:'选段',target:{kind:'note',path:projectMemoryPath(p.id)}}),/所属项目/);
});
