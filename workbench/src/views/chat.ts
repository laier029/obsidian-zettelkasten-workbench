import {Component, FuzzySuggestModal, ItemView, MarkdownRenderer, Notice, TFile, setIcon, type App, type WorkspaceLeaf} from 'obsidian';
import type {Attachment, ChatController, ChatNoteAction, Conversation, Exchange, NotebookTrace} from '../core/chat';
import type {ModelConnection} from '../../../learning-agent/connection.mjs';
import type {RecallAddress, RecallRecord} from '../core/vault-recall';
import type {SourceLocator} from '../core/types';
import {isProjectMemoryPath, type LearningProject} from '../core/learning-projects';
import {CreateProjectModal, ProjectCardsModal, ProjectMemoryModal} from './chat-projects';

export const CHAT_VIEW='learning-workbench-chat';
export interface ChatHost {
  getChat():Promise<ChatController>;
  chatProfile():ModelConnection;
  openChatSource(ref:Attachment):Promise<void>;
  openConsultedNote(address:RecallAddress):Promise<void>;
  openConsultedOrigin(locator:SourceLocator):Promise<void>;
  openLearningRules():Promise<void>;
  saveLearningRule(text:string):Promise<void>;
}

const toolLabels:Record<string,string>={
  learning_evidence:'读取所附原文',learning_read_draft:'查阅 Literature 草稿',learning_edit_literature:'编辑 Literature 草稿',
  learning_search_notes:'检索笔记',learning_read_note:'查阅笔记',learning_read_basis:'沿观点链接读取依据',learning_read_project:'读取项目记忆',learning_propose_agreement:'拟定学习约定',
  learning_create_note:'准备新建笔记',learning_update_note:'准备更新笔记'
};
function action(el:HTMLElement,label:string,run:()=>Promise<void>){
  const b=el.createEl('button',{cls:'lc-note-action',text:label});
  b.onclick=async()=>{b.disabled=true;try{await run();}catch(e){new Notice(e instanceof Error?e.message:String(e));}finally{b.disabled=false;}};
  return b;
}

