import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appendEntry, permanentText } from '../src/core/learning-notes';
import { readIdeas, reviseIdea } from '../src/core/idea';
import { basisLinkResolver, blockKey, indexLiteratureBlocks, linkedSourceChapter, literatureRecall, permanentRecall, recallPosition, standaloneLiterature, type RecallRecord } from '../src/core/vault-recall';
import type { Material, SourceLocator } from '../src/core/types';

const path = '书/Literature.md';
const notePath = '永久笔记/判断.md';
const material = {id:'m',title:'原材料',literaturePath:path,sources:[
  {id:'m1',title:'正文',kind:'markdown',path:'书/原文.md'},
  {id:'p1',title:'附录',kind:'pdf',path:'附件.pdf'},
],sections:[{id:'sec',title:'实验',sourceId:'m1',start:{kind:'markdown',heading:'实验',offset:4}}]} as Material;
const selected:SourceLocator = {kind:'markdown',sourceId:'m1',path:'书/原文.md',
  heading:'实验',startOffset:10,endOffset:13,quote:{exact:'原数据'}};
const page:SourceLocator = {kind:'pdf',sourceId:'p1',path:'附件.pdf',page:4};
const chapter=()=>({...selected,quote:{exact:''},startOffset:4,endOffset:4});
const current = appendEntry('# 文献\n\n## 实验\n\n手写的疑问。\n\n> 读到的引文\n',{
  materialId:'m',chapter:'实验',id:'ann-one',thought:'读者我的观点。',origin:selected,
  ai:'模型解释不能作为本人想法',facts:[{text:'附件中的数据',locator:page}]});
const quotesOnly=appendEntry(current,{materialId:'m',chapter:'实验',id:'ann-two',thought:'',
  facts:[{text:'只有摘录',locator:page}]});

