import { FuzzySuggestModal, MarkdownView, Modal, Notice, TFile, parseLinktext, type App, type Editor } from "obsidian";
import { readIdeas, usageCitation, usageSnapshot, type Idea } from "../core/idea";
import type { ViewRecord } from "../core/learning-agent";
import { evidenceForView } from "../core/learning-notes";
import { parseViews } from "../../../learning-agent/core.mjs";
import type { WorkbenchHost } from "./contracts";

type Usage = { file: TFile; line: number; excerpt: string; snapshot?: string; heading?: string; general: boolean };
type Insertion = { editor: Editor; file: TFile; view: MarkdownView };

function action(parent: HTMLElement, text: string, run: () => unknown, primary = false) {
  const button = parent.createEl("button", { text, cls: primary ? "mod-cta" : "" });
  button.onclick = async () => {
    button.disabled = true;
    try { await run(); }
    catch (error) { new Notice(error instanceof Error ? error.message : String(error)); }
    finally { button.disabled = false; }
  };
  return button;
}

function plainLine(line: string) {
  return line.replace(/<!-- lw-use:[\w:-]+ -->/g, "").replace(/\[\[([^\]]+)\]\]/g, (_, link: string) => link.split("|").pop() ?? link).trim();
}

export async function usages(app: App, idea: Idea): Promise<Usage[]> {
  const found: Usage[] = [];
  for (const file of app.vault.getMarkdownFiles()) {
    if (file.path === idea.path) continue;
    const cache = app.metadataCache.getFileCache(file);
    const links = [...(cache?.links ?? []), ...(cache?.embeds ?? [])].filter(link => {
      const target = parseLinktext(link.link);
      return (!target.subpath || target.subpath === "#^" + idea.id) &&
        app.metadataCache.getFirstLinkpathDest(target.path, file.path)?.path === idea.path;
    });
    if (!links.length) continue;
    const content = await app.vault.cachedRead(file);
    const lines = content.split(/\r?\n/);
    for (const link of links) {
      const {start,end} = link.position;
      if (content.slice(start.offset, end.offset) !== link.original) continue;
      found.push({file, line:start.line, excerpt:plainLine(lines[start.line]), snapshot:usageSnapshot(content.slice(end.offset), idea.id),
        heading:cache?.headings?.filter(h => h.position.start.line <= start.line).at(-1)?.heading,
        general:!parseLinktext(link.link).subpath});
    }
  }
  return found;
}

export async function openUsage(app:App,idea:Idea,use:Usage) {
  const matches=(await usages(app,idea)).filter(u=>u.file.path===use.file.path&&u.excerpt===use.excerpt);
  const current=matches.find(u=>u.line===use.line)??(matches.length===1?matches[0]:undefined);
  if(!current)throw Error("段落已变化，请重新打开观点查看最新引用。");
  const leaf=app.workspace.getLeaf("tab");
  await leaf.openFile(use.file,{eState:{line:current.line}});
  if(leaf.view instanceof MarkdownView){
    const pos={line:current.line,ch:0};leaf.view.editor.setCursor(pos);leaf.view.editor.scrollIntoView({from:pos,to:pos},true);
  }
}

export class ReadingRecordPicker extends FuzzySuggestModal<ViewRecord> {
  constructor(app:App,private records:ViewRecord[],private pick:(ref:ViewRecord)=>void) {
    super(app);this.setPlaceholder("选择一条已有的阅读记录");
  }
  getItems(){return this.records;}
  getItemText(ref:ViewRecord){return ref.text;}
  onChooseItem(ref:ViewRecord){this.pick(ref);}
}

export class IdeasModal extends Modal {
  private active = true;
  private sequence = 0;
  private choices: Idea[] = [];
  constructor(app: App, private host: WorkbenchHost, private ref?: ViewRecord, private insertion?: Insertion) { super(app); }

