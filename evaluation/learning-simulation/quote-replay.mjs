// From the repository root: node evaluation/learning-simulation/quote-replay.mjs [--live]
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {withOriginalLookup} from '../../learning-agent/original-lookup.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),wb=join(root,'workbench'),load=createRequire(join(wb,'package.json'));
const {buildSync}=load('esbuild');
const code=buildSync({stdin:{contents:"export {default as Workbench} from './src/main'; export {resolveRecallReceipt} from './src/core/chat'; export {ChatView} from './src/views/chat';",resolveDir:wb,loader:'ts'},
  bundle:true,format:'cjs',platform:'node',external:['obsidian','electron','@codemirror/state','@codemirror/view','foliate-js/*'],write:false}).outputFiles[0].text;
const compiled={exports:{}};
new Function('module','exports','require',code)(compiled,compiled.exports,name=>name==='obsidian'?new Proxy({},{get:()=>class{}}):load(name));
const {Workbench,resolveRecallReceipt,ChatView}=compiled.exports;
const parent=join(root,'.local','two-quote-replays');await mkdir(parent,{recursive:true});
const directory=await mkdtemp(join(parent,'round-'));console.log(directory);
const live=process.argv.includes('--live'),model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const quotes=['甲组清单在周一登记了十二个样本。','乙组核对时使用的是白色登记表。'];
const sources=['甲组原文.md','乙组原文.md'],notePath='两组核对.md',noteBody='分别核对两组清单。';
const hash=data=>createHash('sha256').update(data).digest('hex');
const origins=quotes.map((quote,i)=>({label:sources[i],precision:'quote',quoteIndexes:[i],
  locator:{kind:'markdown',sourceId:'vault-file:'+sources[i],path:sources[i],quote:{exact:quote,prefix:'',suffix:''},startOffset:0,endOffset:quote.length}}));
const record={id:'N-a01',kind:'literature',title:'两组核对',...(!live?{chapter:'高价商品的样本登记'}:{}),path:notePath,address:{path:notePath},text:noteBody,
  version:hash(noteBody),quotes,origins,basis:[]};
for(const [path,text] of [[notePath,noteBody],[sources[0],quotes[0].replace('十二','十七')],[sources[1],quotes[1]]])await writeFile(join(directory,path),text);
const host=Object.create(Workbench.prototype);
host.materials=()=>[];
host.app={vault:{getFileByPath:p=>[notePath,...sources].includes(p)?{path:p,extension:'md'}:null,
  read:f=>readFile(join(directory,f.path),'utf8')},metadataCache:{getFileCache:()=>({headings:[]})}};
const lookups=[];
const connection=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const question='请打开《两组核对》这条 Literature，回到原文，核对其中保存的两段摘录。两段分别还在吗？请按“第一条、第二条”回答，并区分已经核实和无法核实的内容。';
const answer=await withOriginalLookup(async id=>{
  assert.equal(id,record.id);lookups.push(id);
  return host.readOriginalReport(id,record);
},originalLookup=>runTurn({mode:'chat',chatId:randomUUID(),question:live?question:'recall fixture original fixture '+question,
  evidence:[],notes:[record],allowNoteWrites:false},{directory:join(directory,'runtime'),fixture:!live,connection,originalLookup}));
const receipt=resolveRecallReceipt(answer.recall,[record])?.originals?.[0];
assert.ok(lookups.length&&receipt);assert.deepEqual(receipt.excerpts,[quotes[1]]);
assert.deepEqual(receipt.quoteCheck,{total:2,verifiedAt:[0,2]});
class Element {
  constructor(text=''){this.text=text;this.children=[];this.dataset={};}
  createEl(tag,options={}){const child=new Element(options.text);this.children.push(child);return child;}
  createDiv(options){return this.createEl('div',options);}
  createSpan(options){return this.createEl('span',options);}
  get rows(){return [this,...this.children.flatMap(c=>c.rows)];}
}
const clicked=[],view=new ChatView({}, {openConsultedOrigin:async loc=>{clicked.push(loc.path);}});
const display=new Element();view.showNotebook(display,resolveRecallReceipt(answer.recall,[record]));
const labels=display.rows.filter(n=>n.text.startsWith('第 ')&&n.onclick);
assert.deepEqual(labels.map(n=>n.text),['第 1 条 · 本轮未核实 · '+sources[0],'第 2 条 · 已核实 · '+sources[1]]);
for(const row of labels)await row.onclick();
assert.deepEqual(clicked,sources);
const sample={live,model:live?model:'fixture',question,quotes,lookups,calls:answer.metrics.calls,receipt,labels:labels.map(n=>n.text),clicked,answer:answer.answer};

// A retained locator preview and an entirely verified quote can share exactly the same 800-character prefix.
const shared='共同前缀'.repeat(220),longQuotes=[shared+'甲。',shared+'乙。'];
const longOrigins=origins.map((o,i)=>({...o,locator:{...o.locator,quote:{exact:i?longQuotes[i]:shared.slice(0,800)},endOffset:i?longQuotes[i].length:800}}));
await writeFile(join(directory,sources[0]),shared+'另。');await writeFile(join(directory,sources[1]),longQuotes[1]);
const longer=await host.readOriginalReport(record.id,{...record,quotes:longQuotes,origins:longOrigins});
assert.deepEqual(longer.originals,[shared.slice(0,800)]);
assert.deepEqual(longer.quoteCheck,{total:2,verifiedAt:[0,2]});
// A retained chapter location and a rendered Markdown phrase are insufficient by themselves.
const chapter='测试章',styled='甲组使用白表。';
await writeFile(join(directory,sources[0]),'# '+chapter+'\n甲组使用**白表**。\n# 其他章\n'+styled);
host.app.metadataCache.getFileCache=()=>({headings:[{heading:chapter,level:1,position:{start:{line:0},end:{line:0}}},
  {heading:'其他章',level:1,position:{start:{line:2},end:{line:2}}}]});
const section={...origins[0],locator:{...origins[0].locator,heading:chapter,quote:{exact:''}}};
const chapterOnly=await host.readOriginalReport(record.id,{...record,quotes:[styled],origins:[section]});
assert.deepEqual(chapterOnly,{originals:[],quoteCheck:{total:1,verifiedAt:[0]}});
await writeFile(join(directory,'result.json'),JSON.stringify(sample,null,2)+'\n');
console.log(JSON.stringify({calls:sample.calls,receipt,...(live?{answer:answer.answer}:{})}));
