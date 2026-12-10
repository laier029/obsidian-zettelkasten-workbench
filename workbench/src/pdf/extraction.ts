import { spawn, execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { PageText, SourceLocator, TocEntry } from '../core/types';

export interface OcrOptions {
  ocrPath: string;
  tesseractPath: string;
  language: string;
  onLog?: (line: string) => void;
  signal?: AbortSignal;
}

function ocrEnvironment(ocrPath: string, tesseractPath: string): NodeJS.ProcessEnv {
  const directories = [tesseractPath, ocrPath].filter(path.isAbsolute).map(p => path.dirname(p));
  return { ...process.env, PATH: [...new Set([...directories, '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH || '/usr/bin:/bin'])].join(path.delimiter) };
}

function executableOutput(file: string, args: string[], env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env, signal, timeout: 30_000, maxBuffer: 256 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (signal?.aborted) reject(cancelled());
      else if (error) reject(new Error(`${file}: ${error.message}`));
      else resolve(`${stdout}\n${stderr}`);
    });
  });
}

export async function checkOcrDependencies(ocrPath: string, tesseractPath: string): Promise<string[]> {
  const env = ocrEnvironment(ocrPath, tesseractPath);
  const checks = await Promise.allSettled([
    executableOutput(ocrPath || 'ocrmypdf', ['--version'], env),
    executableOutput(tesseractPath || 'tesseract', ['--list-langs'], env),
  ]);
  const issues: string[] = [];
  if (checks[0].status === 'rejected') issues.push('无法运行 OCRmyPDF。请安装后在设置中指定可执行文件路径。');
  if (checks[1].status === 'rejected') issues.push('无法运行 Tesseract。请安装 Tesseract 及所需语言包。');
  else if (!/^chi_sim\s*$/m.test(checks[1].value)) issues.push('Tesseract 缺少简体中文 chi_sim 语言包；可通过 brew install tesseract-lang 安装。');
  return issues;
}

function cancelled(): Error {
  return Object.assign(new Error('文字识别已取消。'), { name: 'AbortError' });
}

async function assertPdf(file: string): Promise<void> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (size < 16) throw new Error('OCR 输出为空或不完整。');
    const header = Buffer.alloc(8);
    await handle.read(header, 0, header.length, 0);
    const tail = Buffer.alloc(Math.min(size, 2048));
    await handle.read(tail, 0, tail.length, size - tail.length);
    if (!header.toString('ascii').startsWith('%PDF-') || !tail.includes(Buffer.from('%%EOF'))) throw new Error('OCR 输出不是完整的 PDF；原有文件未替换。');
  } finally { await handle.close(); }
}

