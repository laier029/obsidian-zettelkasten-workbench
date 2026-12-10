// Files in the public simulation vault are parsed with the Workbench readers.
import assert from 'node:assert/strict';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import type {Vault} from 'obsidian';
import {stableId} from '../../learning-agent/core.mjs';
import {parseMaterialNote} from '../../workbench/src/core/material-note';
import {markdownOriginalPassage} from '../../workbench/src/core/original-passage';
import {markdownHeadings} from '../../workbench/src/core/markdown-outline';
import type {MarkdownLocator} from '../../workbench/src/core/types';
import {noteProperties, noteVersion} from '../../workbench/src/core/note-actions';
import {basisLinkResolver, indexLiteratureBlocks, literatureRecall, permanentRecall, type RecallRecord} from '../../workbench/src/core/vault-recall';

export function generatedPassage(raw:string, locator:MarkdownLocator) {
  return markdownOriginalPassage(raw,locator,markdownHeadings(raw));
}

export async function catalog(vault: string, literatureCount=24) {
  const load = (file:string) => readFile(join(vault, file), 'utf8');
  const rows: RecallRecord[] = [];
  const byBlock = new Map<string, RecallRecord|null>();
  for (const folder of (await readdir(join(vault, '10 资料'))).sort()) {
    const material = parseMaterialNote(await load('10 资料/' + folder + '/资料.md'))!;
    const raw = await load(material.literaturePath);
    const entries=literatureRecall(raw, material, () => null);
    indexLiteratureBlocks(byBlock,entries,raw);
    for (const row of entries) {
      row.version = noteVersion(raw);
      row.topics = material.topicPaths;
      rows.push(row);
    }
  }
  const paths=(await readdir(vault,{recursive:true})).filter(path=>path.endsWith('.md'));
  const resolve=basisLinkResolver(paths,name=>{
    const full=name.endsWith('.md')?name:name+'.md';
    return paths.includes(full)?full:undefined;
  });
  for (const name of (await readdir(join(vault, '永久笔记'))).sort()) {
    const path = '永久笔记/' + name;
    const raw = await load(path);
    for (const row of permanentRecall(raw, path, byBlock, resolve)) {
      row.version = noteVersion(raw);
      row.properties = noteProperties(raw);
      row.topics = [...new Set(row.basis.flatMap(b => rows.find(r => r.id === b.id)?.topics ?? []))];
      rows.push(row);
    }
  }
  const path = '开始模拟学习.md';
  const raw = await load(path);
  rows.push({id: stableId('N', 'ordinary:' + path), kind: 'ordinary', title:'开始模拟学习', text:raw, path,
    address:{path}, version:noteVersion(raw), quotes:[], basis:[], origins:[]});
  assert.equal(rows.filter(r => r.kind === 'permanent').length, 4);
  assert.equal(rows.filter(r => r.kind === 'literature').length, literatureCount);
  assert.ok(rows.filter(r => r.kind === 'permanent').every(r => r.basis.every(b => b.id)));
  return rows;
}

export async function archives(runtime:string) {
  const home = join(runtime, 'home', 'sessions');
  const paths: string[] = [];
  for (const p of await readdir(home, {recursive:true}).catch(e => {
    if (e.code === 'ENOENT') return [];
    throw e;
  })) if (p.endsWith('session.v4.jsonl')) paths.push(join(home,p));
  return paths;
}

export function vaultFiles(vault:string) {
  // Single-process disk adapter for the same vault calls used by the desktop project editor.
  return {
    getFolderByPath:(p:string)=>existsSync(join(vault,p)),
    createFolder:(p:string)=>mkdir(join(vault,p),{recursive:true}),
    create:(p:string,body:string)=>writeFile(join(vault,p),body,{flag:'wx'}),
    getFileByPath:(p:string)=>existsSync(join(vault,p))?{path:p}:undefined,
    read:(f:{path:string})=>readFile(join(vault,f.path),'utf8'),
    process:async(f:{path:string},edit:(raw:string)=>string)=>{
      const path=join(vault,f.path);
      await writeFile(path,edit(await readFile(path,'utf8')));
    }
  } as unknown as Vault;
}

type BookRead = {id:string; kind:string; version:string; text:string; block?:string; path:string};
export async function sessionReadbacks(file:string, records:RecallRecord[]) {
  const log = (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const names = new Map<string,string>();
  const reads:BookRead[] = [];
  const traversals:{cardId:string; cardBlock?:string; version:string; ids:string[]; unresolved:number; total:number}[] = [];
  function record(r:{id:string;kind:string;version:string;text:string}) {
    const live = records.find(note => note.id === r.id);
    assert.ok(live && r.version === live.version && r.kind === live.kind, '已读项应匹配当前 Markdown 类型和版本');
    assert.equal(r.text, live.text, '此模拟库条目的短正文应与工具实际返回逐字一致');
    reads.push({id:r.id, kind:r.kind, version:r.version, text:r.text, block:live.address.block, path:live.path});
  }
  for (const {type,data} of log) {
    if (type === 'tool/call') names.set(data.callId, data.name);
    if (type !== 'tool/result' || data.message.isError) continue;
    const tool = names.get(data.message.toolCallId);
    if (tool !== 'learning_read_note' && tool !== 'learning_read_basis') continue;
    for (const block of data.message.content) {
      if (block.type !== 'text') continue;
      const result = JSON.parse(block.text);
      if (tool === 'learning_read_note') {
        record(result);
        continue;
      }
      const parent = records.find(note => note.id === result.cardId);
      assert.ok(parent?.kind === 'permanent' && parent.version === result.cardVersion, '依据工具必须在正确类型和版本的父卡上运行');
      for (const child of result.records) {
        assert.ok(child.kind === 'literature' && parent.basis.some(b => b.id === child.id), '子项必须是该卡实际采用的 Literature');
        record(child);
      }
      traversals.push({cardId:parent.id,cardBlock:parent.address.block,version:result.cardVersion,
        ids:result.records.map((r:{id:string})=>r.id), unresolved:result.unresolved.length, total:result.total});
    }
  }
  return {id:log[0].id as string, reads, traversals};
}
