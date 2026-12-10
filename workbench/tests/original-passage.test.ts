import test from 'node:test';
import assert from 'node:assert/strict';
import {markdownOriginalPassage,resolveMarkdownOrigin} from '../src/core/original-passage';
import {linkedSourceChapter,literatureRecall} from '../src/core/vault-recall';
import {sourceLink} from '../src/core/anchors';
import type {MarkdownLocator} from '../src/core/types';

const link:MarkdownLocator={kind:'markdown',sourceId:'vault-file:来源.md',path:'来源.md',startOffset:0,endOffset:0,heading:'试点',quote:{exact:''}};
const heading=(title:string,line:number,level=2)=>({heading:title,level,position:{start:{line},end:{line}}});
test('a native heading link bounds verification to the current chapter and its descendants',()=>{
  const text='## 试点\r\n总体由 15% 至 12%。\r\n### 细分\r\n附注。\r\n## 复核\r\n其他数据。';
  const h=[heading('试点',0),heading('细分',2,3),heading('复核',4)];
  assert.equal(markdownOriginalPassage(text,link,h),'总体由 15% 至 12%。\n### 细分\n附注。');
  assert.equal(markdownOriginalPassage(text,link,h.slice(0,1)),markdownOriginalPassage(text,link,h));
  assert.equal(markdownOriginalPassage(text,link,[...h,heading('试点',7)]),'');
  assert.equal(markdownOriginalPassage(text,link,[heading('试点',1)]),'');
});
test('exact anchors never verify an approximately similar edited number',()=>{
  const locator={...link,startOffset:0,endOffset:12,quote:{exact:'总体由 15% 至 12%。'}};
  assert.equal(markdownOriginalPassage('总体由 15% 至 18%。',locator,[]),'');
});

test('opening a saved chat quote or verifying a long changed passage requires the original words',()=>{
  const q='独有引文'.repeat(2100)+'版本甲',raw='## 试点\n'+q.slice(0,-1)+'乙';
  const locator={...link,startOffset:6,endOffset:6+q.length,quote:{exact:q}};
  assert.equal(markdownOriginalPassage(raw,locator,[heading('试点',0)]),'');
  assert.equal(resolveMarkdownOrigin(raw,locator,undefined,[],true).orphaned,true);
});

test('when chapters move, a unique verbatim sentence in the wrong chapter cannot confirm a saved selection',()=>{
  const quote='共有十二份观察。',input='## 乙组\n'+quote+'\n## 甲组\n共有九份观察。';
  const locator={...link,heading:'甲组',startOffset:6,endOffset:6+quote.length,quote:{exact:quote,prefix:'## 甲组\n',suffix:'\n## 乙组\n'}};
  const heads=[heading('乙组',0),heading('甲组',2)];
  assert.equal(markdownOriginalPassage(input,locator,heads),'');
  assert.ok(resolveMarkdownOrigin(input,locator,undefined,heads).orphaned);
  const restored=input.replace('共有九份观察。',quote);
  assert.equal(markdownOriginalPassage(restored,locator,heads),quote);
  const correct=resolveMarkdownOrigin(restored,locator,undefined,heads);
  assert.equal(correct.locator.startOffset,restored.lastIndexOf(quote));
  assert.equal(resolveMarkdownOrigin(input,{...locator,quote:{exact:''}},undefined,heads).locator.startOffset,input.indexOf('## 甲组'));
});
test('fenced examples do not prematurely end a section, and setext headings work',()=>{
  const text='试点\n---\n~~~md\n## 示例标题\n~~~\n当前引文。\n\n下一节\n---\n其他引文。';
  const passage=markdownOriginalPassage(text,link,[heading('试点',0)]);
  assert.ok(passage.includes('当前引文。'));
  assert.ok(!passage.includes('其他引文。'));
});

test('a native Literature block link verifies and reopens only its current source block',()=>{
  const id='group-check',path='训练/教学.md',thought='要核对组别。',quote='留出组有十二份观察。',neighbor='相邻组另有五份。';
  const row=quote+' ^'+id;
  const raw=['# 样本','',neighbor+' ^other','',row,''].join('\r\n');
  const block=(line:number,start:number)=>({id,position:{start:{line,col:0,offset:start},end:{line,col:row.length,offset:start+row.length}}});
  const cached=block(4,raw.indexOf(row));
  const link=path+'#^'+id,material={id:'m',title:'样本学习',literaturePath:'训练/Literature.md',sources:[],sections:[]};
  const literature='# 样本学习 · Literature\n\n## 本周\n\n<!-- learning-entry:ann-native -->\n\n'+thought+'\n\n^ann-native\n\n> [!quote]- 原文与出处 · 1 条\n> '+quote+'\n> [['+link+'|当时的组]]\n>\n';
  const [record]=literatureRecall(literature,material,()=>null,text=>linkedSourceChapter(text,material.literaturePath,name=>name===path?{path,blocks:{[id]:cached}}:undefined));
  assert.equal(record.origins.length,1);const origin=record.origins[0];assert.equal(origin.precision,'block');
  const locator=origin.locator;assert.ok(locator.kind==='markdown');
  assert.equal(locator.block,id);assert.ok(sourceLink(locator).includes(link+'|'));
  assert.equal(markdownOriginalPassage(raw,locator,[],cached),quote);
  const moved='前插段落。\r\n\r\n'+raw,current=block(6,moved.indexOf(row));
  assert.equal(markdownOriginalPassage(moved,locator,[],cached),'','a stale cached range cannot establish the source');
  const resolved=resolveMarkdownOrigin(moved,locator,current);assert.equal(resolved.orphaned,false);
  const plain=moved.replaceAll('\r\n','\n');
  assert.equal(plain.slice(resolved.locator.startOffset,resolved.locator.endOffset),quote);
  assert.equal(markdownOriginalPassage(moved,locator,[],current),quote);
  assert.equal(markdownOriginalPassage(moved+'复制的块。 ^'+id,locator,[],current),'');
  assert.equal(markdownOriginalPassage(raw,locator,[]),'');
  const stale={...cached,position:{...cached.position,start:{line:2,col:0,offset:raw.indexOf(neighbor)}}};
  assert.equal(markdownOriginalPassage(raw,locator,[],stale),'','a stale widened range cannot claim a neighbor');
  assert.equal(markdownOriginalPassage(raw,{...locator,quote:{exact:neighbor}},[],cached),'');
  const fenced=['# 样本','','```md','',row,'```'].join('\n');
  assert.equal(markdownOriginalPassage(fenced,locator,[],cached),'','an old cache entry inside a newly fenced example is not an original');
  assert.equal(markdownOriginalPassage(raw+'\n<!--\n引用格式。 ^'+id+'\n-->\n',locator,[],cached),quote,'an example in a comment is not a second live block');
});
