import { parseViews, stableId } from '../../../learning-agent/core.mjs';
import { readIdeas } from './idea';
import { readerNotes } from './reader-notes';
import {posix} from 'node:path';
import type { Material, MaterialSection, SourceLocator } from './types';
import type {NoteProperty} from './note-actions';

export interface RecallAddress {
  path: string;
  materialId?: string;
  entryId?: string;
  block?: string;
  chapter?: string;
  text?: string;
}

export interface RecallOrigin {
  label: string;
  locator: SourceLocator;
  precision: 'selection' | 'block' | 'page' | 'chapter';
  quoteIndexes?:number[];
}

export interface RecallRecord {
  id: string;
  title: string;
  path: string;
  kind: 'literature' | 'permanent' | 'ordinary';
  version?: string;
  topics?: string[];
  properties?: Record<string,NoteProperty>;
  text: string;
  chapter?: string;
  address: RecallAddress;
  quotes: string[];
  origins: RecallOrigin[];
  basis: {id?: string; label: string; address: RecallAddress}[];
}

type RecallMaterial = Pick<Material,'id'|'title'|'literaturePath'|'sources'|'sections'>;
type LinkPath = (path: string, from: string) => string | undefined;
const identity = (...parts: unknown[]) => stableId('N', JSON.stringify(parts));
const titleFor = (path: string) => path.split('/').at(-1)!.replace(/\.md$/i, '');

export function standaloneLiterature(path: string, firstHeading?: string): RecallMaterial | undefined {
  const named = /^(.+?)\s*·\s*Literature\s*$/i.exec(firstHeading ?? '');
  if (!named && !/^Literature$/i.test(titleFor(path))) return;
  const title = named?.[1].trim() || ((firstHeading && !/^Literature$/i.test(firstHeading)) ? firstHeading : path.split('/').at(-2) || titleFor(path));
  return {id:'literature-file:'+path, title, literaturePath:path, sources:[], sections:[]};
}

