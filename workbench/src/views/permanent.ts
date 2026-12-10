import {FuzzySuggestModal, ItemView, Notice, type App,type WorkspaceLeaf} from "obsidian";
import {readIdeas,usageCitation,type Idea} from "../core/idea";
import type {RecallRecord} from "../core/vault-recall";
import type {ViewRecord} from "../core/learning-agent";
import type {WorkbenchHost} from "./contracts";
import {completeGroups,type WikiGroup} from "./wiki-groups";
import {usages,openUsage} from "./ideas";
import {openReaderSelection} from "../core/chat-bridge";
import {noteVersion} from "../core/note-actions";

export const IDEAS_VIEW="learning-workbench-permanent";
const ALL="*";
const NO_TOPIC="";

function action(parent:HTMLElement,label:string,run:()=>void|Promise<void>,primary=false) {
  const button=parent.createEl("button",{text:label,cls:primary?"mod-cta":""});
  button.onclick=async()=>{
    button.disabled=true;
    try{await run();}catch(e){new Notice(e instanceof Error?e.message:String(e));}
    finally{button.disabled=false;}
  };
  return button;
}

class BasisPicker extends FuzzySuggestModal<RecallRecord> {
  constructor(app:App,private choices:RecallRecord[],private pick:(r:RecallRecord)=>void){
    super(app);this.setPlaceholder("选择一条 Literature 作为依据");
  }
  getItems(){return this.choices;}
  getItemText(item:RecallRecord){return [item.title,item.chapter,item.text||item.quotes[0]].filter(Boolean).join(" · ");}
  onChooseItem(item:RecallRecord){this.pick(item);}
}

function toRef(record:RecallRecord):ViewRecord | undefined {
  const id=record.address.entryId??record.address.block??(record.address.text?record.id:undefined);
  if(record.kind!=="literature" || !id)return;
  return {id,path:record.path,text:record.text||record.quotes[0]||"",materialId:record.address.materialId??record.path,anchored:!!record.address.block};
}

export class IdeasView extends ItemView {
  private records:RecallRecord[]=[];
  private topic=ALL;
  private selection?:string;
  private refs:ViewRecord[]=[];
  private mode:"cards"|"wiki"="cards";
  private search="";
  private revision=0;
  private loading=0;
  private editing=false;
  private visible=true;
  private grouping?:AbortController;
  constructor(leaf:WorkspaceLeaf,private host:WorkbenchHost){super(leaf);}
  getViewType(){return IDEAS_VIEW;}
  getDisplayText(){return "永久观点";}
  getIcon(){return "notebook-pen";}
  async onOpen(){
    this.visible=true;
    const refresh=(path:string)=>{if(!this.editing && (path.startsWith("永久笔记/")||this.host.materials().some(m=>m.literaturePath===path)))void this.reload();};
    this.registerEvent(this.app.vault.on("modify",f=>refresh(f.path)));
    this.registerEvent(this.app.vault.on("create",f=>refresh(f.path)));
    this.registerEvent(this.app.vault.on("delete",f=>refresh(f.path)));
    this.registerEvent(this.app.vault.on("rename",(f,old)=>{refresh(old);refresh(f.path);}));
    await this.reload();
  }
  async onClose(){this.grouping?.abort();this.visible=false;this.loading++;this.revision++;}

