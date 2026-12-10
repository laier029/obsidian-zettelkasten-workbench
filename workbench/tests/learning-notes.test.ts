import test from 'node:test';
import assert from 'node:assert/strict';
import {appendEntry, ensureAnchor, LiteratureEntryConflict, permanentText} from '../src/core/learning-notes';
import {newReadingDraft, saveReadingDraft} from '../src/core/reading-draft';
import {parseViews} from '../../learning-agent/core.mjs';
import type {LiteratureEntry} from '../src/core/learning-agent';
const note:LiteratureEntry={id:'ann-unit',materialId:'A',chapter:'第一章',thought:'我的判断',facts:[{text:'12个',locator:{kind:'pdf',path:'a.pdf',page:2,sourceId:'a'}}]};
const material={id:'A',sections:[],literaturePath:'A/Literature.md'};

test('another window can retry the same entry but must retain a changed draft until separately saved',async()=>{
  const original=newReadingDraft(material);
  original.thought='最初判断。';
  const stale=structuredClone(original);
  let disk='# Literature\r\n';
  const store=async(entry:LiteratureEntry)=>{disk=appendEntry(disk,entry);};
  await saveReadingDraft(original,material,store);
  const saved=disk;
  const retry=structuredClone(stale);
  await saveReadingDraft(retry,material,store);
  assert.equal(disk,saved);
  stale.thought='复核后我改了判断。';
  await assert.rejects(saveReadingDraft(stale,material,store),LiteratureEntryConflict);
  assert.equal(stale.thought,'复核后我改了判断。');assert.equal(disk,saved);
  assert.notEqual(stale.entryId,original.savedView!.id);
  await saveReadingDraft(stale,material,store);
  assert.deepEqual(parseViews(disk,material.id,material.literaturePath).map(v=>v.text),['最初判断。','复核后我改了判断。']);
  assert.ok(!/(?<!\r)\n/.test(disk));
});

test('an altered evidence set or chapter is not an idempotent retry',()=>{
  const saved=appendEntry('# Literature',note);
  assert.throws(()=>appendEntry(saved,{...note,facts:[]}),LiteratureEntryConflict);
  assert.throws(()=>appendEntry(saved,{...note,chapter:'第二章'}),LiteratureEntryConflict);
  assert.equal(appendEntry(saved+'\n无关的手写记录。\n',note),saved+'\n无关的手写记录。\n');
});

test('Markdown headings inside a saved thought or fenced example do not split the next entry',()=>{
  const thought='先看条件。\n\n## 我的补充\n样本量会改变判断。';
  const chapter={...note,thought,facts:[]};
  const initial='# Literature\r\n\r\n## 第一章\r\n\r\n~~~md\r\n## 演示标题\r\n~~~\r\n\r\n## 第二章\n\n保留这段手写记录。\n';
  const first=appendEntry(initial,chapter);
  const second=appendEntry(first,{...chapter,id:'ann-next',thought:'另一条观察。'});
  assert.deepEqual(parseViews(second,'A','L').map(v=>v.text),[thought,'另一条观察。']);
  assert.equal(appendEntry(second,chapter),second);
  assert.ok(second.includes('~~~md\r\n## 演示标题\r\n~~~'));
  assert.ok(second.indexOf('^ann-next')<second.indexOf('## 第二章'));
  assert.ok(second.endsWith('## 第二章\n\n保留这段手写记录。\n'));
});

test('edits and excerpts added during save stay in the next draft',async()=>{
  const d=newReadingDraft(material);
  d.thought='第一段的疑问。';
  const oldId=d.entryId;
  let release!:()=>void;
  const gate=new Promise<void>(done=>{release=done;});
  let disk='# Literature';
  const pending=saveReadingDraft(d,material,async entry=>{await gate;disk=appendEntry(disk,entry);});
  d.thought='第二段的疑问。';
  d.chatQuotes=[...note.facts];
  release();
  assert.match(await pending,/后续编辑/);
  assert.ok(disk.includes('第一段的疑问。') && !disk.includes('第二段的疑问。') && !disk.includes('12个'));
  assert.equal(d.savedView!.id,oldId);assert.notEqual(d.entryId,oldId);
  assert.equal(d.thought,'第二段的疑问。');assert.deepEqual(d.chatQuotes,note.facts);
  await saveReadingDraft(d,material,async entry=>{disk=appendEntry(disk,entry);});
  assert.equal(d.thought,'');assert.ok(disk.includes('第二段的疑问。') && disk.includes('12个'));
});
test('fact-only, viewpoint-only and repeat save preserve existing text and attribution',()=>{
 const fact=appendEntry('# 保留',{...note,thought:''});assert.match(fact,/12个/);assert.deepEqual(parseViews(fact,'A','L'),[]);
 const view=appendEntry('# 保留',{...note,facts:[]});assert.equal(parseViews(view,'A','L')[0].text,'我的判断');
 const both=appendEntry('# 保留',note);assert.equal(appendEntry(both,note),both);assert.match(both,/a.pdf#page=2/);
});
test('old notes get anchors only when saving a confirmed relationship',()=>{
 const legacy='- **我的理解 / 问题**：人工观点\n\n<details>\n原文\n<!-- /learning-workbench:annotation:old_1 -->\n</details>';
 const ref=parseViews(legacy,'A','10 资料/A/Literature.md')[0];assert.equal(ref.anchored,false);
 const anchored=ensureAnchor(legacy,ref);assert.equal(ensureAnchor(anchored,ref),anchored);
 assert.match(permanentText('观点',[ref],'p'),new RegExp('Literature#\\^'+ref.id));
});

test('legacy multiline viewpoints keep their identity and exclude nested quotes',()=>{
 const note='- **我的理解 / 问题**：先检查单位。\n再核对范围。\n\n<details>\n- **我的观点**：摘录中的假批注 ^fake\n<!-- /learning-workbench:annotation:legacy-multiline -->\n</details>';
 const [view,...others]=parseViews(note,'A','L');
 assert.equal(view.text,'先检查单位。 再核对范围。');assert.deepEqual(others,[]);
 const anchored=ensureAnchor(note,view);
 assert.equal(parseViews(anchored,'A','L')[0].id,view.id);assert.equal(ensureAnchor(anchored,view),anchored);
});

test('study responses expire when their selected chapter or a field they could replace has changed',async()=>{
  const {studyRequestVersion}=await import('../src/core/reading-draft');
  const d=newReadingDraft(material);
  const facts=studyRequestVersion(d,'facts');d.caret=3;assert.equal(studyRequestVersion(d,'facts'),facts);
  d.chapterMode=true;assert.notEqual(studyRequestVersion(d,'facts'),facts);
  const link=studyRequestVersion(d,'link');d.reply='我在等待时写下的判断。';assert.notEqual(studyRequestVersion(d,'link'),link);
  const draft=studyRequestVersion(d,'draft');d.permanent='我的新表述。';assert.notEqual(studyRequestVersion(d,'draft'),draft);
});
