import { createHash } from "node:crypto";
import type { App, DataAdapter, TFile } from "obsidian";
import { normalizePath } from "obsidian";
import { literatureSkeleton, materialNote, parseMaterialNote } from "./material-note";
import { newId, SCHEMA_VERSION, type MarkdownFolderCollection, type Material, type MaterialSection, type MaterialSource, type PluginData, type PluginSettings, type ReadingPosition } from "./types";

export interface CreateMaterialGroupInput {
  title: string;
  sources: MaterialSource[];
  sections: MaterialSection[];
  topics?: string[];
  managementFolder?: string;
  collection?: MarkdownFolderCollection;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  materialsFolder: "10 资料",
  topicsFolder: "20 主题笔记",
  workbenchOnStartup: true,
  ocrPath: "/opt/homebrew/bin/ocrmypdf",
  tesseractPath: "/opt/homebrew/bin/tesseract",
  ocrLanguage: "chi_sim+eng",
  dshSource: "api",
  dshLocalEndpoint: "http://127.0.0.1:11434/v1",
  dshLocalModel: "",
  aiEndpoint: "https://api.openai.com/v1/chat/completions",
  aiModel: "gpt-5-mini",
  aiSecretName: "learning-workbench-openai-key",
  maxInputTokens: 24000,
  tavilySecretName: "learning-workbench-tavily-key",
};

export function normalizePluginData(saved: Partial<PluginData> | null | undefined): PluginData {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...(saved?.settings ?? {}) },
    materials: Array.isArray(saved?.materials) ? saved.materials.filter(validMaterial) : [],
    ...(saved?.recent ? { recent: saved.recent } : {}),
  };
}

export class MaterialStore {
  constructor(private readonly app: App, public data: PluginData, private readonly persist: () => Promise<void>) {}

  async rebuildFromNotes(): Promise<number> {
    const found = new Map<string, Material>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(`${normalizePath(this.data.settings.materialsFolder)}/`)) continue;
      const material = parseMaterialNote(await this.app.vault.cachedRead(file));
      if (material) found.set(material.id, material);
    }
    if (!found.size) return 0;
    this.data.materials = [...found.values()].sort((a, b) => a.title.localeCompare(b.title, "zh"));
    await this.persist();
    return found.size;
  }

  findByPath(path: string): { material: Material; source?: MaterialSource } | undefined {
    for (const material of this.data.materials) {
      if (material.notePath === path || material.literaturePath === path) return { material };
      const source = material.sources.find((item) => item.path === path || item.readingPath === path || item.originalPath === path);
      if (source) return { material, source };
    }
    return undefined;
  }

  get(id: string): Material | undefined { return this.data.materials.find((material) => material.id === id); }

  async createMaterial(title: string, source: Omit<MaterialSource, "id" | "title"> & { title?: string }, topics: string[] = []): Promise<Material> {
    const cleanTitle = title.trim();
    return this.createMaterialGroup({
      title: cleanTitle,
      sources: [{ ...source, id: newId("source"), title: source.title?.trim() || cleanTitle }],
      sections: [],
      topics,
    });
  }

  async createMaterialGroup(input: CreateMaterialGroupInput): Promise<Material> {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) throw new Error("请填写资料名称。");
    if (!input.sources.length) throw new Error("至少选择一个 Markdown 文件。");
    const folder = normalizePath(input.managementFolder || `${this.data.settings.materialsFolder}/${safeName(cleanTitle)}`);
    await ensureFolder(this.app.vault.adapter, folder);
    const notePath = normalizePath(`${folder}/资料.md`);
    const literaturePath = normalizePath(`${folder}/Literature.md`);
    if (this.app.vault.getAbstractFileByPath(notePath)) throw new Error(`资料已存在：${notePath}`);
    if (this.app.vault.getAbstractFileByPath(literaturePath)) throw new Error(`Literature 已存在：${literaturePath}`);
    const now = new Date().toISOString();
    const material: Material = {
      schemaVersion: SCHEMA_VERSION,
      id: newId("material"),
      title: cleanTitle,
      notePath,
      literaturePath,
      topicPaths: unique((input.topics ?? []).map(normalizePath)),
      sources: input.sources,
      sections: input.sections.map((section, order) => ({ ...section, order })),
      ...(input.collection ? { collection: input.collection } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await this.app.vault.create(notePath, materialNote(material));
    try { await this.app.vault.create(literaturePath, literatureSkeleton(material)); }
    catch (error) { await this.app.fileManager.trashFile(this.app.vault.getAbstractFileByPath(notePath)!); throw error; }
    this.data.materials.push(material);
    await this.persist();
    return material;
  }

  async update(material: Material): Promise<void> {
    material.updatedAt = new Date().toISOString();
    const index = this.data.materials.findIndex((item) => item.id === material.id);
    if (index < 0) throw new Error("资料映射不存在。");
    this.data.materials[index] = material;
    const note = this.app.vault.getAbstractFileByPath(material.notePath);
    if (!isTFile(note)) throw new Error(`资料笔记不存在：${material.notePath}`);
    await this.app.vault.process(note, (content) => materialNote(material, content));
    await ensureLiteratureHeadings(this.app, material);
    await this.persist();
  }

  async remember(recent: ReadingPosition): Promise<void> { this.data.recent = recent; await this.persist(); }

  async fileHash(path: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!isTFile(file)) throw new Error(`找不到来源：${path}`);
    const bytes = await this.app.vault.readBinary(file);
    return createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  }
}

async function ensureLiteratureHeadings(app: App, material: Material): Promise<void> {
  const file = app.vault.getAbstractFileByPath(material.literaturePath);
  if (!isTFile(file)) throw new Error(`Literature 不存在：${material.literaturePath}`);
  const headings = material.sections.filter((section) => section.level === 1).map((section) => section.title);
  await app.vault.process(file, (content) => {
    let output = content.replace(/\s+$/u, "");
    for (const heading of headings) if (!new RegExp(`^## ${escapeRegExp(heading)}\\s*$`, "m").test(output)) output += `\n\n## ${heading}\n`;
    return `${output}\n`;
  });
}

async function ensureFolder(adapter: DataAdapter, path: string): Promise<void> {
  const parts = normalizePath(path).split("/");
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    if (!(await adapter.exists(current))) await adapter.mkdir(current);
  }
}

function validMaterial(value: Material): boolean { return Boolean(value?.id && value.notePath && value.literaturePath && Array.isArray(value.sources)); }
function safeName(value: string): string { return value.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 120); }
function unique(values: string[]): string[] { return [...new Set(values.filter(Boolean))]; }
function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function isTFile(value: unknown): value is TFile { return Boolean(value && typeof value === "object" && "extension" in value && "path" in value); }
