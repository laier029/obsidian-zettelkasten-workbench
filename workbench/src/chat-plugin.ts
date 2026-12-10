import { Editor, FileSystemAdapter, MarkdownView, Menu, Notice, Plugin, PluginSettingTab, Setting, TFile } from 'obsidian';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { modelConnection, type ModelConnection } from '../../learning-agent/connection.mjs';
import {actionStatusAnswer,asksOnlyActionStatus,explicitChange} from '../../learning-agent/note-changes.mjs';
import {withOriginalLookup} from '../../learning-agent/original-lookup.mjs';
import {projectMemoryLookup} from '../../learning-agent/recall.mjs';
import { attachedPermanentCard, ChatController, previousActionContext, resolveRecallReceipt, type Attachment, type ChatState, type ChatNoteAction } from './core/chat';
import { callWorker, type ChatTurn, type RuntimeConfig } from './core/learning-agent';
import { CHAT_VIEW, ChatView } from './views/chat';
import { makeQuote } from './core/anchors';
import { markdownHeadingAt,markdownHeadings } from './core/markdown-outline';
import { resolveMarkdownOrigin } from './core/original-passage';
import { OPEN_CHAT, openReaderSelection, readerEditor, readVaultRecall, readOriginalReport,openRecallNote,noteActions, readNoteStatus, type DraftTarget } from './core/chat-bridge';
import type {RecallAddress} from './core/vault-recall';
import type {SourceLocator} from './core/types';
import { openLearningRules, readLearningRules, saveLearningRule } from './core/learning-rules';
import {initializeProjectMemory,isProjectMemoryPath,isProjectMemoryFile,projectContext,readProjectMemory,saveProjectMemory,type LearningProject} from './core/learning-projects';

interface ChatSettings {
  source:'api'|'local'; endpoint:string; model:string; secretName:string;
  localEndpoint:string; localModel:string;
}
const defaults:ChatSettings={
  source:'api', endpoint:'https://generativelanguage.googleapis.com/v1beta/openai', model:'gemini-3.1-flash-lite',
  secretName:'learning-workbench-openai-key', localEndpoint:'http://127.0.0.1:1234/v1', localModel:''
};
function notify(error:unknown){new Notice(error instanceof Error?error.message:String(error));}

