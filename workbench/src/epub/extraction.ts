import type { EpubLocator, IndexedUnit, MaterialSection, MaterialSource, SourceLocator } from "../core/types";

import { installFoliateCustomElementGuard } from "./foliate-guard";

interface BookSection { id?: string; cfi?: string; createDocument?: () => Promise<Document> | Document; unload?: () => void }
interface TocItem { label?: string; href?: string; subitems?: TocItem[] }
interface BookHandle {
  sections?: BookSection[];
  toc?: TocItem[];
  resolveHref?: (href: string) => { index?: number } | null;
  resolveCFI?: (cfi:string)=>{index:number;anchor:(doc:Document)=>Range}|null;
  destroy?: () => void;
}

async function openEpub(buffer:ArrayBuffer,filename:string){
  installFoliateCustomElementGuard();
  const { makeBook } = await import("foliate-js/view.js") as unknown as { makeBook: (file: File) => Promise<BookHandle> };
  return makeBook(new File([buffer], filename, { type: "application/epub+zip" }));
}
const hiddenContent = "script, style, noscript, template, [hidden]";

function visibleText(root: Element | DocumentFragment): string {
  const copy = root.cloneNode(true) as Element | DocumentFragment;
  for (const hidden of copy.querySelectorAll(hiddenContent)) hidden.remove();
  return copy.textContent ?? "";
}

function sectionFor(book: BookHandle, loc: EpubLocator, outline: MaterialSection[]) {
  const step = /^epubcfi\(\/6\/(\d+)(?:\[[^\]]*\])?(?:![\s\S]+)?\)$/u.exec(loc.cfi);
  const index = step ? Number(step[1]) / 2 - 1 : loc.spineIndex;
  if (loc.cfi && !step || index === undefined || !Number.isInteger(index) || index < 0) return;
  if (loc.spineIndex !== undefined && index !== loc.spineIndex) return;
  const section = book.sections?.[index];
  if (!section) return;
  if (loc.spineHref) {
    if (section.id !== loc.spineHref) return;
  } else {
    const hrefs = outline.flatMap(s => s.sourceId === loc.sourceId && s.start.kind === "epub"
      && s.start.spineIndex === index && s.start.href ? [s.start.href] : []);
    if (!hrefs.length || !hrefs.every(href => book.resolveHref?.(href)?.index === index)) return;
  }
  return { index, section };
}

function containingElement(node: Node): Element | null {
  return node.nodeType === 1 ? node as Element : node.parentElement;
}

export async function epubOriginalPassages(
  bytes: ArrayBuffer, filename: string, locators: SourceLocator[], outline: MaterialSection[],
): Promise<Map<SourceLocator, string>> {
  const book = await openEpub(bytes, filename);
  const docs = new Map<BookSection, Document | undefined>();
  const result = new Map<SourceLocator, string>();
  try {
    for (const loc of locators) {
      if (loc.kind !== "epub") continue;
      try {
        const item = sectionFor(book, loc, outline);
        if (!item) continue;
        if (!docs.has(item.section)) docs.set(item.section, await item.section.createDocument?.());
        const doc = docs.get(item.section);
        if (!doc) continue;
        if (!loc.cfi.includes("!")) {
          result.set(loc, visibleText(doc.body ?? doc.documentElement));
          continue;
        }
        // A CFI counts all original elements, including hidden ones. Filter only after resolving it.
        const resolved = book.resolveCFI?.(loc.cfi);
        if (resolved?.index !== item.index) continue;
        const range = resolved.anchor(doc);
        const start = containingElement(range.startContainer);
        if (start?.closest(hiddenContent) || containingElement(range.endContainer)?.closest(hiddenContent)) continue;
        if (range.collapsed) {
          const paragraph = start?.closest("p,li,blockquote,h1,h2,h3,h4,h5,h6,td,th");
          if (paragraph) result.set(loc, visibleText(paragraph));
        } else {
          result.set(loc, visibleText(range.cloneContents()));
        }
      } catch { /* An unreadable target supplies no verified passage. */ }
    }
    return result;
  } finally {
    for (const section of docs.keys()) section.unload?.();
    book.destroy?.();
  }
}

export async function extractEpub(buffer: ArrayBuffer, filename: string, source: MaterialSource): Promise<{ sections: MaterialSection[]; units: IndexedUnit[] }> {
  const book=await openEpub(buffer,filename);
  try {
    const units: IndexedUnit[] = [];
    for (const [index, section] of (book.sections ?? []).entries()) {
      let text = "";
      try {
        const doc = await section.createDocument?.();
        if (doc) text = visibleText(doc.body ?? doc.documentElement).replace(/\s+/g, " ").trim();
      } finally { section.unload?.(); }
      units.push({ id: `${source.id}:s${index}`, materialId: "", sourceId: source.id, title: `EPUB 第 ${index + 1} 节`, text, locator: { kind: "epub", sourceId: source.id, path: source.path, cfi: section.cfi || `epubcfi(/6/${(index + 1) * 2})`, spineIndex: index,...(section.id?{spineHref:section.id}:{}) } });
    }
    const sections: MaterialSection[] = [];
    const visit = (items: TocItem[], level: number): void => {
      for (const item of items) {
        const resolved = item.href ? book.resolveHref?.(item.href) : null;
        const index = Number.isInteger(resolved?.index) ? resolved!.index! : 0;
        if (item.label?.trim()) sections.push({ id: `${source.id}:toc${sections.length}`, sourceId: source.id, title: item.label.trim(), level, order: sections.length, start: { kind: "epub", spineIndex: index, cfi: book.sections?.[index]?.cfi, href: item.href } });
        if (item.subitems?.length) visit(item.subitems, level + 1);
      }
    };
    visit(book.toc ?? [], 1);
    if (!sections.length) units.forEach((unit, index) => sections.push({ id: `${source.id}:toc${index}`, sourceId: source.id, title: unit.title, level: 1, order: index, start: { kind: "epub", spineIndex: index, cfi: (unit.locator.kind === "epub" ? unit.locator.cfi : undefined) } }));
    for (const unit of units) {
      const index = unit.locator.kind === "epub" ? unit.locator.spineIndex ?? 0 : 0;
      const owner = [...sections].reverse().find((section) => section.start.kind === "epub" && section.start.spineIndex <= index);
      if (owner) { unit.sectionId = owner.id; unit.title = owner.title; if (unit.locator.kind === "epub") unit.locator.chapter = owner.title; }
    }
    return { sections, units };
  } finally { book.destroy?.(); }
}