  async onOpen() {
    this.modalEl.addClass("lw-ideas");
    this.titleEl.setText(this.insertion ? "引用一个观点" : "我的观点");
    this.contentEl.setText("正在读取观点…");
    try {
      for (const file of this.app.vault.getMarkdownFiles()) {
        if (!file.path.startsWith("永久笔记/") && !Object.keys(this.app.metadataCache.getFileCache(file)?.blocks ?? {}).some(id=>/^(ann|idea)-/.test(id))) continue;
        this.choices.push(...readIdeas(await this.app.vault.cachedRead(file),file.path));
      }
      if (this.active) this.choose();
    } catch(error) { if (this.active) this.contentEl.setText(String(error)); }
  }
  onClose() { this.active = false; this.sequence++; this.contentEl.empty(); }

  private choose() {
    this.sequence++;
    const el = this.contentEl; el.empty();
    if (this.ref) {
      this.sourcePreview(el);
      action(el,"从这条记录新建观点",()=>this.compose(),true);
      el.createEl("h3",{text:"或与已有观点比较"});
    }
    const filter = el.createEl("input",{type:"search",cls:"lw-idea-search",attr:{placeholder:"按标题或观点查找","aria-label":"查找观点"}});
    const list = el.createDiv({cls:"lw-idea-list"});
    const show = () => {
      list.empty();
      const query = filter.value.trim().toLocaleLowerCase();
      for (const idea of this.choices.filter(i=>(i.path+i.text).toLocaleLowerCase().includes(query))) {
        const item=action(list,"",()=>this.detail(idea));
        item.addClass("lw-idea-result");
        item.createSpan({cls:"lw-muted",text:idea.path.split("/").pop()?.replace(/\.md$/i,"")});
        item.createSpan({text:idea.text});
      }
      if (!list.children.length) list.createEl("p",{cls:"lw-muted",text:query ? "没有匹配的观点。" : "在阅读面板保存一条 Literature 后，即可从它形成第一个观点。"});
    };
    filter.oninput=show; show();
  }

  private sourcePreview(el: HTMLElement) {
    if (!this.ref) return;
    const box=el.createDiv({cls:"lw-idea-context"});
    box.createEl("small",{text:"本次 Literature · "+(this.host.materials().find(m=>m.id===this.ref!.materialId)?.title??"阅读记录")});
    box.createEl("p",{text:this.ref.text});
    const ref = this.ref;
    action(box,"打开这条阅读记录",async()=>{await this.host.openView(ref);this.close();});
  }

  private compose() {
    const el=this.contentEl;el.empty();
    const ref=this.ref!;
    action(el,"返回观点列表",()=>this.choose());
    this.sourcePreview(el);
    const title=el.createEl("input",{cls:"lw-idea-search",attr:{"aria-label":"观点标题",placeholder:"给观点起个容易找回的标题"}});
    const body=el.createEl("textarea",{cls:"lw-idea-editor",attr:{"aria-label":"独立判断",placeholder:"离开这份材料，你愿意怎样表达这个判断？"}});
    const id="idea-"+crypto.randomUUID();
    action(el,"保存新观点",async()=>{
      const path=await this.host.storePermanent(title.value,body.value,[ref],id);
      const file=this.app.vault.getFileByPath(path);
      if(!file) throw Error("找不到刚保存的笔记。");
      const idea=readIdeas(await this.app.vault.read(file),path).find(i=>i.id===id);
      if(!idea) throw Error("无法读取刚保存的观点。");
      this.choices.unshift(idea); this.ref=undefined; await this.detail(idea);
    },true);
    title.focus();
  }

