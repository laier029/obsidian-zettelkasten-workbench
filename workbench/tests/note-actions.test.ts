import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planNoteChange,noteVersion,noteProperties,type NoteChangeRequest } from "../src/core/note-actions";
import { NoteJournal } from "../src/core/note-journal";
import { readIdeas } from "../src/core/idea";
import { appendEntry, readingCards } from "../src/core/learning-notes";
import type {RecallRecord} from "../src/core/vault-recall";
import {ChatController} from "../src/core/chat";
import {explicitChange} from "../../learning-agent/note-changes.mjs";
import {modelConnection} from "../../learning-agent/connection.mjs";
const resolve=(raw:string)=>raw.replace(/^(.*?)(?=#|$)/,p=>p.endsWith(".md")?p:p+".md");

test("a bounded property read still permits a literal tag addition against the complete versioned file",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"lw-complete-tags-"));t.after(()=>rm(dir,{recursive:true,force:true}));
  const old=Array.from({length:3000},(_,i)=>"自由标签"+i);
  const original="---\ntags: "+JSON.stringify(old)+"\n自定义: 保留\n---\n我的研究记录。";
  const path="合成笔记.md",tags=[...old,"新标签"];
  const record:RecallRecord={id:"O",kind:"ordinary",title:"合成笔记",text:original,path,address:{path},quotes:[],basis:[],origins:[],
    version:noteVersion(original),properties:noteProperties(original)};
  const req:NoteChangeRequest={op:"update",kind:"ordinary",targetId:record.id,version:record.version,properties:{tags}};
  assert.equal(explicitChange("请在合成笔记添加标签“新标签”。",req,[record]),true);
  let file=original;
  const storage={read:async()=>file,swap:async(_p:string,b:string|null,a:string|null)=>{assert.equal(file,b);assert.ok(a);file=a;}};
  const journal=new NoteJournal(dir,storage);
  const saved=await journal.apply(journal.stage(await planNoteChange(req,[record],storage.read,resolve)));
  assert.deepEqual(noteProperties(file),{tags,自定义:"保留"});
  assert.ok(file.endsWith("我的研究记录。"));
  await journal.undo(saved.id);assert.equal(file,original);
});

test("chat previews swapped link endpoints and commits the correctly directed link to one Markdown file",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"lw-link-direction-"));t.after(()=>rm(dir,{recursive:true,force:true}));
  const files=new Map([["甲页.md","# 甲页\n"],["乙页.md","# 乙页\n"]]);
  const storage={read:async(path:string)=>files.get(path)??null,swap:async(path:string,expected:string|null,next:string|null)=>{
    assert.equal(files.get(path),expected);assert.ok(next);files.set(path,next);
  }};
  const journal=new NoteJournal(dir,storage);
  const notes:RecallRecord[]=[...files].map(([path,text])=>({id:path,title:path.slice(0,-3),kind:"ordinary",path,text,
    address:{path},version:noteVersion(text),quotes:[],origins:[],basis:[]}));
  const [a,b]=notes;
  let reverse=true;
  const chat=new ChatController({active:"",conversations:[]},async()=>{},async turn=>{
    const [owner,linked]=reverse?[b,a]:[a,b];
    const request:NoteChangeRequest={op:"update",kind:"ordinary",targetId:owner.id,version:owner.version,addLinks:[linked.id]};
    return {answer:"已准备",read:[],noteRequests:[{request,direct:explicitChange(turn.question,request,notes)}]};
  },undefined,{prepare:async req=>journal.stage(await planNoteChange(req,notes,storage.read,resolve)),
    apply:p=>journal.apply(p),undo:r=>journal.undo(r.id),async history(){}});
  const session=await chat.create(modelConnection("api","https://example.com/v1","gemini"));
  const q="请给《甲页》添加指向《乙页》的链接。";
  session.draft=q;await chat.send();
  assert.equal(session.turns[0].noteActions![0].state,"preview");
  assert.deepEqual([...files.values()],[a.text,b.text]);
  assert.equal((await journal.list()).length,0);
  reverse=false;session.draft=q;await chat.send();
  assert.equal(session.turns[1].noteActions![0].state,"saved");
  assert.match(files.get(a.path)!,/\[\[乙页[|\]]/);
  assert.equal(files.get(b.path),b.text);
  assert.deepEqual((await journal.list()).map(entry=>entry.path),[a.path]);
});

