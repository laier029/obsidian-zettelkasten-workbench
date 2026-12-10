import test from 'node:test';
import assert from 'node:assert/strict';
import {attachedPermanentCard,ChatController,resolveRecallReceipt,type Attachment,type ChatState} from '../src/core/chat';
import type {ChatTurn} from '../src/core/learning-agent';
import type {RecallRecord} from '../src/core/vault-recall';
import type {NoteChangeRequest} from '../src/core/note-actions';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {explicitChange} from '../../learning-agent/note-changes.mjs';

const api=modelConnection('api','https://example.com/v1','gemini');
const note:Attachment={label:'Note',text:'Friday',target:{kind:'note',path:'Inbox/Note.md'}};

test('chat persists a draft, direct write receipt and one-click undo across restarts',async()=>{
  let file='',writes=0,stored:ChatState={active:'',conversations:[]};
  const req:NoteChangeRequest={op:'create',kind:'permanent',title:'分组判断',body:'先分组再比较。'};
  const bridge={
    async prepare(request:NoteChangeRequest){return {id:request.operationId!,request,path:'永久笔记/分组判断.md',before:'',after:request.body!};},
    async apply(p:{id:string;path:string;after:string}){
      if(file)throw Error('笔记已被编辑');
      file=p.after;writes++;return {id:p.id,path:p.path,summary:'已创建'};
    },
    async undo(){file='';},async history(){}
  };
  const send=async(turn:ChatTurn)=>({answer:'模型回答',read:[],noteRequests:[{request:req,direct:turn.question==='明确写入'}]});
  const save=async(s:ChatState)=>{stored=structuredClone(s);};
  const ctl=new ChatController(stored,save,send,undefined,bridge);
  const chat=await ctl.create(api);chat.draft='帮我拟一个';await ctl.send();
  assert.equal(file,'');assert.equal(chat.turns[0].noteActions![0].state,'preview');
  const restored=new ChatController(stored,save,send,undefined,bridge);
  const draft=restored.current!.turns[0].noteActions![0];
  await Promise.all([restored.acceptChange(draft),restored.acceptChange(draft)]);
  assert.equal(file,req.body);assert.equal(writes,1);assert.equal(draft.state,'saved');
  await restored.undoChange(draft);assert.equal(file,'');assert.equal(draft.state,'undone');
  restored.current!.draft='明确写入';await restored.send();
  assert.equal(writes,2);assert.equal(stored.conversations[0].turns[1].noteActions![0].state,'saved');
});

function notebookCatalog():RecallRecord[] {
  const path='Shelf/Literature.md';
  const literature:RecallRecord={
    id:'N1',title:'第一周',kind:'literature',path,chapter:'分组',
    address:{path,block:'note-first'},text:'平均值没有反映各组变化。',quotes:[],basis:[],origins:[]
  };
  const ideaPath='Shelf/分组比较.md';
  const permanent:RecallRecord={
    id:'N2',title:'分组比较',kind:'permanent',path:ideaPath,address:{path:ideaPath,block:'idea-compare'},
    text:'比较前先核对各组权重。',quotes:['原句快照'],
    origins:[{label:'讲义 · 第 3 页',precision:'page',locator:{kind:'pdf',sourceId:'pdf-1',path:'Shelf/讲义.pdf',page:3}}],
    basis:[{id:literature.id,label:'第一周',address:literature.address}]
  };
  return [literature,permanent];
}

test('a mistaken chat tool call cannot overwrite a claim when the learner only asked to add a tag',async()=>{
  const card={...notebookCatalog()[1],version:'current',properties:{tags:['阅读']}};
  let body=card.text,writes=0;
  const bridge={
    async prepare(request:NoteChangeRequest){return {id:request.operationId!,request,path:card.path,before:body,after:request.body!};},
    async apply(plan:{id:string;path:string;after:string}){
      body=plan.after;writes++;return {id:plan.id,path:plan.path,summary:'已更新'};
    },
    async undo(){},async history(){}
  };
  const chat=new ChatController({active:'',conversations:[]},async()=>{},async turn=>{
    const request:NoteChangeRequest={op:'update',kind:'permanent',targetId:card.id,version:card.version,body:'待复核'};
    return {answer:'已准备',read:[],noteRequests:[{request,direct:explicitChange(turn.question,request,[card])}]};
  },undefined,bridge);
  const session=await chat.create(api);
  session.draft='请给《分组比较》只添加标签“待复核”。';await chat.send();
  assert.equal(session.turns[0].noteActions![0].state,'preview');
  assert.equal(writes,0);assert.equal(body,card.text);
  session.draft='把《分组比较》的正文改为“待复核”。';await chat.send();
  assert.equal(session.turns[1].noteActions![0].state,'saved');
  assert.equal(writes,1);assert.equal(body,'待复核');
});

