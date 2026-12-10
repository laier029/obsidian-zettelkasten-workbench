// Run after installing the workbench dependencies: node evaluation/learning-simulation/operation-history.mjs
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import d2l from '../../example/learning-simulation/d2l.mjs';
import {chatToolActivity, readNote, searchNotes} from '../../learning-agent/recall.mjs';

const workbench=fileURLToPath(new URL('../../workbench/',import.meta.url));
const load=createRequire(join(workbench,'package.json'));
const {buildSync}=load('esbuild');
const code=buildSync({stdin:{contents:`
  export {default as Workbench} from './src/main';
  export {ChatController,resolveRecallReceipt} from './src/core/chat';
  export {NoteJournal} from './src/core/note-journal';
  export {NoteHistory} from './src/views/note-history';
`,resolveDir:workbench,loader:'ts'},bundle:true,format:'cjs',platform:'node',external:['obsidian','electron','@codemirror/state','@codemirror/view','foliate-js/*'],write:false}).outputFiles[0].text;
class Element {
  constructor(text=''){this.text=text;this.children=[];}
  createEl(tag,{text=''}={}){const child=new Element(text);child.tag=tag;this.children.push(child);return child;}
  setText(text){this.text=text;}
  empty(){this.children=[];}
  get content(){return [this.text,...this.children.map(c=>c.content)].join(' ');}
}
class Modal {constructor(){this.contentEl=new Element();this.titleEl=new Element();}}
const obsidian=new Proxy({Modal},{get:(target,key)=>target[key]??class{}});
const compiled={exports:{}};
new Function('module','exports','require',code)(compiled,compiled.exports,n=>n==='obsidian'?obsidian:load(n));
const {Workbench,ChatController,resolveRecallReceipt,NoteJournal,NoteHistory}=compiled.exports;

const [first,middle,candidate,tagged]=d2l.sections;
function record(id,section,text=section.text){
  return {id,title:section.title,kind:'ordinary',path:id+'.md',address:{path:id+'.md'},text,version:'fixture-v1',quotes:[],origins:[],basis:[],properties:{tags:['泛化','复核']}};
}
const notes=[record('long',first,first.text.repeat(6)+middle.text),record('candidate',candidate),record('tags-only',tagged)];
const events=[];
function result(name,args,value){
  const callId=String(events.length);
  events.push({type:'tool/call',data:{callId,name,arguments:JSON.stringify(args)}},
    {type:'tool/result',data:{message:{toolCallId:callId,content:[{type:'text',text:JSON.stringify(value)}]}}});
}
const query='样本',search=searchNotes(notes,query);
result('learning_search_notes',{query},{query,matches:search.matches.map(({id,kind,title})=>({id,kind,title}))});
assert.deepEqual(new Set(search.matches.map(n=>n.id)),new Set(notes.map(n=>n.id)));
const page={id:'long',offset:notes[0].text.indexOf(middle.text),length:middle.text.length};
result('learning_read_note',page,readNote(notes,page.id,page));
const property={id:'tags-only',property:'tags',offset:1,length:2};
result('learning_read_note',property,readNote(notes,property.id,property));
const quoted=record('quoted',middle);
quoted.kind='literature';quoted.quotes=['另一条摘录。',first.text.repeat(20)+middle.text];
notes.push(quoted);
const quoteArgs={id:quoted.id,quoteNumber:2,offset:quoted.quotes[1].length-middle.text.length,length:middle.text.length};
result('learning_read_note',quoteArgs,readNote(notes,quoted.id,quoteArgs));
const {recall}=chatToolActivity(events,{notes});
const notebook=resolveRecallReceipt(recall,notes);
assert.equal(notebook.read[0].text,middle.text);
assert.deepEqual(notebook.read.map(n=>n.id),['long']);

