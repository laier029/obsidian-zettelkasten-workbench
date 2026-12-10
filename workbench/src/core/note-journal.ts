import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { noteVersion, type FileChange, type NoteChangePreview, type NoteChangeReceipt, type NoteChangeRequest, type PlannedChange } from "./note-actions";

export interface JournalRow {
  id:string; path:string; block?:string; time:string; status:"pending"|"applied"|"undoing"|"undone"|"failed";
  files:FileChange[]; summary:string; trace:NoteChangeRequest["trace"]; key:string;
  undoScope?:"target";
}
export interface NoteFiles {
  read(path:string):Promise<string|null>;
  swap(path:string,expected:string|null,next:string|null):Promise<void>;
}
export function canUndoRow(row:JournalRow):boolean {
  return row.status==="applied"&&row.files.some(f=>f.path===row.path);
}
export function journalSummary(row:JournalRow):string {
  if(row.status==="applied")return canUndoRow(row)?row.summary:"已为引用的 Literature 建立块标识。";
  if(row.status==="undone"){
    return row.undoScope==="target"&&row.files.some(f=>f.path!==row.path)
      ?"已撤销目标笔记的改动，保留 Literature 的块标识。":"已撤销";
  }
  return row.status==="failed"?"未完成":"待核对";
}
function transitionFiles(row:JournalRow,undo:boolean){
  if(!undo)return row.files;
  // Secondary file changes publish stable Literature anchors. After a successful
  // commit other cards (including handwritten notes) can already point to them.
  // An older, interrupted undo must recover using the rule that originally ran.
  return row.undoScope==="target"?row.files.filter(f=>f.path===row.path):[...row.files].reverse();
}
export function changedLines(before:string,after:string):{line:number;removed:string;added:string}{
  const a=before.split(/\r?\n/), b=after.split(/\r?\n/);
  let start=0, end=0;
  while(start<a.length && start<b.length && a[start]===b[start])start++;
  while(end<a.length-start && end<b.length-start && a[a.length-1-end]===b[b.length-1-end])end++;
  return {line:start+1,removed:a.slice(start,a.length-end).join("\n"),added:b.slice(start,b.length-end).join("\n")};
}
export class NoteJournal {
  private queue:Promise<unknown>=Promise.resolve();
  private previews=new Map<string,PlannedChange>();
  constructor(private directory:string,private files:NoteFiles){}
  stage(plan:PlannedChange){
    this.previews.set(plan.preview.id,plan);
    if(this.previews.size>150)this.previews.delete(this.previews.keys().next().value!);
    return plan.preview;
  }
  hasPreview(id:string){return this.previews.has(id);}
  private serial<T>(fn:()=>Promise<T>):Promise<T>{
    const run=this.queue.then(fn,fn);this.queue=run.catch(()=>{});return run;
  }
  private filename(id:string){
    if(!/^[\w-]{1,100}$/.test(id))throw Error("无效的操作编号。");
    return join(this.directory,id+".json");
  }
  private async save(row:JournalRow){
    await mkdir(this.directory,{recursive:true});
    const file=this.filename(row.id),temp=file+"."+randomUUID()+".tmp";
    await writeFile(temp,JSON.stringify(row),{mode:0o600});await rename(temp,file);
  }
  private async row(id:string):Promise<JournalRow|null>{
    try{return JSON.parse(await readFile(this.filename(id),"utf8"));}
    catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return null;throw e;}
  }
  async status(id:string){return (await this.row(id))?.status;}
  async list(path?:string):Promise<JournalRow[]>{
    let names:string[];
    try{names=await readdir(this.directory);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
    const rows=await Promise.all(names.filter(n=>n.endsWith(".json")).map(n=>this.row(n.slice(0,-5))));
    return rows.filter((r):r is JournalRow=>!!r && (!path||r.files.some(f=>f.path===path))).sort((a,b)=>b.time.localeCompare(a.time));
  }
  async recover(){
    await this.serial(async()=>{
      for(const row of await this.list()){
        if(row.status!=="pending"&&row.status!=="undoing")continue;
        const undo=row.status==="undoing";
        const files=transitionFiles(row,undo);
        const now=await Promise.all(files.map(f=>this.files.read(f.path)));
        const done=files.every((f,i)=>now[i]===(undo?f.before:f.after));
        if(done)row.status=undo?"undone":"applied";
        else{
          // Restore only exact intermediate content written by this transaction.
          for(const [i,f] of [...files.entries()].reverse()){
            const changed=undo?f.before:f.after,original=undo?f.after:f.before;
            if(now[i]===changed)await this.files.swap(f.path,changed,original);
          }
          row.status=undo?"applied":"failed";
        }
        await this.save(row);
      }
    });
  }
  apply(preview:NoteChangePreview):Promise<NoteChangeReceipt>{
    return this.serial(async()=>{
      const key=createHash("sha256").update(JSON.stringify(preview.request)).digest("hex");
      const previous=await this.row(preview.id);
      if(previous){
        if(previous.status==="applied"&&previous.key===key)return this.receipt(previous);
        throw Error("该操作已处理，请重新读取当前笔记。");
      }
      const plan=this.previews.get(preview.id);
      if(!plan||plan.preview.after!==preview.after || plan.preview.path!==preview.path || JSON.stringify(plan.preview.request)!==JSON.stringify(preview.request))throw Error("草稿已过期，请重新预览。");
      for(const source of plan.sources){
        const text=await this.files.read(source.path);
        if(text===null||noteVersion(text)!==source.version)throw Error("依据已变化，请重新读取。");
      }
      for(const f of plan.files)if(await this.files.read(f.path)!==f.before)throw Error("目标已变化，请重新打开变更。");
      if(!plan.files.length)return {id:preview.id,path:preview.path,block:preview.block,unchanged:true,summary:"内容相同，笔记已是当前版本"};
      const row:JournalRow={id:preview.id,path:preview.path,block:preview.block,time:new Date().toISOString(),status:"pending",
        files:plan.files,summary:plan.files.find(f=>f.path===preview.path)?.before===null?"已新建":"已更新",trace:plan.preview.request.trace,key};
      await this.save(row);
      await this.transition(row,false);
      this.previews.delete(row.id);return this.receipt(row);
    });
  }
  private receipt(r:JournalRow):NoteChangeReceipt{return {id:r.id,path:r.path,block:r.block,summary:journalSummary(r),undone:r.status==="undone",undoable:canUndoRow(r)};}
  async undo(id:string){
    return this.serial(async()=>{
      const r=await this.row(id);
      if(r?.status==="undone")return this.receipt(r);
      if(!r||r.status!=="applied")throw Error("这次操作已经撤销或未完成。");
      r.undoScope="target";
      const targets=transitionFiles(r,true);
      if(!targets.length)throw Error("此次只建立了 Literature 块标识，没有可撤销的目标改动。");
      for(const f of targets)if(await this.files.read(f.path)!==f.after)throw Error("笔记后来又被修改，未执行撤销。请在回放中核对差异。");
      r.status="undoing";await this.save(r);await this.transition(r,true);
      return this.receipt(r);
    });
  }
  private async transition(r:JournalRow,undo:boolean){
    const changed:FileChange[]=[];
    try{
      for(const f of transitionFiles(r,undo)){
        const from=undo?f.after:f.before,to=undo?f.before:f.after;
        await this.files.swap(f.path,from,to);changed.push(f);
        if(await this.files.read(f.path)!==to)throw Error("写入后文件已变化，请核对回放。");
      }
    }catch(error){
      for(const f of changed.reverse()){
        const from=undo?f.before:f.after,to=undo?f.after:f.before;
        if(await this.files.read(f.path)===from)await this.files.swap(f.path,from,to);
      }
      r.status=undo?"applied":"failed";await this.save(r);throw error;
    }
    r.status=undo?"undone":"applied";await this.save(r);
  }
}