export default class LearningChatPlugin extends Plugin {
  chatSettings!:ChatSettings;
  private chatPromise?:Promise<ChatController>;
  async onload() {
    this.chatSettings={...defaults,...await this.loadData()};
    this.registerView(CHAT_VIEW,leaf=>new ChatView(leaf,this));
    const open=()=>void this.openChat().catch(notify);
    this.addRibbonIcon('messages-square','DSH 对话',open);
    this.addCommand({id:'open-chat',name:'打开 DSH 对话',callback:open});
    this.addCommand({id:'open-learning-rules',name:'打开学习约定',callback:()=>void this.openLearningRules().catch(notify)});
    this.registerObsidianProtocolHandler('learning-chat',open);
    this.registerEvent(this.app.workspace.on(OPEN_CHAT,(attachment,accept,target)=>accept(this.openChat(attachment,target))));
    this.registerEvent(this.app.workspace.on('editor-menu',(menu,editor,info)=>this.editorMenu(menu,editor,info.file)));
    this.registerEvent(this.app.workspace.on('file-menu',(menu,file)=>{
      if(file instanceof TFile && file.extension==='md' && !isProjectMemoryPath(file.path))menu.addItem(item=>item.setTitle('引用到 DSH 对话').setIcon('messages-square').onClick(async()=>{
        try{await this.openChat({label:file.basename,text:await this.app.vault.cachedRead(file),target:{kind:'note',path:file.path}});}catch(e){notify(e);}
      }));
    }));
    this.registerEvent(this.app.vault.on('rename',(file,oldPath)=>{
      void this.getChat().then(chat=>chat.remapSources(oldPath,file.path)).catch(notify);
    }));
    this.register(()=>{void this.chatPromise?.then(chat=>chat.unload()).catch(notify);});
    this.addSettingTab(new ChatSettingsTab(this));
  }
  private async runtimeConfig():Promise<RuntimeConfig> {
    const adapter=this.app.vault.adapter;
    if(!(adapter instanceof FileSystemAdapter))throw Error('DSH 需要桌面版 Obsidian。');
    return {...JSON.parse(await fs.readFile(path.join(adapter.getBasePath(),this.manifest.dir!,'runtime.json'),'utf8')),
      semanticCache:path.join(adapter.getBasePath(),this.app.vault.configDir,'plugins','learning-workbench','semantic')};
  }
  chatProfile():ModelConnection {
    const s=this.chatSettings;
    return s.source==='local'?modelConnection('local',s.localEndpoint,s.localModel):modelConnection('api',s.endpoint,s.model);
  }
  apiSecretName() {
    let endpoint:URL;
    try{endpoint=new URL(this.chatSettings.endpoint);}catch{return 'learning-chat-unconfigured';}
    if(endpoint.origin==='https://generativelanguage.googleapis.com')return this.chatSettings.secretName;
    return 'learning-chat-'+createHash('sha256').update(endpoint.origin).digest('hex').slice(0,16);
  }
  async getChat():Promise<ChatController> {
    this.chatPromise??=this.loadChat().catch(e=>{this.chatPromise=undefined;throw e;});
    return this.chatPromise;
  }
  private async sendWithRecall(config:RuntimeConfig,turn:ChatTurn,signal:AbortSignal,key:string,profile:ModelConnection,onTool:(name:string)=>void,project?:LearningProject,refs:readonly Attachment[]=[],actions:readonly ChatNoteAction[]=[]){
    if(project && projectMemoryLookup(turn.question,turn.evidence,turn.literature)){
      const memory=await readProjectMemory(this.app.vault,project.id,this.app.metadataCache);
      signal.throwIfAborted();
      // Reading the project's own memory does not need the vault-wide note catalog.
      const context=projectContext({...project,cards:[]},memory,[]);
      return callWorker(config,{...turn,project:context},signal,key,profile,onTool);
    }
    const catalog=(await readVaultRecall(this.app))?.filter(r=>!isProjectMemoryPath(r.path)&&r.properties?.type!=='dsh-project-memory');
    if(project&&!catalog)throw Error('请先启用阅读工作台，以读取项目关联的永久笔记。');
    const context=project?projectContext(project,await readProjectMemory(this.app.vault,project.id,this.app.metadataCache),catalog??[]):undefined;
    signal.throwIfAborted();
    // Keep Obsidian navigation and file paths on the host. The harness queries this
    // local snapshot through its search/read tools before the model sees any note.
    const notes=catalog?.map(({id,kind,title,text,chapter,quotes,basis,version,topics,address,origins,properties})=>({
      id,kind,title,text,chapter,quotes,topics,version,origins,properties,materialId:address.materialId,entryId:address.entryId,basis:basis.map(({id,label})=>({id,label}))
    }));
    const index=new Map(catalog?.map(record=>[record.id,record]));
    const focusedCardId=attachedPermanentCard(refs,catalog??[]);
    const previousActions=await previousActionContext(actions,catalog??[],id=>readNoteStatus(this.app,id));
    const run=(originalLookup?:string)=>callWorker({...config,originalLookup},{...turn,...(previousActions.length?{previousActions}:{}),...(context?{project:context}:{}),...(focusedCardId?{focusedCardId}:{}),notes,allowNoteWrites:!!catalog&&!turn.literature},signal,key,profile,onTool);
    const result=catalog?.length?await withOriginalLookup(id=>{
      const snapshot=index.get(id);
      if(!snapshot||signal.aborted)throw Error('本轮无法回查此记录。');
      return readOriginalReport(this.app,id,snapshot);
    },run):await run();
    const noteRequests=result.changes?.map(request=>{
      const refs=[...request.addBasis??[],...request.removeBasis??[],...request.addLinks??[],...request.removeLinks??[]];
      const versions=Object.fromEntries(refs.flatMap(id=>index.get(id)?.version?[[id,index.get(id)!.version!]]:[]));
      return {request:{...request,versions},direct:explicitChange(turn.question,request,catalog??[])};
    });
    return {...result,noteRequests,notebook:resolveRecallReceipt(result.recall,catalog??[])};
  }
  async openConsultedNote(address:RecallAddress){await openRecallNote(this.app,address);}
  async openConsultedOrigin(locator:SourceLocator){await openReaderSelection(this.app,locator);}
  openLearningRules():Promise<void> { return openLearningRules(this.app); }
  saveLearningRule(text:string):Promise<void> { return saveLearningRule(this.app.vault,text); }
  private async loadChat():Promise<ChatController> {
    const config=await this.runtimeConfig();
    await fs.mkdir(config.directory,{recursive:true});
    const vault=this.app.vault,adapter=vault.adapter;
    if(!(adapter instanceof FileSystemAdapter))throw Error('DSH 需要桌面版 Obsidian。');
    const history=path.join(adapter.getBasePath(),this.manifest.dir!,'chat-history.json');
    let state:ChatState={active:"",conversations:[]};
    let migrated=false;
    try{state=JSON.parse(await fs.readFile(history,"utf8"));}catch(e){
      if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;
      try{
        const old:ChatState=JSON.parse(await fs.readFile(path.join(config.directory,'chat-history.json'),'utf8'));
        state={active:old.active,conversations:old.conversations.filter(c=>!c.projectId)};migrated=true;
      }catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
    }
    let writes=Promise.resolve();
    const persist=(data:ChatState)=>{
      const snapshot=JSON.stringify(data);
      const next=writes.then(async()=>{
        const temp=history+"."+crypto.randomUUID()+".tmp";
        await fs.writeFile(temp,snapshot,{mode:0o600});await fs.rename(temp,history);
      });
      writes=next.catch(()=>{});return next;
    };
    const chat=new ChatController(state,persist,async (turn,profile,signal,onTool,project,refs,previousActions)=>{
      if(asksOnlyActionStatus(turn.question)){
        const states=await previousActionContext(previousActions??[],[],id=>readNoteStatus(this.app,id));
        return {answer:actionStatusAnswer(states),read:[]};
      }
      const current=this.chatProfile();
      if(profile.source!==current.source||profile.baseURL!==current.baseURL||profile.model!==current.model)
        throw Error("此会话使用的模型配置已更改。请新建对话使用当前模型，或恢复原配置后继续。");
      const key=profile.source==="local"?"":this.app.secretStorage.getSecret(this.apiSecretName())??"";
      const agreements=await readLearningRules(this.app.vault);
      return this.sendWithRecall(config,{...turn,agreements},signal,key,profile,onTool,project,refs,previousActions);
    },readerEditor(this.app),noteActions(this.app),{
      listCards:async()=>{
        const records=await readVaultRecall(this.app);
        if(!records)throw Error('请先启用阅读工作台，以选择永久笔记。');
        return records.filter(r=>r.kind==='permanent');
      },
      initialize:project=>initializeProjectMemory(vault,project),
      readMemory:id=>readProjectMemory(vault,id,this.app.metadataCache),
      saveMemory:(id,previous,next)=>saveProjectMemory(vault,id,previous,next,this.app.metadataCache)
    });
    if(!chat.current)await chat.create(this.chatProfile());
    else if(migrated)await chat.save();
    return chat;
  }
  async openChat(attachment?:Attachment,target?:DraftTarget):Promise<void> {
    const chat=await this.getChat();
    if(target)await chat.useReading(target,this.chatProfile());
    else if(chat.current?.reading)await chat.returnFromReading(()=>this.chatProfile());
    if(attachment)await chat.attach(attachment);
    const workspace=this.app.workspace;
    let leaf=workspace.getLeavesOfType(CHAT_VIEW).find(l=>target ? l.getRoot()===workspace.rightSplit : l.getRoot()!==workspace.rightSplit);
    if(target&&!leaf){
      leaf=workspace.getRightLeaf(true)??undefined;
      if(leaf)await leaf.setViewState({type:CHAT_VIEW,active:true});
    }
    if(!leaf){leaf=this.app.workspace.getLeaf("tab");await leaf.setViewState({type:CHAT_VIEW,active:true});}
    await leaf.loadIfDeferred();
    await this.app.workspace.revealLeaf(leaf);
    this.app.workspace.setActiveLeaf(leaf,{focus:true});
    (leaf.view as ChatView).contentEl.querySelector<HTMLTextAreaElement>('.lc-input')?.focus({preventScroll:true});
  }
  async openChatSource(ref:Attachment):Promise<void> {
    const locator=ref.target.kind==="selection"?ref.target.locator:undefined;
    const filePath=ref.target.kind==="note"?ref.target.path:locator && "path" in locator?locator.path:"";
    const file=this.app.vault.getAbstractFileByPath(filePath);
    if(!(file instanceof TFile))throw Error("原文件已移动或删除，请重新引用。");
    let leaf=this.app.workspace.getLeavesOfType(file.extension==="md"?"markdown":file.extension==="epub"?"learning-workbench-epub":"pdf")
      .find(l=>(l.view as {file?:TFile}).file?.path===filePath);
    if(!leaf){leaf=this.app.workspace.getLeaf("tab");await leaf.openFile(file);}
    await this.app.workspace.revealLeaf(leaf);this.app.workspace.setActiveLeaf(leaf,{focus:true});
    if(!locator)return;
    if(locator.kind==="markdown" && leaf.view instanceof MarkdownView){
      const cache=this.app.metadataCache.getFileCache(file);
      const editor=leaf.view.editor,content=editor.getValue();
      const result=resolveMarkdownOrigin(content,locator,locator.block?cache?.blocks?.[locator.block]:undefined,cache?.headings??markdownHeadings(content),true);
      if(result.orphaned)throw Error("已打开笔记；原选段已变化，无法精确定位。");
      const from=editor.offsetToPos(result.locator.startOffset);
      if(leaf.view.getMode()==='preview')leaf.view.previewMode.applyScroll(from.line);
      else{
        const to=editor.offsetToPos(result.locator.endOffset);
        editor.setSelection(from,to);editor.scrollIntoView({from,to},true);
      }
      return;
    }
    await openReaderSelection(this.app,locator);
  }
  private editorMenu(menu:Menu,editor:Editor,file:TFile|null) {
    const selected=editor.getSelection(),content=editor.getValue();
    if(!selected.trim() || !file || isProjectMemoryPath(file.path)||isProjectMemoryFile(content))return;
    const from=editor.posToOffset(editor.getCursor("from")),to=editor.posToOffset(editor.getCursor("to"));
    const section=markdownHeadingAt(content,from);
    const label=section?file.basename+' · '+section.title+(section.unique?'':'（同名章节）'):file.basename;
    const selection:Attachment={label:label+" · 选段",text:selected,target:{kind:"selection",locator:{
      kind:"markdown",sourceId:file.path,path:file.path,heading:section?.unique?section.title:undefined,startOffset:from,endOffset:to,quote:makeQuote(content,from,to)
    }}};
    menu.addItem(item=>item.setTitle("引用选段到 DSH 对话").setIcon("messages-square").onClick(()=>void this.openChat(selection).catch(e=>notify(e))));
  }
}

