import { FuzzySuggestModal, Modal, Notice, Setting, TFile, TFolder } from "obsidian";
import type { TopicSelection } from "../core/topic-service";
import type { Material, MaterialSection, TopicSummary } from "../core/types";

export type MarkdownFolderItemStatus = "new" | "existing" | "conflict";

export interface MarkdownFolderPreviewItem {
  path: string;
  relativePath: string;
  chapterTitle: string;
  status: MarkdownFolderItemStatus;
  conflictMaterial?: string;
}

export class FolderPickerModal extends FuzzySuggestModal<TFolder> {
  constructor(app: ConstructorParameters<typeof Modal>[0], private readonly choose: (folder: TFolder) => void) { super(app); this.setPlaceholder("选择包含多个 Markdown 的项目文件夹"); }
  getItems(): TFolder[] {
    return this.app.vault.getAllLoadedFiles()
      .filter((item): item is TFolder => item instanceof TFolder && item.path !== "/" && folderHasMarkdown(item))
      .sort((left, right) => left.path.localeCompare(right.path, "zh-Hans-CN", { numeric: true, sensitivity: "base" }));
  }
  getItemText(folder: TFolder): string { return folder.path || "知识库根目录"; }
  onChooseItem(folder: TFolder): void { this.choose(folder); }
}

export class MarkdownFolderPreviewModal extends Modal {
  constructor(
    app: ConstructorParameters<typeof Modal>[0],
    private readonly options: {
      mode: "create" | "sync";
      rootPath: string;
      title: string;
      items: MarkdownFolderPreviewItem[];
      topics: TopicSummary[];
      missingPaths?: string[];
      submit: (title: string, topics: TopicSelection, selectedPaths: string[]) => Promise<void>;
    },
  ) { super(app); }

  onOpen(): void {
    this.modalEl.addClass("lw-wide-modal");
    this.titleEl.setText(this.options.mode === "create" ? "登记 Markdown 文件夹" : "同步 Markdown 文件夹");
    const root = this.contentEl; root.empty(); root.addClass("lw-modal");
    let title = this.options.title;
    new Setting(root).setName("资料名称").setDesc("默认取文件夹名；只影响资料页和 Literature 标题。")
      .addText((input) => input.setValue(title).setDisabled(this.options.mode === "sync").onChange((value) => title = value));
    root.createEl("p", { cls: "lw-muted", text: `文件夹：${this.options.rootPath}。原 Markdown 不会移动或改写。` });
    const topicChoice = this.options.mode === "create" ? renderTopicChoice(root, this.options.topics, []) : null;
    const selected = new Set(this.options.items.filter((item) => item.status === "new").map((item) => item.path));
    const table = root.createEl("table", { cls: "lw-outline-table lw-folder-preview" });
    const head = table.createEl("thead").createEl("tr");
    ["加入", "拟定章节", "相对路径", "状态"].forEach((text) => head.createEl("th", { text }));
    const body = table.createEl("tbody");
    for (const item of this.options.items) {
      const row = body.createEl("tr");
      const checkbox = row.createEl("td").createEl("input", { type: "checkbox", attr: { "aria-label": `加入 ${item.relativePath}` } });
      checkbox.checked = item.status === "new" || item.status === "existing";
      checkbox.disabled = item.status !== "new";
      checkbox.onchange = () => checkbox.checked ? selected.add(item.path) : selected.delete(item.path);
      row.createEl("td", { text: item.chapterTitle });
      row.createEl("td", { text: item.relativePath });
      row.createEl("td", { text: statusLabel(item) });
    }
    if (!this.options.items.length) root.createEl("p", { cls: "lw-error", text: "这个文件夹中没有可登记的 Markdown。" });
    if (this.options.missingPaths?.length) {
      const warning = root.createDiv({ cls: "lw-warning" });
      warning.createEl("strong", { text: `缺失 ${this.options.missingPaths.length} 个已登记文件` });
      warning.createEl("p", { text: "它们会继续保留在资料和 Literature 中，本次不会自动删除。" });
      const list = warning.createEl("ul");
      for (const path of this.options.missingPaths) list.createEl("li", { text: path });
    }
    new Setting(root).addButton((button) => button.setButtonText(this.options.mode === "create" ? "确认登记" : "确认同步").setCta().onClick(async () => {
      if (!title.trim()) { new Notice("请填写资料名称。"); return; }
      if (this.options.mode === "create" && !selected.size) { new Notice("至少选择一个可登记的 Markdown 文件。"); return; }
      button.setDisabled(true);
      try { await this.options.submit(title.trim(), topicChoice?.value() ?? { selectedPaths: [] }, [...selected]); this.close(); }
      catch (error) { new Notice(message(error), 10000); button.setDisabled(false); }
    }));
  }
}