test('a cited file identifies a permanent card only when the file or selected anchor identifies one card',()=>{
  const [literature,card]=notebookCatalog();
  const file:Attachment={label:card.title,target:{kind:'note',path:card.path},text:card.text};
  const sibling={...card,id:'N3',address:{...card.address,block:'idea-other'}};
  assert.equal(attachedPermanentCard([file],[literature,card]),card.id);
  assert.equal(attachedPermanentCard([file],[card,sibling]),undefined);
  assert.equal(attachedPermanentCard([file,file],[card]),undefined);
  const selection:Attachment={...file,target:{kind:'selection',locator:{kind:'markdown',sourceId:'file',path:card.path,startOffset:0,endOffset:10,quote:{exact:card.text}}}};
  assert.equal(attachedPermanentCard([selection],[card,sibling]),undefined);
  assert.equal(attachedPermanentCard([selection],[card,{...sibling,text:'另一条观点。'}]),card.id);
  assert.equal(attachedPermanentCard([{...selection,text:card.text+' ^idea-compare'}],[card,sibling]),card.id);
});

test('parent-specific read badges require both the current adopted link and a successful Literature read',()=>{
  const [lit,card]=notebookCatalog();
  const other={...lit,id:'unrelated'};
  const trace=resolveRecallReceipt({searches:[],read:[card.id,lit.id,other.id],basis:[
    {cardId:card.id,read:[lit.id,other.id,card.id],total:1,remaining:0,unresolved:0}
  ]},[card,lit,other]);
  assert.deepEqual(trace?.basis?.[0].read,[lit.id]);
});

test('notebook receipts filter unknown IDs and keep search candidates distinct from reads',()=>{
  const catalog=notebookCatalog();
  const trace=resolveRecallReceipt({
    searches:[{query:'分组',ids:['N2','N2','N404','N1']},{query:'无关',ids:[]}],
    read:['N404','N2','N2']
  },catalog);
  assert.ok(trace);
  assert.deepEqual(trace.searches.map(s=>[s.query,s.hits.map(h=>h.id)]),[['分组',['N2','N1']],['无关',[]]]);
  assert.deepEqual(trace.read,[catalog[1]]);
  assert.equal('text' in trace.searches[0].hits[1],false);
  assert.equal(resolveRecallReceipt(undefined,catalog),undefined);
  assert.equal(resolveRecallReceipt({searches:[],read:[]},catalog),undefined);
  const onlySearched=resolveRecallReceipt({searches:[{query:'相似观点',ids:['N1']}],read:[]},catalog);
  assert.deepEqual(onlySearched?.read,[]);
});

test('a property-only receipt links to the matching revision without retaining its values or claiming a body read',()=>{
  const note={...notebookCatalog()[1],version:'v1',properties:{tags:['仅存本机的值']}};
  const p={id:note.id,name:'tags',version:'v1',start:0,end:4,totalLength:JSON.stringify(note.properties.tags).length};
  const trace=resolveRecallReceipt({searches:[],read:[],propertyReads:[p]},[note]);
  assert.deepEqual(trace?.read,[]);assert.deepEqual(trace?.propertyReads?.[0].address,note.address);
  assert.ok(!JSON.stringify(trace).includes(note.properties.tags[0]));
  assert.equal(resolveRecallReceipt({searches:[],read:[],propertyReads:[{...p,version:'old'}]},[note]),undefined);
});

