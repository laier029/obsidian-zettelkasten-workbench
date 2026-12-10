import { FileView, Notice, type WorkspaceLeaf, type TFile } from "obsidian";
import { resolveSection } from "../core/anchors";
import type { EpubLocator, Material, SelectionContext } from "../core/types";
import { createFoliateView, openBookFromBuffer, showFoliateStart, type FoliateViewHandle } from "./foliate-loader";

export const EPUB_VIEW_TYPE = "learning-workbench-epub";

export interface EpubReaderHost {
  materialForPath(path: string): Material | undefined;
  selectionChanged(selection: SelectionContext): void;
  readingMoved(selection: SelectionContext): void;
}

export class EpubReaderView extends FileView {
  private reader?: FoliateViewHandle;
  private material?: Material;
  private sourceId?: string;
  private currentCfi = "";
  private currentIndex = 0;
  private currentChapter = "";
  private selection?: SelectionContext;
  constructor(leaf: WorkspaceLeaf, private readonly host: EpubReaderHost) { super(leaf); }
  getViewType(): string { return EPUB_VIEW_TYPE; }
  getDisplayText(): string { return this.file?.basename ?? "EPUB 阅读"; }
  getIcon(): string { return "book-open"; }
  canAcceptExtension(extension: string): boolean { return extension.toLowerCase() === "epub"; }

  async onLoadFile(file: TFile): Promise<void> {
    await super.onLoadFile(file);
    this.contentEl.empty(); this.contentEl.addClass("lw-epub-view");
    const toolbar = this.contentEl.createDiv({ cls: "lw-epub-toolbar" });
    toolbar.createEl("button", { text: "←", attr: { "aria-label": "上一页" } }).onclick = () => void this.reader?.goLeft?.();
    toolbar.createEl("strong", { text: file.basename });
    toolbar.createEl("button", { text: "→", attr: { "aria-label": "下一页" } }).onclick = () => void this.reader?.goRight?.();
    const stage = this.contentEl.createDiv({ cls: "lw-epub-stage" });
    try {
      this.material = this.host.materialForPath(file.path);
      const source = this.material?.sources.find((item) => item.path === file.path);
      this.sourceId = source?.id;
      this.reader = await createFoliateView(stage);
      this.reader.addEventListener("relocate", this.onRelocate as EventListener);
      this.reader.addEventListener("load", this.onSectionLoad as EventListener);
      await openBookFromBuffer(this.reader, await this.app.vault.readBinary(file), file.name);
      await showFoliateStart(this.reader);
    } catch (error) { stage.empty(); stage.createEl("p", { cls: "lw-error", text: `EPUB 打开失败：${message(error)}` }); }
  }

  async onUnloadFile(file: TFile): Promise<void> {
    this.reader?.removeEventListener("relocate", this.onRelocate as EventListener);
    this.reader?.removeEventListener("load", this.onSectionLoad as EventListener);
    this.reader?.close?.(); this.reader = undefined; this.selection = undefined;
    await super.onUnloadFile(file);
  }

  capture(): SelectionContext | null { return this.selection ?? null; }
  get spineIndex(): number { return this.currentIndex; }

  marginTop(locator:EpubLocator):number|undefined {
    if(!this.reader || !locator.cfi)return;
    try {
      const resolved=this.reader.resolveCFI?.(locator.cfi) as {index:number;anchor?:(doc:Document)=>Range|Element} | undefined;
      const doc=this.reader.renderer?.getContents?.().find(item=>item.index===resolved?.index)?.doc;
      const frame=doc?.defaultView?.frameElement;
      if(!doc || !frame || !resolved?.anchor)return;
      const stage=this.contentEl.querySelector('.lw-epub-stage')?.getBoundingClientRect();
      const frameBox=frame.getBoundingClientRect();
      const target=resolved.anchor(doc);
      let rects=Array.from(target.getClientRects());
      if(!rects.length && 'startContainer' in target){
        const node=target.startContainer;
        const element=node.nodeType===1?node as Element:node.parentElement;
        // An element-only CFI (e.g. a whole paragraph) resolves to a collapsed Range.
        if(element && element!==doc.body && element!==doc.documentElement)
          rects=Array.from(element.getClientRects());
      }
      for(const rect of rects){
        const x=frameBox.left+rect.left,y=frameBox.top+rect.top;
        if(stage && x<stage.right && x+rect.width>stage.left && y<stage.bottom && y+rect.height>stage.top)return y;
      }
    } catch { /* A stale CFI is still available in the list of all notes. */ }
  }

