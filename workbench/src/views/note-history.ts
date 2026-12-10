import { Modal, Notice, type App } from "obsidian";
import { canUndoRow, changedLines, journalSummary, type NoteJournal } from "../core/note-journal";
import type { RecallRecord } from "../core/vault-recall";

export class NoteHistory extends Modal {
  constructor(app:App,private journal:NoteJournal,private pathFilter:string|undefined,private records:()=>Promise<RecallRecord[]>,
    private openNote:(r:RecallRecord)=>Promise<void>,private changed:()=>void){super(app);}
  async onOpen(){
    this.titleEl.setText("操作回放");
    const root=this.contentEl;root.empty();
    const [rows,notes]=await Promise.all([this.journal.list(this.pathFilter),this.records()]);
    const byId=new Map(notes.map(n=>[n.id,n]));
    const note=(el:HTMLElement,id:string,title?:string,detail?:string,version?:string)=>{
      const n=byId.get(id);
      const label=[title??n?.title??id,detail,version&&n?.version&&version!==n.version?"当前笔记已修改":""].filter(Boolean).join(" · ");
      if(!n){el.createEl("span",{text:label+"（原记录已移走）"});return;}
      el.createEl("button",{text:label}).onclick=()=>void this.openNote(n);
    };
    if(!rows.length)root.createEl("p",{text:"这里会保留工作台完成的笔记改动。"});
    for(const r of rows){
      const box=root.createEl("details"), summary=box.createEl("summary");
      const status=journalSummary(r);
      summary.setText(status+" · "+r.path+" · "+new Date(r.time).toLocaleString());
      const trace=r.trace, recorded=new Map(trace?.notes?.map(n=>[n.id,n]));
      for(const s of trace?.searches??[]){
        const p=box.createEl("p",{text:"本轮搜索「"+s.query+"」的候选 "});s.ids.forEach(id=>note(p,id,recorded.get(id)?.title));
      }
      if(trace?.read.length){
        // Legacy read IDs were also used for records selected by hand.
        const captured=trace.read.every(id=>recorded.get(id)?.readExcerpt!==undefined);
        const p=box.createEl("p",{text:captured?"本轮实际读取 ":"关联记录（旧回放） "});
        for(const id of trace.read){
          const saved=recorded.get(id);
          // Older journals captured a file prefix, which cannot establish which page was read.
          const detail=[captured&&trace.partial?.some(n=>n.id===id)?"部分读取":"",saved?.readExcerpt].filter(Boolean).join(" · ");
          note(p,id,saved?.title,detail,saved?.version);
        }
      }
      for(const part of trace?.propertyReads??[]){
        const p=box.createEl("p",{text:"本轮读取属性 "});
        note(p,part.id,recorded.get(part.id)?.title,part.name+" · "+(part.start+1)+"–"+part.end+" / "+part.totalLength,part.version);
      }
      for(const q of trace?.quoteReads??[]){
        const p=box.createEl("p",{text:"本轮读取已保存摘录 "});
        const detail="摘录 "+q.number+" · "+(q.start+1)+"–"+q.end+" / "+q.totalLength+(q.excerpt?" · "+q.excerpt:"");
        note(p,q.id,recorded.get(q.id)?.title,detail,q.version);
      }
      if(trace?.selected?.length){
        const p=box.createEl("p",{text:"手动选用 "});
        trace.selected.forEach(id=>note(p,id,recorded.get(id)?.title));
      }
      for(const f of r.files){
        box.createEl("h4",{text:f.path});
        const diff=changedLines(f.before??"",f.after??"");
        box.createEl("small",{text:"从第 "+diff.line+" 行开始"});
        if(diff.removed)box.createEl("pre",{text:"修改前\n"+diff.removed});
        if(diff.added)box.createEl("pre",{text:"修改后\n"+diff.added});
      }
      if(canUndoRow(r)){
        const button=box.createEl("button",{text:"撤销本次写入"});
        button.onclick=async()=>{button.disabled=true;try{await this.journal.undo(r.id);this.changed();await this.onOpen();}catch(e){new Notice(String(e));button.disabled=false;}};
      }
    }
  }
}