/** Run on a separate process group so cancellation also stops OCR worker processes. */
export async function runOcr(inputAbs: string, outputAbs: string, options: OcrOptions): Promise<void> {
  if (!path.isAbsolute(inputAbs) || !path.isAbsolute(outputAbs)) throw new Error('OCR 输入和输出必须使用绝对路径。');
  if (path.resolve(inputAbs) === path.resolve(outputAbs)) throw new Error('请保留原始 PDF，OCR 结果必须使用另一个文件名。');
  if (options.signal?.aborted) throw cancelled();
  const language = options.language.trim() || 'chi_sim+eng';
  if (!/^[a-zA-Z_]+(?:\+[a-zA-Z_]+)*$/.test(language)) throw new Error('OCR 语言格式无效，例如 chi_sim+eng。');
  const ocrPath = options.ocrPath || 'ocrmypdf';
  const tesseractPath = options.tesseractPath || 'tesseract';
  const env = ocrEnvironment(ocrPath, tesseractPath);
  const languages = await executableOutput(tesseractPath, ['--list-langs'], env, options.signal);
  const available = new Set(languages.split(/\r?\n/).map(line => line.trim()));
  const missing = language.split('+').filter(lang => !available.has(lang));
  if (missing.length) throw new Error(`Tesseract 缺少语言包：${missing.join('、')}。`);
  if (options.signal?.aborted) throw cancelled();
  await fs.access(inputAbs);
  await fs.mkdir(path.dirname(outputAbs), { recursive: true });
  const temporary = path.join(path.dirname(outputAbs), `.${path.basename(outputAbs)}.${randomUUID()}.partial.pdf`);
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(ocrPath, [
        '-l', language, '--skip-text', '--output-type', 'pdf', '--optimize', '0',
        '--jobs', '2', '--no-progress-bar', inputAbs, temporary,
      ], { env, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
      let lastOutput = '';
      let abortRequested = false;
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const sendSignal = (signal: NodeJS.Signals) => {
        if (child.pid === undefined) return;
        try {
          if (process.platform !== 'win32') process.kill(-child.pid, signal);
          else child.kill(signal);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') options.onLog?.(`停止任务时遇到问题：${String(error)}`);
        }
      };
      const abort = () => {
        if (abortRequested) return;
        abortRequested = true;
        sendSignal('SIGINT');
        killTimer = setTimeout(() => sendSignal('SIGKILL'), 5000);
      };
      const cleanup = () => {
        options.signal?.removeEventListener('abort', abort);
        if (killTimer) clearTimeout(killTimer);
      };
      const onData = (data: Buffer) => {
        const text = data.toString('utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
        lastOutput = (lastOutput + text).slice(-8000);
        options.onLog?.(text);
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.once('error', error => { cleanup(); reject(new Error(`无法启动 OCRmyPDF：${error.message}`)); });
      child.once('close', (code, signal) => {
        cleanup();
        if (abortRequested) reject(cancelled());
        else if (code === 0) resolve();
        else reject(new Error(`OCRmyPDF 未完成（${signal || code}）。${lastOutput.trim()}`));
      });
      options.signal?.addEventListener('abort', abort, { once: true });
      if (options.signal?.aborted) abort();
    });
    if (options.signal?.aborted) throw cancelled();
    await assertPdf(temporary);
    if (options.signal?.aborted) throw cancelled();
    await fs.rename(temporary, outputAbs);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

interface PdfTextItem { str?: string; hasEOL?: boolean; transform?: number[]; width?: number; height?: number }
interface PdfOutline { title?: string; dest?: string | unknown[] | null; items?: PdfOutline[] }
interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: Record<string, unknown>): { promise: Promise<void> };
  cleanup?(): void;
}
export interface PdfDocument {
  numPages: number;
  getPage(page: number): Promise<PdfPage>;
  getPageLabels(): Promise<string[] | null>;
  getOutline(): Promise<PdfOutline[] | null>;
  getDestination(name: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
  destroy(): Promise<void>;
}

async function loadDocument(bytes: ArrayBuffer): Promise<PdfDocument> {
  // Delay the Obsidian dependency so the pure indexing logic is testable in Node.
  const { loadPdfJs } = require('obsidian') as typeof import('obsidian');
  const pdfjs = await loadPdfJs();
  return await pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise as PdfDocument;
}

/** Keep reading-order items and explicit line breaks; do not sort columns by x alone. */
export function textFromItems(items: PdfTextItem[]): string {
  let text = '';
  let previous: PdfTextItem | undefined;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    if (previous && text && !text.endsWith('\n') && !text.endsWith(' ')) {
      const y = item.transform?.[5];
      const previousY = previous.transform?.[5];
      const changedLine = y !== undefined && previousY !== undefined && Math.abs(y - previousY) > Math.max(2, (item.height || previous.height || 10) * 0.5);
      if (changedLine) text += '\n';
      else if (/[A-Za-z0-9]$/.test(text) && /^[A-Za-z0-9]/.test(item.str)) text += ' ';
    }
    text += item.str;
    if (item.hasEOL && !text.endsWith('\n')) text += '\n';
    previous = item;
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function pageText(document:PdfDocument,number:number):Promise<string>{
  const page=await document.getPage(number);
  try{return textFromItems((await page.getTextContent()).items);}
  finally{page.cleanup?.();}
}

export async function pdfOriginalPassages(bytes:ArrayBuffer,locators:SourceLocator[]):Promise<Map<SourceLocator,string>>{
  const document=await loadDocument(bytes),result=new Map<SourceLocator,string>(),pages=new Map<number,string>();
  try{
    for(const loc of locators){
      if(loc.kind!=='pdf'||!Number.isInteger(loc.page)||loc.page<1||loc.page>document.numPages)continue;
      if(!pages.has(loc.page))pages.set(loc.page,await pageText(document,loc.page).catch(()=>''));
      result.set(loc,pages.get(loc.page)!);
    }
    return result;
  }finally{await document.destroy();}
}

/** Exported for testing document failures without relying on private Obsidian PDF APIs. */
export async function extractDocument(document: PdfDocument): Promise<{ pages: PageText[]; toc: TocEntry[]; warnings: string[] }> {
  const pages: PageText[] = [];
  const warnings: string[] = [];
  let labels: string[] | null = null;
  try { labels = await document.getPageLabels(); }
  catch { warnings.push('PDF 页码标签读取失败；使用 PDF 实际页码。'); }
  for (let number = 1; number <= document.numPages; number++) {
    try {
      const text=await pageText(document,number);
      pages.push({ pdfPage: number, text, ...(labels?.[number - 1] ? { label: labels[number - 1] } : {}) });
      if (text.replace(/\s/g, '').length < 15) warnings.push(`PDF 第 ${number} 页文字很少；可能为空白、图表或尚未成功识别。`);
    } catch (error) {
      pages.push({ pdfPage: number, text: '', ...(labels?.[number - 1] ? { label: labels[number - 1] } : {}) });
      warnings.push(`PDF 第 ${number} 页读取失败：${String(error)}`);
    }
  }
  const toc: TocEntry[] = [];
  const visit = async (nodes: PdfOutline[], level: number) => {
    for (const node of nodes) {
      try {
        const destination = typeof node.dest === 'string' ? await document.getDestination(node.dest) : node.dest;
        if (destination?.length && node.title?.trim()) {
          const index = typeof destination[0] === 'number' ? destination[0] : await document.getPageIndex(destination[0]);
          if (Number.isInteger(index) && index >= 0 && index < document.numPages) toc.push({ title: node.title.trim(), page: index + 1, level });
          else warnings.push(`目录“${node.title}”的目标页无效，已忽略。`);
        }
      } catch { warnings.push(`目录“${node.title || '未命名'}”无法定位，需手动核对。`); }
      if (node.items?.length) await visit(node.items, level + 1);
    }
  };
  try { await visit(await document.getOutline() || [], 1); }
  catch { warnings.push('PDF 书签读取失败，请手动确认目录。'); }
  if (!toc.length) {
    toc.push(...suggestToc(pages));
    warnings.push(toc.length ? '目录来自正文标题规则匹配，必须核对标题与起始页后使用。' : '未识别到可靠目录，请添加章节标题和 PDF 起始页。');
  }
  return { pages, toc, warnings };
}

export async function extractPdf(bytes: ArrayBuffer): Promise<{ pages: PageText[]; toc: TocEntry[]; warnings: string[] }> {
  const document = await loadDocument(bytes);
  try { return await extractDocument(document); }
  finally { await document.destroy(); }
}

/** A few labels or stray OCR artifacts are not enough to make a scan usable for selection. */
export function hasSearchablePdfText(pages: readonly { text: string }[]): boolean {
  return pages.some(page => page.text.replace(/\s/g, '').length > 30);
}

interface ChapterCandidate extends TocEntry { chapter: number; printedPage?: number }

const CHINESE_DIGITS: Record<string, number> = { "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };

function chapterNumber(value: string): number | null {
  const compact = value.replace(/\s/g, "");
  if (/^\d+$/.test(compact)) return Number(compact);
  if (!/^[〇零一二三四五六七八九十百两]+$/.test(compact)) return null;
  let total = 0; let current = 0;
  for (const char of compact) {
    if (char === "十" || char === "百") {
      const unit = char === "十" ? 10 : 100;
      total += (current || 1) * unit; current = 0;
    } else current = CHINESE_DIGITS[char] ?? 0;
  }
  return total + current;
}

function compactChinese(value: string): string {
  return value.replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, "").replace(/\s+/g, " ").trim();
}

function cleanChapterTitle(value: string): string {
  return compactChinese(value)
    .replace(/^[“”"'‘’：:、.·…\-\s]+/, "")
    .replace(/(?:\.{2,}|…+|·{2,}|\s{2,}).*$/, "")
    .replace(/\s+\d{1,4}\s*$/, "")
    .replace(/[“”"'‘’：:、.·…\-\s]+$/, "")
    .trim();
}

function plausibleTitle(title: string): boolean {
  const chinese = title.match(/[\u3400-\u9fff]/g)?.length ?? 0;
  return chinese >= 2 && title.length <= 60;
}

function chapterLine(line: string): { chapter: number; title: string; printedPage?: number } | null {
  const normalized = compactChinese(line);
  const match = normalized.match(/^[“”"'‘’\s]*第\s*([〇零一二三四五六七八九十百两\d\s]+)\s*章\s*(.*)$/u);
  if (!match) return null;
  const chapter = chapterNumber(match[1]);
  if (!chapter || chapter > 200) return null;
  const remainder = match[2].trim();
  const printed = remainder.match(/(?:\.{2,}|…+|·{2,}|\s{2,})\s*(\d{1,4})\s*$/)?.[1] ?? remainder.match(/\s(\d{1,4})\s*$/)?.[1];
  const title = cleanChapterTitle(remainder);
  if (!plausibleTitle(title)) return null;
  return { chapter, title, ...(printed ? { printedPage: Number(printed) } : {}) };
}

function contentsCandidates(pages: PageText[]): { entries: ChapterCandidate[]; endPage: number } {
  const frontLimit = Math.max(12, Math.ceil(pages.length * 0.15));
  const entries: ChapterCandidate[] = [];
  let endPage = 0;
  for (const page of pages.filter(item => item.pdfPage <= frontLimit)) {
    const lines = page.text.split(/\r?\n/).map(compactChinese).filter(Boolean);
    const parsed = lines.map(chapterLine).filter((item): item is NonNullable<typeof item> => Boolean(item?.printedPage));
    const contentsLike = parsed.length >= 2 || lines.slice(0, 8).some(line => /^(?:目录|contents|table of contents)$/i.test(line.replace(/\s/g, "")));
    if (!contentsLike) continue;
    endPage = Math.max(endPage, page.pdfPage);
    for (const entry of parsed) entries.push({ title: entry.title, page: page.pdfPage, level: 1, chapter: entry.chapter, printedPage: entry.printedPage });
  }
  return { entries, endPage };
}

function bodyCandidates(pages: PageText[], afterPage: number): ChapterCandidate[] {
  const entries: ChapterCandidate[] = [];
  for (const page of pages) {
    if (page.pdfPage <= afterPage) continue;
    const lines = page.text.split(/\r?\n/).map(compactChinese).filter(Boolean).slice(0, 14);
    for (const line of lines) {
      const entry = chapterLine(line);
      if (!entry) continue;
      entries.push({ title: entry.title, page: page.pdfPage, level: 1, chapter: entry.chapter });
      break;
    }
  }
  return entries;
}

function contiguous(entries: ChapterCandidate[]): ChapterCandidate[] {
  const result: ChapterCandidate[] = [];
  let previousPage = 0;
  for (let number = 1; number <= 200; number++) {
    const candidate = entries.filter(item => item.chapter === number && item.page > previousPage).sort((a, b) => a.page - b.page)[0];
    if (!candidate) break;
    result.push(candidate); previousPage = candidate.page;
  }
  return result.length >= 3 ? result : [];
}

function locateContentsEntries(contents: ChapterCandidate[], body: ChapterCandidate[]): ChapterCandidate[] {
  const unique = [...new Map(contents.map(entry => [entry.chapter, entry])).values()].sort((a, b) => a.chapter - b.chapter);
  if (contiguous(unique).length !== unique.length || !unique[0]?.printedPage) return [];
  const exact = new Map(body.map(entry => [entry.chapter, entry]));
  const anchors = unique.flatMap(entry => {
    const found = exact.get(entry.chapter);
    return found && entry.printedPage !== undefined ? [found.page - entry.printedPage] : [];
  });
  if (!anchors.length) return [];
  anchors.sort((a, b) => a - b);
  const offset = anchors[Math.floor(anchors.length / 2)];
  const located = unique.map(entry => {
    const found = exact.get(entry.chapter);
    return { ...entry, title: plausibleTitle(entry.title) ? entry.title : found?.title ?? entry.title, page: found?.page ?? (entry.printedPage! + offset) };
  });
  return contiguous(located);
}

/** Prefer a contiguous directory sequence; reject sparse OCR matches rather than showing a misleading partial outline. */
export function suggestToc(pages: PageText[]): TocEntry[] {
  const contents = contentsCandidates(pages);
  const body = bodyCandidates(pages, contents.endPage);
  const fromContents = locateContentsEntries(contents.entries, body);
  const chosen = fromContents.length ? fromContents : contiguous(body);
  return chosen.map(({ chapter, title, page, level }) => ({
    title: `第${chapterLabel(chapter)}章 ${title}`,
    page,
    level,
  }));
}

function chapterLabel(value: number): string {
  if (value <= 0) return String(value);
  if (value < 10) return "一二三四五六七八九"[value - 1];
  if (value === 10) return "十";
  if (value < 20) return `十${"一二三四五六七八九"[value - 11]}`;
  if (value < 100) return `${"一二三四五六七八九"[Math.floor(value / 10) - 1]}十${value % 10 ? "一二三四五六七八九"[value % 10 - 1] : ""}`;
  return String(value);
}

export async function renderPdfPage(bytes: ArrayBuffer, number: number): Promise<Blob> {
  const document = await loadDocument(bytes);
  try {
    if (!Number.isInteger(number) || number < 1 || number > document.numPages) throw new Error('PDF 页码超出范围。');
    const page = await document.getPage(number);
    const natural = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 2000 / Math.max(natural.width, natural.height));
    const viewport = page.getViewport({ scale });
    const canvas = globalThis.document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建 PDF 页面画布。');
    try {
      await page.render({ canvas, canvasContext: context, viewport, background: 'rgb(255,255,255)' }).promise;
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('页面图片生成失败。')), 'image/png'));
    } finally { canvas.width = 0; canvas.height = 0; page.cleanup?.(); }
  } finally { await document.destroy(); }
}
