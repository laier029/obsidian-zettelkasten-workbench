import type {ModelConnection} from '../../../learning-agent/connection.mjs';
import type {Attachment,DraftTarget,EditorBridge,LiteratureChange,NoteActionBridge} from './chat-bridge';
import type {NoteChangePreview,NoteChangeReceipt,NoteChangeRequest,OperationNote} from './note-actions';
import type {JournalRow} from './note-journal';
export type {Attachment,ChatTarget} from './chat-bridge';
import type {ChatAnswer, ChatTurn, RecallReceipt,OriginalReceipt} from './learning-agent';
import type {RecallRecord} from './vault-recall';
import {remapVaultPath} from './vault-path';
import {excerptLocator} from './anchors';
import {matchesDraftChange} from './reading-draft';
import {draftAnswer} from '../../../learning-agent/literature-edit.mjs';
import {isProjectMemoryPath,isProjectMemoryFile,projectCard,resolveProjectCard,type LearningProject,type ProjectBridge} from './learning-projects';

export interface Reference extends Attachment {id:string}
type NoteHit=Pick<RecallRecord,'id'|'title'|'kind'|'address'> & {preview?:string};
export interface NotebookTrace {
  searches:{query:string;hits:NoteHit[];mode?:'semantic'|'keyword';warning?:string}[];
  read:(RecallRecord & {partial?:boolean})[];
  propertyReads?:(NonNullable<RecallReceipt['propertyReads']>[number] & Pick<RecallRecord,'title'|'address'>)[];
  quoteReads?:(NonNullable<RecallReceipt['quoteReads']>[number] & Pick<RecallRecord,'title'|'address'> & {text:string})[];
  originals?:OriginalReceipt[];
  basis?:NonNullable<RecallReceipt['basis']>;
}
// A whole file with several viewpoints does not identify one of its blocks.
export function attachedPermanentCard(refs:readonly Attachment[],catalog:RecallRecord[]):string|undefined {
  if(refs.length!==1)return;
  const {target,text}=refs[0];
  const file=target.kind==='note'?target:target.locator;
  if(!('path' in file))return;
  const cards=catalog.filter(note=>note.kind==='permanent'&&note.path===file.path);
  if(cards.length===1)return cards[0].id;
  if(target.kind==='selection'){
    const blocks=new Set([...text.matchAll(/(?:^|[ \t])\^([\w-]+)[ \t]*$/gm)].map(match=>match[1]));
    const selected=blocks.size ? cards.filter(card=>card.address.block&&blocks.has(card.address.block))
      : cards.filter(card=>card.text.trim()===text.trim());
    if(selected.length===1)return selected[0].id;
  }
}
export function resolveRecallReceipt(receipt:RecallReceipt|undefined,catalog:RecallRecord[]):NotebookTrace|undefined {
  if(!receipt || (!receipt.searches.length&&!receipt.read.length&&!receipt.propertyReads?.length&&!receipt.quoteReads?.length))return;
  const byId=new Map(catalog.map(n=>[n.id,n]));
  const known=(ids:string[])=>[...new Set(ids)].flatMap(id=>byId.get(id)??[]);
  const read=new Set(receipt.read);
  const propertyReads=receipt.propertyReads?.flatMap(p=>{
    const note=byId.get(p.id);
    if(!note||p.version!==note.version||!Object.hasOwn(note.properties??{},p.name))return [];
    const total=JSON.stringify(note.properties![p.name]).length;
    if(total!==p.totalLength||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end<=p.start||p.end>total)return [];
    return [{id:note.id,title:note.title,address:note.address,name:p.name,start:p.start,end:p.end,totalLength:total,version:note.version}];
  });
  const quoteReads=receipt.quoteReads?.flatMap(q=>{
    const note=byId.get(q.id),text=note?.quotes[q.number-1];
    if(!note||note.version!==q.version||!Number.isSafeInteger(q.number)||q.number<1||typeof text!=='string'||q.totalLength!==text.length)return [];
    if(!Number.isSafeInteger(q.start)||!Number.isSafeInteger(q.end)||q.start<0||q.end<=q.start||q.end>text.length)return [];
    return [{id:note.id,title:note.title,address:note.address,number:q.number,start:q.start,end:q.end,totalLength:text.length,
      version:note.version,text:text.slice(q.start,q.end)}];
  });
  if(!receipt.searches.length&&!receipt.read.length&&!propertyReads?.length&&!quoteReads?.length)return;
  const parts=new Map(receipt.partial?.map(p=>[p.id,p]));
  const basis=receipt.basis?.flatMap(trace=>{
    const parent=byId.get(trace.cardId);
    if(parent?.kind!=='permanent'||!read.has(parent.id))return [];
    const adopted=new Set(parent.basis.map(link=>link.id));
    const verified=[...new Set(trace.read)].filter(id=>read.has(id)&&adopted.has(id)&&byId.get(id)?.kind==='literature');
    return [{...trace,read:verified}];
  });
  return {
    searches:receipt.searches.map(s=>({query:s.query,...(s.mode?{mode:s.mode}:{}),...(s.warning?{warning:s.warning}:{}),hits:known(s.ids).map(({id,title,kind,address,text,quotes})=>({id,title,kind,address,preview:(text||quotes[0]||'').slice(0,90)}))})),
    read:known(receipt.read).map(note=>{
      const {properties:_,...seen}=note;
      const page=parts.get(note.id);
      if(!page)return seen;
      return {...seen,partial:true,text:page.ranges.map(([start,end])=>note.text.slice(start,end)).join('\n…\n'),
        quotes:page.quoteLengths.map((length,i)=>note.quotes[i]?.slice(0,length)??'')};
    }),...(propertyReads?.length?{propertyReads}:{}),...(quoteReads?.length?{quoteReads}:{}),...(basis?.length?{basis}:{}),...(receipt.originals?.length?{originals:receipt.originals.filter(o=>read.has(o.id)&&byId.has(o.id))}:{})
  };
}
export interface Exchange {
  question:string; refs:string[]; read:string[]; tools:string[];
  projectRead?:ChatAnswer['projectRead'];
  notebook?:NotebookTrace; agreement?:string; agreementStatus?:'saved'|'dismissed';
  editStatus?:'applied'|'conflict'|'preview'; proposed?:LiteratureChange;
  draftReceipt?:{thoughtChanged?:boolean;addedQuotes?:number};
  noteActions?:ChatNoteAction[];
  state:'pending'|'done'|'failed'|'stopped'; answer?:string; error?:string;
}
function operationTrace(receipt:RecallReceipt|undefined,notebook:NotebookTrace|undefined):NonNullable<NoteChangeRequest['trace']>{
  if(!notebook)return {searches:[],read:[]};
  const read=notebook.read.map(n=>n.id);
  const notes=new Map<string,OperationNote>();
  for(const search of notebook.searches)for(const {id,title} of search.hits)notes.set(id,{id,title});
  for(const {id,title} of [...notebook.propertyReads??[],...notebook.quoteReads??[]])notes.set(id,{id,title});
  // These records already contain only the body ranges and quotes returned to DSH.
  for(const {id,title,version,text,quotes} of notebook.read)notes.set(id,{id,title,version,readExcerpt:(text||quotes.find(q=>q)||'').slice(0,180)});
  return {
    searches:notebook.searches.map(({hits,...s})=>({...s,ids:hits.map(n=>n.id)})),read,
    partial:receipt?.partial?.filter(n=>read.includes(n.id)),
    propertyReads:notebook.propertyReads?.map(({title:_,address:__,...p})=>p),
    quoteReads:notebook.quoteReads?.map(({title:_,address:__,text,...q})=>({...q,excerpt:text.slice(0,180)})),
    basis:notebook.basis,originals:notebook.originals,notes:[...notes.values()]
  };
}
export interface ChatNoteAction {
  state:'preview'|'saved'|'dismissed'|'undone'|'failed';path?:string;
  preview?:NoteChangePreview;receipt?:NoteChangeReceipt;error?:string;
}
// Paths, drafts and diffs stay on the host. Only a confirmed receipt identifies a saved target.
export async function previousActionContext(actions:readonly ChatNoteAction[],catalog:RecallRecord[],lookup:(id:string)=>Promise<JournalRow['status']|undefined>):Promise<NonNullable<ChatTurn['previousActions']>>{
  return Promise.all(actions.map(async(action):Promise<NonNullable<ChatTurn['previousActions']>[number]>=>{
    const receipt=action.receipt,path=action.path??receipt?.path;
    const title=path?.split('/').at(-1)?.replace(/\.md$/i,'')??'笔记操作';
    if(action.state==='dismissed'||action.state==='failed')return {status:action.state,title};
    if(receipt?.unchanged)return {status:'unchanged',title};
    const operation=receipt??action.preview;
    if(!operation)return {status:'unverified',title};
    let status;
    try {status=await lookup(operation.id);} catch {return {status:'unverified',title};}
    if(status==='undone')return {status:'undone',title,receiptId:operation.id};
    if(status==='failed')return {status:'failed',title};
    if(status!=='applied')return {status:!status&&action.state==='preview'?'preview':'unverified',title};
    const targets=catalog.filter(n=>n.path===path&&(!operation.block||n.address.block===operation.block));
    return {status:'saved',title,...(targets.length===1?{id:targets[0].id}:{}),receiptId:operation.id};
  }));
}
export interface Conversation {
  reading?:DraftTarget; id:string; profile:ModelConnection; refs:Reference[]; turns:Exchange[];
  projectId?:string;
  draft:string; attachments:Attachment[];
}
export interface ChatState {active:string; conversations:Conversation[];projects?:LearningProject[];lastIndependent?:string}
export type Sender=(turn:ChatTurn, profile:ModelConnection, signal:AbortSignal, tool:(name:string)=>void,project?:LearningProject,refs?:readonly Reference[],previousActions?:readonly ChatNoteAction[])=>Promise<ChatAnswer & {notebook?:NotebookTrace;noteRequests?:{request:NoteChangeRequest;direct:boolean}[]}>;

