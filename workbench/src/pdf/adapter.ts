import { Component, TFile, type App } from "obsidian";
import { makeQuote, resolveSection } from "../core/anchors";
import type { IndexedUnit, Material, MaterialSection, MaterialSource, PdfLocator, PdfRect, SelectionContext, SourceAdapter, SourceLocator } from "../core/types";
import { extractPdf } from "./extraction";
import { textRangeFromSelection } from "./text-layer-anchor";
import { PdfViewerAdapter } from "./viewer-adapter";

export class PdfSourceAdapter implements SourceAdapter {
  readonly kind = "pdf" as const;
  readonly viewer: PdfViewerAdapter;
  constructor(private readonly app: App, component: Component, private readonly materialForPath: (path: string) => Material | undefined) { this.viewer = new PdfViewerAdapter(app, component); }

  async capture(): Promise<SelectionContext | null> {
    const context = this.viewer.getContext();
    const selection = context?.viewRoot.ownerDocument.getSelection();
    if (!context || !selection || selection.rangeCount < 1 || selection.isCollapsed || !context.viewRoot.contains(selection.anchorNode) || !context.viewRoot.contains(selection.focusNode)) return null;
    if (context.viewRoot.querySelector(".lw-reader-margin")?.contains(selection.anchorNode)) return null;
    const excerpt = selection.toString();
    if (!excerpt.trim()) return null;
    const material = this.materialForPath(context.file.path);
    const source = material?.sources.find((item) => [item.path, item.readingPath, item.originalPath].includes(context.file.path));
    if (!material || !source) return null;
    const range = selection.getRangeAt(0);
    const firstRect = range.getClientRects()[0] ?? range.getBoundingClientRect();
    const pageEl = this.viewer.pageElementFromRect(firstRect, context);
    const page = pageEl ? this.viewer.pageNumber(pageEl, context) : this.viewer.getCurrentPageNumber();
    if (!page) return null;
    const locator: PdfLocator = { kind: "pdf", sourceId: source.id, path: context.file.path, page, quote: makeQuote(excerpt, 0, excerpt.length) };
    if (pageEl) {
      const textRange = textRangeFromSelection(pageEl, range);
      if (textRange) locator.textRange = textRange;
      locator.rects = rectsForSelection(range, pageEl, page);
    }
    const section = resolveSection(material, locator);
    return { materialId: material.id, sourceId: source.id, sectionId: section?.id, sectionTitle: section?.title ?? "全文", locator, excerpt };
  }

  async open(locator: SourceLocator): Promise<boolean> {
    if (locator.kind !== "pdf") return false;
    const active = this.app.workspace.getActiveFile();
    if (active?.path !== locator.path) await this.app.workspace.openLinkText(locator.path, "", false);
    const area=locator.rects?.find(rect=>rect.pageNumber===locator.page);
    return this.viewer.goToPage(locator.page,{area,path:locator.path});
  }

  render(locator: SourceLocator): string { return locator.kind === "pdf" ? `[[${locator.path}#page=${locator.page}]]` : ""; }
  async resolve(locator: SourceLocator): Promise<{ locator: SourceLocator; confidence: number; orphaned: boolean }> { return locator.kind === "pdf" ? { locator, confidence: locator.textRange || locator.rects?.length ? 0.9 : 0.65, orphaned: false } : { locator, confidence: 0, orphaned: true }; }

  async getOutline(source: MaterialSource): Promise<MaterialSection[]> {
    const result = await this.extract(source);
    return result.toc.map((entry, index) => ({ id: `${source.id}:p${entry.page}:${index}`, sourceId: source.id, title: entry.title, level: entry.level, order: index, start: { kind: "pdf", page: entry.page } }));
  }

  async getText(source: MaterialSource): Promise<IndexedUnit[]> {
    const result = await this.extract(source);
    return result.pages.map((page) => ({ id: `${source.id}:p${page.pdfPage}`, materialId: "", sourceId: source.id, title: `PDF 第 ${page.pdfPage} 页`, text: page.text, locator: { kind: "pdf", sourceId: source.id, path: source.readingPath || source.path, page: page.pdfPage, quote: makeQuote(page.text, 0, Math.min(page.text.length, 200)) } }));
  }

  private async extract(source: MaterialSource) {
    const file = this.app.vault.getAbstractFileByPath(source.readingPath || source.path);
    if (!(file instanceof TFile)) throw new Error(`找不到 PDF：${source.readingPath || source.path}`);
    return extractPdf(await this.app.vault.readBinary(file));
  }
}

function rectsForSelection(range: Range, page: HTMLElement, pageNumber: number): PdfRect[] {
  const parent = page.getBoundingClientRect();
  if (!parent.width || !parent.height) return [];
  return Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => ({ pageNumber, left: (rect.left - parent.left) / parent.width, top: (rect.top - parent.top) / parent.height, width: rect.width / parent.width, height: rect.height / parent.height })).filter((rect) => rect.left <= 1 && rect.top <= 1).slice(0, 40);
}
