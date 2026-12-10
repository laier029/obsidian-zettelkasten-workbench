import { Component, FileView, MarkdownRenderer, MarkdownView, Notice, setIcon, type App } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { resolveMarkdownOrigin } from '../core/original-passage';
import { readerNotes, type ReaderNote } from '../core/reader-notes';
import type { Material, MaterialSection, MaterialSource, SourceLocator } from '../core/types';
import { EpubReaderView } from '../epub/reader-view';
import type { WorkbenchHost } from './contracts';

type Block={start:{offset:number};end:{offset:number};el:HTMLElement};
type Placement={top:number;label:string;locator?:SourceLocator};
type MarginCard={note:ReaderNote;el:HTMLElement;label:HTMLElement;locations:SourceLocator[];section?:MaterialSection;target?:SourceLocator};

export class ReaderMargin extends Component {
  readonly root:HTMLElement;
  private readonly rail:HTMLElement;
  private readonly list:HTMLElement;
  private readonly toggle:HTMLButtonElement;
  private readonly switcher:HTMLButtonElement;
  private cards:MarginCard[]=[];
  private generation=0;
  private frame=0;
  private all=false;
  private closed=false;
  private rendered?:Component;
  private textCache?:string;
  private offsets=new Map<SourceLocator,number|undefined>();
  constructor(private app:App, readonly view:FileView, readonly material:Material, readonly source:MaterialSource,
    private host:WorkbenchHost,private onSection:(id:string)=>void){
    super();
    this.root=view.contentEl;
    this.rail=this.root.createEl('aside',{cls:'lw-reader-margin',attr:{'aria-label':'随文批注'}});
    const head=this.rail.createDiv({cls:'lw-rail-head'});
    this.toggle=head.createEl('button',{cls:'lw-rail-toggle',attr:{'aria-label':'收起批注'}});
    setIcon(this.toggle,'message-square-text');
    this.toggle.onclick=()=>{this.closed=!this.closed;this.layout();};
    head.createEl('strong',{text:'批注'});
    this.switcher=head.createEl('button',{cls:'lw-rail-mode',text:'全部'});
    this.switcher.onclick=()=>{this.all=!this.all;this.list.scrollTop=0;this.layout();};
    this.list=this.rail.createDiv({cls:'lw-rail-list'});
  }
  connected(){return this.rail.parentElement===this.root;}
  onload(){
    this.root.addClass('lw-reader-page');
    this.register(()=>{this.root.removeClass('lw-reader-page','lw-rail-open','lw-rail-closed');this.rail.remove();this.root.win.cancelAnimationFrame(this.frame);this.generation++;});
    const resize=new ResizeObserver(()=>this.schedule());
    resize.observe(this.root);this.register(()=>resize.disconnect());
    const observe=new MutationObserver(changes=>{
      if(changes.some(c=>!this.rail.contains(c.target)))this.schedule();
    });
    observe.observe(this.root,{subtree:true,childList:true,characterData:true});this.register(()=>observe.disconnect());
    const scroll=(e:Event)=>{if(!this.rail.contains(e.target as Node))this.schedule();};
    this.root.addEventListener('scroll',scroll,true);
    this.register(()=>this.root.removeEventListener('scroll',scroll,true));
    this.root.addEventListener('lw-reader-moved',this.schedule);
    this.register(()=>this.root.removeEventListener('lw-reader-moved',this.schedule));
    if(this.view instanceof MarkdownView){
      this.registerEvent(this.app.metadataCache.on('changed',file=>{
        if(file!==this.view.file)return;
        // A missing block or heading stays missing while scrolling. Native indexing may resolve it after an edit.
        let changed=false;
        for(const loc of this.offsets.keys()){
          if(loc.kind==='markdown' && (loc.block||loc.heading)){this.offsets.delete(loc);changed=true;}
        }
        if(changed)this.schedule();
      }));
    }
    void this.refresh();
  }
  updatePosition(){this.schedule();}
  private schedule=()=>{
    if(this.frame)return;
    this.frame=this.root.win.requestAnimationFrame(()=>{this.frame=0;this.layout();});
  };
  async refresh(){
    const generation=++this.generation;
    const file=this.app.vault.getFileByPath(this.material.literaturePath);
    const markdown=file?await this.app.vault.cachedRead(file):'';
    if(generation!==this.generation)return;
    if(this.rendered)this.removeChild(this.rendered);
    const renderer=this.rendered=this.addChild(new Component());
    this.list.empty();this.cards=[];this.offsets.clear();
    for(const note of readerNotes(markdown,this.material)){
      const locations=note.locations.filter(l=>l.sourceId===this.source.id);
      const chapters=this.material.sections.filter(s=>note.sectionId?s.id===note.sectionId:s.title===note.chapter);
      const section=chapters.length===1 && chapters[0].sourceId===this.source.id?chapters[0]:undefined;
      if(!locations.length && (note.locations.length || (chapters.length && !chapters.some(s=>s.sourceId===this.source.id))))continue;
      const el=this.list.createEl('article',{cls:'lw-reader-bubble'});
      const cap=el.createDiv({cls:'lw-bubble-cap'});
      const label=cap.createEl('small');
      const card:MarginCard={note,locations,section,el,label};
      if(note.thought){
        const body=el.createDiv({cls:'lw-bubble-body markdown-rendered'});
        void MarkdownRenderer.render(this.app,note.thought,body,this.material.literaturePath,renderer).catch(()=>body.setText(note.thought));
      }
      if(note.quotes.length){
        const excerpt=el.createEl('details',{cls:'lw-bubble-quotes'});
        excerpt.createEl('summary',{text:'原文摘录'+(note.quotes.length>1?' · '+note.quotes.length:'')});
        for(const q of note.quotes)excerpt.createEl('blockquote',{text:q});
        excerpt.open=!note.thought;
        excerpt.ontoggle=this.schedule;
      }
      const actions=el.createDiv({cls:'lw-bubble-actions'});
      if(locations.length||section)this.action(actions,'定位原文','locate',async()=>{
        const target=card.target??locations[0]??(section&&this.host.outlineLocator(this.material,section));
        if(target){await this.host.enterMaterial(this.material,target);}
      });
      this.action(actions,'打开阅读记录','notebook-text',()=>note.view?this.host.openView(note.view):this.host.openLiterature(this.material));
      if(note.view)this.action(actions,'形成或修订观点','git-branch',()=>this.host.openIdeas(note.view));
      this.cards.push(card);
    }
    this.layout();
  }
  private action(el:HTMLElement,name:string,icon:string,fn:()=>void|Promise<void>){
    const b=el.createEl('button',{attr:{'aria-label':name,title:name}});setIcon(b,icon);
    b.onclick=()=>{void Promise.resolve().then(fn).catch(e=>new Notice(String(e)));};
  }
  private previewBlocks(){
    if(!(this.view instanceof MarkdownView))return [];
    const mode=this.view.previewMode as unknown as {renderer?:{sections?:Block[]}};
    return mode.renderer?.sections?.filter(b=>b.el?.isConnected && b.end.offset>b.start.offset)??[];
  }
  private cm(){return this.view instanceof MarkdownView?(this.view.editor as unknown as {cm?:EditorView}).cm:undefined;}
  private layout(){
    if(!this.connected()||!this.root.clientWidth)return;
    const has=this.cards.length>0;
    this.rail.hidden=!has;
    this.root.toggleClass('lw-rail-open',has&&!this.closed);this.root.toggleClass('lw-rail-closed',has&&this.closed);
    this.toggle.setAttribute('aria-expanded',String(!this.closed));
    this.toggle.setAttribute('aria-label',this.closed?'展开批注':'收起批注');
    this.switcher.textContent=this.all?'随文':'全部';
    this.switcher.setAttribute('aria-label',this.all?'切换至随文批注':'查看全部批注');
    const box=this.root.getBoundingClientRect();
    const inPreview=this.view instanceof MarkdownView && this.view.getMode()==='preview';
    const blocks=inPreview?this.previewBlocks():[];
    const cm=inPreview?undefined:this.cm();
    const sections=this.material.sections.filter(s=>s.sourceId===this.source.id);
    const pages=this.source.kind==='pdf'?[...this.root.querySelectorAll<HTMLElement>('.page[data-page-number]')]:[];
    let readingPosition:number|undefined;
    if(this.view instanceof EpubReaderView)readingPosition=this.view.spineIndex;
    else if(this.source.kind==='pdf'){
      const page=pages.find(p=>p.getBoundingClientRect().bottom>box.top+70);
      if(page)readingPosition=Number(page.dataset.pageNumber);
    }else if(cm){
      readingPosition=cm.lineBlockAtHeight(cm.scrollDOM.getBoundingClientRect().top-cm.documentTop+40).from;
    }else{
      const block=blocks.find(b=>b.el.getBoundingClientRect().bottom>box.top+50);
      if(block)readingPosition=block.start.offset;
    }
    const sectionValue=(s:MaterialSection)=>s.start.kind==='markdown'?s.start.offset:s.start.kind==='pdf'?s.start.page:s.start.spineIndex;
    const current=readingPosition===undefined?undefined:sections.filter(s=>sectionValue(s)<=readingPosition!).at(-1)??sections[0];
    if(current)this.onSection(current.id);
    if(!has||this.closed)return;
    const raw=this.view instanceof MarkdownView?this.view.editor.getValue():undefined;
    if(raw!==this.textCache){this.offsets.clear();this.textCache=raw;}
    const anchor=(loc:SourceLocator):Placement|undefined=>{
      let top:number|undefined,label='选段';
      if(loc.kind==='markdown' && raw!==undefined){
        if(!this.offsets.has(loc)){
          const cache=this.view.file?this.app.metadataCache.getFileCache(this.view.file):undefined;
          const result=resolveMarkdownOrigin(raw,loc,loc.block?cache?.blocks?.[loc.block]:undefined,cache?.headings??[]);
          this.offsets.set(loc,result.orphaned?undefined:result.locator.startOffset);
        }
        const offset=this.offsets.get(loc);
        if(offset!==undefined){
          if(cm)top=offset>=cm.viewport.from && offset<=cm.viewport.to?cm.coordsAtPos(offset)?.top:undefined;
          else top=blocks.find(b=>b.start.offset<=offset && offset<=b.end.offset)?.el.getBoundingClientRect().top;
        }
      }else if(loc.kind==='pdf'){
        const page=pages.find(p=>Number(p.dataset.pageNumber)===loc.page);
        const rect=page?.getBoundingClientRect(),point=loc.rects?.find(r=>r.pageNumber===loc.page);
        if(rect){
          if(point)top=rect.top+point.top*rect.height;
          else if(rect.bottom>box.top+48){top=Math.max(rect.top,box.top+48);label='页批注';}
        }
        label='第 '+loc.page+' 页 · '+label;
      }else if(loc.kind==='epub' && this.view instanceof EpubReaderView){top=this.view.marginTop(loc);}
      if(top===undefined || top<box.top-20 || top>=box.bottom)return;
      return {top,label,locator:loc};
    };
    const visible:{card:MarginCard;top:number}[]=[];
    for(const card of this.cards){
      let place:Placement|undefined;
      for(const loc of card.locations){place=anchor(loc);if(place)break;}
      if(!place && !card.locations.length && current && card.section?.id===current.id)
        place={top:box.top+48,label:'章节批注'};
      card.target=place?.locator;
      card.label.setText(place?.label??(card.locations.length?'原文批注':card.section?'章节批注':'资料批注')+(this.all && card.note.chapter?' · '+card.note.chapter:''));
      card.el.hidden=!this.all&&!place;
      if(!card.el.hidden)visible.push({card,top:this.all?0:place!.top});
    }
    if(!this.all)visible.sort((a,b)=>Number(!a.card.locations.length)-Number(!b.card.locations.length)||a.top-b.top);
    // Flow layout prevents overlaps, including when a long card or its quotations expand.
    let bottom=this.list.getBoundingClientRect().top;
    visible.forEach(({card,top},i)=>{
      card.el.style.order=String(i);
      const gap=this.all?8:Math.max(8,Math.round(top-bottom));
      card.el.style.marginTop=gap+'px';
      bottom+=gap+card.el.offsetHeight;
    });
  }
}
