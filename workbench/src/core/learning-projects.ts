import type {MetadataCache,Vault} from 'obsidian';
import type {RecallAddress, RecallRecord} from './vault-recall';
import {noteProperties} from './note-actions';

export interface ProjectCard {id:string;title:string;address:RecallAddress;uniqueInSection?:boolean}
export interface LearningProject {id:string;title:string;cards:ProjectCard[]}
export interface ProjectBridge {
  listCards():Promise<RecallRecord[]>;
  initialize(project:LearningProject):Promise<void>;
  readMemory(id:string):Promise<string>;
  saveMemory(id:string,previous:string,next:string):Promise<void>;
}

export const PROJECT_MEMORY_LIMIT=6000;
const folder='学习项目';
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const marker='dsh-project-memory';
export function projectMemoryPath(id:string){
  if(!uuid.test(id))throw Error('项目标识无效。');
  return `${folder}/${id}.md`;
}
export function isProjectMemoryPath(path:string){
  return path.startsWith(folder+'/') && path.endsWith('.md') && uuid.test(path.slice(folder.length+1,-3));
}
export function isProjectMemoryFile(raw:string){
  return noteProperties(raw)?.type===marker;
}
export function projectCard(record:RecallRecord,catalog:RecallRecord[]=[]):ProjectCard {
  if(record.kind!=='permanent')throw Error('学习项目只能关联永久笔记。');
  const {path,block,chapter}=record.address;
  const uniqueInSection=!block&&catalog.filter(r=>r.kind==='permanent'&&r.path===path&&r.address.chapter===chapter).length===1;
  return {id:record.id,title:record.title,address:{path,...(block?{block}:{}),...(chapter?{chapter}:{})},...(uniqueInSection?{uniqueInSection}:{})};
}
export function resolveProjectCard(card:ProjectCard,catalog:RecallRecord[]):RecallRecord|undefined {
  const fileCards=catalog.filter(r=>r.kind==='permanent'&&r.path===card.address.path);
  let matches=fileCards.filter(r=>card.address.block?r.address.block===card.address.block:r.id===card.id);
  // A legacy handwritten card may lack a block anchor. A unique heading can
  // identify it after a text edit only while that heading still has one card.
  if(!matches.length&&!card.address.block&&card.uniqueInSection)matches=fileCards.filter(r=>r.address.chapter===card.address.chapter);
  return matches.length===1?matches[0]:undefined;
}
export function projectContext(project:LearningProject,memory:string,catalog:RecallRecord[]){
  if(memory.length>PROJECT_MEMORY_LIMIT)throw Error(`项目记忆超过 ${PROJECT_MEMORY_LIMIT} 字符，请先在项目里精简。`);
  const cards:{id:string;title:string}[]=[],unavailableCards:string[]=[];
  for(const card of project.cards){
    const row=resolveProjectCard(card,catalog);
    if(row)cards.push({id:row.id,title:row.title});
    else unavailableCards.push(card.title);
  }
  return {id:project.id,title:project.title,memory,cards,...(unavailableCards.length?{unavailableCards}:{})};
}

export async function initializeProjectMemory(vault:Vault, project:LearningProject){
  const path=projectMemoryPath(project.id);
  if(!vault.getFolderByPath(folder)){
    try{await vault.createFolder(folder);}catch(error){if(!vault.getFolderByPath(folder))throw error;}
  }
  const alias=JSON.stringify(project.title+' · 项目记忆');
  await vault.create(path,`---\ntype: ${marker}\nproject_id: ${project.id}\naliases: [${alias}]\n---\n`);
}
function splitMemory(raw:string,id:string){
  const head=/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(raw)?.[0];
  const properties=head&&noteProperties(head);
  if(!head||!properties||properties.project_id!==id||properties.type!==marker)throw Error('项目记忆文件的标识已更改，请在 Obsidian 中核对文件属性。');
  return {head,body:raw.slice(head.length)};
}
function memoryFile(vault:Vault,id:string,metadata?:MetadataCache){
  const path=projectMemoryPath(id),file=vault.getFileByPath(path);
  if(file)return file;
  // A renamed note keeps its project_id. Inspect indexed properties only;
  // splitMemory checks the real file again on read and in the write transaction.
  if(metadata){
    const matches=vault.getMarkdownFiles().filter(candidate=>{
      const props=metadata.getFileCache(candidate)?.frontmatter;
      return props?.type===marker&&props?.project_id===id;
    });
    if(matches.length===1)return matches[0];
    if(matches.length>1)throw Error('多个文件声明了同一项目记忆，请核对副本中的 project_id。');
  }
  throw Error(`找不到项目记忆文件，请核对其 project_id，或恢复 ${path}。`);
}
export async function readProjectMemory(vault:Vault,id:string,metadata?:MetadataCache){
  return splitMemory(await vault.read(memoryFile(vault,id,metadata)),id).body;
}
export async function saveProjectMemory(vault:Vault,id:string,previous:string,next:string,metadata?:MetadataCache){
  if(next.length>PROJECT_MEMORY_LIMIT)throw Error(`项目记忆最多 ${PROJECT_MEMORY_LIMIT} 字符。`);
  await vault.process(memoryFile(vault,id,metadata),raw=>{
    const {head,body}=splitMemory(raw,id);
    if(body!==previous)throw Error('项目记忆已在别处修改。请重新打开编辑框，核对后再保存。');
    return head+next;
  });
}
