import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Import explicitly selected Workbench material directories into this checkout's trial vault.
// No source plugin settings, conversations or credentials are read.
const trial = await realpath(fileURLToPath(new URL('../trial-vault/', import.meta.url)));
const args = process.argv.slice(2);
const commit = args.includes('--apply');
const [sourceArg, ...chosen] = args.filter(a => a !== '--apply');
if (!sourceArg || !chosen.length) throw Error('用法：node scripts/import-trial.mjs [--apply] 正式库路径 资料目录 [资料目录…]');
const source = await realpath(sourceArg);
const inside = (child, root) => child === root || child.startsWith(root + path.sep);
if (inside(source, trial) || inside(trial, source)) throw Error('来源与试用库必须是互不包含的独立目录。');
const planned = new Map(), mappings = new Map(), materials = [], topics = new Map(), ids = new Set();
const digest = data => createHash('sha256').update(data).digest('hex');
const metadata = /<!-- learning-workbench:material:([\w-]+) -->/;
const decode = s => JSON.parse(Buffer.from(s,'base64url').toString('utf8'));
const encode = x => Buffer.from(JSON.stringify(x)).toString('base64url');
function local(name) {
  if (!name || path.isAbsolute(name) || name.split('/').some(part => !part || part.startsWith('.') || part === '..')) throw Error('无效的库内路径：'+name);
  return name;
}
async function sourceBytes(name) {
  const resolved = await realpath(path.join(source,local(name)));
  if (!inside(resolved,source)) throw Error('来源位置超出正式库：'+name);
  return readFile(resolved);
}
function remap(name) {
  for (const [old,next] of mappings) if(name===old || name.startsWith(old+'/')) return next+name.slice(old.length);
  return name;
}
function add(name, data) {
  local(name);
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(data);
  if(planned.has(name) && !planned.get(name).equals(bytes)) throw Error('同一路径对应两种内容：'+name);
  planned.set(name,bytes);
}
for(const selection of new Set(chosen)) {
  const folder=local(selection), file=folder+'/资料.md';
  const raw=(await sourceBytes(file)).toString('utf8'), m=decode(raw.match(metadata)?.[1] || '');
  if(m.notePath!==file || ids.has(m.id)) throw Error('登记页路径或身份重复：'+file);
  ids.add(m.id);
  mappings.set(folder,'10 资料/'+path.basename(folder));
  materials.push({m,raw});
  for(const t of m.topicPaths || []) {
    const target='20 主题笔记/'+path.basename(local(t));
    mappings.set(t,target);
    topics.set(t,target);
  }
}
const pathKeys = new Set(['path','pathOrUrl','rootPath','notePath','literaturePath','originalPath','readingPath']);
function mapMetadata(x,key='') {
  if(Array.isArray(x)) return x.map(y=>mapMetadata(y,key));
  if(x && typeof x==='object') return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,mapMetadata(v,k)]));
  if(typeof x==='string' && (pathKeys.has(key) || key==='topicPaths')) return remap(x);
  return x;
}
function markdown(input) {
  return input.replace(/(<!-- (?:learning-workbench:(?:material|annotation):|lw-origin:|lw-quote:[\w-]+:\d+:))([\w-]+)( -->)/g,
    (_,start,payload,end)=>start+encode(mapMetadata(decode(payload)))+end)
    .replace(/\[\[([^\]#|]+)(?=[#|\]])/g,(_,link)=>'[['+remap(link))
    .replace(/obsidian:\/\/learning-workbench\/open\?[^\s)]+/g, raw=>{
      const url=new URL(raw), prior=url.searchParams.get('path');
      if(!prior || remap(prior)===prior) return raw;
      url.searchParams.set('path',remap(prior));return url.toString();
    });
}
let sourceCount=0;
for(const {m,raw} of materials) {
  add(remap(m.notePath),markdown(raw));
  add(remap(m.literaturePath),markdown((await sourceBytes(m.literaturePath)).toString('utf8')));
  for(const s of m.sources) {
    sourceCount++;
    for(const name of new Set([s.path,s.originalPath,s.readingPath].filter(Boolean))) add(remap(name),await sourceBytes(name));
  }
}
// A topic is a registry for the selected subset; unrelated materials in the original
// topic must not silently become links into the user's formal library.
const topicNames = new Set(topics.values());
for(const [old,next] of topics) {
  const title=path.basename(next,'.md');
  const rows=materials.filter(({m})=>m.topicPaths.includes(old)).map(({m})=>'- [['+remap(m.notePath)+'|'+m.title+']]');
  add(next,'# '+title+'\n\n## 关联资料\n\n'+rows.join('\n')+'\n');
}
async function checkDestination(name) {
  let parent=path.dirname(path.join(trial,name));
  while(true) {
    try { if(!inside(await realpath(parent),trial)) throw Error('试用目标目录跳到了库外：'+name); break; }
    catch(e) {if(e.code!=='ENOENT')throw e;parent=path.dirname(parent);}
  }
  const dest=path.join(trial,name);
  try {
    if(!inside(await realpath(dest),trial))throw Error('试用目标文件跳到了库外：'+name);
    return await readFile(dest);
  } catch(e){if(e.code==='ENOENT')return;throw e;}
}
const pending=[], retainedTopics=[];
// Keep new registry records from shadowing another file with the same source/material ID.
const owners=new Map();
function reserve(id,owner) {
  if(!id || (owners.has(id) && owners.get(id)!==owner)) throw Error('材料或来源 ID 冲突，试用库未写入：'+owner);
  owners.set(id,owner);
}
async function existingIds(folder) {
  const entries=await readdir(path.join(trial,folder),{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  for(const e of entries) {
    if(e.isSymbolicLink()||e.name.startsWith('.'))continue;
    const name=folder+'/'+e.name;
    if(e.isDirectory()){await existingIds(name);continue;}
    if(e.name!=='资料.md')continue;
    const raw=await readFile(path.join(trial,name),'utf8'), match=raw.match(metadata);
    if(!match)continue;
    const m=decode(match[1]);reserve(m.id,name);
    for(const s of m.sources)reserve(s.id,name);
  }
}
await existingIds('10 资料');
for(const {m} of materials){
  const registry=remap(m.notePath);reserve(m.id,registry);
  for(const s of m.sources)reserve(s.id,registry);
}
for(const [name,bytes] of planned) {
  const old=await checkDestination(name);
  if(!old) pending.push(name);
  else if(!old.equals(bytes)) {
    if(topicNames.has(name)) retainedTopics.push(name);
    else throw Error('试用库已有不同内容，未覆盖：'+name);
  }
}
if(commit) {
  for(const name of pending) {
    const dest=path.join(trial,name);
    await mkdir(path.dirname(dest),{recursive:true});
    await writeFile(dest,planned.get(name),{flag:'wx'});
  }
  for(const [name,bytes] of planned) {
    if(!retainedTopics.includes(name) && digest(await readFile(path.join(trial,name)))!==digest(bytes))throw Error('写入后校验失败：'+name);
  }
  for(const {m} of materials) {
    const note=await readFile(path.join(trial,remap(m.notePath)),'utf8');
    const reread=decode(note.match(metadata)[1]);
    if(reread.id!==m.id || reread.notePath!==remap(m.notePath))throw Error('登记页身份不一致');
    for(const name of [reread.literaturePath,...reread.topicPaths,...reread.sources.flatMap(s=>[s.path,s.originalPath,s.readingPath].filter(Boolean))]) await access(path.join(trial,local(name)));
  }
}
console.log(JSON.stringify({mode:commit?'applied':'preview',materials:materials.length,sourceCount,files:planned.size,newFiles:pending.length,existing:planned.size-pending.length,retainedTopics,verified:commit},null,2));
