import { createHash, randomUUID } from "node:crypto";
import { parseDocument, isMap } from "yaml";
import { safeName } from "./file-names";
import { readIdeas } from "./idea";
import { ensureAnchor } from "./learning-notes";
import { basisLinkResolver, type RecallRecord } from "./vault-recall";
import { markdownBodySyntax } from "./markdown-body-links";
import type {RecallReceipt} from "./learning-agent";

export type NoteProperty = string | number | boolean | string[] | null;
export interface OperationNote {id:string;title:string;version?:string;readExcerpt?:string}
export interface NoteChangeRequest {
  op: "create" | "update"; kind: "permanent" | "ordinary";
  title?: string; body?: string; targetId?: string; version?: string; operationId?: string; versions?:Record<string,string>;
  append?: string; replace?: {before:string;after:string};
  properties?: Record<string,NoteProperty>; addBasis?: string[]; removeBasis?: string[];
  addLinks?: string[]; removeLinks?: string[];
  trace?: RecallReceipt & {selected?:string[];notes?:OperationNote[]};
}
export interface NoteChangePreview { id:string; path:string; before:string; after:string; request:NoteChangeRequest; block?:string }
export interface NoteChangeReceipt { id:string; path:string; summary:string; block?:string; undone?:boolean; unchanged?:boolean; undoable?:boolean }
export interface FileChange { path:string; before:string|null; after:string|null }
export interface PlannedChange {preview:NoteChangePreview; files:FileChange[]; sources:{path:string;version:string}[]}
export const noteVersion=(text:string)=>createHash("sha256").update(text).digest("hex");
export function newPath(title:string,kind:NoteChangeRequest["kind"]) {
  const name=title.trim().replace(/\.md$/iu,"");
  if(!name || name.startsWith(".") || name!==safeName(name) || /[\[\]#^]/u.test(name)) throw Error("请使用不含路径或链接标记的笔记标题。");
  return (kind==="permanent"?"永久笔记/":"")+name+".md";
}
export function noteProperties(text:string):Record<string,NoteProperty>|undefined {
  const header=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if(!header)return;
  try{
    const doc=parseDocument(header[1]);
    if(doc.errors.length||!isMap(doc.contents))return;
    const values=doc.toJS({maxAliasCount:50});
    const props=Object.entries(values).filter(([,v])=>v===null||["string","number","boolean"].includes(typeof v)||Array.isArray(v)&&v.every(s=>typeof s==="string"));
    return Object.fromEntries(props) as Record<string,NoteProperty>;
  }catch{return;}
}
function changeProperties(text:string, properties?:Record<string,NoteProperty>) {
  if(!properties || !Object.keys(properties).length)return text;
  const front=/^---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m;
  const match=front.exec(text);
  const header=match?.index===0?match:undefined;
  if(/^---\r?\n/.test(text)&&!header)throw Error("属性区没有结束标记。");
  const doc=parseDocument(header?.[1]||"{}");
  if(doc.errors.length || (doc.contents && !isMap(doc.contents)))throw Error("属性区需要先在笔记中校正。");
  for(const [name,value] of Object.entries(properties)){
    if(!name.trim() || /[\r\n]/u.test(name) || ["__proto__","constructor","prototype","material_id"].includes(name)) throw Error("这个属性名不可修改。");
    if(value===null)doc.delete(name);
    else {
      if(!["string","number","boolean"].includes(typeof value) && !(Array.isArray(value)&&value.every(v=>typeof v==="string")))throw Error("属性值无效。");
      doc.set(name,value);
    }
  }
  const body=header?text.slice(header[0].length):text;
  const eol=text.includes("\r\n")?"\r\n":"\n";
  const yaml=doc.toString({...(header?{}:{collectionStyle:"block" as const}),lineWidth:0}).trimEnd().replace(/\r?\n/g,eol);
  return "---"+eol+yaml+eol+"---"+eol+body;
}
function uniqueReplace(text:string,before:string,after:string){
  const at=text.indexOf(before);
  if(!before || at<0 || text.indexOf(before,at+before.length)>=0)throw Error("指定文字没有唯一匹配，请重新选择段落。");
  return text.slice(0,at)+after+text.slice(at+before.length);
}
const linkPattern=/\[\[([^\[\]|\r\n]+)(?:\|[^\]\r\n]*)?\]\]/g;
type Dest={key:string;link:string};
function links(text:string, additions:Dest[], removals:Dest[], resolve:(raw:string)=>string|undefined, separator:string){
  if(!additions.length&&!removals.length)return text;
  const remove=new Set(removals.map(x=>x.key));
  const prose=separator==="\n\n"?markdownBodySyntax(text):undefined;
  const existing=new Set<string>();
  const strip=(part:string)=>part.replace(linkPattern,(whole,raw:string,offset:number)=>{
    if(prose&&!prose.offsets.has(offset))return whole;
    const key=resolve(raw);
    if(key && remove.has(key))return "";
    if(key)existing.add(key);
    return whole;
  });
  let result=text;
  if(remove.size && separator===" · "){
    // Only dots between complete links separate basis entries. Keep handwritten labels and delimiters verbatim.
    const parts=text.split(/(?<=\]\])([ \t]*·[ \t]*)(?=\[\[)/);
    result="";
    for(let i=0;i<parts.length;i+=2){
      const kept=strip(parts[i]);if(kept.trim())result+=(result?parts[i-1]:"")+kept;
    }
  }else result=strip(text);
  const add=additions.filter(x=>{if(existing.has(x.key))return false;existing.add(x.key);return true;});
  if(add.length){
    if(prose){
      if(prose.openBlock)throw Error("笔记末尾有未闭合的属性区、代码块或注释。请先关闭后再添加链接。");
      const eol=text.includes("\r\n")?"\r\n":"\n",gap=eol+eol;
      if(result&&!result.endsWith(gap))result+=result.endsWith(eol)?eol:gap;
      result+=add.map(x=>x.link).join(gap);
    }else result=[result.trimEnd(),...add.map(x=>x.link)].filter(Boolean).join(separator);
  }
  return result;
}
export async function planNoteChange(req:NoteChangeRequest, records:RecallRecord[], read:(path:string)=>Promise<string|null>,
  resolveFile:(name:string,from:string)=>string|undefined, markdownPaths?:()=>string[]):Promise<PlannedChange>{
  if(!["ordinary","permanent"].includes(req.kind)||!["create","update"].includes(req.op))throw Error("未知的笔记操作。");
  const byId=new Map(records.map(r=>[r.id,r]));
  const get=(id:string)=>{const r=byId.get(id);if(!r)throw Error("笔记已移走或删除，请重新查找。");return r;};
  const target=req.op==="update"?get(req.targetId??""):undefined;
  if(target && target.kind!==req.kind)throw Error("目标类型已变化。");
  const path=target?.path??newPath(req.title??"",req.kind);
  const contents=new Map<string,FileChange>();
  const load=async(p:string)=>{let f=contents.get(p);if(!f){const s=await read(p);f={path:p,before:s,after:s};contents.set(p,f);}return f;};
  const file=await load(path);
  if(target && (file.before===null || !req.version || noteVersion(file.before)!==req.version))throw Error("目标已变化，请重新读取后再修改。");
  if(!target && file.before!==null && req.kind==="ordinary")throw Error("同名笔记已存在，请选中它再修改。");
  if(!target && !req.body?.trim())throw Error("请提供笔记正文。");
  const id=req.operationId??randomUUID();
  if(!/^[\w-]{1,100}$/.test(id))throw Error("操作标识无效。");
  const block=req.kind==="permanent"?(target?.address.block??(target?"idea-"+target.id:/^(?:ann|idea)-/.test(id)?id:"idea-"+id)):undefined;
  const sourceVersions=new Map<string,string>();
  const dest=async(r:RecallRecord,asBasis:boolean,anchor:boolean):Promise<Dest>=>{
    if(asBasis && r.kind!=="literature")throw Error("请选择 Literature 条目作为依据。");
    if(/[\[\]#|\r\n]/.test(r.path))throw Error("此文件名无法生成无歧义的内部链接。");
    const f=await load(r.path);
    const version=req.versions?.[r.id]??r.version;
    if(f.before===null || (version && noteVersion(f.before)!==version))throw Error("引用的来源已变化，请重新检索。");
    sourceVersions.set(r.path,noteVersion(f.before));
    let bid=r.address.block??r.address.entryId;
    if(r.kind==="literature" && !bid && r.address.text)bid=r.id;
    if(r.kind==="literature" && bid && anchor){
      f.after=ensureAnchor(f.after!,{path:r.path,id:bid,materialId:r.address.materialId??"",text:r.text||r.quotes[0]||"",anchored:!!r.address.block});
    }
    if(asBasis && !bid)throw Error("阅读记录缺少可定位的块。");
    const fragment=bid?"#^"+bid:"";
    const label=(r.text||r.quotes[0]||r.title).replace(/[\[\]|\r\n]/g," ").slice(0,48);
    return {key:r.path+fragment,link:"[["+r.path.replace(/\.md$/i,"")+fragment+"|"+label+"]]"};
  };
  const collect=async(ids:string[]|undefined,basis:boolean,anchor:boolean)=>{
    const result:Dest[]=[];
    for(const item of new Set(ids??[]))result.push(await dest(get(item),basis,anchor));
    return result;
  };
  const added=await collect(req.addBasis,true,true),removed=await collect(req.removeBasis,true,false);
  const addedLinks=await collect(req.addLinks,false,true),removedLinks=await collect(req.removeLinks,false,false);
  let lookup:ReturnType<typeof basisLinkResolver>|undefined;
  const resolveHere=(raw:string)=>{
    lookup??=basisLinkResolver(markdownPaths?.()??[...new Set(records.map(r=>r.path))],resolveFile);
    const hash=raw.indexOf("#"),name=(hash<0?raw:raw.slice(0,hash)).trim();
    const resolved=name?lookup(name,path):path;
    return resolved && resolved+(hash<0?"":raw.slice(hash));
  };
  let out=file.after??"";
  if(req.kind==="permanent"){
    if(req.replace||req.append)throw Error("永久观点请按所选块提交新的判断。");
    let idea=target?readIdeas(out,path).find(x=>x.id===block):undefined;
    if(target&&!idea){
      // Adopt exactly one legacy paragraph on first explicit revision.
      const para=target.text.trim(),at=out.indexOf(para);
      if(!para||at<0||out.indexOf(para,at+para.length)>=0||(at>0&&out[at-1]!=="\n"))throw Error("手写观点已变化或有多处匹配，请在原卡标明目标。");
      const rest=out.slice(at+para.length), eol=out.includes("\r\n")?"\r\n":"\n";
      const suffix=/^(?:[ \t]+|(?:\r?\n){1,2})\^([\w-]+)(?=\r?\n|$)/.exec(rest);
      if(suffix && suffix[1]!==block || !suffix && !/^(?:\r?\n|$)/.test(rest))throw Error("手写观点定位不唯一。");
      let end=at+para.length+(suffix?.[0].length??0);
      const oldBasis=/^(?:\r?\n){1,2}依据[：:] *([^\r\n]*)/.exec(out.slice(end));
      end+=oldBasis?.[0].length??0;
      const text=para.replace(/\s*\r?\n\s*/g," "),basis=oldBasis?.[1]??"";
      const adopted=[text+" ^"+block,"","依据："+basis,"<!-- learning-draft:"+block+" -->"].join(eol);
      out=out.slice(0,at)+adopted+out.slice(end);
      idea={id:block!,path,text,basis};
    }
    if(!target&&readIdeas(out,path).some(x=>x.id===block))throw Error("此观点已经保存。");
    const body=(req.body??idea?.text??"").trim().replace(/\s*\r?\n\s*/g," ");
    if(!body)throw Error("观点不能为空。");
    const basis=links(idea?.basis??"",added,removed,resolveHere," · ");
    const eol=out.includes("\r\n")?"\r\n":"\n";
    const md=(s:string,b:string)=>[s+" ^"+block,"","依据："+b,"<!-- learning-draft:"+block+" -->"].join(eol);
    if(idea){
      if(idea.text!==body||idea.basis!==basis){
        const history=["> [!info]- 修订前的判断","> "+idea.text,">","> 当时的依据："+idea.basis].join(eol);
        out=uniqueReplace(out,md(idea.text,idea.basis),md(body,basis)+eol+eol+history);
      }
    }else out=(out.trimEnd()||"# "+req.title)+eol+eol+md(body,basis)+eol;
  }else{
    if(added.length||removed.length)throw Error("普通笔记请使用普通链接。");
    if(!target)out=req.body!.trimEnd()+"\n";
    else if(req.body!==undefined)throw Error("修改普通笔记请选择要替换的段落，或追加文字。");
    if(req.replace)out=uniqueReplace(out,req.replace.before,req.replace.after);
    if(req.append?.trim())out=out.trimEnd()+"\n\n"+req.append.trim()+"\n";
  }
  if(addedLinks.length||removedLinks.length){
    // Keep general references outside the managed viewpoint and its historical evidence.
    if(req.kind==="permanent"){
      const re=/^相关笔记：([^\r\n]*)$/m, section=re.exec(out);
      const next=links(section?.[1]??"",addedLinks,removedLinks,resolveHere," · ");
      out=section?out.replace(re,()=>next?"相关笔记："+next:""):out.trimEnd()+(next?"\n\n相关笔记："+next:"")+"\n";
    }else out=links(out,addedLinks,removedLinks,resolveHere,"\n\n");
  }
  file.after=changeProperties(out,req.properties);
  return {preview:{id,path,before:file.before??"",after:file.after,request:req,block},files:[...contents.values()].filter(f=>f.before!==f.after).sort((a,b)=>Number(a.path===path)-Number(b.path===path)),sources:[...sourceVersions].map(([path,version])=>({path,version}))};
}
