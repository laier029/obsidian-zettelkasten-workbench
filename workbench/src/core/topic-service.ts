import type { App, TFile } from "obsidian";
import { normalizePath } from "obsidian";
import { topicNote, topicPathForTitle, topicSummaries, topicTitleFromPath } from "./topic-note";
import type { Material, TopicSummary } from "./types";

export interface TopicSelection {
  selectedPaths: string[];
  newTitle?: string;
}

export interface ResolvedTopicSelection {
  paths: string[];
  createdPaths: string[];
}

export class TopicService {
  constructor(private readonly app: App, private readonly topicsFolder: () => string, private readonly materials: () => Material[]) {}

  list(): TopicSummary[] {
    const folder = normalizePath(this.topicsFolder());
    const files = this.app.vault.getMarkdownFiles().filter((file) => pathWithin(file.path, folder));
    return topicSummaries(files.map((file) => file.path), this.materials(), new Set(files.map((file) => normalizePath(file.path))));
  }

  async resolve(selection: TopicSelection): Promise<ResolvedTopicSelection> {
    const paths = unique(selection.selectedPaths.map(normalizePath));
    for (const path of paths) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!isTFile(file)) throw new Error(`主题笔记不存在：${path}`);
      if (!pathWithin(path, this.topicsFolder())) throw new Error(`主题必须位于“${this.topicsFolder()}”中：${path}`);
    }
    const createdPaths: string[] = [];
    const title = selection.newTitle?.trim();
    if (title) {
      const path = topicPathForTitle(this.topicsFolder(), title);
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing && !isTFile(existing)) throw new Error(`无法创建主题，已有同名文件夹：${path}`);
      if (!existing) {
        await ensureFolder(this.app, normalizePath(this.topicsFolder()));
        await this.app.vault.create(path, topicNote(title, []));
        createdPaths.push(path);
      }
      paths.push(path);
    }
    return { paths: unique(paths), createdPaths };
  }

  async create(title: string): Promise<string> {
    const resolved = await this.resolve({ selectedPaths: [], newTitle: title });
    if (!resolved.paths.length) throw new Error("请填写主题名称。");
    return resolved.paths[0];
  }

  async sync(paths: string[]): Promise<void> {
    for (const path of unique(paths.map(normalizePath))) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!isTFile(file)) continue;
      const related = this.materials().filter((material) => material.topicPaths.map(normalizePath).includes(path));
      await this.app.vault.process(file, (content) => topicNote(topicTitleFromPath(path), related, content));
    }
  }

  async discardUnused(paths: string[]): Promise<void> {
    for (const path of paths) {
      if (this.materials().some((material) => material.topicPaths.map(normalizePath).includes(normalizePath(path)))) continue;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (isTFile(file)) await this.app.fileManager.trashFile(file);
    }
  }
}

function unique(values: string[]): string[] { return [...new Set(values.filter(Boolean))]; }
function pathWithin(value: string, parent: string): boolean {
  const path = normalizePath(value); const root = normalizePath(parent).replace(/\/$/u, "");
  return path === root || path.startsWith(`${root}/`);
}
function isTFile(value: unknown): value is TFile { return Boolean(value && typeof value === "object" && "extension" in value && "path" in value && (value as TFile).extension === "md"); }
async function ensureFolder(app: App, folder: string): Promise<void> {
  let current = "";
  for (const part of folder.split("/")) {
    current = current ? `${current}/${part}` : part;
    if (!(await app.vault.adapter.exists(current))) await app.vault.adapter.mkdir(current);
  }
}