export class ImportSourceModal extends Modal {
  constructor(app: ConstructorParameters<typeof Modal>[0], private readonly topics: TopicSummary[], private readonly submit: (title: string, topics: TopicSelection, file: File) => Promise<void>) { super(app); }
  onOpen(): void {
    this.titleEl.setText("导入 PDF / EPUB"); this.contentEl.addClass("lw-modal");
    let title = ""; let file: File | undefined;
    new Setting(this.contentEl).setName("资料名称").setDesc("用于资料文件夹和 Literature 标题。").addText((input) => input.onChange((value) => title = value));
    const topicChoice = renderTopicChoice(this.contentEl, this.topics, []);
    const picker = this.contentEl.createEl("input", { type: "file", attr: { accept: ".pdf,.epub,application/pdf,application/epub+zip", "aria-label": "选择 PDF 或 EPUB" } });
    picker.onchange = () => { file = picker.files?.[0]; if (!title.trim() && file) title = file.name.replace(/\.(pdf|epub)$/i, ""); };
    this.contentEl.createEl("p", { cls: "lw-muted", text: "确认后才会复制文件。原文件保留；PDF 如需 OCR 会另建“阅读版.pdf”，不会覆盖原件。" });
    new Setting(this.contentEl).addButton((button) => button.setButtonText("导入并建立资料").setCta().onClick(async () => {
      if (!file || !title.trim()) { new Notice("请选择文件并填写资料名称。"); return; }
      button.setDisabled(true);
      try { await this.submit(title.trim(), topicChoice.value(), file); this.close(); }
      catch (error) { new Notice(message(error), 10000); button.setDisabled(false); }
    }));
  }
}

export class MaterialTopicsModal extends Modal {
  constructor(
    app: ConstructorParameters<typeof Modal>[0],
    private readonly options: {
      title: string;
      description: string;
      topics: TopicSummary[];
      initialPaths: string[];
      confirmLabel: string;
      submit: (topics: TopicSelection) => Promise<void>;
    },
  ) { super(app); }

  onOpen(): void {
    this.titleEl.setText(this.options.title); this.contentEl.addClass("lw-modal");
    this.contentEl.createEl("p", { text: this.options.description });
    const choice = renderTopicChoice(this.contentEl, this.options.topics, this.options.initialPaths);
    new Setting(this.contentEl).addButton((button) => button.setButtonText(this.options.confirmLabel).setCta().onClick(async () => {
      button.setDisabled(true);
      try { await this.options.submit(choice.value()); this.close(); }
      catch (error) { new Notice(message(error), 10000); button.setDisabled(false); }
    }));
  }
}

export class NewTopicModal extends Modal {
  constructor(app: ConstructorParameters<typeof Modal>[0], private readonly submit: (title: string) => Promise<void>) { super(app); }
  onOpen(): void {
    this.titleEl.setText("新建主题"); this.contentEl.addClass("lw-modal");
    let title = "";
    new Setting(this.contentEl).setName("主题名称").setDesc("主题用于跨资料汇总学习，不会复制 Literature 批注。")
      .addText((input) => input.setPlaceholder("例如：投资").onChange((value) => title = value));
    new Setting(this.contentEl).addButton((button) => button.setButtonText("创建主题").setCta().onClick(async () => {
      if (!title.trim()) { new Notice("请填写主题名称。"); return; }
      button.setDisabled(true);
      try { await this.submit(title.trim()); this.close(); }
      catch (error) { new Notice(message(error), 10000); button.setDisabled(false); }
    }));
  }
}

export class OutlineModal extends Modal {
  private entries: MaterialSection[];
  constructor(app: ConstructorParameters<typeof Modal>[0], private readonly material: Material, private readonly generate: () => Promise<MaterialSection[]>, private readonly save: (entries: MaterialSection[]) => Promise<void>) { super(app); this.entries = material.sections.map(cloneSection); }
  onOpen(): void { this.modalEl.addClass("lw-wide-modal"); this.titleEl.setText("核对逻辑章节"); this.render(); }
  private render(): void {
    const root = this.contentEl; root.empty(); root.addClass("lw-modal");
    root.createEl("p", { text: "这里编辑的是导航，不会生成章节 PDF 或正文.md。自动识别只是候选，保存前请核对。" });
    const actions = root.createDiv({ cls: "lw-actions" });
    actions.createEl("button", { text: "重新从原文识别" }).onclick = async () => {
      actions.addClass("is-loading");
      try { this.entries = await this.generate(); this.render(); }
      catch (error) { actions.removeClass("is-loading"); new Notice(message(error), 10000); }
    };
    if (this.material.collection?.kind !== "markdown-folder") actions.createEl("button", { text: "添加章节" }).onclick = () => { this.entries.push(newSection(this.material, this.entries)); this.render(); };
    const table = root.createEl("table", { cls: "lw-outline-table" });
    const head = table.createEl("thead").createEl("tr"); ["层级", "标题", "起点", ""].forEach((text) => head.createEl("th", { text }));
    const body = table.createEl("tbody");
    this.entries.forEach((section, index) => {
      const row = body.createEl("tr");
      const level = row.createEl("td").createEl("input", { type: "number", value: String(section.level), attr: { min: "1", max: "6", "aria-label": "章节层级" } });
      level.onchange = () => section.level = clamp(Number(level.value), 1, 6);
      const title = row.createEl("td").createEl("input", { type: "text", value: section.title, attr: { "aria-label": "章节标题" } }); title.oninput = () => section.title = title.value;
      const position = row.createEl("td").createEl("input", { type: section.start.kind === "markdown" ? "text" : "number", value: startValue(section), attr: { min: "0", "aria-label": "章节起点" } });
      position.onchange = () => updateStart(section, position.value);
      row.createEl("td").createEl("button", { text: "移除" }).onclick = () => { this.entries.splice(index, 1); this.render(); };
    });
    new Setting(root).addButton((button) => button.setButtonText("保存章节导航").setCta().onClick(async () => {
      const clean = this.entries.filter((entry) => entry.title.trim()).map((entry, index) => ({ ...entry, title: entry.title.trim(), order: index }));
      if (!clean.length) { new Notice("至少保留一个章节，或关闭窗口暂不保存。"); return; }
      button.setDisabled(true);
      try { await this.save(clean); this.close(); new Notice("章节导航已更新；没有创建章节中间文件。"); }
      catch (error) { new Notice(message(error), 10000); button.setDisabled(false); }
    }));
  }
}