test('chat history preserves note evidence and a pending agreement; renamed notes and sources reopen at new paths',async()=>{
  let disk='';
  const persist=async(state:ChatState)=>{disk=JSON.stringify(state);};
  const notebook=resolveRecallReceipt({searches:[{query:'权重',ids:['N1','N2']}],read:['N2']},notebookCatalog());
  const agreement='引用数字时保留单位。';
  const chat=new ChatController({active:'',conversations:[]},persist,async()=>({
    answer:'需要比较各组权重。',read:[],agreement:'  '+agreement+'  ',notebook
  }));
  const first=await chat.create(api);
  first.draft='我之前怎么比较分组？也请记住以后引用数字时保留单位。';
  await chat.send();
  const restored=new ChatController(JSON.parse(disk),persist,async()=>{throw Error('意外的模型调用');});
  const turn=restored.current?.turns[0];
  assert.equal(turn?.agreement,agreement);
  assert.equal(turn?.agreementStatus,undefined);
  assert.deepEqual(turn?.notebook,notebook);
  await restored.remapSources('Shelf','Archive');
  const newState:ChatState=JSON.parse(disk);
  const report=newState.conversations[0].turns[0].notebook!;
  assert.deepEqual(report.searches[0].hits.map(h=>h.address.path),['Archive/Literature.md','Archive/分组比较.md']);
  assert.deepEqual(report.read[0].address,{path:'Archive/分组比较.md',block:'idea-compare'});
  assert.equal(report.read[0].path,report.read[0].address.path);
  assert.deepEqual(report.read[0].basis[0].address,{path:'Archive/Literature.md',block:'note-first'});
  assert.deepEqual(report.read[0].origins[0].locator,{kind:'pdf',sourceId:'pdf-1',path:'Archive/讲义.pdf',page:3});
  assert.deepEqual(report.read[0].quotes,['原句快照']);
  assert.equal(newState.conversations[0].turns[0].agreement,agreement);
  const next=await restored.create(api);
  assert.equal(next.turns.length,0);
});

test('attachments and read receipts survive restart and stay in their own conversation',async()=>{
  const requests:ChatTurn[]=[];
  let saved:ChatState={active:'',conversations:[]};
  const chat=new ChatController(structuredClone(saved),async state=>{saved=structuredClone(state);},async (request,_profile,_signal,tool)=>{
    requests.push(request);tool('learning_evidence');return {answer:'Friday [R1]',read:['R1','R99']};
  });
  const first=await chat.create(api);
  await chat.attach(structuredClone(note));await chat.attach(structuredClone(note));
  assert.equal(first.attachments.length,1);
  first.draft='Which day?';await chat.send();
  assert.deepEqual(first.turns[0].read,['R1']);assert.deepEqual(first.turns[0].tools,['learning_evidence']);
  await chat.attach(structuredClone(note));first.draft='Again?';await chat.send();
  assert.equal(first.refs.length,1);assert.equal(requests[1].chatId,first.id);
  const other=await chat.create(api);assert.deepEqual(other.refs,[]);await chat.select(first.id);
  await chat.remapSources('Inbox','Archive');assert.deepEqual(first.refs[0].target,{kind:'note',path:'Archive/Note.md'});
  const restored=new ChatController(saved,async()=>{},async()=>{throw Error();});
  assert.equal(restored.current?.turns.length,2);assert.deepEqual(restored.current?.refs,first.refs);
});

test('a stopped run keeps its sources, rejects simultaneous sends, and remains resumable',async()=>{
  let entered!:()=>void;
  const ready=new Promise<void>(resolve=>{entered=resolve;});
  const chat=new ChatController({active:'',conversations:[]},async()=>{},async (_turn,_profile,signal)=>{
    entered();return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('stop')),{once:true}));
  });
  const c=await chat.create(api);await chat.attach(structuredClone(note));c.draft='Q';
  const run=chat.send();await ready;
  c.draft='next turn';await chat.send();await assert.rejects(chat.create(api));
  chat.stop();await run;
  assert.equal(c.turns.length,1);assert.equal(c.turns[0].state,'stopped');assert.equal(c.draft,'next turn');assert.equal(c.refs.length,1);
});

test('follow-up drafting uses the original selection, and intervening edits retain both versions',async()=>{
 const requests:ChatTurn[]=[];
 const source:Attachment={label:'示例',text:'原文 18%。',materialId:'book',target:{kind:'selection',locator:{kind:'pdf',page:1,path:'book.pdf',sourceId:'p'}}};
 let edits=0;
 const chat=new ChatController({active:'',conversations:[]},async()=>{},async turn=>{
   requests.push(turn);
   return {answer:'完成',read:['R1'],edit:turn.question==='摘抄'?{quotes:[{id:'R1',quote:'原文 18%。'}]}:undefined};
 },{read:()=>({version:'before',thought:'先保留我的话',quotes:[]}),apply:()=>{edits++;return false;}});
 await chat.useReading({materialId:'book',entryId:'1',label:'示例'},api);
 await chat.attach(source);const c=chat.current!;c.draft='解释';await chat.send();
 assert.equal(edits,0);c.draft='摘抄';await chat.send();
 assert.equal(edits,1);assert.equal(requests[1].evidence[0].id,'R1');
 assert.deepEqual(requests.map(r=>r.readingMaterialId),['book','book']);
 assert.equal(c.turns[1].editStatus,'conflict');assert.equal(c.turns[1].proposed?.quotes[0].text,'原文 18%。');
 await chat.useReading({materialId:'other',entryId:'2',label:'另一本'},api);
 assert.notEqual(chat.current?.id,c.id);
 chat.current!.draft='只基于这张草稿';await chat.send();
 assert.equal(requests.at(-1)?.readingMaterialId,'other');
 await chat.attach(source);await chat.attach({label:'一个普通文件',text:'另一份附件',target:{kind:'note',path:'记录.md'}});
 chat.current!.draft='比较附件';await chat.send();assert.equal(requests.at(-1)?.readingMaterialId,undefined);
});