test("one action edits the specified block and file tags, preserving unrelated YAML and block identities; replay survives restart",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"lw-journal-"));
  try{
    const files=new Map<string,string>();
    const storage={read:async(p:string)=>files.get(p)??null,swap:async(p:string,b:string|null,a:string|null)=>{
      assert.equal(files.get(p)??null,b);if(a===null)files.delete(p);else files.set(p,a);
    }};
    const journal=new NoteJournal(dir,storage);
    const ideaPath="永久笔记/颜色.md";
    const original="---\nlabel: 观点 # 我自己的注释\n---\n# 颜色\n\n保留第一条 ^idea-a\n\n依据：\n<!-- learning-draft:idea-a -->\n\n第二条 ^idea-b\n\n依据：\n<!-- learning-draft:idea-b -->\n";
    const lit=appendEntry("# Literature",{id:"ann-p",materialId:"m",chapter:"1",thought:"",facts:[{text:"17%",locator:{kind:"pdf",path:"a.pdf",page:9,sourceId:"s"}}]});
    assert.deepEqual(readingCards(lit,"m","阅读.md").map(r=>[r.id,r.thought,r.quotes]),[["ann-p","",["17%"]]]);
    files.set(ideaPath,original);files.set("阅读.md",lit);
    const record=(id:string,path:string,kind:RecallRecord["kind"],text:string,block:string):RecallRecord=>({
      id,kind,title:path,text,path,address:{path,block,entryId:kind==="literature"?block:undefined,materialId:"m"},version:noteVersion(files.get(path)!),quotes:text?[]:["17%"],basis:[],origins:[]
    });
    const records=[record("N-p",ideaPath,"permanent","第二条","idea-b"),record("N-l","阅读.md","literature","","ann-p")];
    const req:NoteChangeRequest={op:"update",kind:"permanent",targetId:"N-p",version:records[0].version, properties:{tags:["待复核"]},
      addBasis:["N-l","N-l"],operationId:"op-a",trace:{read:["N-l","N-p"],searches:[]}};
    const prev=journal.stage(await planNoteChange(req,records,storage.read,resolve));
    const receipt=await journal.apply(prev);
    assert.equal((await journal.apply(prev)).id,receipt.id);
    assert.equal(readIdeas(files.get(ideaPath)!,ideaPath)[0].basis,"");
    assert.match(readIdeas(files.get(ideaPath)!,ideaPath)[1].basis,/阅读#\^ann-p/);
    assert.match(files.get(ideaPath)!,/# 我自己的注释/);
    const reopened=new NoteJournal(dir,storage);
    files.set(ideaPath,files.get(ideaPath)!+"后来手写");
    await assert.rejects(reopened.undo(receipt.id),/后来/);
    files.set(ideaPath,prev.after);
    await reopened.undo(receipt.id);
    assert.equal(files.get(ideaPath),original);
    assert.equal((await reopened.list())[0].status,"undone");
  }finally{await rm(dir,{recursive:true,force:true});}
});

test("ordinary replacement must be unique and version checked; independent idea needs no invented evidence",async()=>{
 const raw="---\ntags: [投资]\n---\n一段\n另一段\n一段";
 const record={id:"n",kind:"ordinary",path:"笔记.md",title:"笔记",text:raw,version:noteVersion(raw),address:{path:"笔记.md"},quotes:[],origins:[],basis:[]} as RecallRecord;
 const r:NoteChangeRequest={op:"update",kind:"ordinary",targetId:"n",version:record.version,replace:{before:"一段",after:"新段"}};
 await assert.rejects(planNoteChange(r,[record],async()=>raw,resolve),/唯一/);
 await assert.rejects(planNoteChange({...r,version:"stale"},[record],async()=>raw,resolve),/已变化/);
 const result=await planNoteChange({...r,replace:{before:"另一段",after:"新段"}},[record],async()=>raw,resolve);
 assert.equal(result.preview.after,raw.replace("另一段","新段"));
 const created=await planNoteChange({op:"create",kind:"permanent",title:"自省",body:"我还记得。"},[],async()=>null,resolve);
 assert.equal(readIdeas(created.preview.after,created.preview.path)[0].basis,"");
});

