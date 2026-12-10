import test from 'node:test';
import assert from 'node:assert/strict';
import {makeQuote} from '../src/core/anchors';
import {markdownHeadingAt,markdownHeadings,outlineFromMarkdown} from '../src/core/markdown-outline';
import {resolveMarkdownOrigin} from '../src/core/original-passage';
import {deriveMarkdownTitle,outlineForCollectionMarkdown} from '../src/markdown/collection';

const source=['# 讲义','','实际阶段','----------','','~~~md','## 标题写法示例','~~~','','本次观察记录。','','## 后续阶段','复核。'].join('\n');

test('before Obsidian indexing, editor offsets, the learning outline and the return passage use the same real heading',()=>{
  const from=source.indexOf('本次观察'),end=from+'本次观察记录。'.length;
  const rows=outlineFromMarkdown(source,'md');
  assert.deepEqual(rows.map(s=>[s.title,s.id]),[['实际阶段','md:s1'],['后续阶段','md:h3']]);
  assert.deepEqual(markdownHeadingAt(source,from),{title:'实际阶段',unique:true});
  assert.deepEqual(markdownHeadingAt(source+'\n\n实际阶段\n----------\n结论。',from),{title:'实际阶段',unique:false});
  const raw=source.replace(/\n/g,'\r\n');
  const locator={kind:'markdown' as const,path:'讲义.md',sourceId:'md',heading:'实际阶段',startOffset:from,endOffset:end,quote:makeQuote(source,from,end)};
  const result=resolveMarkdownOrigin(raw,locator,undefined,markdownHeadings(raw),true);
  assert.equal(result.orphaned,false);
  assert.equal(source.slice(result.locator.startOffset,result.locator.endOffset),'本次观察记录。');
});

test('folder collections ignore examples and front matter, retain prior ATX section IDs and apply the document-title rule',()=>{
  const raw=['---','name: test','---','~~~md','# 示例标题','~~~','','课程','=====','','## 操作步骤 ###','正文'].join('\n');
  assert.equal(deriveMarkdownTitle(raw,'folder/课.md'),'课程');
  assert.deepEqual(outlineForCollectionMarkdown(raw,'file','课程').map(s=>[s.title,s.id]),[['课程','file:file'],['操作步骤','file:h2']]);
  assert.deepEqual(outlineFromMarkdown('# 课程\n## 原有章节\n旧正文','file').map(s=>[s.title,s.id]),[['原有章节','file:h2']]);
});
