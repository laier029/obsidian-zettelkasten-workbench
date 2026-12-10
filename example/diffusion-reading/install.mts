/** Assemble the annotated chapters from a pinned, public Git repository. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { makeQuote } from '../../workbench/src/core/anchors.ts';
import { appendEntry } from '../../workbench/src/core/learning-notes.ts';
import { markdownHeadings } from '../../workbench/src/core/markdown-outline.ts';
import { materialNote, literatureSkeleton, parseMaterialNote } from '../../workbench/src/core/material-note.ts';
import { markdownOriginalPassage } from '../../workbench/src/core/original-passage.ts';
import type { MarkdownLocator, Material, MaterialSection } from '../../workbench/src/core/types.ts';
import { literatureRecall } from '../../workbench/src/core/vault-recall.ts';

interface SourceSpan {
  span: [number, number];
  spacing?: [number, number, string][];
}
interface RecordSeed {
  id: string;
  chapter: number;
  selection: [number, number];
  thought: (string | SourceSpan)[];
  textSha256: string;
}
const {revision, records}: {revision: string; records: RecordSeed[]} =
  JSON.parse(await readFile(new URL('./records.json', import.meta.url), 'utf8'));
const upstream = 'https://github.com/zsc/diffusion_tutorial.git';
const folder = '10 资料/扩散模型（完整阅读）';
const sourceFolder = folder + '/教程';

// Spans use UTF-16 offsets. Spacing edits restore only whitespace from the saved note.
function restoreThought(seed: RecordSeed, chapter: string) {
  const thought = seed.thought.map(part => {
    if (typeof part === 'string') return part;
    let text = chapter.slice(...part.span);
    for (const [at, removed, inserted] of [...part.spacing ?? []].reverse()) {
      assert(/^\s*$/.test(text.slice(at, at + removed)) && /^\s*$/.test(inserted));
      text = text.slice(0, at) + inserted + text.slice(at + removed);
    }
    return text;
  }).join('');
  assert.equal(createHash('sha256').update(thought).digest('hex'), seed.textSha256,
    'The saved wording has changed: ' + seed.id);
  return thought;
}

async function build(gitDirectory: string, stage: string) {
  // Read the pinned Git objects even if the provided checkout has local edits.
  const show = (name: string) => execFileSync('git', ['-C', gitDirectory, 'show', revision + ':' + name],
    {maxBuffer: 8 * 1024 * 1024});
  const timestamp = new Date().toISOString();
  const material: Material = {
    schemaVersion: 2, id: 'diffusion-complete-reading', title: '扩散模型（完整阅读）',
    notePath: folder + '/资料.md', literaturePath: folder + '/Literature.md', topicPaths: [],
    sections: [], sources: [], createdAt: timestamp, updatedAt: timestamp
  };
  const sourceData = new Map<number, {raw:string; sections:MaterialSection[]; path:string; sourceId:string}>();
  const tutorial = join(stage, '教程');
  await mkdir(tutorial);
  for (const name of ['index.md', 'appendix-a.md', 'appendix-b.md', 'appendix-c.md', 'cover.jpg']) {
    await writeFile(join(tutorial, name), show(name));
  }
  for (let n = 1; n <= 14; n++) {
    const name = 'chapter' + n + '.md', raw = show(name).toString('utf8');
    const path = sourceFolder + '/' + name, sourceId = 'diffusion-chapter-' + n;
    await writeFile(join(tutorial, name), raw);
    const headings = markdownHeadings(raw);
    const title = headings.find(h => h.level === 1)?.heading;
    assert.ok(title, 'Missing chapter title in ' + name);
    const sections: MaterialSection[] = headings.map((h, order) => ({
      id: sourceId + ':' + h.key, sourceId, title: h.heading, level: h.level,
      order: material.sections.length + order,
      start: {kind:'markdown', heading:h.heading, offset:h.position.start.offset}
    }));
    material.sections.push(...sections);
    material.sources.push({id:sourceId, kind:'markdown', title, path, status:'ready'});
    sourceData.set(n, {raw, sections, path, sourceId});
  }
  let literature = literatureSkeleton(material);
  const expected = new Map<string, {thought:string; quote:string}>();
  for (const seed of records) {
    const {raw, sections, path, sourceId} = sourceData.get(seed.chapter)!;
    const [start, end] = seed.selection;
    const section = sections.findLast(s => s.start.kind === 'markdown' && s.start.offset <= start);
    assert.ok(section && section.start.kind === 'markdown');
    // Some chapters repeat their body headings in an overview. An ambiguous
    // Obsidian heading would override a correct exact-text locator.
    const uniqueHeading = sections.filter(other => other.title === section.title).length === 1;
    const locator: MarkdownLocator = {
      kind:'markdown', path, sourceId, heading:uniqueHeading ? section.title : undefined,
      startOffset:start, endOffset:end,
      quote:makeQuote(raw, start, end)
    };
    const quote = raw.slice(start, end), thought = restoreThought(seed, raw);
    assert.ok(quote.trim());
    const chapter = material.sources.find(s => s.id === sourceId)!.title;
    literature = appendEntry(literature, {id:seed.id, materialId:material.id,
      sectionId:section.id, chapter, thought, origin:locator, facts:[{text:quote,locator}]});
    expected.set(seed.id, {thought, quote});
  }
  const card = materialNote(material);
  await writeFile(join(stage, '资料.md'), card);
  await writeFile(join(stage, 'Literature.md'), literature);

  const stored = parseMaterialNote(await readFile(join(stage, '资料.md'), 'utf8'))!;
  assert.equal(stored.sources.length, 14);
  const rows = literatureRecall(await readFile(join(stage, 'Literature.md'), 'utf8'), stored, () => null);
  assert.equal(expected.size, 61);
  assert.equal(rows.length, expected.size);
  for (const [id, {thought,quote}] of expected) {
    const row = rows.find(r => r.address.block === id);
    assert.ok(row);
    assert.equal(row.text, thought);
    assert.equal(row.quotes.length, 1);
    assert.equal(row.quotes[0], quote);
    const location = row.origins[0]?.locator;
    assert.ok(location?.kind === 'markdown');
    const raw = await readFile(join(tutorial, basename(location.path)), 'utf8');
    assert.equal(markdownOriginalPassage(raw, location, markdownHeadings(raw)), quote);
  }
}

const [vaultArg, localSource, ...extra] = process.argv.slice(2);
if (!vaultArg || extra.length) throw Error('Usage: install.mts VAULT [UPSTREAM_GIT_CHECKOUT]');
const vault = resolve(vaultArg);
if (!(await stat(vault)).isDirectory()) throw Error('Choose an existing vault directory.');
const parent = join(vault, '10 资料'), destination = join(vault, folder);
if (await stat(destination).then(() => true, e => e.code === 'ENOENT' ? false : Promise.reject(e))) {
  throw Error('This material already exists. Choose a fresh vault. Existing path: ' + destination);
}
await mkdir(parent, {recursive:true});
const stage = await mkdtemp(join(parent, '.diffusion-build-'));
const temporaryGit = localSource ? undefined : await mkdtemp(join(tmpdir(), 'diffusion-source-'));
try {
  if (temporaryGit) {
    execFileSync('git', ['init', '--quiet', '--bare', temporaryGit]);
    execFileSync('git', ['-C',temporaryGit,'fetch','--quiet','--depth=1',upstream,revision], {stdio:'inherit'});
  }
  await build(temporaryGit ?? resolve(localSource!), stage);
  await mkdir(destination); // Reserve destination atomically after all data checks pass.
  await rename(stage, destination);
  console.log('Installed 14 chapters and 61 source-linked Literature entries at ' + destination);
} finally {
  await rm(stage, {recursive:true,force:true});
  if (temporaryGit) await rm(temporaryGit, {recursive:true,force:true});
}
