import {mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, writeFile} from 'node:fs/promises';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import d2l from '../example/learning-simulation/d2l.mjs';
import google from '../example/learning-simulation/google.mjs';
import {ideas} from '../example/learning-simulation/ideas.mjs';
import {makeQuote} from '../workbench/src/core/anchors';
import {safeName} from '../workbench/src/core/file-names';
import {appendEntry, permanentText} from '../workbench/src/core/learning-notes';
import {literatureSkeleton, materialNote} from '../workbench/src/core/material-note';
import {topicNote} from '../workbench/src/core/topic-note';
import type {ViewRecord} from '../workbench/src/core/learning-agent';
import type {MarkdownLocator, Material} from '../workbench/src/core/types';

interface Reading {
  id: string;
  title: string;
  author: string;
  url: string;
  version: string;
  license: string;
  licenseUrl: string;
  sections: {id:string; title:string; text:string}[];
  notes: {id:string; section:string; thought:string; excerpt:string}[];
}

const topic = '机器学习评估';
const topicPath = '20 主题笔记/' + topic + '.md';
const fixedDate = '2026-12-09T00:00:00.000Z';
const startPage = '开始模拟学习.md';

function buildFiles() {
  const files = new Map<string,string>();
  const materials: Material[] = [];
  const records = new Map<string,ViewRecord>();
  const cardLinks: string[] = [];
  for (const reading of [d2l, google] as Reading[]) {
    const folder = '10 资料/' + safeName(reading.title);
    const sourcePath = folder + '/原文.md';
    const sourceId = 'source-' + reading.id;
    const material: Material = {
      schemaVersion: 2, id: reading.id, title: reading.title,
      notePath: folder + '/资料.md', literaturePath: folder + '/Literature.md', topicPaths: [topicPath],
      sources: [{id: sourceId, kind:'markdown', title: reading.title, path: sourcePath, status:'ready'}],
      sections: [], createdAt: fixedDate, updatedAt: fixedDate,
    };
    let body = [
      '# ' + reading.title, '',
      '标明的短引句沿用上游原文措辞，其余段落为本地教学改写。Literature 中的选段均定位到本页。',
      '', '- 参考来源：[' + reading.title + '](' + reading.url + ')',
      '- 原作者：' + reading.author, '- 资料版本：' + reading.version,
      '- 上游许可声明：[' + reading.license + '](' + reading.licenseUrl + ')', '',
    ].join('\n');
    const sectionOffsets = new Map<string,number>();
    for (const section of reading.sections) {
      body += '\n';
      const offset = body.length;
      body += '## ' + section.title + '\n\n';
      sectionOffsets.set(section.id, body.length);
      body += section.text + '\n';
      material.sections.push({
        id: section.id, title: section.title, sourceId, level: 1, order: material.sections.length,
        start: {kind:'markdown', heading:section.title, offset},
      });
    }
    let literature = literatureSkeleton(material);
    for (const note of reading.notes) {
      const section = reading.sections.find(s => s.id === note.section);
      if (!section) throw Error('无法解析 Literature 章节：' + note.id);
      const at = section.text.indexOf(note.excerpt);
      if (!note.excerpt || at === -1 || section.text.indexOf(note.excerpt, at+1) !== -1) {
        throw Error('选段未在该章节中唯一出现：' + note.id);
      }
      const startOffset = sectionOffsets.get(section.id)! + at;
      const endOffset = startOffset + note.excerpt.length;
      const locator: MarkdownLocator = {
        kind:'markdown', sourceId, path:sourcePath, heading:section.title, startOffset, endOffset,
        quote: makeQuote(body, startOffset, endOffset),
      };
      if (records.has(note.id)) throw Error('重复的 Literature 块：' + note.id);
      records.set(note.id, {
        id:note.id, materialId:material.id, path:material.literaturePath,
        text:note.thought || note.excerpt, anchored:true,
      });
      literature = appendEntry(literature, {
        id:note.id, materialId:material.id, sectionId:section.id, chapter:section.title,
        thought:note.thought, origin:locator, facts:[{text:note.excerpt, locator}],
      });
    }
    files.set(sourcePath, body);
    files.set(material.notePath, materialNote(material));
    files.set(material.literaturePath, literature);
    materials.push(material);
  }
  for (const idea of ideas) {
    const path = '永久笔记/' + safeName(idea.title) + '.md';
    if (files.has(path)) throw Error('重复的永久笔记：' + idea.title);
    const basis = idea.basis.map((id:string) => {
      const record = records.get(id);
      if (!record) throw Error('未找到依据：' + id);
      return record;
    });
    const header = ['---','simulated: true'];
    if (idea.question) header.push('待检验问题: ' + JSON.stringify(idea.question));
    header.push('---', '', '# ' + idea.title, '');
    files.set(path, header.join('\n') + permanentText(idea.body + ' ^' + idea.id, basis, idea.id));
    cardLinks.push('- [[' + path + '|' + idea.title + ']]');
  }
  files.set(topicPath, topicNote(topic, materials) + cardLinks.join('\n') + '\n');
  files.set(startPage, [
    '# 模拟学习库', '',
    '本库用于复现学习任务。两份阅读材料根据公开来源改写，所有 Literature、永久观点及待检验问题均为模拟读者记录。',
    '', '先打开 [[' + topicPath + '|' + topic + ']] 选择材料或永久观点。打开各材料的 Literature 可逐条回到本地选段。',
    '', '## 阅读材料', '', ...materials.map(m => '- [[' + m.notePath + '|' + m.title + ']] · [[' + m.literaturePath + '|Literature]]'),
    '', '## 永久观点', '', ...cardLinks, '',
  ].join('\n'));
  return files;
}