function newSection(material: Material, entries: MaterialSection[]): MaterialSection {
  const source = material.sources[0]; if (!source) throw new Error("资料没有来源。");
  const previous = [...entries].reverse().find((entry) => entry.sourceId === source.id);
  if (source.kind === "pdf") return { id: `section_${Date.now()}`, sourceId: source.id, title: "新章节", level: 1, order: entries.length, start: { kind: "pdf", page: previous?.start.kind === "pdf" ? previous.start.page + 1 : 1 } };
  if (source.kind === "epub") return { id: `section_${Date.now()}`, sourceId: source.id, title: "新章节", level: 1, order: entries.length, start: { kind: "epub", spineIndex: previous?.start.kind === "epub" ? previous.start.spineIndex + 1 : 0 } };
  return { id: `section_${Date.now()}`, sourceId: source.id, title: "新章节", level: 1, order: entries.length, start: { kind: "markdown", offset: previous?.start.kind === "markdown" ? previous.start.offset : 0, heading: "新章节" } };
}
function startValue(section: MaterialSection): string { return section.start.kind === "pdf" ? String(section.start.page) : section.start.kind === "epub" ? String(section.start.spineIndex) : section.start.heading; }
function updateStart(section: MaterialSection, value: string): void { if (section.start.kind === "pdf") section.start.page = Math.max(1, Number(value) || 1); else if (section.start.kind === "epub") section.start.spineIndex = Math.max(0, Number(value) || 0); else section.start.heading = value.trim(); }
function cloneSection(section: MaterialSection): MaterialSection { return JSON.parse(JSON.stringify(section)) as MaterialSection; }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, Number.isFinite(value) ? Math.floor(value) : min)); }
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }

function renderTopicChoice(parent: HTMLElement, topics: TopicSummary[], initialPaths: string[]): { value: () => TopicSelection } {
  const selected = new Set(initialPaths);
  const section = parent.createDiv({ cls: "lw-topic-choice" });
  section.createEl("h3", { text: "关联主题（可选）" });
  section.createEl("p", { cls: "lw-muted", text: "可选择多个已有主题；也可以在下方新建一个主题。" });
  const choices = section.createDiv({ cls: "lw-topic-options" });
  if (!topics.length) choices.createEl("p", { cls: "lw-empty", text: "还没有主题，可以直接在下方新建。" });
  for (const topic of topics) {
    const label = choices.createEl("label", { cls: `lw-topic-option${topic.exists ? "" : " is-missing"}` });
    const checkbox = label.createEl("input", { type: "checkbox", attr: { "aria-label": `关联主题 ${topic.title}` } });
    checkbox.checked = topic.exists && selected.has(topic.path);
    checkbox.disabled = !topic.exists;
    if (!topic.exists) selected.delete(topic.path);
    checkbox.onchange = () => checkbox.checked ? selected.add(topic.path) : selected.delete(topic.path);
    label.createEl("span", { text: `${topic.title} · ${topic.materialIds.length} 份资料${topic.exists ? "" : " · 文件缺失"}` });
  }
  let newTitle = "";
  new Setting(section).setName("新建主题").setDesc("留空表示本次不新建。")
    .addText((input) => input.setPlaceholder("输入主题名称").onChange((value) => newTitle = value));
  return { value: () => ({ selectedPaths: [...selected], ...(newTitle.trim() ? { newTitle: newTitle.trim() } : {}) }) };
}

function folderHasMarkdown(folder: TFolder): boolean {
  return folder.children.some((item) => item instanceof TFile ? item.extension === "md" : item instanceof TFolder && folderHasMarkdown(item));
}

function statusLabel(item: MarkdownFolderPreviewItem): string {
  if (item.status === "new") return "新增";
  if (item.status === "existing") return "已登记";
  return `冲突${item.conflictMaterial ? `：${item.conflictMaterial}` : ""}`;
}