test("removing one adopted block preserves a handwritten ambiguous shortcut and the neighboring block with the same label; undo restores the bytes",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"lw-remove-basis-"));t.after(()=>rm(dir,{recursive:true,force:true}));
  const first="第一册/Literature.md",second="第二册/Literature.md",path="永久笔记/两次观察.md";
  const firstRaw="第一段 ^ann-first\n\n第二段 ^ann-next\n",secondRaw="另一册 ^ann-first\n";
  const wanted="[[第一册/Literature#^ann-first|观察·结果]]",neighbor="[[第一册/Literature#^ann-next|观察·结果]]";
  const ambiguous="[[Literature#^ann-first|观察·结果]]",obsolete="[[旧目录/Literature#^ann-first|搬移前的引用]]";
  const original="# 两次观察\n\n各次观察要分开。 ^idea-claim\n\n依据："+[wanted,neighbor,ambiguous,obsolete].join(" · ")+"\n<!-- learning-draft:idea-claim -->\n";
  const files=new Map([[path,original],[first,firstRaw],[second,secondRaw]]);
  const storage={read:async(p:string)=>files.get(p)??null,swap:async(p:string,expected:string|null,next:string|null)=>{
    assert.equal(files.get(p),expected);assert.ok(next);files.set(p,next);
  }};
  const record=(id:string,kind:RecallRecord["kind"],p:string,block:string,text:string):RecallRecord=>({
    id,kind,title:p,path:p,text,address:{path:p,block},version:noteVersion(files.get(p)!),quotes:[],basis:[],origins:[]
  });
  const card=record("C","permanent",path,"idea-claim","各次观察要分开。");
  const a=record("A","literature",first,"ann-first","第一段"),b=record("B","literature",first,"ann-next","第二段");
  const notes=[card,a,b]; // The same-name file exists in the vault even if this turn did not read it.
  const native=(raw:string)=>{
    const [name,fragment]=raw.split("#");
    const p=(name==="Literature"||name==="旧目录/Literature")?first:[first,second].find(p=>p===name+".md");
    return p && (fragment?p+"#"+fragment:p);
  };
  const input:NoteChangeRequest={op:"update",kind:"permanent",targetId:card.id,version:card.version,removeBasis:[a.id]};
  const journal=new NoteJournal(dir,storage);
  const paths=()=>[...files.keys()];
  const saved=await journal.apply(journal.stage(await planNoteChange(input,notes,storage.read,native,paths)));
  const [current]=readIdeas(files.get(path)!,path);
  assert.equal(current.basis,[neighbor,ambiguous,obsolete].join(" · "));
  assert.equal(files.get(first),firstRaw);assert.equal(files.get(second),secondRaw);
  assert.ok((await journal.undo(saved.id)).undone);
  assert.equal(files.get(path),original);
  const ordinaryPath="手写比较.md",prose="第一次："+wanted+"\n第二次："+neighbor+"\n待核对："+ambiguous+"、"+obsolete;
  files.set(ordinaryPath,prose);
  const ordinary={...card,kind:"ordinary" as const,id:"O",path:ordinaryPath,address:{path:ordinaryPath},text:prose,version:noteVersion(prose)};
  const removeLink:NoteChangeRequest={op:"update",kind:"ordinary",targetId:ordinary.id,version:ordinary.version,removeLinks:[a.id]};
  const receipt=await journal.apply(journal.stage(await planNoteChange(removeLink,[ordinary,a,b],storage.read,native,paths)));
  assert.equal(files.get(ordinaryPath),prose.replace(wanted,""));
  await journal.undo(receipt.id);
  assert.equal(files.get(ordinaryPath),prose);
});

