import { normalizePath, TFile, type App, type DataAdapter } from "obsidian";
import type { Material, MaterialIndexFile, MaterialSource, SourceAdapter } from "./types";
import { MaterialIndex } from "./retrieval";
import { resolveLearningSection } from "./anchors";

export class IndexService {
  private readonly memory = new Map<string, { file: MaterialIndexFile; index: MaterialIndex }>();
  constructor(private readonly app: App, private readonly adapters: Map<MaterialSource["kind"], SourceAdapter>) {}

  async load(material: Material, force = false): Promise<{ index: MaterialIndex; warnings: string[] }> {
    const hashes = await this.hashes(material);
    const memory = this.memory.get(material.id);
    if (!force && memory && sameHashes(memory.file.sourceHashes, hashes)) return { index: memory.index, warnings: memory.file.warnings };
    if (!force) {
      const cached = await this.readCache(material.id);
      if (cached && sameHashes(cached.sourceHashes, hashes)) {
        const index = new MaterialIndex(cached.units);
        this.memory.set(material.id, { file: cached, index });
        return { index, warnings: cached.warnings };
      }
    }
    const units = [];
    const warnings: string[] = [];
    for (const source of material.sources) {
      const adapter = this.adapters.get(source.kind);
      if (!adapter) { warnings.push(`${source.title}：当前版本没有 ${source.kind} 适配器。`); continue; }
      try {
        for (const unit of await adapter.getText(source)) {
          const section = resolveLearningSection(material, unit.locator);
          units.push({ ...unit, materialId: material.id, sectionId: unit.sectionId ?? section?.id, title: section?.title ?? unit.title });
        }
      } catch (error) { warnings.push(`${source.title}：${message(error)}`); }
    }
    const file: MaterialIndexFile = { schemaVersion: 1, materialId: material.id, sourceHashes: hashes, builtAt: new Date().toISOString(), units, warnings };
    await this.writeCache(file);
    const index = new MaterialIndex(units);
    this.memory.set(material.id, { file, index });
    return { index, warnings };
  }

  invalidate(materialId: string): void { this.memory.delete(materialId); }

  private async hashes(material: Material): Promise<Record<string, string>> {
    const hashes: Record<string, string> = {};
    for (const source of material.sources) {
      const file = this.app.vault.getAbstractFileByPath(source.readingPath || source.path);
      if (file instanceof TFile) hashes[source.id] = `${source.readingPath || source.path}:${file.stat.mtime}:${file.stat.size}`;
      else hashes[source.id] = "missing";
    }
    return hashes;
  }

  private cachePath(materialId: string): string { return normalizePath(`${this.app.vault.configDir}/learning-workbench/index-v1/${safeId(materialId)}.json`); }
  private async readCache(materialId: string): Promise<MaterialIndexFile | null> {
    const path = this.cachePath(materialId);
    if (!(await this.app.vault.adapter.exists(path))) return null;
    try {
      const parsed = JSON.parse(await this.app.vault.adapter.read(path)) as MaterialIndexFile;
      return parsed.schemaVersion === 1 && parsed.materialId === materialId && Array.isArray(parsed.units) ? parsed : null;
    } catch { return null; }
  }
  private async writeCache(file: MaterialIndexFile): Promise<void> {
    const path = this.cachePath(file.materialId);
    await ensureFolder(this.app.vault.adapter, path.slice(0, path.lastIndexOf("/")));
    await this.app.vault.adapter.write(path, JSON.stringify(file));
  }
}

async function ensureFolder(adapter: DataAdapter, path: string): Promise<void> {
  const parts = path.split("/"); let current = "";
  for (const part of parts) { current = current ? `${current}/${part}` : part; if (!(await adapter.exists(current))) await adapter.mkdir(current); }
}
function sameHashes(left: Record<string, string>, right: Record<string, string>): boolean { return JSON.stringify(left) === JSON.stringify(right); }
function safeId(value: string): string { return value.replace(/[^a-zA-Z0-9_-]/g, "-"); }
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