test('chat history shows the passage actually read from the middle of an ordinary note',()=>{
  const note={...notebookCatalog()[0],kind:'ordinary' as const,text:'未读的前言。看过此句。未读的附录。',quotes:['部分摘录和未读尾部']};
  const at=note.text.indexOf('看过此句。');
  const receipt={searches:[],read:[note.id],partial:[{id:note.id,ranges:[[at,at+5] as [number,number]],quoteLengths:[4]}]};
  const row=resolveRecallReceipt(receipt,[note])?.read[0];
  assert.equal(row?.text,'看过此句。');assert.deepEqual(row.quotes,['部分摘录']);
  assert.deepEqual(row.address,note.address);
});

test('copying one sentence from a Markdown selection saves a link to that sentence',async()=>{
 const raw='甲组是 12%。乙组是 18%。待核对分母。',target='乙组是 18%。',start=40;
 const locator={kind:'markdown' as const,path:'材料.md',sourceId:'sample',quote:{exact:raw,prefix:'开头。',suffix:'结尾。'},startOffset:start,endOffset:start+raw.length};
 let linked:typeof locator|undefined;
 const chat=new ChatController({active:'',conversations:[]},async()=>{},async()=>({answer:'已摘抄。',read:['R1'],edit:{quotes:[{id:'R1',quote:target}]}}),
   {read:()=>({version:'v',thought:'我先比较。',quotes:[]}),apply:(_t,_v,change)=>{linked=change.quotes[0].locator as typeof locator;return true;}});
 await chat.useReading({materialId:'m',entryId:'a',label:'合成'},api);
 await chat.attach({label:'全段',materialId:'m',text:raw,target:{kind:'selection',locator}});
 chat.current!.draft='只把乙组那句原文抄进草稿。';await chat.send();
 assert.equal(linked?.quote.exact,target);assert.equal(linked?.startOffset,start+raw.indexOf(target));
 assert.equal(linked?.endOffset,linked.startOffset+target.length);
 assert.equal(locator.quote.exact,raw);
});

test('only this conversation supplies its latest actions, using the live journal for a receipt or an external undo',async()=>{
  const {previousActionContext}=await import('../src/core/chat');
  const [lit,card]=notebookCatalog();
  const receipt={id:'op-demo',path:card.path,block:card.address.block,summary:'已新建'};
  const state:ChatState={active:'',conversations:[]};
  let status:'applied'|'undone'='applied',latest:ChatTurn['previousActions'];
  const ctl=new ChatController(state,async()=>{},async(_t,_p,_s,_onTool,_project,_refs,actions=[])=>{
    latest=await previousActionContext(actions,[lit,card],async()=>status);return {answer:'本地核验',read:[]};
  });
  const session=await ctl.create(api);
  session.turns.push({state:'done',question:'保存',tools:[],refs:[],read:[],noteActions:[{state:'saved',path:card.path,receipt}]});
  session.draft='这张卡写入了吗？';await ctl.send();
  assert.deepEqual(latest,[{status:'saved',title:'分组比较',id:card.id,receiptId:receipt.id}]);
  status='undone';session.draft='再查一次回执';await ctl.send();
  assert.deepEqual(latest,[{status:'undone',title:'分组比较',receiptId:receipt.id}]);
  const temp=await ctl.create(api);temp.draft='刚才那项改动呢？';await ctl.send();assert.deepEqual(latest,[]);
  const ambiguous=await previousActionContext([{state:'saved',path:card.path,receipt:{...receipt,block:undefined}}],[card,{...card,id:'other'}],async()=>'applied');
  assert.equal(ambiguous[0].id,undefined);
  assert.deepEqual(await previousActionContext([{state:'saved',receipt}],[],async()=>undefined),[{status:'unverified',title:'分组比较'}]);
});