const dir=await mkdtemp(join(tmpdir(),'workbench-operation-history-'));
try {
  const files={
    async read(path){try{return await readFile(join(dir,path),'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}},
    async swap(path,before,after){assert.equal(await this.read(path),before);await writeFile(join(dir,path),after);}
  };
  const host=Object.create(Workbench.prototype);
  let current=notes;
  host.recallNotes=async()=>current;
  host.app={vault:{getFileByPath:()=>null,getMarkdownFiles:()=>[]},metadataCache:{getFirstLinkpathDest:()=>null}};
  const journal=()=>new NoteJournal(join(dir,'journal'),files);
  host.journal=journal();host.refreshWorkbench=()=>{};
  const bridge={prepare:r=>host.prepareNoteChange(r),apply:p=>host.applyNoteChange(p)};
  let saved;
  const persist=async state=>{saved=structuredClone(state);};
  const request={op:'create',kind:'ordinary',title:'公开模拟判断',body:'下次投掷仍是独立事件。'};
  const sender=async()=>({answer:'',read:[],recall,notebook,noteRequests:[{request,direct:false}]});
  const chat=new ChatController({active:'',conversations:[]},persist,sender,undefined,bridge);
  const session=await chat.create({source:'local',model:'fixture'});session.draft='起草这条判断。';await chat.send();
  assert.equal(session.turns[0].noteActions[0].state,'preview');
  assert.equal(session.turns[0].noteActions[0].preview.request.trace.notes.find(n=>n.id==='long').readExcerpt,middle.text);
  // A persisted preview must retain the tool's observation even if the source changed in the meantime.
  current=notes.map(n=>({...n,text:'重开后才写入的文字。',version:'fixture-v2'}));
  host.journal=journal();
  const restored=new ChatController(saved,persist,sender,undefined,bridge);
  const action=restored.current.turns[0].noteActions[0];
  await restored.acceptChange(action);assert.equal(action.state,'saved',action.error);
  const [row]=await host.journal.list();
  const opened=[];
  const history=new NoteHistory(host.app,host.journal,undefined,()=>current,async n=>{opened.push(n.id);},()=>{});
  await history.onOpen();
  const sections=history.contentEl.children[0].children.filter(n=>n.tag==='p');
  const results=sections.find(n=>n.text.includes('搜索'));
  const reads=sections.find(n=>n.text.includes('实际读取'));
  assert.ok(reads?.content.includes(middle.text),'回放应显示实际读到的中段。实际为 '+reads?.content);
  assert.ok(reads.content.includes('部分读取')&&reads.content.includes('当前笔记已修改'));
  assert.doesNotMatch(JSON.stringify(row.trace),/重开后才写入/);
  for(const unseen of [first.text,candidate.text,tagged.text])assert.ok(!JSON.stringify(row.trace).includes(unseen));
  assert.deepEqual(results.children.map(n=>n.text),search.matches.map(n=>n.title));
  assert.equal(reads.children.length,1);await reads.children[0].onclick();
  assert.deepEqual(opened,['long']);
  const attributes=sections.find(n=>n.text.includes('读取属性'));
  assert.ok(attributes.content.includes('tags')&&attributes.content.includes('2–3'));
  const cited=sections.find(n=>n.text.includes('本轮读取已保存摘录'));
  assert.ok(cited.content.includes('摘录 2')&&cited.content.includes(middle.text));
  assert.ok(cited.content.includes('当前笔记已修改'));assert.ok(!cited.content.includes(first.text));
  assert.deepEqual(row.trace.quoteReads.map(q=>[q.id,q.number,q.start,q.end]),[[quoted.id,2,quoteArgs.offset,quoted.quotes[1].length]]);
  await cited.children[0].onclick();assert.equal(opened.at(-1),quoted.id);
  current=[];
  await history.onOpen();
  assert.ok(history.contentEl.content.includes(middle.text)&&history.contentEl.content.includes('原记录已移走'));
  const old={...row,trace:{searches:[],read:['long'],notes:[{id:'long',title:first.title,excerpt:first.text}]}};
  const legacy=new NoteHistory(host.app,{list:async()=>[old]},undefined,()=>notes,async()=>{},()=>{});
  await legacy.onOpen();
  assert.ok(legacy.contentEl.content.includes(first.title)&&!legacy.contentEl.content.includes(first.text));
  assert.ok(legacy.contentEl.content.includes('旧回放')&&!legacy.contentEl.content.includes('实际读取'));

  const manual=record('manual',middle),block='N-123abc';
  Object.assign(manual,{kind:'literature',address:{path:manual.path,block,materialId:'d2l'}});
  const raw=manual.text+' ^'+block+'\n';
  manual.version=createHash('sha256').update(raw).digest('hex');
  await writeFile(join(dir,manual.path),raw);
  await mkdir(join(dir,'永久笔记'));
  current=[manual];
  host.app.vault.getFileByPath=p=>p===manual.path?{path:p}:null;
  host.app.vault.read=f=>files.read(f.path);
  const manualPath=await host.storePermanent('手写判断',request.body,[host.recordRef(manual)],'manual-write');
  const [manualRow]=await host.journal.list(manualPath);
  assert.deepEqual(manualRow.trace.selected,[manual.id]);assert.deepEqual(manualRow.trace.read,[]);
  const selected=new NoteHistory(host.app,host.journal,manualPath,()=>current,async()=>{},()=>{});
  await selected.onOpen();
  assert.match(selected.contentEl.content,/手动选用/);assert.doesNotMatch(selected.contentEl.content,/实际读取/);
  console.log('公开模拟通过：三个候选中，一条只返回标题，一条只读正文中段，另一条只读属性。已验证重开预览、回链、来源移走、旧日志和手动选用。');
}finally{await rm(dir,{recursive:true,force:true});}