export class ChatController {
  readonly listeners=new Set<()=>void>();
  private activeRequest?:AbortController;
  private unloaded=false;
  private applying=new Set<ChatNoteAction>();
  constructor(public state:ChatState, private persist:(state:ChatState)=>Promise<void>, private sender:Sender, private editor?:EditorBridge, private noteBridge?:NoteActionBridge,private projectBridge?:ProjectBridge) {
    for (const chat of state.conversations) for (const turn of chat.turns)
      if(turn.state==='pending')turn.state='stopped';
  }
  get current(){return this.state.conversations.find(c=>c.id===this.state.active);}
  get busy(){return !!this.activeRequest;}
  get projects(){return this.state.projects??[];}
  private findProject(id:string){
    const project=this.projects.find(p=>p.id===id);
    if(!project)throw Error('找不到这个学习项目。');
    return project;
  }
  private get projectFiles(){
    if(!this.projectBridge)throw Error('当前工作台无法访问项目记忆。');
    return this.projectBridge;
  }
  async createProject(name:string,profile:ModelConnection){
    if(this.busy)throw Error('请先停止当前回答。');
    const title=name.trim();
    if(!title || title.length>100 || /[\r\n]/.test(title))throw Error('请输入 100 个字符以内的单行项目名称。');
    const project:LearningProject={id:crypto.randomUUID(),title,cards:[]};
    await this.projectFiles.initialize(project);
    (this.state.projects??=[]).push(project);
    this.addConversation(profile,project.id);
    await this.save();return project;
  }
  listProjectCards(){return this.projectFiles.listCards();}
  async setProjectCards(id:string,ids:string[]){
    const project=this.findProject(id),current=await this.listProjectCards();
    const cards=[...new Set(ids)].map(key=>{
      const old=project.cards.find(card=>card.id===key);
      const record=current.find(r=>r.id===key)??(old&&resolveProjectCard(old,current));
      if(record)return projectCard(record,current);
      if(old)return old;
      throw Error('所选卡片已移动或删除，请重新选择。');
    });
    project.cards=cards;this.changed();await this.save();
  }
  readProjectMemory(id:string){this.findProject(id);return this.projectFiles.readMemory(id);}
  async saveProjectMemory(id:string,previous:string,next:string){
    this.findProject(id);await this.projectFiles.saveMemory(id,previous,next);this.changed();
  }
  changed(){for(const fn of this.listeners)fn();}
  async save(){await this.persist(this.state);}
  private rememberIndependent() {
    const current=this.current;
    if(current&&!current.reading)this.state.lastIndependent=current.id;
  }
  private addConversation(profile:ModelConnection,projectId?:string,reading?:DraftTarget) {
    this.rememberIndependent();
    const chat:Conversation={id:crypto.randomUUID(),...(projectId?{projectId}:{}),...(reading?{reading}:{}),profile,refs:[],turns:[],draft:'',attachments:[]};
    this.state.conversations.unshift(chat);this.state.active=chat.id;
    this.changed();return chat;
  }
  async create(profile:ModelConnection,projectId?:string) {
    if(this.busy)throw Error('请先停止当前回答。');
    if(projectId)this.findProject(projectId);
    const chat=this.addConversation(profile,projectId);
    await this.save();return chat;
  }
  async useReading(target:DraftTarget,profile:ModelConnection) {
    if(this.busy)throw Error('请先等待或停止当前回答。');
    const prior=this.state.conversations.find(c=>!c.projectId&&c.reading?.entryId===target.entryId&&c.reading.materialId===target.materialId&&c.profile.model===profile.model&&c.profile.baseURL===profile.baseURL&&c.profile.source===profile.source);
    if(prior){await this.select(prior.id);return;}
    this.addConversation(profile,undefined,target);await this.save();
  }
  async returnFromReading(profile:()=>ModelConnection) {
    if(!this.current?.reading)return;
    if(this.busy)throw Error('请等待当前阅读对话结束。');
    const previous=this.state.conversations.find(c=>!c.reading&&c.id===this.state.lastIndependent)
      ??this.state.conversations.find(c=>!c.reading&&!c.projectId);
    if(previous)await this.select(previous.id);else await this.create(profile());
  }
  async select(id:string) {
    if(this.busy || !this.state.conversations.some(c=>c.id===id))return;
    this.rememberIndependent();this.state.active=id;this.changed();await this.save();
  }
  async attach(source:Attachment) {
    const chat=this.current;
    if(!chat || this.busy)throw Error('请等待当前回答结束后再添加引用。');
    const target=source.target.kind==='note'?source.target:source.target.locator;
    if(('path' in target && isProjectMemoryPath(target.path))||isProjectMemoryFile(source.text))throw Error('请在所属项目中查阅项目记忆。');
    if(!source.text.trim())throw Error('引用没有可读文字。');
    const same=(r:Attachment)=>r.materialId===source.materialId && r.text===source.text && JSON.stringify(r.target)===JSON.stringify(source.target);
    if(chat.attachments.some(same))return;
    if(chat.attachments.reduce((n,a)=>n+a.text.length,source.text.length)>36000)
      throw Error('本轮引用超过 36,000 字符。请改为引用所需选段。');
    chat.attachments.push(source);this.changed();await this.save();
  }
  async remapSources(oldPath:string, newPath:string) {
    let changed=false;
    const remap=(target:{path:string})=>{
      const next=remapVaultPath(target.path,oldPath,newPath);
      if(next!==target.path){target.path=next;changed=true;}
    };
    for(const project of this.projects)for(const card of project.cards)remap(card.address);
    for(const chat of this.state.conversations)for(const turn of chat.turns){
      for(const action of turn.noteActions??[]){
        if(action.path&&action.state==='saved'){
          const next=remapVaultPath(action.path,oldPath,newPath);
          if(next!==action.path){action.path=next;changed=true;}
        }
      }
      if(!turn.notebook)continue;
      for(const search of turn.notebook.searches)for(const hit of search.hits)remap(hit.address);
      for(const field of [...turn.notebook.propertyReads??[],...turn.notebook.quoteReads??[]])remap(field.address);
      for(const note of turn.notebook.read){
        remap(note);remap(note.address);
        for(const basis of note.basis)remap(basis.address);
        for(const origin of note.origins)if('path' in origin.locator)remap(origin.locator);
      }
    }
    for(const chat of this.state.conversations)for(const ref of [...chat.refs,...chat.attachments]){
      const target=ref.target.kind==='note'?ref.target:ref.target.locator;
      if(!('path' in target))continue;
      const next=remapVaultPath(target.path,oldPath,newPath);
      if(next===target.path)continue;
      target.path=next;changed=true;
      if(ref.target.kind==='note')ref.label=next.split('/').at(-1)!.replace(/\.md$/i,'');
    }
    if(changed){this.changed();await this.save();}
  }
  stop(){this.activeRequest?.abort();}
  unload(){this.unloaded=true;this.stop();}
  async acceptChange(action:ChatNoteAction) {
    if(action.state!=='preview'||!action.preview||!this.noteBridge||this.applying.has(action))return;
    this.applying.add(action);
    try{
      action.receipt=await this.noteBridge.apply(action.preview);
      action.path=action.receipt.path;action.state='saved';delete action.preview;delete action.error;
    }catch(e){action.error=e instanceof Error?e.message:String(e);}
    finally{this.applying.delete(action);this.changed();await this.save();}
  }
  async dismissChange(action:ChatNoteAction){
    if(action.state!=='preview'||this.applying.has(action))return;
    action.state='dismissed';delete action.preview;this.changed();await this.save();
  }
  async undoChange(action:ChatNoteAction){
    if(action.state!=='saved'||!action.receipt||action.receipt.unchanged||action.receipt.undoable===false||!this.noteBridge||this.applying.has(action))return;
    this.applying.add(action);
    try{
      const result=await this.noteBridge.undo(action.receipt);
      action.receipt=result||{...action.receipt,undone:true,summary:'已撤销'};
      action.state='undone';delete action.error;
    }
    catch(e){action.error=e instanceof Error?e.message:String(e);}
    finally{this.applying.delete(action);this.changed();await this.save();}
  }
  async showHistory(path?:string){await this.noteBridge?.history(path);}
  async send() {
    const chat=this.current, question=chat?.draft.trim();
    if(!chat || !question || this.busy)return;
    const binding=chat.reading;
    const project=chat.projectId?this.findProject(chat.projectId):undefined;
    const snapshot=binding && this.editor?.read(binding);
    if(binding&&!snapshot)throw Error('这张草稿已关闭、已保存或已切换。请从阅读右栏重新打开对话。');
    const ctl=new AbortController();this.activeRequest=ctl;
    const refs=chat.attachments.map(a=>{
      const old=chat.refs.find(r=>r.materialId===a.materialId&&JSON.stringify(r.target)===JSON.stringify(a.target)&&r.text===a.text);
      if(old)return old;
      const ref={...a,id:'R'+(chat.refs.length+1)};chat.refs.push(ref);return ref;
    });
    // Keep the excerpt available for "把刚才那段抄进去" after a learning question.
    if(binding && !refs.length){
      const last=[...chat.turns].reverse().find(t=>t.state==='done'&&t.refs.length);
      if(last)for(const id of last.refs){const ref=chat.refs.find(r=>r.id===id);if(ref)refs.push(ref);}
    }
    const turn:Exchange={question,refs:refs.map(r=>r.id),read:[],tools:[],state:'pending'};
    const readingMaterialId=refs.length ? refs[0].materialId : binding?.materialId;
    const uniqueMaterial=readingMaterialId && (!binding || binding.materialId===readingMaterialId) && refs.every(ref=>ref.materialId===readingMaterialId);
    const previousActions=[...chat.turns].reverse().find(t=>t.noteActions?.length)?.noteActions;
    chat.turns.push(turn);chat.attachments=[];chat.draft='';this.changed();
    try {
      await this.save();
      const reply=await this.sender({mode:'chat',chatId:chat.id,question,...(uniqueMaterial?{readingMaterialId}:{}),...(snapshot?{literature:{thought:snapshot.thought,quotes:snapshot.quotes}}:{}),evidence:refs.map(({id,label,text})=>({id,label,text}))},chat.profile,ctl.signal,name=>{
        if(!turn.tools.includes(name)){turn.tools.push(name);this.changed();}
      },project,refs,previousActions);
      if(ctl.signal.aborted)turn.state='stopped';
      else {
        turn.answer=reply.answer;turn.read=reply.read.filter(id=>turn.refs.includes(id));
        if(binding&&snapshot&&!reply.edit)turn.answer=draftAnswer(turn.answer,question);
        if(reply.notebook)turn.notebook=reply.notebook;
        if(project && reply.projectRead?.id===project.id)turn.projectRead={id:project.id,...(reply.projectRead.empty===true?{empty:true}:{}),...(reply.projectRead.via==='host'?{via:'host'}:{})};
        if(reply.agreement?.trim())turn.agreement=reply.agreement.trim();
        if(reply.noteRequests?.length&&this.noteBridge){
          turn.noteActions=[];
          turn.answer='';
          const trace=operationTrace(reply.recall,reply.notebook);
          for(const {request,direct} of reply.noteRequests) {
            if(ctl.signal.aborted)break;
            const action:ChatNoteAction={state:'preview'};
            turn.noteActions.push(action);
            try{
              action.preview=await this.noteBridge.prepare({...request,operationId:crypto.randomUUID(),trace});
              action.path=action.preview.path;
              await this.save();
              if(direct&&!ctl.signal.aborted)await this.acceptChange(action);
            }catch(e){action.state='failed';action.error=e instanceof Error?e.message:String(e);}
          }
        }
        if(binding && snapshot && reply.edit){
          const change:LiteratureChange={thought:reply.edit.thought,quotes:[]};
          for(const q of reply.edit.quotes??[]){
            const ref=refs.find(r=>r.id===q.id && turn.read.includes(q.id));
            if(!ref || ref.target.kind!=='selection' || !q.quote?.trim() || !ref.text.includes(q.quote))throw Error('摘录缺少可核对的选段出处。');
            const locator=excerptLocator(ref.target.locator,ref.text,q.quote);
            if(!locator)throw Error('摘录无法定位到唯一一句，请多取一点前后文或缩小选段。');
            change.quotes.push({text:q.quote,locator});
          }
          turn.answer=draftAnswer(turn.answer,question,'',true);
          if(reply.edit.preview){turn.editStatus='preview';turn.proposed=change;}
          else if(this.editor?.apply(binding,snapshot.version,change)){
            const after=this.editor.read(binding);
            if(!after || !matchesDraftChange(snapshot,after,change)){
              turn.answer='';
              throw Error('无法从右栏核实本次完整修改，请查看当前草稿。');
            }
            turn.editStatus='applied';
            turn.draftReceipt={
              ...(change.thought!==undefined?{thoughtChanged:after.thought!==snapshot.thought}:{}),
              ...(change.quotes.length?{addedQuotes:after.quotes.length-snapshot.quotes.length}:{})
            };
          }
          else {turn.editStatus='conflict';turn.proposed=change;}
        }
        turn.state='done';
      }
    }catch(e){turn.state=ctl.signal.aborted?'stopped':'failed';turn.error=e instanceof Error?e.message:String(e);}
    finally{
      this.activeRequest=undefined;
      // A replacement plugin instance may already have saved a different chat.
      // The constructor restores an interrupted pending turn as stopped.
      if(!this.unloaded){this.changed();await this.save();}
    }
  }
}
