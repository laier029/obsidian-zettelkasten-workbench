import { MarkdownView, TFile, type App } from "obsidian";
import { locateMarkdownSelection, makeQuote, markdownFragment, renderedSelection, resolveLearningSection } from "../core/anchors";
import { resolveMarkdownOrigin } from "../core/original-passage";
import { markdownHeadingAt, markdownHeadings, outlineFromMarkdown } from "../core/markdown-outline";
import type { IndexedUnit, MarkdownLocator, Material, MaterialSection, MaterialSource, SelectionContext, SourceAdapter, SourceLocator } from "../core/types";

export class MarkdownSourceAdapter implements SourceAdapter {
  readonly kind = "markdown" as const;
  constructor(private readonly app: App, private readonly materialForPath: (path: string) => Material | undefined) {}

  async capture(): Promise<SelectionContext | null> {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    const candidates = [active, ...this.app.workspace.getLeavesOfType("markdown").map((leaf) => leaf.view).filter((item): item is MarkdownView => item instanceof MarkdownView)]
      .filter((item, index, all): item is MarkdownView => Boolean(item) && all.indexOf(item) === index);
    let captured:{file:TFile;text:string;content:string;startOffset:number;endOffset:number;heading?:string}|undefined;
    for(const view of candidates.filter(item=>item.containerEl.isShown())){
      const file=view.file;
      if(!file || !this.materialForPath(file.path)?.sources.some(s=>s.path===file.path||s.readingPath===file.path))continue;
      if(view.getMode()==='preview'){
        const sel=view.containerEl.ownerDocument.getSelection();
        const preview=view.containerEl.querySelector('.markdown-preview-view');
        if(!sel?.rangeCount||sel.isCollapsed||!preview?.contains(sel.anchorNode)||!preview.contains(sel.focusNode))continue;
        const text=sel.toString().trim();if(!text)continue;
        const raw=await this.app.vault.cachedRead(file),content=raw.replace(/\r\n?/g,'\n');
        const range=sel.getRangeAt(0);
        const headings=[...preview.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h=>!h.classList.contains('inline-title'));
        const previous=headings.filter(h=>h.contains(range.startContainer)||!!(h.compareDocumentPosition(range.startContainer)&Node.DOCUMENT_POSITION_FOLLOWING)).at(-1);
        const native=this.app.metadataCache.getFileCache(file)?.headings;
        const cache=raw===content&&native?native:markdownHeadings(content);
        const matching=cache.filter(h=>h.heading===previous?.textContent?.trim());
        const first=matching.length===1?cache.findIndex(h=>h===matching[0]):-1;
        const scoped=first>=0?renderedSelection(content,text,cache[first].position.start.offset,cache[first+1]?.position.start.offset):null;
        const pos=scoped??renderedSelection(content,text);
        if(!pos)throw Error('无法唯一确定这段文字的位置，请多选几个字，或切换到编辑视图。');
        captured={file,text,content,...pos,heading:scoped?cache[first].heading:undefined};break;
      }
      const editor=view.editor,text=editor.getSelection();
      if(!text.trim())continue;
      const content=editor.getValue();
      const pos=locateMarkdownSelection(content,text,editor.posToOffset(editor.getCursor('from')),editor.posToOffset(editor.getCursor('to')));
      captured={file,text,content,...pos};break;
    }
    if(!captured)return null;
    const {file,text,content,startOffset:start,endOffset:end}=captured;
    const material=this.materialForPath(file.path)!;
    const source=material.sources.find(s=>s.path===file.path||s.readingPath===file.path)!;
    const locator: MarkdownLocator = {
      kind: "markdown",
      sourceId: source.id,
      path: file.path,
      heading: captured.heading??markdownHeadingAt(content, start)?.title,
      startOffset: start,
      endOffset: end,
      quote: makeQuote(content, start, end),
    };
    const section = resolveLearningSection(material, locator);
    return { materialId: material.id, sourceId: source.id, sectionId: section?.id, sectionTitle: section?.title ?? locator.heading ?? "全文", locator, excerpt: text };
  }

  async open(locator: SourceLocator, requireExact=false): Promise<boolean> {
    if (locator.kind !== "markdown") return false;
    await this.app.workspace.openLinkText(locator.block?locator.path:locator.path+markdownFragment(locator), "", false);
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.file || view.file.path !== locator.path) return false;
    const content = view.editor.getValue();
    const cache=this.app.metadataCache.getFileCache(view.file);
    const resolved = resolveMarkdownOrigin(content,locator,locator.block?cache?.blocks?.[locator.block]:undefined,cache?.headings??markdownHeadings(content),requireExact);
    if (resolved.orphaned) return false;
    const from=view.editor.offsetToPos(resolved.locator.startOffset);
    const to=view.editor.offsetToPos(resolved.locator.endOffset);
    if(view.getMode()==='preview')view.previewMode.applyScroll(from.line);
    else {
      view.editor.setSelection(from,to);
      view.editor.scrollIntoView({from,to},true);
    }
    return true;
  }

  render(locator: SourceLocator): string { return locator.kind === "markdown" ? `[[${locator.path}${markdownFragment(locator)}]]` : ""; }

  async resolve(locator: SourceLocator): Promise<{ locator: SourceLocator; confidence: number; orphaned: boolean }> {
    if (locator.kind !== "markdown") return { locator, confidence: 0, orphaned: true };
    const file = this.app.vault.getAbstractFileByPath(locator.path);
    if (!(file instanceof TFile)) return { locator, confidence: 0, orphaned: true };
    const cache=this.app.metadataCache.getFileCache(file);
    const content=await this.app.vault.cachedRead(file);
    return resolveMarkdownOrigin(content,locator,locator.block?cache?.blocks?.[locator.block]:undefined,cache?.headings??markdownHeadings(content));
  }

  async getOutline(source: MaterialSource): Promise<MaterialSection[]> {
    const content = await readMarkdown(this.app, source.path);
    return outlineFromMarkdown(content, source.id);
  }

  async getText(source: MaterialSource): Promise<IndexedUnit[]> {
    const content = (await readMarkdown(this.app, source.path)).replace(/\r\n?/g,'\n');
    const outline = outlineFromMarkdown(content,source.id);
    if (!outline.length) return [{ id: `${source.id}:whole`, materialId: "", sourceId: source.id, title: source.title, text: content, locator: { kind: "markdown", sourceId: source.id, path: source.path, startOffset: 0, endOffset: content.length, quote: makeQuote(content, 0, Math.min(content.length, 200)) } }];
    return outline.map((section, index) => {
      const start = section.start.kind === "markdown" ? section.start.offset : 0;
      const next = outline[index + 1];
      const end = next?.start.kind === "markdown" ? next.start.offset : content.length;
      return { id: section.id, materialId: "", sourceId: source.id, sectionId: section.id, title: section.title, text: content.slice(start, end), locator: { kind: "markdown", sourceId: source.id, path: source.path, heading: section.title, startOffset: start, endOffset: end, quote: makeQuote(content, start, Math.min(end, start + 200)) } };
    });
  }
}

async function readMarkdown(app: App, path: string): Promise<string> {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile) || file.extension !== "md") throw new Error(`找不到 Markdown 来源：${path}`);
  return app.vault.cachedRead(file);
}