test('the trial’s standalone 周报摘记 is recalled with its explicit source and the permanent note can follow it',()=>{
  const fixture=(name:string)=>readFileSync(new URL('../../example/idea-demo/'+name+'.md',import.meta.url),'utf8');
  const path='试用写作/周报摘记.md',source='试用写作/首轮周报.md';
  const note=fixture('周报摘记');
  const material=standaloneLiterature(path,note.split('\n')[0].replace(/^# /,''));
  assert.ok(material);assert.equal(material.title,'周报摘记');
  assert.equal(standaloneLiterature('普通笔记.md','论 Literature'),undefined);
  assert.ok(standaloneLiterature('资料/Literature.md'));
  const section={heading:'试点数据',position:{start:{offset:fixture('首轮周报').indexOf('## 试点数据')}}};
  assert.ok(section.position.start.offset>=0);
  const quote=(link:string)=>linkedSourceChapter(link,path,name=>name+'.md'===source ? {path:source,headings:[section]} : undefined);
  const records=literatureRecall(note,material,()=>null,quote);
  assert.equal(records.length,1);
  const [report]=records;
  assert.equal(report.text,'按周报的总体缺货率，首轮补货似乎有改善。');
  assert.match(report.quotes[0],/15% 降至 12%/);
  assert.equal(report.origins.length,1);assert.equal(report.origins[0].precision,'chapter');
  assert.equal(report.origins[0].label,'首轮周报 · 章节 · 试点数据');
  assert.equal(report.address.block,'ann-pilot-report');
  const idea=permanentRecall(fixture('用总体判断补货效果'),'永久笔记/用总体判断补货效果.md',
    new Map([[blockKey(path,'ann-pilot-report'),report]]),name=>name+'.md')[0];
  assert.deepEqual(idea.origins,report.origins);assert.equal(idea.basis[0].id,report.id);
  assert.equal(quote('试用写作/首轮周报#不存在'),undefined);
  assert.equal(quote('不存在#试点数据'),undefined);
  // Only links inside the saved source callout belong to the learner's historical evidence.
  const elsewhere=note.replace('> [[试用写作/首轮周报#试点数据|周报原文]]','> [!info]- AI 解释\n> [[试用写作/首轮周报#试点数据|周报原文]]');
  assert.equal(literatureRecall(elsewhere,material,()=>null,quote)[0].origins.length,0);
});

test('recall returns attributed thoughts, preserves source locations and discriminates chapter or file fallbacks',()=>{
  const records=literatureRecall(quotesOnly,material,chapter);
  assert.deepEqual(records.map(r=>r.text),['手写的疑问。','读者我的观点。','']);
  assert.deepEqual(records[2].quotes,['只有摘录']);
  assert.equal(records[2].address.entryId,'ann-two');
  const [hand,saved]=records;
  assert.match(hand.id,/^N-[a-f\d]+$/);assert.equal(hand.address.block,undefined);
  assert.deepEqual(hand.origins.map(o=>o.precision),['chapter']);
  assert.deepEqual(saved.origins.map(o=>o.precision),['selection','page']);
  assert.deepEqual(saved.quotes,['附件中的数据','原数据']);
  assert.equal(saved.address.block,'ann-one');
  assert.deepEqual(literatureRecall(current,{...material,sections:[]},chapter)[0].origins,[]);
  assert.deepEqual(literatureRecall(quotesOnly.replace('读者我的观点。','我的新表述'),material,chapter).map(r=>r.id),records.map(r=>r.id));
});

test('each quote retains its own source link when the same phrase appears in a second source',()=>{
  const raw='# L\n\n## 本周\n\n<!-- learning-entry:ann-pair -->\n\n比较数据。\n\n^ann-pair\n\n> [!quote]- 原文与出处 · 3 条\n> 甲组十二份。\n> [[原文#甲]]\n>\n> 乙组十八份。\n> 有两份待查。\n> [[原文#乙]]\n>\n> 有遗漏。\n> [[原文#不存在]]\n>\n';
  const resolve=(link:string)=>linkedSourceChapter(link,path,()=>({path:'原文.md',headings:['甲','乙'].map((heading,i)=>({heading,position:{start:{offset:10*i}}}))}));
  const [record]=literatureRecall(raw,material,chapter,resolve);
  assert.deepEqual(record.quotes,['甲组十二份。','乙组十八份。\n有两份待查。','有遗漏。']);
  assert.deepEqual(record.origins.map(o=>o.quoteIndexes),[[0],[1]]);
  const [missing]=literatureRecall(raw,material,chapter,link=>link.endsWith('#乙')?resolve(link):undefined);
  assert.deepEqual(missing.origins.map(o=>o.quoteIndexes),[[1]]);
});

test('permanent claims follow multiple live basis blocks while keeping original citations distinct from their text',()=>{
  const [hand,original] = literatureRecall(current,material,chapter);
  const other = {...original,id:'N-other',title:'第二章',path:'另一本/L.md',address:{path:'另一本/L.md',block:'ann-one'},origins:[]};
  const byBlock=new Map([[blockKey(path,'ann-one'),original],[blockKey(other.path,'ann-one'),other]]);
  const ref={path,id:'ann-one',materialId:'m',text:original.text,anchored:true};
  const old=permanentText('原判断 ^idea-one',[ref,{...ref,path:other.path}],'idea-one');
  const updated=reviseIdea(old,readIdeas(old,notePath)[0],'修订后的判断');
  const plain='\n\n## 手写部分\n\n这是手写的永久观点。\n\n依据：[[书/Literature#^ann-one|历史别名可能过时]]\n';
  const notes=permanentRecall(updated+plain,notePath,byBlock,link=>link+'.md');
  assert.deepEqual(notes.map(r=>r.text),['修订后的判断','这是手写的永久观点。']);
  assert.deepEqual(notes[0].basis.map(b=>b.id),[original.id,other.id]);
  assert.equal(notes[0].origins.length,2);assert.deepEqual(notes[0].quotes,[]);
  assert.equal(notes[1].basis[0].id,original.id);
  assert.ok(!notes.some(r=>r.text===hand.text||r.text.includes('修订前')));
});

test('basis links require a real unique Literature block and preserve unresolved edges without a readable ID',()=>{
  const saved=literatureRecall(current,material,chapter).find(r=>r.address.block==='ann-one')!;
  const legacy={...saved,address:{...saved.address,entryId:'virtual',block:undefined}};
  const index=new Map<string,RecallRecord|null>();
  indexLiteratureBlocks(index,[saved,legacy],current);
  const names=['书/Literature.md','另一本/Literature.md','永久笔记/其他.md'];
  const resolver=basisLinkResolver(names, name=>({
    '书/Literature':names[0],Literature:names[0],'../书/Literature':names[0],'永久笔记/其他':names[2],
  })[name]);
  const raw='# 卡\n\n判断 ^idea-a\n\n依据：[[书/Literature#^ann-one]] · [[../书/Literature#^ann-one]] · [[Literature#^ann-one]] · [[书/Literature#^virtual]] · [[书/Literature#实验]] · [[不存在#^ann-one]] · [[永久笔记/其他#^ann-one]]\n<!-- learning-draft:idea-a -->';
  const [claim]=permanentRecall(raw,notePath,index,resolver);
  assert.deepEqual(claim.basis.map(b=>b.id??b.label),[saved.id,'Literature#^ann-one','书/Literature#^virtual','书/Literature#实验','不存在#^ann-one','永久笔记/其他#^ann-one']);
  const duplicate=current+'\n另一段 ^ann-one\n';
  indexLiteratureBlocks(index,[saved],duplicate);
  assert.equal(permanentRecall(raw,notePath,index,resolver)[0].basis.some(b=>b.id),false);
  assert.deepEqual(recallPosition(duplicate,saved.address),{exact:false});
});

test('EPUB receipts use one destination per CFI and distinguish chapter-only entries',()=>{
  const book:Material={...material,sources:[{id:'ep',title:'电子书',kind:'epub',path:'书.epub'}]};
  const range:SourceLocator={kind:'epub',sourceId:'ep',path:'书.epub',cfi:'epubcfi(/6/4!/4/2:3)',spineIndex:1,quote:{exact:'书中所述'}};
  const first=appendEntry('# 读书记录',{materialId:'m',chapter:'例证',id:'ann-epub',thought:'我的判断',origin:range,
    facts:[{text:'书中所述',locator:range}]});
  const second=appendEntry(first,{materialId:'m',chapter:'例证',id:'ann-spine',thought:'章内感想',
    origin:{...range,cfi:'epubcfi(/6/4)',chapter:'例证',quote:undefined},facts:[]});
  const records=literatureRecall(second,book,()=>null);
  assert.equal(records[0].origins.length,1);assert.equal(records[0].origins[0].precision,'selection');
  assert.deepEqual(records[0].origins[0].locator,range);
  assert.equal(records[1].origins[0].precision,'chapter');
});

test('clicking a historic citation checks live block identity and avoids stale or ambiguous line jumps',()=>{
  const address=literatureRecall(current,material,chapter)[1].address;
  const live=current.replace('读者我的观点。','改过的新观点');
  const line=live.split('\n').indexOf('改过的新观点');
  assert.deepEqual(recallPosition(live,address),{line,exact:true});
  assert.deepEqual(recallPosition('## 实验\n\n改过的问题',address),{line:0,exact:false});
  assert.deepEqual(recallPosition('一段\n\n一段',{path,text:'一段'}),{exact:false});
  assert.deepEqual(recallPosition('# 手写\n\n结论',{path,text:'结论'}),{line:2,exact:true});
});
