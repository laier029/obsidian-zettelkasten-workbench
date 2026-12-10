import {mkdir,writeFile,copyFile,access,readFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readings} from '../example/corpus.mjs';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(args.length>1 || (args.length && args[0]!=='--simulation'))throw Error('Usage: node scripts/prepare-trial.mjs [--simulation]');
const simulation=args.includes('--simulation');
const vault=join(root,simulation?'.local/learning-simulation-vault':'trial-vault');
const plugin=join(vault,'.obsidian/plugins/learning-workbench');
if(simulation){
  // Generate once. Subsequent installs must preserve a reader's edits to this copy.
  try{await access(join(vault,'开始模拟学习.md'));}catch(error){
    if(error.code!=='ENOENT')throw error;
    execFileSync(process.execPath,['--import','tsx',join(root,'scripts/build-learning-simulation.ts'),vault],{cwd:join(root,'workbench'),stdio:'inherit'});
  }
}
async function create(path,content) {
  await mkdir(dirname(path),{recursive:true});
  try {await writeFile(path,content,{flag:'wx'});} catch(e){if(e.code!=='EEXIST')throw e;}
}
async function copyNew(from,to){try{await access(to);}catch{await mkdir(dirname(to),{recursive:true});await copyFile(from,to);}}
for(const [id,src] of [['learning-workbench','workbench'],['learning-chat','workbench/chat-plugin']]){
  const dest=join(vault,'.obsidian/plugins',id);
  await mkdir(dest,{recursive:true});
  for(const file of ['main.js','manifest.json','styles.css'])await copyFile(join(root,src,file),join(dest,file));
  const runtimeFile=join(dest,'runtime.json');
  let saved;try{saved=JSON.parse(await readFile(runtimeFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const candidates=[process.env.LEARNING_NODE,saved?.node,process.execPath];
  let node;
  for(const value of candidates){
    if(!value||/\.app\/Contents\/|cua_node/.test(value))continue;
    try{await access(value);node=value;break;}catch{/* Try the next installed Node. */}
  }
  if(!node)throw Error('请用独立 Node 运行，或把 LEARNING_NODE 指向可用的 Node。');
  const ownerVault=saved?.ownerVault??(process.env.LEARNING_OWNER_VAULT?.trim()||undefined);
  await writeFile(runtimeFile,JSON.stringify({...saved,node,worker:join(root,'scripts/agent-turn.mjs'),directory:join(root,'.local',simulation?'simulation-desktop-sessions':'desktop-sessions'),ownerVault}));
}
const enabledFile=join(vault,'.obsidian/community-plugins.json');
await create(enabledFile,'[]');
const enabled=JSON.parse(await readFile(enabledFile,'utf8'));
await writeFile(enabledFile,JSON.stringify([...new Set([...enabled,'learning-workbench','learning-chat'])]));
await create(join(vault,'.obsidian/plugins/learning-chat/data.json'),JSON.stringify({source:'api',model:'gemini-3.5-flash-lite'}));
await create(join(vault,'.obsidian/app.json'),JSON.stringify({alwaysUpdateLinks:true}));
await create(join(plugin,'data.json'),JSON.stringify({schemaVersion:2,settings:{aiModel:'gemini-3.1-flash-lite',aiEndpoint:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',aiSecretName:'learning-workbench-openai-key'},materials:[]}));
if(!simulation){
for(const r of [...readings,{id:'pdf-demo',title:'PDF 定位示例',section:'第 1 页',kind:'pdf'},{id:'epub-demo',title:'EPUB 定位示例',section:'第一章',kind:'epub'}]){
  const kind=r.kind??'markdown', folder='10 资料/'+r.title;
  const file=folder+'/原文.'+({markdown:'md',pdf:'pdf',epub:'epub'})[kind];
  const local=join(vault,file), sourceId='source-'+r.id, sectionId='section-'+r.id;
  if(kind==='markdown') await create(local,'# '+r.section+'\n\n'+r.paragraphs.join('\n\n')+'\n');
  else await copyNew(join(root,kind==='pdf'?'example/materials/format-sample.pdf':'example/materials/format-sample.epub'),local);
  const m={schemaVersion:2,id:r.id,title:r.title,notePath:folder+'/资料.md',literaturePath:folder+'/Literature.md',topicPaths:[],
    sources:[{id:sourceId,kind,path:file,title:r.title,status:'ready'}],sections:[{id:sectionId,sourceId,title:r.section,level:1,order:0,
      start:kind==='markdown'?{kind,offset:0,heading:r.section}:kind==='pdf'?{kind,page:1}:{kind,spineIndex:0}}],
    createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'};
  if(kind==='epub')m.sections.push({id:'section-epub-second',sourceId,title:'第二章',level:1,order:1,start:{kind,spineIndex:1}});
  await create(join(vault,m.notePath),'# '+r.title+'\n\n[['+file+'|打开原文]]\n\n<!-- learning-workbench:material:'+Buffer.from(JSON.stringify(m)).toString('base64url')+' -->\n');
  await create(join(vault,m.literaturePath),'# '+r.title+' · Literature\n\n## '+r.section+'\n\n'+(r.thought?'- **我的观点**：'+r.thought+' ^ann-'+r.id+'\n':''));
}
await create(join(vault,'读书札记.md'),'# 读书札记\n\n每周五复核库存试点的读书笔记，重点对照整体指标与高价组。\n\n这是一份用于对话试验的普通 Markdown 笔记。\n');
await create(join(vault,'开始试用.md'),'# 学习 Agent 试用\n\n从工作台打开「库存试点」。圈选一句原文，或勾选“在所选章节中查找”。\n\n1. 问“整体和高价组的缺货率为什么方向不同？”\n2. 在“我的观点或问题”里写下自己的判断，提取原文事实并勾选后写入 Literature。\n3. 查找旧观点，打开出处，回应 Agent 的问题并确认草稿。\n\n所有例子都是虚构的教学材料。\n');
for(const [name,folder] of [['三分钟试用',''],['补货建议','试用写作'],['首轮周报','试用写作'],['周报摘记','试用写作'],['用总体判断补货效果','永久笔记']]) {
  await copyNew(join(root,'example/idea-demo',name+'.md'),join(vault,folder,name+'.md'));
}
await copyNew(join(root,'example/阅读边注试用.md'),join(vault,'阅读边注试用.md'));
}
console.log(resolve(vault));