test("ordinary relation edits leave literal examples and attributes intact, and undo restores the original Markdown",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"lw-prose-links-"));t.after(()=>rm(dir,{recursive:true,force:true}));
  const example="[[样本|手写说明]]",source="样本.md",path="格式演示.md";
  const raw=["---",'例子: "'+example+'"',"---","# 格式演示","",'单行 `'+example+'`；同一行有两段 ``含 ` '+example+'``。',
    "```md",example,"```","~~~md",example,"~~~","<!--",example,"-->","%%"+example+"%%","!"+example,"\\"+example].join("\r\n");
  const files=new Map([[source,"样本内容。"],[path,raw]]);
  const storage={read:async(p:string)=>files.get(p)??null,swap:async(p:string,expected:string|null,next:string|null)=>{
    assert.equal(files.get(p),expected);assert.ok(next);files.set(p,next);
  }};
  const journal=new NoteJournal(dir,storage);
  const record=(p:string):RecallRecord=>({id:p,kind:"ordinary",path:p,title:p.slice(0,-3),text:files.get(p)!,address:{path:p},
    version:noteVersion(files.get(p)!),quotes:[],origins:[],basis:[]});
  const edit=async(field:"addLinks"|"removeLinks")=>{
    const owner=record(path),to=record(source);
    const plan=await planNoteChange({op:"update",kind:"ordinary",targetId:owner.id,version:owner.version,[field]:[to.id]},[owner,to],storage.read,resolve);
    return journal.apply(journal.stage(plan));
  };
  const added=await edit("addLinks"),live="[[样本|样本内容。]]";
  assert.equal(files.get(path),raw+"\r\n\r\n"+live);
  assert.ok((await edit("addLinks")).unchanged);
  const removed=await edit("removeLinks");
  assert.equal(files.get(path),raw+"\r\n\r\n");
  await journal.undo(removed.id);assert.equal(files.get(path),raw+"\r\n\r\n"+live);
  await journal.undo(added.id);assert.equal(files.get(path),raw);
  files.set(path,raw+"\r\n\r\n见正文的 "+example+"。 ");
  const handwritten=await edit("removeLinks");
  assert.equal(files.get(path),raw+"\r\n\r\n见正文的 。 ");
  await journal.undo(handwritten.id);
  const before="`"+example+"`",prefix="我采用的记录：";
  files.set(path,prefix+before);
  const owner=record(path),to=record(source);
  const combine=await planNoteChange({op:"update",kind:"ordinary",targetId:owner.id,version:owner.version,
    replace:{before,after:example},addLinks:[to.id]},[owner,to],storage.read,resolve);
  const changed=await journal.apply(journal.stage(combine));
  assert.equal(files.get(path),prefix+example,"the newly edited paragraph already contains the live link");
  await journal.undo(changed.id);assert.equal(files.get(path),prefix+before);
  for(const unfinished of ["---\n键: 值", "正文\n\n```md\n"+example,"正文\n\n<!-- "+example,"正文\n\n%% "+example]){
    files.set(path,unfinished);
    await assert.rejects(edit("addLinks"),/未闭合/);
    assert.equal(files.get(path),unfinished);
  }
});

test("a handwritten permanent paragraph keeps other paragraphs and can be revised again at the same block",async()=>{
 const original="# 两个问题\n\n以前的看法。\n\n下一段保留。\n";
 const record={id:"N-0123456789abcdef",kind:"permanent",path:"永久笔记/手写.md",title:"手写",text:"以前的看法。",address:{path:"永久笔记/手写.md",text:"以前的看法。"},version:noteVersion(original),basis:[],quotes:[],origins:[]} as RecallRecord;
 const req:NoteChangeRequest={op:"update",kind:"permanent",targetId:record.id,version:record.version,body:"今天的看法。"};
 const plan=await planNoteChange(req,[record],async()=>original,resolve);
 const [idea]=readIdeas(plan.preview.after,record.path);
 assert.equal(idea.id,plan.preview.block);
 assert.equal(idea.text,req.body);
 assert.match(plan.preview.after,/下一段保留。/);
 assert.match(plan.preview.after,/> 以前的看法。/);
});