  async showRecord(ref?:ViewRecord){
    if(!ref){if(!this.records.length)await this.reload();return;}
    this.editing=false;this.mode="cards";this.topic=ALL;this.search="";
    await this.reload(false);
    const record=this.records.find(r=>r.path===ref.path && (r.address.block===ref.id||r.address.entryId===ref.id||r.id===ref.id));
    if(record?.kind==="permanent"){this.selection=record.id;this.refs=[];}
    else this.refs=[ref];
    this.render();
  }
  async showComparison(refs:ViewRecord[]){
    this.editing=false;this.mode="cards";this.topic=ALL;this.search="";
    await this.reload(false);this.refs=[...refs];this.render();
  }
  private async reload(render=true){
    const token=++this.loading;
    try{
      const records=await this.host.vaultRecall();
      if(token!==this.loading||!this.visible)return;
      this.records=records;
      if(render&&!this.editing)this.render();
    }catch(e){if(this.visible && token===this.loading)new Notice("读取观点失败："+String(e));}
  }
  private current(){
    return this.records.filter(r=>r.kind==="permanent" && (this.topic===ALL||
      (this.topic===NO_TOPIC?!r.topics?.length:r.topics?.includes(this.topic))));
  }
  private render(){
    if(!this.visible)return;
    this.grouping?.abort();
    this.editing=false;
    const version=++this.revision;
    const root=this.contentEl;root.empty();root.addClass("lw-idea-workspace");
    const page=root.createDiv({cls:"lw-permanent-page"});
    const head=page.createDiv({cls:"lw-permanent-header"});
    head.createEl("h1",{text:"永久观点"});
    const tools=head.createDiv({cls:"lw-permanent-actions"});
    action(tools,"写新观点",()=>this.form(page),true);
    action(tools,"写入历史",()=>this.host.openNoteHistory());
    const nav=page.createDiv({cls:"lw-permanent-nav"});
    for(const [value,label] of [["cards","观点"],["wiki","领域 Wiki"]] as const){
      const b=action(nav,label,()=>{
        this.mode=value;
        if(value==="wiki" && this.topic===ALL)this.topic=this.records.find(r=>r.kind==="permanent" && r.topics?.length)?.topics?.[0]??NO_TOPIC;
        this.render();
      });
      b.setAttribute("aria-pressed",String(this.mode===value));
    }
    const selector=nav.createEl("select",{attr:{"aria-label":"领域"}});
    const domains=this.mode==="wiki"?[]:[{path:ALL,title:"全部领域"}];
    for(const item of [...domains,...this.host.topics(),{path:NO_TOPIC,title:"未归领域"}])
      selector.createEl("option",{value:item.path,text:item.title});
    selector.value=this.topic;
    selector.onchange=()=>{this.topic=selector.value;this.selection=undefined;this.render();};
    if(this.refs.length){
      const source=page.createDiv({cls:"lw-permanent-basis"});
      source.createEl("small",{text:"本次阅读记录"});
      for(const ref of this.refs){source.createEl("p",{text:ref.text});action(source,"打开记录",()=>this.host.openView(ref));}
      action(source,"清除",()=>{this.refs=[];this.render();});
    }
    if(this.mode==="wiki"){this.wiki(page,version);return;}
    const layout=page.createDiv({cls:"lw-permanent-layout"});
    const side=layout.createDiv({cls:"lw-permanent-index"});
    const query=side.createEl("input",{type:"search",attr:{placeholder:"查找标题或观点","aria-label":"查找永久观点"}});
    query.value=this.search;
    const list=side.createDiv(),detail=layout.createDiv({cls:"lw-permanent-detail"});
    const display=()=>{
      list.empty();detail.empty();
      const q=this.search.trim().toLocaleLowerCase();
      const records=this.current().filter(r=>(r.title+" "+r.text).toLocaleLowerCase().includes(q));
      if(!records.length){list.createEl("p",{cls:"lw-muted",text:q?"没有匹配的观点。":"此领域还没有永久观点。"});return;}
      const selected=records.find(r=>r.id===this.selection)??records[0];this.selection=selected.id;
      for(const record of records){
        const button=action(list,record.title,()=>{this.selection=record.id;display();});
        button.addClass("lw-permanent-choice");
        button.setAttribute("aria-pressed",String(selected.id===record.id));
        button.createSpan({text:record.text});
      }
      this.detail(detail,selected);
    };
    query.oninput=()=>{this.search=query.value;display();};display();
  }
  private detail(el:HTMLElement,record:RecallRecord){
    el.createEl("h2",{text:record.title});
    el.createEl("p",{cls:"lw-idea-statement",text:record.text});
    const bar=el.createDiv({cls:"lw-permanent-actions"});
    action(bar,"打开原卡",()=>this.host.openRecall(record.address));
    action(bar,"修订",async()=>{
      const file=this.app.vault.getFileByPath(record.path);
      const idea=file&&readIdeas(await this.app.vault.read(file),record.path).find(i=>i.id===record.address.block);
      this.form(this.contentEl,idea||{id:record.address.block??record.id,path:record.path,text:record.text,basis:record.basis.map(b=>b.label).join(" · ")},record);
    });
    if(record.address.block)action(bar,"复制引用",async()=>{
      await navigator.clipboard.writeText(usageCitation({id:record.address.block!,path:record.path,text:record.text,basis:""}));
      new Notice("观点引用已复制");
    });
    action(bar,"历史与撤销",()=>this.host.openNoteHistory(record.path));
    el.createEl("h3",{text:"依据"});
    if(!record.basis.length)el.createEl("p",{cls:"lw-muted",text:"这条观点尚未列出阅读依据。"});
    for(const basis of record.basis){
      const row=el.createDiv({cls:"lw-permanent-basis"});
      const item=this.records.find(r=>r.id===basis.id);
      action(row,basis.label,()=>this.host.openRecall(basis.address));
      if(item)row.createEl("p",{text:item.text||item.quotes[0]});
    }
    if(record.address.block){
      const used=el.createEl("details");used.createEl("summary",{text:"使用处与反链"});
      const rows=used.createDiv();
      used.ontoggle=async()=>{
        if(!used.open)return;
        const idea={id:record.address.block!,path:record.path,text:record.text,basis:""};
        rows.setText("正在查找…");
        try{
          const found=await usages(this.app,idea);rows.empty();
          if(!found.length)rows.createEl("p",{cls:"lw-muted",text:"尚未找到引用。"});
          for(const use of found){
            const row=rows.createDiv({cls:"lw-permanent-basis"});
            row.createEl("small",{text:use.snapshot===undefined?"普通反链":use.snapshot===record.text?"采用当前判断":"采用修订前的判断"});
            row.createEl("p",{text:use.excerpt});
            if(use.snapshot && use.snapshot!==record.text)row.createEl("p",{text:"当时引用："+use.snapshot});
            action(row,use.file.basename+" · "+(use.heading??"第 "+(use.line+1)+" 行"),()=>openUsage(this.app,idea,use));
          }
        }catch(e){rows.setText("读取引用失败："+String(e));}
      };
    }
  }
  private form(parent:HTMLElement,idea?:Idea,previous?:RecallRecord){
    this.editing=true;this.revision++;
    parent.empty();
    const el=parent.createDiv({cls:"lw-permanent-form"});
    el.createEl("h2",{text:idea?"修订观点":"写新观点"});
    if(idea){el.createEl("small",{cls:"lw-muted",text:"此前表述"});el.createEl("blockquote",{text:idea.text});}
    const title=el.createEl("input",{type:"text",attr:{placeholder:"观点标题","aria-label":"观点标题"}});
    title.value=idea?.path.split("/").at(-1)?.replace(/\.md$/,"")??"";title.disabled=!!idea;
    const body=el.createEl("textarea",{cls:"lw-idea-editor",attr:{placeholder:"用自己的话写下现在的判断","aria-label":"观点正文"}});
    body.value=idea?.text??"";
    const refs=[...this.refs];
    if(previous?.basis.length){
      const prior=el.createDiv({cls:"lw-permanent-basis"});prior.createEl("h3",{text:"现有依据"});
      for(const basis of previous.basis){
        action(prior,basis.label,()=>this.host.openRecall(basis.address));
        for(const origin of this.records.find(r=>r.id===basis.id)?.origins??[])action(prior,origin.label,()=>openReaderSelection(this.app,origin.locator));
      }
    }
    const sources=el.createDiv();const draw=()=>{
      sources.empty();sources.createEl("h3",{text:idea?"新增依据":"依据"});
      for(const ref of refs){
        const row=sources.createDiv({cls:"lw-permanent-basis"});row.createEl("p",{text:ref.text});
        const source=this.records.find(r=>r.path===ref.path&&(r.address.block===ref.id||r.address.entryId===ref.id||r.id===ref.id));
        if(source)for(const origin of source.origins)action(row,origin.label,()=>openReaderSelection(this.app,origin.locator));
        action(row,"移除",()=>{refs.splice(refs.indexOf(ref),1);draw();});
      }
      action(sources,"选择 Literature",()=>{
        const available=this.records.filter(r=>!!toRef(r) && !refs.some(v=>v.path===r.path&&v.id===(r.address.entryId??r.address.block)));
        new BasisPicker(this.app,available,r=>{const ref=toRef(r);if(ref)refs.push(ref);draw();}).open();
      });
    };draw();
    const actions=el.createDiv({cls:"lw-permanent-actions"});
    const id=idea?.id??"idea-"+crypto.randomUUID();
    action(actions,idea?"保存修订":"保存观点",async()=>{
      let path:string;
      if(idea){await this.host.editIdea(idea,body.value,refs);path=idea.path;}
      else path=await this.host.storePermanent(title.value,body.value,refs,id);
      this.refs=[];this.editing=false;this.mode="cards";this.search="";this.topic=ALL;
      await this.reload(false);
      this.selection=this.records.find(r=>r.path===path&&r.address.block===id)?.id;this.render();
    },true);
    action(actions,"取消",()=>this.render());(idea?body:title).focus();
  }
  private wiki(page:HTMLElement,version:number){
    const records=this.current();
    if(!records.length){page.createEl("p",{cls:"lw-muted",text:"这个领域尚无可整理的永久观点。"});return;}
    const key=noteVersion(JSON.stringify(['read-coverage-v1',records.map(r=>[r.id,r.title,r.text])]));
    const cacheName="lw-wiki-view:"+this.topic;
    const saved=this.app.loadLocalStorage(cacheName);
    let groups:WikiGroup[]=saved?.key===key&&Array.isArray(saved.groups)?saved.groups:[];
    const panel=page.createDiv({cls:"lw-wiki-head"});
    const result=page.createDiv({cls:"lw-wiki-groups"});
    const display=()=>{
      result.empty();
      for(const group of completeGroups(records.map(r=>r.id),groups)){
        const section=result.createEl("section");
        section.createEl("h2",{text:group.question});
        for(const id of group.ids){
          const r=records.find(record=>record.id===id)!;
          const line=section.createDiv({cls:"lw-wiki-quote"});
          line.createEl("p",{text:r.text});
          action(line,r.title,()=>this.host.openRecall(r.address));
        }
      }
    };
    action(panel,"按问题整理",async()=>{
      this.grouping?.abort();
      const controller=this.grouping=new AbortController();
      try{
        const result=await this.host.groupIdeas(records,controller.signal);
        if(controller.signal.aborted||!this.visible||version!==this.revision)return;
        groups=result;this.app.saveLocalStorage(cacheName,{key,groups});display();
      }catch(error){if(!controller.signal.aborted)throw error;}
      finally{if(this.grouping===controller)this.grouping=undefined;}
    });
    display();
  }
}
