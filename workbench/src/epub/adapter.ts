import { TFile, type App } from "obsidian";
import type { IndexedUnit, Material, MaterialSection, MaterialSource, SelectionContext, SourceAdapter, SourceLocator } from "../core/types";
import { extractEpub } from "./extraction";
import { EPUB_VIEW_TYPE, EpubReaderView } from "./reader-view";

export class EpubSourceAdapter implements SourceAdapter {
  readonly kind = "epub" as const;
  constructor(private readonly app: App, private readonly materialForPath: (path: string) => Material | undefined) {}
  async capture(): Promise<SelectionContext | null> { return this.activeReader()?.capture() ?? null; }
  async open(locator: SourceLocator): Promise<boolean> {
    if (locator.kind !== "epub") return false;
    let reader = this.readerForPath(locator.path);
    if (!reader) { await this.app.workspace.openLinkText(locator.path, "", false); reader = this.activeReader(); }
    if (!reader) return false;
    await this.app.workspace.revealLeaf(reader.leaf);
    this.app.workspace.setActiveLeaf(reader.leaf, {focus:true});
    return reader.goTo(locator.cfi, locator.spineIndex);
  }
  render(locator: SourceLocator): string { return locator.kind === "epub" ? `[EPUB${locator.chapter ? ` · ${locator.chapter}` : ""}](obsidian://learning-workbench/open?kind=epub&sourceId=${encodeURIComponent(locator.sourceId)}&cfi=${encodeURIComponent(locator.cfi)})` : ""; }
  async resolve(locator: SourceLocator): Promise<{ locator: SourceLocator; confidence: number; orphaned: boolean }> { return locator.kind === "epub" ? { locator, confidence: locator.cfi ? 0.9 : 0.4, orphaned: !locator.cfi } : { locator, confidence: 0, orphaned: true }; }
  async getOutline(source: MaterialSource): Promise<MaterialSection[]> { return (await this.extract(source)).sections; }
  async getText(source: MaterialSource): Promise<IndexedUnit[]> { return (await this.extract(source)).units; }

  private activeReader(): EpubReaderView | undefined {
    const view = this.app.workspace.activeLeaf?.view;
    return view instanceof EpubReaderView ? view : undefined;
  }
  private readerForPath(path: string): EpubReaderView | undefined { return this.app.workspace.getLeavesOfType(EPUB_VIEW_TYPE).map((leaf) => leaf.view).find((view): view is EpubReaderView => view instanceof EpubReaderView && view.file?.path === path); }
  private async extract(source: MaterialSource) {
    const file = this.app.vault.getAbstractFileByPath(source.path);
    if (!(file instanceof TFile)) throw new Error(`找不到 EPUB：${source.path}`);
    return extractEpub(await this.app.vault.readBinary(file), file.name, source);
  }
}