import { indexLiteratureBlocks, literatureRecall, permanentRecall, recallPosition } from "../src/core/vault-recall";
import { ensureAnchor } from "../src/core/learning-notes";
test("first citation of a handwritten Literature paragraph roundtrips with the same record ID",()=>{
 const m={id:"x",title:"书",literaturePath:"x/Literature.md",sources:[],sections:[]};
 const raw="# Literature\n\n## A\n\n这一段有个疑问。";
 const [prior]=literatureRecall(raw,m,()=>null);
 const view={id:prior.id,path:m.literaturePath,materialId:m.id,anchored:false,text:prior.text};
 const updated=ensureAnchor(raw,view);
 const [again]=literatureRecall(updated,m,()=>null);
 assert.equal(again.address.block,prior.id);
 assert.equal(again.id,prior.id);
 assert.equal(ensureAnchor(updated,view),updated);
});

test("adding an anchor and writing its target rolls back together on a failed destination write",async()=>{
 const folder=await mkdtemp(join(tmpdir(),"lw-partial-"));
 try{
   const stored=new Map<string,string>([["literature","old"]]);
   const j=new NoteJournal(folder,{read:async p=>stored.get(p)??null,swap:async(p,b,a)=>{
     if(p==="dest")throw Error("disk full");
     assert.equal(stored.get(p)??null,b);
     if(a===null)stored.delete(p);else stored.set(p,a);
   }});
   const req:NoteChangeRequest={op:"create",kind:"ordinary",title:"dest",body:"new"};
   const preview=j.stage({preview:{id:"failure",path:"dest",before:"",after:"new",request:req},
     files:[{path:"literature",before:"old",after:"anchored"},{path:"dest",before:null,after:"new"}],sources:[]});
   await assert.rejects(j.apply(preview),/disk full/);
   assert.equal(stored.get("literature"),"old");
   assert.equal((await j.list())[0].status,"failed");
 }finally{await rm(folder,{recursive:true,force:true});}
});

for(const laterText of ["","\n后来我又补充了一条观察。\n"]){
test("undoing the first card preserves the second card's Literature link"+(laterText?" after a later source edit":""),async t=>{
 const dir=await mkdtemp(join(tmpdir(),"lw-shared-basis-"));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const material={id:"m",title:"观察",literaturePath:"阅读/Literature.md",sources:[],sections:[]};
 const raw="# 观察 · Literature\n\n## 第一次\n\n先核对两次观察的口径。\n";
 const files=new Map([[material.literaturePath,raw]]);
 const storage={read:async(path:string)=>files.get(path)??null,swap:async(path:string,expected:string|null,next:string|null)=>{
   assert.equal(files.get(path)??null,expected);
   if(next===null)files.delete(path);else files.set(path,next);
 }};
 const journal=new NoteJournal(dir,storage);
 async function saveCard(title:string){
   const source=files.get(material.literaturePath)!;
   const [lit]=literatureRecall(source,material,()=>null);lit.version=noteVersion(source);
   const plan=await planNoteChange({op:"create",kind:"permanent",title,body:title,addBasis:[lit.id]},[lit],storage.read,resolve);
   return journal.apply(journal.stage(plan));
 }
 const first=await saveCard("第一条判断"),second=await saveCard("第二条判断");
 const anchored=files.get(material.literaturePath)!;
 assert.notEqual(anchored,raw);
 files.set(material.literaturePath,anchored+laterText);
 const reopened=new NoteJournal(dir,storage);
 const undone=await reopened.undo(first.id);
 assert.equal(undone.undone,true);
 assert.match(undone.summary,/保留 Literature 的块标识/);
 assert.deepEqual(await reopened.undo(first.id),undone,"retry returns the committed undo receipt");
 const after=files.get(material.literaturePath)!;
 assert.equal(after,anchored+laterText,"surviving card still needs the original anchor");
 assert.equal(files.has(first.path),false);
 const records=literatureRecall(after,material,()=>null);
 const byBlock=new Map<string,RecallRecord|null>();
 indexLiteratureBlocks(byBlock,records,after);
 const [other]=permanentRecall(files.get(second.path)!,second.path,byBlock,name=>name+".md");
 assert.equal(other.basis[0]?.id,records[0].id);
 assert.equal(recallPosition(after,other.basis[0].address).exact,true);
});
}