function missing(error:unknown) {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

async function pathExists(path:string) {
  try { await stat(path); return true; }
  catch (error) { if (missing(error)) return false; throw error; }
}

async function protectExistingVaults(path:string) {
  let ancestor = path;
  while (!await pathExists(ancestor)) ancestor = dirname(ancestor);
  ancestor = await realpath(ancestor);
  for (;;) {
    if (await pathExists(join(ancestor, '.obsidian'))) {
      throw Error('请选择已有 Obsidian 库以外的独立目录。');
    }
    const parent = dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }
}

async function build(destination:string) {
  const files = buildFiles();
  if (await pathExists(destination) && (await readdir(destination)).length > 0) {
    // Check the entry note first, so a misdirected run never walks another vault.
    if (!await pathExists(join(destination, startPage))) throw Error('目标不是独立模拟库，请指定空目录。');
    for (const [name, expected] of files) {
      const existing = await readFile(join(destination, name), 'utf8').catch(error => {
        if (missing(error)) return undefined;
        throw error;
      });
      if (existing !== expected) throw Error('目标已有内容与模拟库不符，已保留原文件。请指定新目录：' + name);
    }
    for (const entry of await readdir(destination, {recursive:true, withFileTypes:true})) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const name = relative(destination, join(entry.parentPath, entry.name)).split(sep).join('/');
      if (!name.startsWith('.') && !files.has(name)) throw Error('模拟库中还有其他笔记，请改用新目录：' + name);
    }
    console.log('模拟库已存在，内容一致：' + destination);
    return;
  }
  await protectExistingVaults(destination);
  const parent = dirname(destination);
  await mkdir(parent, {recursive:true});
  const staged = await mkdtemp(join(parent, '.learning-simulation-'));
  try {
    for (const [name, content] of files) {
      const path = join(staged, name);
      await mkdir(dirname(path), {recursive:true});
      await writeFile(path, content, {flag:'wx'});
    }
    await rename(staged, destination);
  } finally {
    await rm(staged, {recursive:true, force:true});
  }
  console.log('已创建独立模拟库：' + destination);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1) throw Error('用法：build-learning-simulation.ts [独立输出目录]');
await build(args.length ? resolve(args[0]) : join(root, '.local/learning-simulation-vault'));
