import type {
  EpubLocator,
  MarkdownLocator,
  Material,
  MaterialSection,
  PdfLocator,
  SourceLocator,
  TextQuote,
} from "./types";
import { findBestFuzzyMatch } from "./fuzzy-match";

const CONTEXT_LENGTH = 32;

export function locateMarkdownSelection(source: string, selected: string, proposedStart: number, proposedEnd: number): { startOffset: number; endOffset: number } {
  const start = clamp(proposedStart, 0, source.length);
  const end = clamp(proposedEnd, start, source.length);
  if (source.slice(start, end) === selected) return { startOffset: start, endOffset: end };

  let cursor = source.indexOf(selected);
  let nearest: number | undefined;
  while (cursor >= 0) {
    if (nearest === undefined || Math.abs(cursor - start) < Math.abs(nearest - start)) nearest = cursor;
    cursor = source.indexOf(selected, cursor + 1);
  }
  if (nearest !== undefined) return { startOffset: nearest, endOffset: nearest + selected.length };
  return { startOffset: start, endOffset: end };
}

export function makeQuote(source: string, startOffset: number, endOffset: number): TextQuote {
  const normalized = normalizeLineEndings(source);
  const start = clamp(startOffset, 0, normalized.length);
  const end = clamp(endOffset, start, normalized.length);
  return {
    exact: normalized.slice(start, end),
    prefix: normalized.slice(Math.max(0, start - CONTEXT_LENGTH), start),
    suffix: normalized.slice(end, Math.min(normalized.length, end + CONTEXT_LENGTH)),
  };
}

/** Retain the exact adopted sentence and the reader's real source coordinates. */
export function excerptLocator(locator:SourceLocator,selection:string,excerpt:string):SourceLocator|undefined{
  if(selection===excerpt)return locator;
  const first=selection.indexOf(excerpt);
  if(!excerpt||first!==selection.lastIndexOf(excerpt))return;
  if(locator.kind==='media')return locator;
  const source=locator.quote?.exact||selection;
  const at=source.indexOf(excerpt);
  const relative=locator.kind==='markdown'?renderedSelection(source,excerpt)
    :at>=0&&source.lastIndexOf(excerpt)===at?{startOffset:at,endOffset:at+excerpt.length}:undefined;
  if(!relative)return;
  const {startOffset:from,endOffset:to}=relative;
  const quote={exact:source.slice(from,to),
    prefix:((locator.quote?.prefix??'')+source.slice(Math.max(0,from-CONTEXT_LENGTH),from)).slice(-CONTEXT_LENGTH),
    suffix:(source.slice(to,to+CONTEXT_LENGTH)+(locator.quote?.suffix??'')).slice(0,CONTEXT_LENGTH)};
  if(locator.kind==='markdown'){
    if(locator.endOffset-locator.startOffset!==source.length)return;
    return {...locator,startOffset:locator.startOffset+from,endOffset:locator.startOffset+to,quote};
  }
  // PDF rectangles and an EPUB CFI still describe the original physical selection.
  return {...locator,quote};
}

export function relocateMarkdown(source: string, locator: MarkdownLocator): { locator: MarkdownLocator; confidence: number; orphaned: boolean } {
  const normalized = normalizeLineEndings(source);
  if(!locator.quote.exact)return {locator,confidence:1,orphaned:false};
  const direct = normalized.slice(locator.startOffset, locator.endOffset);
  if (direct === locator.quote.exact && (normalized.indexOf(direct)===normalized.lastIndexOf(direct) ||
      (locator.quote.prefix===normalized.slice(Math.max(0,locator.startOffset-CONTEXT_LENGTH),locator.startOffset) &&
       locator.quote.suffix===normalized.slice(locator.endOffset,locator.endOffset+CONTEXT_LENGTH))))
    return { locator, confidence: 1, orphaned: false };

  let cursor = normalized.indexOf(locator.quote.exact);
  let best: { start: number; score: number } | undefined;
  let tied=false;
  while (cursor >= 0) {
    const end = cursor + locator.quote.exact.length;
    const prefix = normalized.slice(Math.max(0, cursor - CONTEXT_LENGTH), cursor);
    const suffix = normalized.slice(end, Math.min(normalized.length, end + CONTEXT_LENGTH));
    const score = contextScore(locator.quote.prefix ?? "", prefix) * 0.45
      + contextScore(locator.quote.suffix ?? "", suffix) * 0.45 + 0.1;
    if (!best || score > best.score) {best = { start: cursor, score };tied=false;}
    else if(score===best.score)tied=true;
    cursor = normalized.indexOf(locator.quote.exact, cursor + 1);
  }
  if(tied)return {locator,confidence:0,orphaned:true};
  if (best && best.score >= 0.5) {
    const end = best.start + locator.quote.exact.length;
    return {
      locator: { ...locator, startOffset: best.start, endOffset: end, quote: makeQuote(normalized, best.start, end) },
      confidence: best.score,
      orphaned: false,
    };
  }

  const fuzzy = findBestFuzzyMatch(normalized, locator.quote.exact, locator.startOffset);
  if (!fuzzy) return { locator, confidence: 0, orphaned: true };
  return {
    locator: {
      ...locator,
      startOffset: fuzzy.startOffset,
      endOffset: fuzzy.endOffset,
      quote: makeQuote(normalized, fuzzy.startOffset, fuzzy.endOffset),
    },
    confidence: fuzzy.confidence,
    orphaned: fuzzy.confidence < 0.55,
  };
}