class ChatSettingsTab extends PluginSettingTab {
  constructor(private plugin:LearningChatPlugin){super(plugin.app,plugin);}
  display(){
    const root=this.containerEl;root.empty();
    const s=this.plugin.chatSettings, save=()=>this.plugin.saveData(s);
    new Setting(root).setName('新对话使用的模型').addDropdown(d=>d.addOption('api','云端 API').addOption('local','本地服务').setValue(s.source)
      .onChange(async value=>{s.source=value==='local'?'local':'api';await save();this.display();}));
    const field=(label:string,key:'endpoint'|'model'|'localEndpoint'|'localModel')=>new Setting(root).setName(label)
      .addText(t=>t.setValue(s[key]).onChange(async value=>{s[key]=value.trim();await save();}));
    if(s.source==='local'){
      field('本机 OpenAI 兼容地址','localEndpoint');field('本地模型名称','localModel');
    }else{
      field('云端 API 地址','endpoint');field('模型名称','model');
      new Setting(root).setName('API 密钥').setDesc('保存在本库的 Obsidian 密钥存储。此试用也支持从原库调用现有 Gemini。')
        .addText(t=>{t.inputEl.type='password';t.setPlaceholder(this.app.secretStorage.getSecret(this.plugin.apiSecretName())?'已保存':'可选').onChange(value=>{
          if(value.trim())this.app.secretStorage.setSecret(this.plugin.apiSecretName(),value.trim());
        });});
    }
  }
}