test("recovery finishes an interrupted target-only undo with the shared anchor intact",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"lw-undo-recovery-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const afterSource="原来记录 ^ann-1\n";
 const current=new Map<string,string>([["阅读.md",afterSource+"额外手写\n"]]);
 const row={id:"op-recover",path:"观点.md",time:new Date().toISOString(),status:"undoing",undoScope:"target",summary:"已新建",key:"key",
   files:[{path:"阅读.md",before:"原来记录\n",after:afterSource},{path:"观点.md",before:null,after:"判断\n"}]};
 await writeFile(join(dir,row.id+".json"),JSON.stringify(row));
 const journal=new NoteJournal(dir,{read:async p=>current.get(p)??null,swap:async()=>{throw Error("already undone");}});
 await journal.recover();
 assert.equal((await journal.list())[0].status,"undone");
 assert.equal(current.get("阅读.md"),afterSource+"额外手写\n");
 assert.equal(current.has("观点.md"),false);
});

test("a half-finished undo from an earlier release recovers under its original all-file scope",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"lw-legacy-undo-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const current=new Map([["阅读.md","原文 ^ann-1"]]);
 const row={id:"old-op",path:"观点.md",time:new Date().toISOString(),status:"undoing",summary:"已新建",key:"key",
   files:[{path:"阅读.md",before:"原文",after:"原文 ^ann-1"},{path:"观点.md",before:null,after:"之前的判断"}]};
 await writeFile(join(dir,row.id+".json"),JSON.stringify(row));
 const journal=new NoteJournal(dir,{read:async p=>current.get(p)??null,swap:async(p,b,a)=>{
   assert.equal(current.get(p)??null,b);if(a===null)current.delete(p);else current.set(p,a);
 }});
 await journal.recover();
 assert.equal((await journal.list())[0].status,"applied");
 assert.equal(current.get("观点.md"),"之前的判断");
 assert.equal(current.get("阅读.md"),"原文 ^ann-1");
});

test("repairing an existing basis link by publishing only its missing anchor has a truthful receipt",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"lw-anchor-repair-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const material={id:"book",title:"读书",literaturePath:"阅读/Literature.md",sources:[],sections:[]};
 const source="# Literature\n\n一个问题。\n", cardPath="永久笔记/判断.md";
 const [lit]=literatureRecall(source,material,()=>null);
 const body="判断。 ^idea-one\n\n依据：[[阅读/Literature#^"+lit.id+"|问题]]\n<!-- learning-draft:idea-one -->\n";
 const [card]=permanentRecall(body,cardPath,new Map(),name=>name+".md");
 const files=new Map([[material.literaturePath,source],[cardPath,body]]);
 const storage={read:async(p:string)=>files.get(p)??null,swap:async(p:string,b:string|null,a:string|null)=>{
   assert.equal(files.get(p),b);assert.ok(a);files.set(p,a);
 }};
 const journal=new NoteJournal(dir,storage);
 const plan=await planNoteChange({op:"update",kind:"permanent",targetId:card.id,version:noteVersion(body),addBasis:[lit.id]},[card,lit],storage.read,resolve);
 const receipt=await journal.apply(journal.stage(plan));
 assert.equal(files.get(cardPath),body);
 assert.ok(files.get(material.literaturePath)?.includes("^"+lit.id));
 assert.equal(receipt.undoable,false);assert.match(receipt.summary,/Literature.*块标识/);
 await assert.rejects(journal.undo(receipt.id),/没有可撤销的目标改动/);
});