  private async detail(idea: Idea) {
    const render = ++this.sequence;
    const el=this.contentEl;el.empty();
    action(el,"返回观点列表",()=>this.choose());
    el.createEl("h3",{text:idea.path.split("/").pop()?.replace(/\.md$/i,"")});
    el.createEl("p",{cls:"lw-idea-statement",text:idea.text});
    const sources=el.createDiv({cls:"lw-idea-sources"});
    for (const match of idea.basis.matchAll(/\[\[([^|\]]+)\|([^\]]*)\]\]/g))
      action(sources,"依据 · "+match[2],async()=>{await this.app.workspace.openLinkText(match[1],idea.path);this.close();});
    if(this.ref){
      this.sourcePreview(el);
      const compare=el.createDiv({cls:"lw-source-compare"});
      const refs=[...idea.basis.matchAll(/\[\[([^|\]]+)#\^([\w-]+)\|[^\]]*\]\]/g)];
      const last=refs.at(-1);
      const pairs=last ? [{name:"先前依据",path:last[1],id:last[2]},{name:"本次依据",path:this.ref.path,id:this.ref.id}] : [];
      for(const item of pairs){
        const file=this.app.metadataCache.getFirstLinkpathDest(item.path,idea.path);
        if(!file)continue;
        const content=await this.app.vault.cachedRead(file);
        if(!this.active||render!==this.sequence)return;
        const view=parseViews(content,"",file.path).find(v=>v.id===item.id);
        if(!view)continue;
        const block=compare.createEl("details");
        block.open=true;
        block.createEl("summary",{text:item.name+" · "+(this.host.materials().find(m=>m.literaturePath===file.path)?.title??file.basename)});
        if(item.name==="先前依据")block.createEl("p",{text:view.text});
        const quotes=evidenceForView(content,view);
        if(quotes.length)for(const quote of quotes)block.createEl("blockquote",{text:quote});
        else block.createEl("small",{text:"这条阅读记录没有另存引文。"});
      }
    }
    if(this.insertion){
      action(el,"引用到刚才的段落",()=>{
        const {editor,file,view}=this.insertion!;
        if(view.file?.path!==file.path || view.getMode()!=="source") throw Error("写作位置已变化，请回到文章重新引用。");
        editor.replaceRange(usageCitation(idea),editor.getCursor("to"));
        this.close();editor.focus();
      },true);
    } else {
      const revise=action(el,this.ref?"比较并修订判断":"修订判断",()=>{
        revise.hidden=true;
        const form=el.createDiv({cls:"lw-idea-form"});
        revise.after(form);
        const field=form.createEl("textarea",{cls:"lw-idea-editor",attr:{"aria-label":"现在的判断"}});
        field.value=idea.text;field.focus();
        action(form,"保存修订",async()=>{
          const file=this.app.vault.getFileByPath(idea.path);
          if(!file) throw Error("找不到这条观点。");
          let next=idea;
          await this.host.editIdea(idea,field.value,this.ref);
          const saved=readIdeas(await this.app.vault.read(file),file.path).find(i=>i.id===idea.id);
          if(!saved)throw Error("找不到刚修订的观点。");
          next=saved;
          this.choices=this.choices.map(i=>i.id===idea.id&&i.path===idea.path?next:i);
          this.ref=undefined;
          await this.detail(next);
        },true);
        action(form,"取消",()=>{form.remove();revise.hidden=false;});
      });
    }
    const useBox=el.createDiv({cls:"lw-idea-uses"});useBox.createEl("h3",{text:"用在哪里"});
    const items=await usages(this.app,idea);
    if(!this.active || this.sequence!==render)return;
    if(!items.length) useBox.createEl("p",{cls:"lw-muted",text:"写普通笔记时，可从命令面板选择「在当前段落引用永久观点」。"});
    for (const use of items) {
      const row=useBox.createDiv({cls:"lw-idea-use"});
      row.createEl("small",{text:use.snapshot===undefined?(use.general?"整篇笔记的链接":"普通块链接"):use.snapshot===idea.text?"采用当前判断":"采用修订前的判断"});
      row.createEl("p",{text:use.excerpt});
      if(use.snapshot!==undefined && use.snapshot!==idea.text) row.createEl("p",{cls:"lw-muted",text:"当时引用："+use.snapshot});
      action(row,use.file.basename+" · "+(use.heading??"第 "+(use.line+1)+" 行"),async()=>{
        await openUsage(this.app,idea,use);
        this.close();
      });
    }
  }
}