class NotePicker extends FuzzySuggestModal<TFile> {
  constructor(app:App,private pick:(f:TFile)=>Promise<void>){super(app);this.setPlaceholder('搜索要引用的笔记…');}
  getItems(){return this.app.vault.getMarkdownFiles().filter(file=>!isProjectMemoryPath(file.path));}
  getItemText(file:TFile){return file.path;}
  onChooseItem(file:TFile){void this.pick(file).catch(e=>new Notice(e.message));}
}
function iconButton(el:HTMLElement, icon:string,label:string,action:()=>void|Promise<unknown>){
  const b=el.createEl('button',{cls:'clickable-icon lc-icon',attr:{'aria-label':label,title:label}});
  setIcon(b,icon);b.onclick=()=>void Promise.resolve().then(action).catch(e=>new Notice(e.message));return b;
}
export class ChatView extends ItemView {
  private chat?:ChatController;
  private markdown?:Component;
  private scroll?:HTMLElement;
  private lastConversation?:string;
  private openOnNarrow=false;
  private expandedProjects=new Set<string>();
  private navScroll=0;
  private navId='lc-nav-'+crypto.randomUUID();
  private timer?:number;
  private readonly refresh=()=>this.draw();
  constructor(leaf:WorkspaceLeaf,private host:ChatHost){super(leaf);}
  getViewType(){return CHAT_VIEW;}
  getDisplayText(){return 'DSH 对话';}
  getIcon(){return 'messages-square';}
  async onOpen(){
    try{this.chat=await this.host.getChat();this.chat.listeners.add(this.refresh);this.draw();}
    catch(e){this.contentEl.setText(String(e));}
  }
  async onClose(){
    this.chat?.listeners.delete(this.refresh);this.clearMarkdown();
    window.clearTimeout(this.timer);await this.chat?.save();
  }
  private clearMarkdown(){if(this.markdown){this.removeChild(this.markdown);this.markdown=undefined;}}
  private async pick(file:TFile){
    const text=await this.app.vault.cachedRead(file);
    await this.chat?.attach({label:file.basename,text,target:{kind:'note',path:file.path}});
  }
  private chip(el:HTMLElement,ref:Attachment,cls=''){
    const b=el.createEl('button',{cls:'lc-chip '+cls,attr:{title:ref.label,'aria-label':'打开原文：'+ref.label}});
    setIcon(b.createSpan(),'file-text');b.createSpan({text:ref.label});b.onclick=()=>void this.host.openChatSource(ref).catch(e=>new Notice(e.message));
  }
  private showNotebook(reply:HTMLElement,trace:NotebookTrace){
    const report=reply.createDiv({cls:'lc-notebook'});
    if(trace.searches.length){
      const audit=report.createEl('details',{cls:'lc-search-log'});
      audit.createEl('summary',{text:'检索经过 · '+trace.searches.length+' 次'});
      for(const {query,hits,mode,warning} of trace.searches){
        audit.createEl('p',{text:'“'+query+'” · '+(hits.length?hits.length+' 条候选':'无匹配')+(mode==='semantic'?' · 本地向量':mode==='keyword'?' · 关键词':'')});
        if(warning)audit.createEl('small',{text:warning});
        for(const hit of hits){
          const row=audit.createDiv({cls:'lc-search-hit'});
          action(row,hit.title,()=>this.host.openConsultedNote(hit.address)).title=hit.address.path;
          if(hit.preview)row.createSpan({text:hit.preview});
        }
      }
    }
    if(trace.read.length)report.createEl('strong',{cls:'lc-audit-heading',text:'本轮查阅的笔记 · '+trace.read.length+' 条记录'});
    for(const p of trace.propertyReads??[]){
      const row=report.createDiv({cls:'lc-read-note'});
      action(row,p.title,()=>this.host.openConsultedNote(p.address));
      row.createSpan({text:'查阅属性「'+p.name+'」 · '+(p.start+1)+'–'+p.end+' / '+p.totalLength});
    }
    for(const q of trace.quoteReads??[]){
      const row=report.createDiv({cls:'lc-read-note'});
      action(row,q.title,()=>this.host.openConsultedNote(q.address));
      row.createEl('small',{text:'保存的原文摘录 '+q.number+' · '+(q.start+1)+'–'+q.end+' / '+q.totalLength});
      row.createEl('blockquote',{text:q.text});
    }
    for(const note of trace.read){
      const card=report.createEl('article',{cls:'lc-read-note'});
      card.createEl('small',{text:note.kind==='ordinary'?'普通笔记':note.kind==='permanent'?'永久笔记':['Literature',!note.text&&note.quotes.length?'原文摘录':'',note.chapter].filter(Boolean).join(' · ')});
      action(card,note.title,()=>this.host.openConsultedNote(note.address)).title=note.path;
      if(note.partial)card.createEl('small',{text:'本轮仅读取了部分正文或摘录'});
      if(note.text){
        const label=note.kind==='literature'?'本轮读到的本人思考':'本轮读到的正文';
        if(note.text.length<=160){
          if(note.kind==='literature')card.createEl('small',{text:label});
          card.createEl('p',{text:note.text});
        }else{
          const more=card.createEl('details');
          more.createEl('summary',{text:label+' · '+note.text.slice(0,160)+'…'});
          more.createEl('p',{text:note.text});
        }
      }
      if(note.quotes.some(Boolean)){
        const excerpts=card.createEl('details');
        excerpts.createEl('summary',{text:'本轮读到的已存摘录 · '+note.quotes.filter(Boolean).length+' 条'});
        for(const q of note.quotes)if(q)excerpts.createEl('blockquote',{text:q});
        if(!note.text&&note.quotes.length===1&&note.quotes[0].length<=160)excerpts.open=true;
      }
      const original=trace.originals?.find(o=>o.id===note.id);
      if(original){
        const check=original.quoteCheck;
        if(check?.total){
          const group=card.createEl(check.total>3?'details':'div');
          const count=check.verifiedAt.filter(Boolean).length;
          group.createEl(check.total>3?'summary':'small',{text:'摘录逐字核实 · '+count+' / '+check.verifiedAt.length+(check.total>check.verifiedAt.length?'（前 '+check.verifiedAt.length+' 条）':'')});
          check.verifiedAt.forEach((source,i)=>{
            const registered=note.origins.filter(o=>o.quoteIndexes?o.quoteIndexes.includes(i):note.origins.length===1);
            const origin=source?note.origins[source-1]:registered.length===1?registered[0]:undefined;
            const label='第 '+(i+1)+' 条 · '+(source?'已核实':'本轮未核实');
            const row=group.createDiv();
            if(origin)action(row,label+' · '+origin.label,()=>this.host.openConsultedOrigin(origin.locator));
            else row.createSpan({text:label});
          });
          if(check.total>check.verifiedAt.length)group.createEl('small',{text:'其余摘录未逐条列出。'});
        }else card.createEl('small',{text:original.status==='verified'?'本轮核实的原文片段':original.status==='unavailable'?'原文暂时无法读取':'未核实到精确原段'});
        for(const quote of original.excerpts)card.createEl('blockquote',{text:quote});
      }
      const traced=trace.basis?.find(item=>item.cardId===note.id);
      if(traced){
        const status=traced.total?'本轮已查阅 '+traced.read.length+' / '+traced.total+' 条依据':'这张观点尚未登记依据';
        card.createEl('small',{cls:'lc-basis-status',text:status+(traced.unresolved?' · '+traced.unresolved+' 条链接无法定位':'')});
      }
      if(note.origins.length||note.basis.length){
        const links=card.createDiv({cls:'lc-note-links'});
        for(const origin of note.origins)action(links,origin.label,()=>this.host.openConsultedOrigin(origin.locator));
        for(const basis of note.basis){
          if(!basis.id){links.createEl('small',{text:'无法定位的依据 · '+basis.label});continue;}
          const seen=traced?.read.includes(basis.id);
          const button=action(links,(seen?'已读依据 · ':'依据 · ')+basis.label,()=>this.host.openConsultedNote(basis.address));
          if(seen)button.dataset.basisId=basis.id;
        }
      }
    }
  }
  private showNoteAction(reply:HTMLElement,item:ChatNoteAction,ctl:ChatController){
    const box=reply.createDiv({cls:'lc-agreement'});
    const label={preview:'待确认的改动',saved:'已写入',dismissed:'已略过',undone:'已撤销',failed:'未能完成改动'}[item.state];
    box.createEl('strong',{text:label+(item.path?' · '+item.path:'')});
    if(item.preview){
      const {before,after}=item.preview;
      const oldLines=before.split('\n'),newLines=after.split('\n');
      let start=0,tail=0;
      while(start<oldLines.length&&start<newLines.length&&oldLines[start]===newLines[start])start++;
      while(tail<oldLines.length-start&&tail<newLines.length-start&&oldLines[oldLines.length-1-tail]===newLines[newLines.length-1-tail])tail++;
      const oldText=oldLines.slice(start,oldLines.length-tail).join('\n');
      const newText=newLines.slice(start,newLines.length-tail).join('\n');
      if(oldText){box.createEl('small',{text:'原文'});box.createEl('pre',{text:oldText});}
      if(newText){box.createEl('small',{text:'写入后'});box.createEl('pre',{text:newText});}
      action(box,'确认写入',()=>ctl.acceptChange(item));action(box,'略过',()=>ctl.dismissChange(item));
    }
    if(item.receipt){
      const receipt=item.receipt;
      box.createEl('p',{text:receipt.summary});
      if(item.state==='saved'){
        action(box,'打开笔记',()=>this.host.openConsultedNote({path:item.path??receipt.path,block:receipt.block}));
        if(!receipt.unchanged&&receipt.undoable!==false)action(box,'撤销本次写入',()=>ctl.undoChange(item));
      }
      action(box,'查看写入历史',()=>ctl.showHistory(receipt.path));
    }
    if(item.error)box.createEl('p',{text:item.error,attr:{role:'status'}});
  }
  private showAgreement(reply:HTMLElement,turn:Exchange,ctl:ChatController){
    const text=turn.agreement;if(!text||turn.agreementStatus==='dismissed')return;
    const box=reply.createDiv({cls:'lc-agreement'});
    box.createEl('small',{text:turn.agreementStatus==='saved'?'已保存到学习约定':'拟加入学习约定'});
    box.createEl('p',{text});
    if(turn.agreementStatus==='saved'){
      action(box,'打开学习约定',()=>this.host.openLearningRules());return;
    }
    action(box,'保存约定',async()=>{
      await this.host.saveLearningRule(text);turn.agreementStatus='saved';ctl.changed();await ctl.save();
    });
    action(box,'略过',async()=>{turn.agreementStatus='dismissed';ctl.changed();await ctl.save();});
  }
  private threadRow(el:HTMLElement,thread:Conversation,ctl:ChatController){
    const title=thread.turns[0]?.question || thread.reading?.label || '新对话';
    const row=el.createEl('button',{cls:'lc-thread',attr:{title}});
    setIcon(row.createSpan(),'message-square');row.createSpan({text:title});
    if(thread.id===ctl.state.active)row.setAttribute('aria-current','page');
    row.disabled=ctl.busy;
    row.onclick=()=>{this.openOnNarrow=false;void ctl.select(thread.id).catch(e=>new Notice(e.message));};
  }
  private sidebar(el:HTMLElement,ctl:ChatController){
    const temporary=el.createDiv({cls:'lc-nav-section'});
    const tempHead=temporary.createDiv({cls:'lc-section-head'});tempHead.createEl('h3',{text:'临时聊天'});
    iconButton(tempHead,'square-pen','新建临时聊天',async()=>{
      this.openOnNarrow=false;await ctl.create(this.host.chatProfile());
    }).disabled=ctl.busy;
    const recent=temporary.createDiv({cls:'lc-temp-list'});
    for(const thread of ctl.state.conversations)if(!thread.projectId)this.threadRow(recent,thread,ctl);
    const projects=el.createDiv({cls:'lc-nav-section'});
    const head=projects.createDiv({cls:'lc-section-head'});head.createEl('h3',{text:'学习项目'});
    iconButton(head,'folder-plus','新建学习项目',()=>new CreateProjectModal(this.app,async title=>{
      this.openOnNarrow=false;await ctl.createProject(title,this.host.chatProfile());
    }).open()).disabled=ctl.busy;
    if(!ctl.projects.length){
      const start=projects.createEl('button',{cls:'lc-first-project',text:'创建第一个项目'});
      start.disabled=ctl.busy;start.onclick=()=>head.querySelector('button')?.click();
    }
    for(const project of ctl.projects){
      const group=projects.createEl('details',{cls:'lc-project-group'});
      group.open=this.expandedProjects.has(project.id);
      group.ontoggle=()=>{if(!group.isConnected)return;if(group.open)this.expandedProjects.add(project.id);else this.expandedProjects.delete(project.id);};
      const summary=group.createEl('summary',{attr:{title:project.title}});
      setIcon(summary.createSpan({cls:'lc-chevron'}),'chevron-right');
      setIcon(summary.createSpan(),'folder');summary.createSpan({text:project.title});
      if(ctl.current?.projectId===project.id)summary.addClass('is-current');
      const children=group.createDiv({cls:'lc-project-sessions'});
      const next=children.createEl('button',{cls:'lc-thread lc-new-project-session'});
      setIcon(next.createSpan(),'plus');next.createSpan({text:'新建项目对话'});next.disabled=ctl.busy;
      next.onclick=()=>{this.openOnNarrow=false;void ctl.create(this.host.chatProfile(),project.id).catch(e=>new Notice(e.message));};
      for(const thread of ctl.state.conversations)if(thread.projectId===project.id)this.threadRow(children,thread,ctl);
    }
    el.scrollTop=this.navScroll;el.onscroll=()=>{this.navScroll=el.scrollTop;};
  }
  private async memory(project:LearningProject,question?:string){
    const ctl=this.chat!;
    const previous=await ctl.readProjectMemory(project.id);
    new ProjectMemoryModal(this.app,project,previous,question,ctl).open();
  }
  private async cards(project:LearningProject){
    const ctl=this.chat!;
    const records=await ctl.listProjectCards();
    new ProjectCardsModal(this.app,project,records,ctl,address=>this.host.openConsultedNote(address)).open();
  }
  private draw(){
    const ctl=this.chat,c=ctl?.current;if(!ctl||!c)return;
    const root=this.contentEl, oldTop=this.scroll?.scrollTop??0;
    const switched=this.lastConversation!==c.id;
    if(switched&&c.projectId)this.expandedProjects.add(c.projectId);
    this.lastConversation=c.id;
    const nearEnd=switched||!this.scroll || this.scroll.scrollHeight-this.scroll.clientHeight-oldTop<70;
    const composing=root.ownerDocument.activeElement?.classList.contains('lc-input');
    this.clearMarkdown();const md=this.addChild(new Component());this.markdown=md;
    root.empty();root.addClass('lc-view');
    const layout=root.createDiv({cls:'lc-layout'});
    const nav=layout.createEl('nav',{cls:'lc-nav',attr:{id:this.navId,'aria-label':'对话导航'}});
    this.sidebar(nav,ctl);
    const panel=layout.createDiv({cls:'lc-conversation'});
    const bar=panel.createDiv({cls:'lc-bar'});
    const toggle=iconButton(bar,'panel-left','对话导航',()=>{
      setNavigation(!this.openOnNarrow);
      if(this.openOnNarrow)(nav.querySelector<HTMLElement>('[aria-current=page]')??nav.querySelector('button'))?.focus();
    });
    toggle.addClass('lc-nav-toggle');toggle.setAttribute('aria-controls',this.navId);
    const setNavigation=(open:boolean)=>{
      this.openOnNarrow=open;layout.toggleClass('lc-nav-open',open);toggle.setAttribute('aria-expanded',String(open));
    };
    setNavigation(this.openOnNarrow);
    layout.onkeydown=event=>{if(event.key==='Escape'&&this.openOnNarrow){setNavigation(false);toggle.focus();event.preventDefault();}};
    panel.onpointerdown=event=>{if(this.openOnNarrow&&!toggle.contains(event.target as Node))setNavigation(false);};
    const project=ctl.projects.find(p=>p.id===c.projectId);
    const heading=bar.createSpan({cls:'lc-bar-title',text:project?.title??'临时聊天'});
    heading.title=heading.textContent??'';
    iconButton(bar,'notebook-tabs','打开学习约定',()=>this.host.openLearningRules());
    iconButton(bar,'history','笔记操作历史',()=>ctl.showHistory());
    if(project){
      const context=panel.createDiv({cls:'lc-project-context'});
      const cards=action(context,'关联卡片 · '+project.cards.length,()=>this.cards(project));
      cards.setAttribute('aria-label','管理关联永久笔记');
      const memory=action(context,'项目记忆',()=>this.memory(project));
      memory.title='查看及编辑项目共享记忆';cards.disabled=memory.disabled=ctl.busy;
    }
    const scroll=panel.createDiv({cls:'lc-transcript',attr:{'aria-label':'聊天记录'}});this.scroll=scroll;
    const stream=scroll.createDiv({cls:'lc-stream'});
    if(!c.turns.length){
      const empty=stream.createDiv({cls:'lc-empty'});setIcon(empty.createSpan({cls:'lc-emblem'}),'messages-square');
      empty.createEl('h2',{text:project?'新的项目对话':'临时聊天'});
      empty.createEl('p',{text:project?'可以从项目记忆或关联卡片接着聊。':'可以查笔记、读选段。这个会话不共享项目记忆。'});
    }
    const allowed=new Set<string>();
    for(const turn of c.turns){
      const row=stream.createDiv({cls:'lc-user'});row.createDiv({cls:'lc-bubble',text:turn.question});
      if(project)action(row,'留作下次问题',()=>this.memory(project,turn.question)).addClass('lc-remember');
      if(turn.refs.length){const chips=row.createDiv({cls:'lc-chips'});for(const id of turn.refs){const ref=c.refs.find(r=>r.id===id);if(ref)this.chip(chips,ref);}}
      const reply=stream.createDiv({cls:'lc-reply'});
      reply.createDiv({cls:'lc-author',text:'DSH'});
      if(turn.tools.length)reply.createDiv({cls:'lc-tool',text:turn.tools.map(t=>toolLabels[t]??t).join(' · ')});
      if(turn.state==='done'){
        for(const id of turn.read)allowed.add(id);
        const body=reply.createDiv({cls:'lc-answer markdown-rendered'});
        const valid=new Set(allowed);
        // Disable transclusion: remote/model-generated embeds should not fetch extra files.
        const answer=(turn.answer??'').replace(/!\[\[/g,'[[').replace(/!\[/g,'[').replace(/</g,'&lt;');
        void MarkdownRenderer.render(this.app,answer,body,'',md).then(()=>{
          if(body.isConnected)this.citationButtons(body,c,valid,[...turn.notebook?.read??[],...turn.notebook?.propertyReads??[],...turn.notebook?.quoteReads??[]]);
        }).catch(()=>body.setText(turn.answer??''));
        if(turn.editStatus==='applied'){
          const fields=[],receipt=turn.draftReceipt;
          if(receipt?.thoughtChanged!==undefined)fields.push(receipt.thoughtChanged?'已更新本人思考':'本人思考已是这段文字');
          if(receipt?.addedQuotes!==undefined)fields.push(receipt.addedQuotes?'已新增 '+receipt.addedQuotes+' 条摘录':'摘录已在草稿中');
          reply.createDiv({cls:'lc-edit-status',text:fields.length?'右栏草稿 · '+fields.join('，')+'。':'已更新右栏草稿，可继续编辑。'});
        }
        if(turn.editStatus==='conflict'||turn.editStatus==='preview'){
          const suggestion=reply.createDiv({cls:'lc-edit-status'});
          suggestion.createEl('strong',{text:turn.editStatus==='preview'?'草稿建议，仅供预览':'草稿已变化，这次建议留在对话里'});
          if(turn.proposed?.thought)suggestion.createEl('p',{text:turn.proposed.thought});
          for(const q of turn.proposed?.quotes??[])suggestion.createEl('blockquote',{text:q.text});
        }
        if(turn.read.length){
          const sources=reply.createDiv({cls:'lc-sources'});sources.createSpan({text:'本轮查阅的附件'});
          for(const id of turn.read){const ref=c.refs.find(r=>r.id===id);if(ref)this.chip(sources,ref);}
        }
        if(turn.notebook)this.showNotebook(reply,turn.notebook);
        if(project&&turn.projectRead?.id===project.id)reply.createDiv({cls:'lc-tool',text:turn.projectRead.empty?'本轮查阅时，项目记忆为空':'本轮已查阅项目记忆'});
        this.showAgreement(reply,turn,ctl);
      }else{
        reply.createDiv({cls:'lc-status',text:turn.state==='pending'?'正在回答…':turn.state==='stopped'?'已停止':turn.error||'回答失败',attr:{role:'status'}});
      }
      for(const item of turn.noteActions??[])this.showNoteAction(reply,item,ctl);
    }
    const dock=panel.createDiv({cls:'lc-dock'}), form=dock.createDiv({cls:'lc-composer'});
    if(c.reading){
      const bound=form.createDiv({cls:'lc-reading-binding'});
      bound.createSpan({text:'Literature · '+c.reading.label});
      iconButton(bound,'unlink','解除草稿关联',async()=>{delete c.reading;ctl.changed();await ctl.save();}).disabled=ctl.busy;
    }
    if(c.attachments.length){
      const tray=form.createDiv({cls:'lc-chips'});
      for(const ref of c.attachments){const group=tray.createDiv({cls:'lc-attachment'});this.chip(group,ref);
        iconButton(group,'x','移除引用：'+ref.label,async()=>{c.attachments=c.attachments.filter(a=>a!==ref);ctl.changed();await ctl.save();});}
    }
    const field=form.createEl('textarea',{cls:'lc-input',attr:{'aria-label':'消息',placeholder:'给 DSH 发消息…',rows:'2'}});
    field.value=c.draft;
    const actions=form.createDiv({cls:'lc-actions'});
    const attach=iconButton(actions,'paperclip','引用笔记',()=>new NotePicker(this.app,f=>this.pick(f)).open());
    attach.addClass('lc-attach-note');attach.createSpan({text:'引用笔记'});attach.disabled=ctl.busy;
    actions.createSpan({cls:'lc-model',text:(c.profile.source==='local'?'本地 · ':'')+c.profile.model});
    const send=iconButton(actions,ctl.busy?'square':'arrow-up',ctl.busy?'停止回答':'发送消息',()=>ctl.busy?ctl.stop():ctl.send());
    send.addClass('lc-send');send.disabled=!ctl.busy&&!field.value.trim();
    field.oninput=()=>{c.draft=field.value;send.disabled=!ctl.busy&&!field.value.trim();window.clearTimeout(this.timer);this.timer=window.setTimeout(()=>void ctl.save().catch(e=>new Notice(e.message)),400);};
    field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!ctl.busy)void ctl.send().catch(err=>new Notice(err.message));}};
    if(composing)field.focus({preventScroll:true});
    if(nearEnd)window.requestAnimationFrame(()=>{scroll.scrollTop=scroll.scrollHeight;});else scroll.scrollTop=oldTop;
  }
  private citationButtons(body:HTMLElement,c:Conversation,allowed:Set<string>,notes:Pick<RecallRecord,'id'|'title'|'address'>[]){
    const walker=body.ownerDocument.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    const nodes:Text[]=[];while(walker.nextNode())nodes.push(walker.currentNode as Text);
    for(const node of nodes){
      if(!node.parentElement || node.parentElement.closest('a,pre'))continue;
      const code=node.parentElement.closest('code');
      if(code && (code.childNodes.length!==1 || !/^(?:\[?(?:N-[a-f\d]+|R\d+)\]?)$/i.test(node.data)))continue;
      const value=node.data, pattern=/\[(R\d+|N-[a-f\d]+)\]|\b(N-[a-f\d]{16})\b/gi;
      let last=0;const fragment=body.ownerDocument.createDocumentFragment();
      for(const m of value.matchAll(pattern)){
        const id=m[1]??m[2];
        const ref=allowed.has(id)?c.refs.find(r=>r.id===id):undefined;
        const index=notes.findIndex(n=>n.id===id),note=notes[index];
        if(!ref&&!note)continue;
        fragment.append(value.slice(last,m.index));const b=body.ownerDocument.createElement('button');
        b.className='lc-inline';b.textContent=note?'笔记 '+(index+1):id.slice(1);
        b.title=note?.title??ref!.label;b.setAttribute('aria-label','查看出处：'+b.title);
        b.onclick=()=>void (note?this.host.openConsultedNote(note.address):this.host.openChatSource(ref!)).catch(e=>new Notice(e.message));
        fragment.append(b);last=m.index!+m[0].length;
      }
      if(last){fragment.append(value.slice(last));(code??node).replaceWith(fragment);}
    }
  }
}
