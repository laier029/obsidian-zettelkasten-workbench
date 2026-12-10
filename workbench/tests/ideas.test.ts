import test from 'node:test';
import assert from 'node:assert/strict';
import {parseViews} from '../../learning-agent/core.mjs';
import {readIdeas, reviseIdea, usageCitation, usageSnapshot} from '../src/core/idea';
import {appendEntry, permanentText, ensureAnchor, evidenceForView, storedQuote} from '../src/core/learning-notes';

test('multiline Literature keeps its words and exact Markdown evidence',()=>{
 const loc={kind:'markdown' as const,sourceId:'s',path:'text.md',startOffset:2,endOffset:5,quote:{exact:'12%',prefix:'A:',suffix:'。'}};
 const thought='比较口径有差异。\n\n- 留着这条疑问';
 const saved=appendEntry('旧正文\n',{id:'ann-a',materialId:'A',chapter:'章节',thought,facts:[{text:'12%',locator:loc}]});
 const [ref]=parseViews(saved,'A','L');
 assert.equal(ref.text,thought);assert.equal(ensureAnchor(saved,ref),saved);
 assert.deepEqual(evidenceForView(saved,ref),['12%']);
 assert.deepEqual(storedQuote(saved,ref.id,'0'),loc);assert.equal(storedQuote(saved,ref.id,'1'),undefined);
});
test('old list continuations stay attributed to the reader; nested AI output is excluded',()=>{
 const legacy='- **我的理解 / 问题**：两个条件\n- 季节\n- 单位\n\n<details>\n**原文摘录**\n\n比例降到 8%。\n\n**AI 交互与解释**\n- **我的观点**：不属于我 ^fake\n<!-- /learning-workbench:annotation:old-list -->\n</details>';
 const [ref,...rest]=parseViews(legacy,'A','L');assert.equal(ref.text,'两个条件 - 季节 - 单位');assert.deepEqual(rest,[]);
 assert.deepEqual(evidenceForView(legacy,ref),['比例降到 8%。']);assert.equal(parseViews(ensureAnchor(legacy,ref),'A','L')[0].id,ref.id);
});
test('revision keeps the native block address, history and exact adopted text; retries and stale edits are safe',()=>{
 const path='永久笔记/判断.md', ref={id:'ann-A',materialId:'A',path:'A/L.md',text:'读到 12%。',anchored:true};
 const raw='# 判断\n'+permanentText('原判断 [A] | B ^idea-a',[ref],'idea-a');
 const [first]=readIdeas(raw,path);const cite=usageCitation(first);
 assert.equal(usageSnapshot(cite.split(']]')[1],first.id),first.text);
 assert.equal(usageSnapshot('普通双链','idea-a'),undefined);
 const newer={...ref,id:'ann-B',path:'B/L.md',text:'还有别的条件。'};
 const next=reviseIdea(raw,first,'新判断',newer);
 const [updated,...others]=readIdeas(next,path);
 assert.deepEqual(others,[]);assert.equal(updated.text,'新判断');assert.equal(updated.id,first.id);
 assert.match(next,/修订前的判断/);assert.match(updated.basis,/B\/L#\^ann-B/);
 assert.equal(reviseIdea(next,first,'新判断',newer),next);assert.throws(()=>reviseIdea(next,first,'并行修改'));
 assert.equal(usageSnapshot(cite.split(']]')[1],first.id),first.text);
});
test('a legacy anchor with a changed judgment must be reviewed even if the old wording is still a substring',()=>{
 const old='- **我的观点**：比较单位 ^ann-legacy';
 const [ref]=parseViews(old,'M','M/Literature.md');
 assert.throws(()=>ensureAnchor(old.replace('比较单位','先比较单位，再比较温度'),ref));
});

import {readingCards} from '../src/core/learning-notes';
import {excerptLocator,renderedSelection} from '../src/core/anchors';
test('an adopted quote retains exact source offsets across formatting and refuses repeated fragments',()=>{
 const raw='甲组先统计。乙组 **18%**，等复核。',from=34;
 const loc={kind:'markdown' as const,sourceId:'m',path:'M.md',startOffset:from,endOffset:from+raw.length,quote:{exact:raw}};
 const sub=excerptLocator(loc,'甲组先统计。乙组 18%，等复核。','乙组 18%，');
 assert.ok(sub?.kind==='markdown');assert.equal(sub.quote.exact,'乙组 **18%**，');
 assert.equal(sub.startOffset,from+raw.indexOf('乙组'));assert.equal(sub.endOffset,sub.startOffset+sub.quote.exact.length);
 const pdf={kind:'pdf' as const,sourceId:'p',path:'P.pdf',page:4};
 assert.equal(excerptLocator(pdf,'12% 后又是 12%','12%'),undefined);
 const binary=excerptLocator(pdf,'甲 12%，乙 18%。','乙 18%。');assert.ok(binary?.kind==='pdf');
 assert.equal(binary.page,4);assert.equal(binary.quote?.exact,'乙 18%。');
});
test('margin cards include older human notes and quotation-only entries from the same Markdown',()=>{
 const raw=appendEntry('# 阅读\n\n## 第一节\n\n- **我的观点**：有疑问 ^ann-old\n',{id:'ann-quote',materialId:'m',chapter:'第一节',thought:'',facts:[{text:'18%',locator:{kind:'pdf',path:'book.pdf',sourceId:'p',page:1}}]});
 const cards=readingCards(raw,'m','L.md');
 assert.deepEqual(cards.map(c=>[c.id,c.thought,c.quotes]),[['ann-old','有疑问',[]],['ann-quote','',['18%']]]);
});
test('reading-mode Markdown selections map visible text over inline formatting to exact source positions',()=>{
 const raw='## 标题\n\n读**原句**和[两组](other.md)数据。';
 const pos=renderedSelection(raw,'原句和两组数据');assert.ok(pos);
 assert.equal(raw.slice(pos.startOffset,pos.endOffset),'原句**和[两组](other.md)数据');
 assert.equal(renderedSelection('相同。相同。','相同'),null);
});
test('handwritten Markdown paragraphs stay visible beside saved cards without duplicating evidence or frontmatter',()=>{
 const content='---\ntype: literature-note\n---\n# L\n\n## 范围\n\n自己写的 **判断**。\n\n- **我的观点**：已有批注 ^ann-first\n\n又补了一段。';
 const result=readingCards(content,'A','L.md');
 assert.deepEqual(result.map(r=>r.thought),['自己写的 **判断**。','已有批注','又补了一段。']);
 assert.deepEqual(result.map(r=>r.chapter),['范围','范围','范围']);
});

import {readerNotes} from '../src/core/reader-notes';
import type {Material, SourceLocator} from '../src/core/types';
test('margin positions come from the saved selection, even without a quote, including earlier PDF and EPUB links',()=>{
 const pdf:SourceLocator={kind:'pdf',sourceId:'p',path:'b.pdf',page:2,rects:[{pageNumber:2,left:.1,top:.4,width:.2,height:.03}]};
 const epub:SourceLocator={kind:'epub',sourceId:'e',path:'b.epub',cfi:'epubcfi(/6/2!/4/2)'};
 const material={id:'m',literaturePath:'L.md',sources:[{id:'p',kind:'pdf',path:'b.pdf'},{id:'e',kind:'epub',path:'b.epub'}]} as Material;
 const first=appendEntry('# L',{id:'ann-source',materialId:'m',chapter:'A',origin:pdf,thought:'观点',facts:[]});
 const second=appendEntry(first,{id:'ann-new',materialId:'m',chapter:'A',thought:'',facts:[{text:'原句',locator:pdf}]});
 const old=appendEntry(second,{id:'ann-old',materialId:'m',chapter:'A',thought:'旧摘录',facts:[{text:'电子书',locator:epub}]}).replace(/^> <!-- lw-quote:ann-old:.*$/m,'>');
 const pages=old+'\n<!-- learning-entry:ann-page -->\n\n只留下页码\n\n^ann-page\n\n> [!quote]- 原文与出处 · 1 条\n> 旧引文\n> [[b.pdf#page=3|PDF 第 3 页]]\n>\n';
 const notes=readerNotes(pages,material);
 assert.deepEqual(notes.map(n=>n.locations),[[pdf],[pdf],[epub],[{kind:'pdf',sourceId:'p',path:'b.pdf',page:3}]]);
 assert.equal(notes[0].thought,'观点');assert.deepEqual(notes[0].quotes,[]);
});