// Obsidian may open its first candidate for a shortened link. A saved basis
// needs an exact local path or a unique candidate before it can count as read.
export function basisLinkResolver(paths:string[], native:LinkPath):LinkPath {
  const byName=new Map<string,string[]>();
  const withoutExtension=(p:string)=>p.replace(/\.md$/i,'').toLowerCase();
  for(const path of paths){
    const normalized=withoutExtension(path),name=posix.basename(normalized);
    const matches=byName.get(name);
    if(matches)matches.push(normalized);else byName.set(name,[normalized]);
  }
  return (link,from)=>{
    const resolved=native(link,from);
    if(!resolved)return;
    const wanted=withoutExtension(link),current=withoutExtension(resolved);
    const relative=posix.join(posix.dirname(withoutExtension(from)),wanted);
    if(wanted.startsWith('./')||wanted.startsWith('../'))return current===relative?resolved:undefined;
    if(current===wanted.replace(/^\//,'')||current===relative)return resolved;
    const candidates=byName.get(posix.basename(wanted))?.filter(p=>p.endsWith('/'+wanted));
    return candidates?.length===1&&candidates[0]===current?resolved:undefined;
  };
}

type ChapterFile = {path:string;headings?:{heading:string;position:{start:{offset:number}}}[];
  blocks?:Record<string,{id:string;position:{start:{offset:number};end:{offset:number}}}>};
export function linkedSourceChapter(link: string, from: string, resolve: (name:string, from:string)=>ChapterFile|undefined): SourceLocator|undefined {
  const marker = link.indexOf('#');
  if (marker <= 0) return;
  const heading = link.slice(marker + 1).trim();
  if (!heading) return;
  const file = resolve(link.slice(0,marker), from);
  if (!file || file.path === from || !/\.md$/i.test(file.path)) return;
  if(heading.startsWith('^')){
    const block=heading.slice(1),cached=file.blocks?.[block];
    if(!/^[\w-]+$/.test(block)||cached?.id!==block)return;
    return {kind:'markdown',sourceId:'vault-file:'+file.path,path:file.path,block,
      startOffset:cached.position.start.offset,endOffset:cached.position.end.offset,quote:{exact:''}};
  }
  const matches = file.headings?.filter(section => section.heading === heading);
  if (matches?.length !== 1) return;
  const offset = matches[0].position.start.offset;
  return {kind:'markdown',sourceId:'vault-file:'+file.path,path:file.path,heading,startOffset:offset,endOffset:offset,quote:{exact:''}};
}

function sourceOrigin(material: RecallMaterial, locator: SourceLocator, chapter?: string): RecallOrigin {
  const source = material.sources.find(s => s.id === locator.sourceId);
  if(locator.kind==='markdown'&&locator.block)return {locator,precision:'block',label:(source?.title||titleFor(locator.path))+' · 原文块 ^'+locator.block};
  const coarse = chapter || (locator.kind === 'epub' && (!locator.cfi || /^epubcfi\(\/6\/\d+\)$/.test(locator.cfi)) ? locator.chapter || '当前章节' : '')
    || (locator.kind === 'markdown' && !locator.quote.exact ? locator.heading || '当前章节' : '');
  const precision = coarse ? 'chapter' : locator.kind === 'pdf' && !locator.rects?.length ? 'page' : 'selection';
  const position = coarse ? '章节 · '+coarse :
    locator.kind === 'pdf' ? '第 '+locator.page+' 页'+(precision === 'selection' ? ' · 选段' : '') :
    '选段'+(locator.kind === 'markdown' && locator.heading ? ' · '+locator.heading : '');
  const title = source?.title || (locator.kind === 'markdown' ? titleFor(locator.path) : material.title);
  return {locator, precision, label: title+' · '+position};
}

// A historical link and its full saved locator can describe the same destination.
function destination(locator: SourceLocator): string {
  let position;
  switch (locator.kind) {
    case 'markdown': position = locator.block ? ['block',locator.block] : [locator.startOffset, locator.endOffset, locator.heading]; break;
    case 'epub': position = locator.cfi; break;
    case 'pdf': position = [locator.page, locator.rects ?? []]; break;
    case 'media': position = [locator.startSeconds, locator.endSeconds]; break;
  }
  return JSON.stringify([locator.sourceId, locator.kind === 'media' ? locator.pathOrUrl : locator.path, locator.kind, position]);
}

export function literatureRecall<T extends RecallMaterial>(markdown: string, material: T,
  sectionLocator: (material:T, section:MaterialSection)=>SourceLocator|null, resolveQuoteLink?: (link:string)=>SourceLocator|undefined): RecallRecord[] {
  const records: RecallRecord[] = [];
  const seen = new Set<string>();
  for (const card of readerNotes(markdown, material, resolveQuoteLink)) {
    // A copied passage is a valid source; never present its words as the learner's claim.
    const thought = card.view ? card.thought : card.thought.split('\n').filter(row => !/^\s*>/.test(row)).join('\n').trim();
    const quoteOnly = !thought && card.quotes.length > 0;
    if ((!thought && !quoteOnly) || /^\^[\w-]+$/.test(thought)) continue;
    const path = material.literaturePath;
    const address: RecallAddress = {path, materialId: material.id, chapter: card.chapter};
    if (card.view) {
      address.entryId = card.view.id;
      if (card.view.anchored) address.block = card.view.id;
    } else if (quoteOnly) {
      address.entryId = card.id;
      if (markdown.split(/\r?\n/).some(row => row.trimEnd().match(/(?:^| )\^([\w-]+)$/)?.[1] === card.id)) address.block = card.id;
    } else if(card.blockId){address.block=card.blockId;address.entryId=card.blockId;}
    else address.text = thought;

    const id = card.blockId?.match(/^N-[0-9a-f]{16}$/)?.[0] ?? identity('literature', material.id, address.entryId ?? [card.chapter, thought]);
    if (seen.has(id)) continue;
    seen.add(id);
    const places = new Map<string,SourceLocator>();
    for (const loc of card.locations) {
      const key = destination(loc);
      if (!places.has(key) || ('quote' in loc && loc.quote?.exact)) places.set(key,loc);
    }
    const origins = Array.from(places.values(),loc => sourceOrigin(material, loc));
    if (!origins.length && card.chapter) {
      const chapters = material.sections.filter(s => card.sectionId?s.id===card.sectionId:s.title === card.chapter);
      if (chapters.length === 1) {
        const loc = sectionLocator(material, chapters[0]);
        if (loc) origins.push(sourceOrigin(material, loc, card.chapter));
      }
    }
    const captured = card.locations.flatMap(loc => 'quote' in loc && loc.quote?.exact ? [loc.quote.exact] : []);
    const quotes=[...new Set([...card.quotes,...captured])];
    if(card.quoteBindings){
      for(const origin of origins){
        const here=destination(origin.locator);
        origin.quoteIndexes=[...new Set(card.quoteBindings.filter(b=>destination(b.locator)===here)
          .map(b=>quotes.indexOf(b.text)).filter(i=>i>=0))];
      }
    }
    records.push({id, title: material.title, path, kind: 'literature', text: thought,
      chapter: card.chapter, address, quotes, origins, basis: []});
  }
  return records;
}

// Ordinary Markdown saved in the permanent-notes folder can be recalled without
// adding metadata to it. Ignore quoted material and managed revision history.
function handwrittenIdeas(markdown: string, managedIds: Set<string>) {
  const lines = markdown.split(/\r?\n/);
  const items: {text: string; chapter?: string; block?: string; basis?: string}[] = [];
  let chapter: string | undefined;
  let paragraph: string[] = [];
  function flush(block?: string) {
    const text = paragraph.join('\n').trim();
    if (text) items.push({text, chapter, block});
    paragraph = [];
  }
  let i = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end >= 0) i = end+1;
  }
  for (; i < lines.length; i++) {
    const row = lines[i];
    const block = /(?:^| )\^([\w-]+)\s*$/.exec(row);
    if (block && managedIds.has(block[1])) {
      flush();
      const end = lines.indexOf('<!-- learning-draft:'+block[1]+' -->', i+1);
      if (end >= 0) i = end;
      continue;
    }
    if (/^依据[：:]\s*\[\[/.test(row)) {
      flush();
      const previous = items.at(-1);
      if (previous && previous.chapter === chapter) previous.basis = (previous.basis || '')+row;
      continue;
    }
    const heading = /^#{1,6}\s+(.+)$/.exec(row);
    if (heading) {flush();chapter = heading[1].trim();continue;}
    if (!row.trim() || /^\s*>/.test(row)) {flush();continue;}
    if (/^\s*<!--/.test(row)) {
      flush();
      while (!lines[i].includes('-->') && i+1 < lines.length) i++;
      continue;
    }
    if (block) {
      const body = row.slice(0, block.index).trimEnd();
      if (body) paragraph.push(body);
      // Obsidian also allows a standalone block ID after a blank line.
      if (!paragraph.length && !body && items.length && items.at(-1)!.chapter === chapter) items.at(-1)!.block = block[1];
      else flush(block[1]);
    } else paragraph.push(row);
  }
  flush();
  return items;
}

export function permanentRecall(markdown: string, path: string, literatureByBlock: ReadonlyMap<string, RecallRecord|null>, resolve: LinkPath): RecallRecord[] {
  const title = titleFor(path);
  const ideas = readIdeas(markdown, path);
  const records: RecallRecord[] = [];
  function sourcesFor(links: string) {
    const basis: RecallRecord['basis'] = [];
    const origins: RecallOrigin[] = [];
    for (const link of links.matchAll(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g)) {
      const [name, fragment] = link[1].trim().split('#', 2);
      const linkedPath = name ? resolve(name, path) : path;
      const block = fragment?.startsWith('^') ? fragment.slice(1) : undefined;
      const record = linkedPath && block ? literatureByBlock.get(blockKey(linkedPath, block)) : undefined;
      const address = record?.address ?? {path: linkedPath??name, block, chapter: block ? undefined : fragment};
      if (basis.some(b => b.address.path === address.path && b.address.block === address.block && b.address.chapter === address.chapter)) continue;
      basis.push({id: record?.id, label: record ? record.title+(record.chapter ? ' · '+record.chapter : '') : link[1], address});
      for (const origin of record?.origins ?? []) {
        if (!origins.some(o => destination(o.locator) === destination(origin.locator))) origins.push(origin);
      }
    }
    return {basis, origins};
  }
  for (const idea of ideas) {
    records.push({id: identity('permanent', path, idea.id), kind: 'permanent', title, path,
      text: idea.text, address: {path, block: idea.id}, ...sourcesFor(idea.basis), quotes: []});
  }
  for (const part of handwrittenIdeas(markdown, new Set(ideas.map(i => i.id)))) {
    const id = identity('permanent', path, part.block ?? [part.chapter, part.text]);
    const address = {path, block: part.block, chapter: part.chapter, text: part.text};
    if (!records.some(r => r.id === id)) records.push({id, kind: 'permanent', title, path, chapter: part.chapter,
      text: part.text, address, ...sourcesFor(part.basis ?? ''), quotes: []});
  }
  return records;
}

export function blockKey(path: string, block: string) {return JSON.stringify([path, block]);}

export function indexLiteratureBlocks(index:Map<string,RecallRecord|null>,records:RecallRecord[],markdown:string) {
  const occurrences=new Map<string,number>();
  for(const match of markdown.matchAll(/(?:^| )\^([\w-]+)[\t ]*\r?$/gm))
    occurrences.set(match[1],(occurrences.get(match[1])??0)+1);
  for(const row of records){
    const block=row.address.block;
    if(!block||row.kind!=='literature')continue;
    const key=blockKey(row.path,block);
    const previous=index.get(key);
    const unique=occurrences.get(block)===1&&(previous===undefined||previous?.id===row.id);
    index.set(key,unique?row:null);
  }
}

// Resolve against the current file once more when following an old chat receipt.
export function recallPosition(content: string, address: RecallAddress): {line?: number; exact: boolean} {
  const rows = content.split(/\r?\n/);
  if (address.block) {
    const matches = rows.flatMap((row,i) => row.trimEnd().match(/(?:^| )\^([\w-]+)$/)?.[1] === address.block ? [i] : []);
    if (matches.length === 1) {
      const entry=address.entryId&&address.materialId?parseViews(content,address.materialId,address.path).find(v=>v.id===address.entryId):undefined;
      return {line:entry?.line??matches[0],exact:true};
    }
    if(matches.length>1)return {exact:false};
  } else if (address.entryId && address.materialId) {
    const entries=parseViews(content,address.materialId,address.path).filter(v=>v.id===address.entryId);
    if(entries.length===1&&entries[0].line!==undefined)return {line:entries[0].line,exact:true};
  }
  if (address.text) {
    const text = address.text, source = rows.join('\n');
    const at = source.indexOf(text);
    if (at >= 0 && source.indexOf(text, at+1) < 0) return {line: source.slice(0,at).split('\n').length-1, exact: true};
  }
  if (address.chapter) {
    const headings = rows.flatMap((row,i) => /^#{1,6}\s+(.+?)\s*$/.exec(row)?.[1] === address.chapter ? [i] : []);
    if (headings.length === 1) return {line: headings[0], exact: !address.block && !address.text && !address.entryId};
  }
  return {exact: !address.block && !address.text && !address.entryId && !address.chapter};
}
