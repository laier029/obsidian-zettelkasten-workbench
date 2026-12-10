import { ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import type { WorkbenchHost } from './contracts';
import type { Material, SelectionContext } from '../core/types';
import type { StudyContext, StudyMode, Suggestion } from '../core/learning-agent';
import type { DraftSnapshot, DraftTarget, LiteratureChange } from '../core/chat-bridge';
import { sourceLabel } from '../core/anchors';
import {applyReadingDraftChange, newDraftId, newReadingDraft, readingDraftSnapshot, saveReadingDraft, studyRequestVersion, type ReadingDraft} from '../core/reading-draft';

export const STUDY_VIEW='learning-workbench-study';
export class StudyPanelView extends ItemView {
  private drafts=new Map<string,ReadingDraft>();
  private running?:AbortController;
  private saving=new Set<string>();
  private current?:string;
  private status='';
  constructor(leaf:WorkspaceLeaf,private host:WorkbenchHost){super(leaf);}
  getViewType(){return STUDY_VIEW;}
  getDisplayText(){return '阅读与记录';}
  getIcon(){return 'notebook-pen';}
  async onOpen(){
    this.render();
  }
  draftTarget():DraftTarget|undefined {
    const m=this.host.activeMaterial(), d=m&&this.drafts.get(m.id);
    if(m&&d&&this.current===m.id)return {materialId:m.id,entryId:d.entryId,label:m.title};
  }
  readingSection(materialId:string,id:string) {
    const draft=this.drafts.get(materialId);
    if(this.current!==materialId || !draft || draft.chapter===id || draft.chapterPinned || draft.thought.trim()||draft.origin||draft.clips.length||draft.chatQuotes?.length)return;
    draft.chapter=id;
    const picker=this.contentEl.querySelector<HTMLSelectElement>('select[aria-label="当前章节"]');
    if(picker)picker.value=id;
  }
  bindReading(item:SelectionContext){
    const target=this.draftTarget();
    if(!target || target.materialId!==item.materialId)throw Error('选段与当前资料不符，请重新选取。');
    const d=this.drafts.get(item.materialId)!;
    d.origin=item;d.chapter=item.sectionId??d.chapter;
    this.render();return target;
  }
  snapshot(target:DraftTarget):DraftSnapshot|undefined {
    const d=this.drafts.get(target.materialId);
    if(!d || target.materialId!==this.current || d.entryId!==target.entryId)return;
    return readingDraftSnapshot(d);
  }
  applyChatEdit(target:DraftTarget,version:string,change:LiteratureChange):boolean {
    const d=this.drafts.get(target.materialId);
    if(!d || this.current!==target.materialId || d.entryId!==target.entryId || this.running || this.saving.has(target.entryId))return false;
    const m=this.host.activeMaterial();
    if(!m||m.id!==target.materialId||change.quotes.some(q=>!m.sources.some(s=>s.id===q.locator.sourceId)))return false;
    const previousUndo=d.undo;
    if(!applyReadingDraftChange(d,version,change))return false;
    if(d.undo!==previousUndo){this.status='对话已更新草稿';this.render();}
    return true;
  }
  async onClose(){this.persist();this.running?.abort();}
  private persist(materialId=this.current){
    if(materialId && this.drafts.has(materialId))this.app.saveLocalStorage('lw-reading:'+materialId,this.drafts.get(materialId));
  }
  refresh(_resetDraft=false){this.render();}
  private button(el:HTMLElement,label:string,action:()=>void|Promise<void>,disabled=false) {
    const b=el.createEl('button',{text:label});b.disabled=disabled;
    b.onclick=()=>{if(b.disabled)return;b.disabled=true;void Promise.resolve().then(action).catch(e=>new Notice(e.message,9000)).finally(()=>{b.disabled=disabled;});};return b;
  }
  private input(el:HTMLElement,label:string,value:string,change:(value:string)=>void) {
    const wrapper=el.createEl('label',{cls:'lw-field'});wrapper.createEl('span',{text:label});
    const field=wrapper.createEl('textarea',{attr:{'aria-label':label}});field.value=value;field.oninput=()=>{change(field.value);this.persist();};return field;
  }
  render(){
    this.persist();
    const el=this.contentEl;el.empty();el.addClass('lw-study-panel');
    const m=this.host.activeMaterial();if(!m){el.createEl('p',{text:'从学习工作台打开一份资料。'});return;}
    if(this.current!==m.id){this.running?.abort();this.current=m.id;this.status='';}
    const d:ReadingDraft=this.drafts.get(m.id)??Object.assign(newReadingDraft(m),this.app.loadLocalStorage('lw-reading:'+m.id)??{});this.drafts.set(m.id,d);
    const candidate=this.host.currentSelection();
    const selection=candidate?.materialId===m.id?candidate:null;
    const heading=el.createDiv({cls:'lw-margin-bar'});
    heading.createEl('h2',{text:'Literature'});
    this.button(heading,'打开 Markdown',()=>this.host.openLiterature(m));
    el.createDiv({cls:'lw-margin-material',text:m.title});
    const card=el.createEl('article',{cls:'lw-margin-card lw-margin-draft'});
    const cap=card.createDiv({cls:'lw-margin-top'});
    cap.createEl('small',{text:'当前草稿'});
    if(d.origin){
      const origin=d.origin;
      const clue=this.button(cap,sourceLabel(origin.locator),()=>this.host.enterMaterial(m,origin.locator));
      clue.title=origin.excerpt;clue.setAttribute('aria-label','返回讨论选段：'+sourceLabel(origin.locator));
    }
    if(d.undo && this.snapshot(this.draftTarget()!)?.version===d.undo.after){
      this.button(cap,'撤回对话修改',()=>{
        if(!d.undo||this.snapshot(this.draftTarget()!)?.version!==d.undo.after)return;
        d.thought=d.undo.thought;d.chatQuotes=d.undo.quotes;d.undo=undefined;this.status='已撤回';this.render();
      });
    }
    const thought=this.input(card,'我的观点或问题',d.thought,v=>{d.thought=v;d.caret=thought.selectionStart;});
    thought.placeholder='读到这里，你注意到了什么？';
    thought.onselect=()=>{d.caret=thought.selectionStart;this.persist();};
    thought.onblur=()=>{d.caret=thought.selectionStart;this.persist();};
    thought.setSelectionRange(d.caret??d.thought.length,d.caret??d.thought.length);

    const capture=card.createEl('button',{text:'把选段加入本次记录'});
    capture.onmousedown=e=>e.preventDefault();
    capture.onclick=async()=>{
      try {
        const item=await this.host.captureSelection()??selection;
        if(!item?.excerpt.trim()||item.materialId!==m.id) throw Error('请先在原文中圈选文字。');
        if(!d.clips.some(c=>c.excerpt===item.excerpt&&JSON.stringify(c.locator)===JSON.stringify(item.locator))) d.clips.push(item);
        d.chapter=item.sectionId??d.chapter;d.chapterMode=false;d.factReview=false;d.factRows=[];this.render();
        const field=this.contentEl.querySelector<HTMLTextAreaElement>('textarea');
        field?.focus();field?.setSelectionRange(d.caret??d.thought.length,d.caret??d.thought.length);
      }catch(e){new Notice(String(e));}
    };
    const toChat=card.createEl('button',{text:'引用选段到对话'});
    toChat.onmousedown=e=>e.preventDefault();
    toChat.onclick=async()=>{try{
      const item=await this.host.captureSelection()??selection;
      if(!item?.excerpt.trim()||item.materialId!==m.id)throw Error('请先在当前资料中选取文字。');
      await this.host.chatSelection(item);
    }catch(e){new Notice(String(e));}};
    this.button(card,'和 DSH 编辑草稿',()=>this.host.chatDraft());
    (d.chatQuotes??[]).forEach((q,i)=>{
      const row=card.createDiv({cls:'lw-margin-quote'});
      row.createEl('blockquote',{text:q.text});
      this.button(row,sourceLabel(q.locator),()=>this.host.enterMaterial(m,q.locator));
      this.button(row,'移除摘录',()=>{d.chatQuotes?.splice(i,1);this.render();});
    });
    d.clips.forEach((c,i)=>{
      const row=card.createDiv({cls:'lw-clip'});
      this.button(row,c.excerpt.slice(0,100),()=>this.host.enterMaterial(m,c.locator));
      this.button(row,'移除',()=>{d.clips.splice(i,1);d.factRows=[];d.factReview=false;this.render();});
    });
    const options=card.createEl('details',{cls:'lw-evidence-options'});options.createEl('summary',{text:'核对数字与条件'});
    options.open=!!d.factReview||!!d.factRows.length||d.chapterMode;
    const chapter=options.createEl('select',{attr:{'aria-label':'当前章节'}});
    for(const s of m.sections.length?m.sections:[{id:'__whole',title:'全文'}]) chapter.createEl('option',{text:s.title,value:s.id});
    chapter.value=d.chapter;chapter.onchange=()=>{d.chapter=chapter.value;d.chapterPinned=true;d.factRows=[];d.factReview=false;this.persist();};
    const scope=options.createEl('label',{cls:'lw-checkbox'});const box=scope.createEl('input',{type:'checkbox'});box.checked=d.chapterMode;
    box.onchange=()=>{d.chapterMode=box.checked;d.factRows=[];d.factReview=false;this.persist();};scope.appendText('在所选章节中查找（可不圈选）');
    this.button(options,'提取原文事实',()=>this.run('facts',m,d),!!this.running);
    for(const row of d.factRows){
      const label=options.createEl('label',{cls:'lw-checkbox'});const check=label.createEl('input',{type:'checkbox'});check.checked=row.checked;
      check.onchange=()=>{row.checked=check.checked;this.persist();};label.appendText(' '+row.text);
      this.button(options,'查看 '+row.source.label,()=>this.host.enterMaterial(m,row.source.locator));
    }
    this.button(card,'保存 Literature',async()=>{
      const id=d.entryId;
      if(this.saving.has(id))return;
      this.saving.add(id);
      try{
        const status=await saveReadingDraft(d,m,entry=>this.host.storeEntry(entry));
        if(this.current===m.id)this.status=status;
      }catch(error){
        if(this.current===m.id&&error instanceof Error)this.status=error.message;
        throw error;
      }finally{
        this.saving.delete(id);
        this.persist(m.id);
        if(this.current===m.id)this.render();
      }
    },!!this.running).addClass('mod-cta');
    this.button(el,'从已有 Literature 选一条',()=>this.host.chooseReading(m.id));
    const related=el.createEl('details',{cls:'lw-other-tools'});
    related.createEl('summary',{text:'跨材料观点'});related.open=!!d.relation||!!d.permanent;
    this.button(related,'查找相关旧观点',()=>this.run('link',m,d),!!this.running);
    if(d.relation) related.createEl('p',{text:d.relation});
    for(const v of d.views){
      const title=this.host.materials().find(m=>m.id===v.materialId)?.title??v.path.split('/').pop()?.replace(/\.md$/i,'');
      this.button(related,(title?'《'+title+'》 · ':'')+v.text,()=>this.host.openView(v));
    }
    if(d.views.length){
      this.button(related,'略过这些关联',()=>{d.views=[];d.relation='';d.reply='';d.permanent='';this.render();});
      if(!/[?？]/.test(d.relation??'')) related.createEl('p',{text:'这些旧观点和你这次的判断在哪里相符，又有哪些不同？'});
      this.input(related,'我的回应',d.reply,v=>{d.reply=v;d.permanent='';});
      this.button(related,'根据回应拟草稿',()=>this.run('draft',m,d),!!this.running);
    }
    if(d.permanent){
      this.input(related,'永久笔记标题（同名则追加）',d.title,v=>d.title=v);
      this.input(related,'可编辑草稿',d.permanent,v=>d.permanent=v);
      this.button(related,'确认保存永久笔记',async()=>{
        if(!d.reply.trim()) throw Error('请先回应本轮关联。');
        if(d.linkedThought!==(d.thought||d.savedView?.text||'').trim()) throw Error('本轮的想法已更改，请重新查找相关旧观点。');
        const refs=d.savedView && d.savedView.text===(d.thought.trim()||d.savedView.text)?[d.savedView,...d.draftViews]:d.draftViews;
        await this.host.storePermanent(d.title,d.permanent,refs,d.permanentId);d.permanent='';d.reply='';d.views=[];d.relation='';this.status='已保存永久笔记';this.render();
      });
      this.button(related,'放弃草稿',()=>{d.permanent='';this.render();});
    }
    if(this.running)this.button(el,'停止本轮',()=>this.running?.abort());
    el.createEl('p',{text:this.status,attr:{role:'status'}});
  }
  private async run(mode:Exclude<StudyMode,'explain'>,m:Material,d:ReadingDraft) {
    if(this.running)return;
    const question=(d.thought||d.savedView?.text||'').trim() || (mode==='facts'?'提取重要数字与条件。':'');
    if(!question)throw Error('请先写一个问题或自己的想法。');
    if(mode==='draft'&&d.linkedThought!==question)throw Error('本轮的想法已更改，请重新查找相关旧观点。');
    if(mode==='draft'&&!d.reply.trim())throw Error('请先写下你对这条联系的回应。');
    const ctl=new AbortController();this.running=ctl;this.status='DSH 正在处理…';this.render();
    const revision=studyRequestVersion(d,mode),reply=d.reply,selectedRefs=d.views.map(v=>v.id);
    const stillCurrent=()=>{
      if(ctl.signal.aborted||this.current!==m.id)return false;
      if(studyRequestVersion(d,mode)===revision)return true;
      this.status='阅读内容或草稿已变化。已保留现在的编辑，可按新内容重新运行。';return false;
    };
    try{
      const selected=this.host.currentSelection();
      const clips=d.chapterMode?[]:d.clips.length?d.clips:selected?.materialId===m.id&&selected.excerpt?[selected]:[];
      const context:StudyContext=await this.host.studyContext(m.id,clips,d.chapterMode?d.chapter:'',mode==='link'||mode==='draft');
      if(!stillCurrent())return;
      if(!context.evidence.length&&mode==='facts')throw Error('请圈选可读原文，或勾选“在所选章节中查找”。扫描版 PDF 可先做 OCR。');
      const proposal:Suggestion=await this.host.runStudyTurn({...context,mode,question,reply,selectedRefs},ctl.signal);
      if(!stillCurrent())return;
      if(mode==='facts'){d.factReview=true;d.factRows=proposal.facts.map(f=>({text:f.quote,source:context.evidence.find(e=>e.id===f.sourceId)!,checked:false}));}
      if(mode==='link'){d.linkedThought=question;d.relation=proposal.text;d.views=proposal.refs.map(id=>context.views.find(v=>v.id===id)!);d.reply='';d.permanent='';}
      if(mode==='draft'){d.draftViews=d.views.filter(v=>proposal.refs.includes(v.id));d.permanent=proposal.text;d.permanentId=newDraftId();}
      this.status=mode==='facts'?proposal.text:'本轮已完成';
    }catch(e){this.status=ctl.signal.aborted?'已停止':String(e);if(!ctl.signal.aborted)new Notice(this.status,9000);}
    finally{this.running=undefined;this.render();}
  }
}
