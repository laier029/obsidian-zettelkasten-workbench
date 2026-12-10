import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import d2l from '../../example/learning-simulation/d2l.mjs';
import google from '../../example/learning-simulation/google.mjs';
import {ideas} from '../../example/learning-simulation/ideas.mjs';
import {SemanticDiscovery} from '../../learning-agent/semantic.mjs';
import {readIdeas, reviseIdea} from '../../workbench/src/core/idea';
import {parseMaterialNote} from '../../workbench/src/core/material-note';
import {noteProperties} from '../../workbench/src/core/note-actions';
import {blockKey, literatureRecall, permanentRecall, recallPosition, type RecallRecord} from '../../workbench/src/core/vault-recall';
import {cases} from './cases.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const vault = resolve(args.find(arg => !arg.startsWith('--')) ?? join(root, '.local/learning-simulation-vault'));
const topic = '20 主题笔记/机器学习评估.md';
const literature = new Map<string, RecallRecord>();
const byAddress = new Map<string, RecallRecord>();
const read = (path:string) => readFile(join(vault,path),'utf8');
let quotesOnly = 0, links = 0;

for (const folder of await readdir(join(vault, '10 资料'))) {
  const material = parseMaterialNote(await read('10 资料/' + folder + '/资料.md'));
  assert.ok(material && material.topicPaths.includes(topic), '资料缺少评估领域');
  const fixture = [d2l, google].find(entry => entry.id === material.id);
  assert.ok(fixture, '材料 ID 未登记');
  const md = await read(material.literaturePath);
  const rows = literatureRecall(md, material, () => null);
  assert.equal(rows.length, fixture.notes.length);
  for (const row of rows) {
    const block = row.address.block;
    const authored = fixture.notes.find(n => n.id === block);
    assert.ok(block && authored && !literature.has(block), '缺失或重复的记录块');
    assert.equal(row.text, authored.thought);
    if (!row.text) quotesOnly++;
    assert.ok(recallPosition(md,row.address).exact, '旧记录失去定位');
    assert.deepEqual(row.quotes, [authored.excerpt]);
    const matches = row.origins.filter(o => o.precision === 'selection' && o.locator.kind === 'markdown');
    assert.equal(matches.length,1);
    const locator = matches[0].locator;
    assert.ok(locator.kind === 'markdown' && locator.path === material.sources[0].path);
    assert.equal((await read(locator.path)).slice(locator.startOffset, locator.endOffset), authored.excerpt);
    literature.set(block, {...row, topics:material.topicPaths});
    byAddress.set(blockKey(row.path,block),row);
  }
}
assert.equal(literature.size,24);
assert.ok(quotesOnly >= 2);
const cards = new Map<string, RecallRecord>();
for (const name of await readdir(join(vault,'永久笔记'))) {
  const path = '永久笔记/' + name;
  const raw = await read(path);
  const rows = permanentRecall(raw,path,byAddress,name => name.endsWith('.md') ? name : name + '.md');
  assert.equal(rows.length,1, '待检验问题被误算为一条新观点');
  const [row] = rows;
  const source = ideas.find(i => i.id === row.address.block);
  assert.ok(source && !cards.has(source.id));
  assert.equal(row.text,source.body);
  assert.equal(noteProperties(raw)?.['待检验问题'], source.question);
  assert.deepEqual(row.basis.map(b => b.address.block), source.basis);
  assert.ok(row.basis.every(b => b.id && literature.get(b.address.block!)?.id === b.id));
  cards.set(source.id,row);
  links += row.basis.length;
}
assert.equal(cards.size,4);
assert.equal(links,8);
assert.equal(new Set(cases.map(c => c.id)).size,8);
for (const task of cases) {
  for (const id of task.cards ?? []) assert.ok(cards.has(id), task.id);
  for (const id of task.anyEvidence ?? []) assert.ok(literature.has(id), task.id);
  for (const id of task.requiredBasis ?? []) {
    assert.ok(task.cards?.some(card => cards.get(card)?.basis.some(b => b.address.block === id)), task.id);
  }
  if (task.revision) {
    const row = cards.get(task.revision.card)!;
    const raw = await read(row.path);
    const [previous] = readIdeas(raw,row.path);
    const revised = reviseIdea(raw,previous,task.revision.body);
    const [current] = permanentRecall(revised,row.path,byAddress,s => s + '.md');
    assert.equal(current.text,task.revision.body);
    assert.equal(current.address.block,previous.id);
    assert.deepEqual(current.basis,row.basis);
  }
}
console.log(JSON.stringify({materials:2, literature:literature.size, quotesOnly, verifiedSourceLocations:literature.size,
  permanentNotes:cards.size, verifiedBasis:links, scenarioDefinitions:cases.length}, null, 2));

if (args.includes('--retrieval')) {
  const cache = await mkdtemp(join(tmpdir(),'learning-simulation-index-'));
  try {
    const search = new SemanticDiscovery({projectRoot:root,cacheDirectory:cache});
    for (const task of cases.filter(c => c.expected === 'recall')) {
      const pool = [...literature.values()].filter(r => r.address.materialId !== task.excludeMaterial);
      for (const strategy of ['keyword','semantic']) {
        const result = await search.search(pool,{topic,query:task.question,limit:5,strategy});
        assert.equal(result.mode,strategy,result.warning ?? '未使用指定检索方式');
        const top5 = result.hits.map((h:{id:string}) => pool.find(r => r.id === h.id)?.address.block);
        assert.ok(top5.length && top5.every(Boolean), '检索为空或返回无效 ID');
        const found = top5.findIndex((id:string) => task.anyEvidence?.includes(id));
        console.log(JSON.stringify({task:task.id,strategy,top5,firstAcceptedRank:found < 0 ? null : found + 1}));
      }
    }
  } finally { await rm(cache,{recursive:true,force:true}); }
}