export function resolveSection(material: Material, locator: SourceLocator): MaterialSection | undefined {
  const candidates = material.sections
    .filter((section) => section.sourceId === locator.sourceId && section.start.kind === locator.kind)
    .sort((a, b) => a.order - b.order);
  if (!candidates.length) return undefined;

  let selected = candidates[0];
  for (const section of candidates) {
    if (section.start.kind === "pdf" && locator.kind === "pdf" && section.start.page <= locator.page) selected = section;
    if (section.start.kind === "markdown" && locator.kind === "markdown" && section.start.offset <= locator.startOffset) selected = section;
    if (section.start.kind === "epub" && locator.kind === "epub" && section.start.spineIndex <= (locator.spineIndex ?? 0)) selected = section;
  }
  return selected;
}

export function resolveLearningSection(material: Material, locator: SourceLocator): MaterialSection | undefined {
  if (material.collection?.kind === "markdown-folder" && locator.kind === "markdown") {
    return material.sections.find((section) => section.sourceId === locator.sourceId && section.level === 1);
  }
  return resolveSection(material, locator);
}

export function markdownFragment(locator:MarkdownLocator):string {
  return locator.block?'#^'+locator.block:locator.heading?'#'+locator.heading:'';
}

export function sourceLabel(locator: SourceLocator): string {
  if (locator.kind === "pdf") return `PDF 第 ${locator.page} 页`;
  if (locator.kind === "epub") return locator.chapter ? `EPUB · ${locator.chapter}` : "EPUB 原文";
  if (locator.kind === "markdown") return locator.block?'Markdown · 原文块 ^'+locator.block:locator.heading ? `Markdown · ${locator.heading}` : "Markdown 原文";
  const end = locator.endSeconds === undefined ? "" : `–${formatTime(locator.endSeconds)}`;
  return `视频 ${formatTime(locator.startSeconds)}${end}`;
}

export function sourceLink(locator: SourceLocator): string {
  const label = sourceLabel(locator);
  if (locator.kind === "pdf") return `[[${escapeWiki(locator.path)}#page=${locator.page}|${escapeAlias(label)}]]`;
  if (locator.kind === "markdown") {
    return `[[${escapeWiki(locator.path)}${markdownFragment(locator)}|${escapeAlias(label)}]]`;
  }
  const params = new URLSearchParams({ kind: locator.kind, sourceId: locator.sourceId });
  if (locator.kind === "epub") {
    params.set("path", locator.path);
    params.set("cfi", locator.cfi);
  } else {
    params.set("path", locator.pathOrUrl);
    params.set("start", String(locator.startSeconds));
    if (locator.endSeconds !== undefined) params.set("end", String(locator.endSeconds));
  }
  return `[${label}](obsidian://learning-workbench/open?${params.toString()})`;
}

export function isPdfLocator(value: SourceLocator): value is PdfLocator { return value.kind === "pdf"; }
export function isEpubLocator(value: SourceLocator): value is EpubLocator { return value.kind === "epub"; }

function normalizeLineEndings(value: string): string { return value.replace(/\r\n/g, "\n"); }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(value, max)); }

function contextScore(expected: string, actual: string): number {
  if (!expected && !actual) return 1;
  if (!expected || !actual) return 0;
  if (actual.endsWith(expected) || expected.endsWith(actual)) return 1;
  let shared = 0;
  const max = Math.min(expected.length, actual.length);
  for (let index = 1; index <= max; index += 1) {
    if (expected.slice(-index) === actual.slice(-index)) shared = index;
  }
  return shared / Math.max(expected.length, actual.length);
}

function escapeWiki(value: string): string { return value.replace(/[\[\]|]/g, "-"); }
function escapeAlias(value: string): string { return value.replace(/[\]|]/g, "-"); }
function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` : `${minutes}:${String(rest).padStart(2, "0")}`;
}

// Map text selected in Reading View back to source offsets, including common inline Markdown.
export function renderedSelection(source:string, selected:string, from=0, to=source.length):{startOffset:number;endOffset:number}|null {
  const raw=source.slice(from,to);
  function unique(haystack:string,needle:string){
    const first=haystack.indexOf(needle);
    return first>=0 && haystack.indexOf(needle,first+1)<0 ? first : -1;
  }
  const exact=unique(raw,selected);
  if(exact>=0)return {startOffset:from+exact,endOffset:from+exact+selected.length};
  const visible:string[]=[],offsets:number[]=[];
  const hidden=new Set<number>();
  for(const match of raw.matchAll(/\[\[([^\]|]+)\|([^\]]+)\]\]|\[([^\]]+)\]\([^)]+\)/g)){
    const label=match[2]??match[3], offset=match[2]!==undefined?match[0].indexOf('|')+1:1;
    for(let k=0;k<match[0].length;k++)if(k<offset || k>=offset+label.length)hidden.add(match.index!+k);
  }
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(hidden.has(i)||'*_`[]~'.includes(ch))continue;
    if(/\s/.test(ch)&&visible.at(-1)===' ')continue;
    visible.push(/\s/.test(ch)?' ':ch);offsets.push(from+i);
  }
  const needle=selected.replace(/\s+/g,' ').trim();
  const at=needle?unique(visible.join(''),needle):-1;
  return at<0?null:{startOffset:offsets[at],endOffset:offsets[at+needle.length-1]+1};
}