  async goTo(cfi: string, spineIndex?: number): Promise<boolean> {
    if (!this.reader || (!cfi && spineIndex === undefined)) return false;
    // Older chapter indexes use a spine-only CFI. Foliate expects a chapter index for that location.
    const chapter = /^epubcfi\(\/6\/(\d+)\)$/.exec(cfi);
    const target = chapter ? Number(chapter[1]) / 2 - 1 : cfi || spineIndex;
    if (typeof target === "number" && (!Number.isInteger(target) || target < 0)) return false;
    return !!await this.reader.goTo(target);
  }

  private readonly onRelocate = (event: Event): void => {
    const detail = (event as CustomEvent<{ cfi?: string; index?: number }>).detail ?? {};
    if (detail.cfi) this.currentCfi = detail.cfi;
    if (Number.isInteger(detail.index)) this.currentIndex = detail.index!;
    this.contentEl.dispatchEvent(new Event("lw-reader-moved"));
    const position = this.baseSelection("");
    if (position) this.host.readingMoved(position);
  };

  private readonly onSectionLoad = (event: Event): void => {
    const detail = (event as CustomEvent<{ doc?: Document; index?: number }>).detail ?? {};
    if (!detail.doc) return;
    if (Number.isInteger(detail.index)) this.currentIndex = detail.index!;
    const material = this.material;
    if (material && this.sourceId) {
      const section = [...material.sections].reverse().find((item) => item.sourceId === this.sourceId && item.start.kind === "epub" && item.start.spineIndex <= this.currentIndex);
      this.currentChapter = section?.title ?? "全文";
    }
    const sectionIndex=this.currentIndex;
    this.registerDomEvent(detail.doc, "keyup", event => {
      if(event.shiftKey && /^(Arrow|Home|End)/.test(event.key))this.readSelection(detail.doc!, sectionIndex);
    });
    this.registerDomEvent(detail.doc, "keydown", event => {
      if ((event.metaKey||event.ctrlKey) && event.shiftKey && !event.altKey && event.key.toLowerCase()==="l"){
        this.readSelection(detail.doc!,sectionIndex);
        const key=new KeyboardEvent("keydown",{key:event.key,code:event.code,metaKey:event.metaKey,ctrlKey:event.ctrlKey,shiftKey:true,bubbles:true,cancelable:true});
        if(!this.contentEl.dispatchEvent(key))event.preventDefault();
      }
    });
    this.registerDomEvent(detail.doc, "mouseup", () => this.readSelection(detail.doc!, sectionIndex));
  };

  private readSelection(doc: Document, index: number): void {
    const selection = doc.getSelection();
    const range = selection && !selection.isCollapsed && selection.rangeCount ? selection.getRangeAt(0) : null;
    const excerpt = selection?.toString() ?? "";
    if (!range || !excerpt.trim() || !this.reader?.getCFI) return;
    const cfi = this.reader.getCFI(index, range);
    const context = this.baseSelection(excerpt, cfi);
    if (!context) return;
    this.selection = context; this.host.selectionChanged(context);

  }

  private baseSelection(excerpt: string, cfi = this.currentCfi): SelectionContext | null {
    if (!this.file || !this.material || !this.sourceId) return null;
    const item=this.reader?.book?.sections?.[this.currentIndex]?.id;
    const locator: EpubLocator = { kind: "epub", sourceId: this.sourceId, path: this.file.path, cfi, spineIndex: this.currentIndex,
      ...(typeof item==='string'?{spineHref:item}:{}),chapter: this.currentChapter, ...(excerpt ? { quote: { exact: excerpt } } : {}) };
    const section = resolveSection(this.material, locator);
    return { materialId: this.material.id, sourceId: this.sourceId, sectionId: section?.id, sectionTitle: section?.title ?? (this.currentChapter || "全文"), locator, excerpt };
  }
}

function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
