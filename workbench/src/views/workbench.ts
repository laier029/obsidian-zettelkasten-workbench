import { ItemView, Menu, Notice, setIcon, type WorkspaceLeaf } from "obsidian";
import type { Material, TopicSummary } from "../core/types";
import type { WorkbenchHost } from "./contracts";

export const WORKBENCH_VIEW = "learning-workbench-home";
type Action = () => void | Promise<void>;

function run(action: Action): void {
  void Promise.resolve().then(action).catch(error => new Notice(error instanceof Error ? error.message : String(error)));
}

function button(parent: HTMLElement, text: string, icon: string, action: Action, cls = "") {
  const el = parent.createEl("button", { cls: "lw-library-button " + cls });
  setIcon(el.createSpan(), icon);
  el.createSpan({ text });
  el.onclick = () => run(action);
  return el;
}

function menuItem(menu: Menu, text: string, icon: string, action: Action) {
  menu.addItem(item => item.setTitle(text).setIcon(icon).onClick(() => run(action)));
}

function showMenu(anchor: HTMLElement, menu: Menu) {
  const rect = anchor.getBoundingClientRect();
  anchor.setAttribute("aria-expanded", "true");
  menu.onHide(() => anchor.setAttribute("aria-expanded", "false"));
  menu.setUseNativeMenu(false).showAtPosition({ x: rect.left, y: rect.bottom + 3 }, anchor.ownerDocument);
}

export class WorkbenchView extends ItemView {
  private discoveryObserver?:IntersectionObserver;
  constructor(leaf: WorkspaceLeaf, private readonly host: WorkbenchHost) { super(leaf); }
  getViewType(): string { return WORKBENCH_VIEW; }
  getDisplayText(): string { return "个人学习工作台"; }
  getIcon(): string { return "graduation-cap"; }
  async onOpen(): Promise<void> { this.render(); }
  async onClose(): Promise<void> { this.discoveryObserver?.disconnect();this.host.releaseDiscovery(); }
  render(): void {
    this.discoveryObserver?.disconnect();
    const root = this.contentEl;
    root.empty(); root.addClass("lw-home", "lw-library");
    const page = root.createDiv({ cls: "lw-library-page" });
    const header = page.createDiv({ cls: "lw-library-header" });
    header.createEl("h1", { text: "学习工作台" });
    const actions = header.createDiv({ cls: "lw-library-actions" });
    const add = button(actions, "添加资料", "plus", () => {
      const menu = new Menu();
      menuItem(menu, "导入 PDF / EPUB", "book-open", () => this.host.importSource());
      menuItem(menu, "登记当前 Markdown", "file-text", () => this.host.registerCurrentMarkdown());
      menuItem(menu, "登记 Markdown 文件夹", "folder", () => this.host.registerMarkdownFolder());
      showMenu(add, menu);
    });
    add.setAttribute("aria-haspopup", "menu");
    const ideas = "openIdeas" in this.host ? this.host.openIdeas : undefined;
    if (typeof ideas === "function") button(actions, "永久观点", "notebook-pen", () => ideas.call(this.host));
    button(actions, "打开对话", "messages-square", () => this.host.openChat());

    const materials = this.host.materials();
    const section = page.createEl("section");
    const title = section.createDiv({ cls: "lw-library-section" });
    title.createEl("h2", { text: "学习资料" });
    title.createSpan({ text: materials.length + " 份", cls: "lw-library-count" });
    const list = section.createDiv({ cls: "lw-library-list" });
    if (!materials.length) list.createEl("p", { cls: "lw-empty", text: "从「添加资料」导入第一份阅读材料。" });
    for (const material of materials) this.materialRow(list, material);

    const discovery = page.createEl("section",{cls:"lw-home-discovery"});
    void this.discovery(discovery);

    const topics = this.host.topics();
    const topicSection = page.createEl("section");
    const topicHeader = topicSection.createDiv({ cls: "lw-library-section" });
    topicHeader.createEl("h2", { text: "主题" });
    button(topicHeader, "新建主题", "plus", () => this.host.createTopic(), "lw-library-secondary");
    const topicList = topicSection.createDiv({ cls: "lw-library-topics" });
    if (!topics.length) topicList.createEl("p", { cls: "lw-empty", text: "还没有主题。" });
    for (const topic of topics) this.topicButton(topicList, topic);
  }
  private async discovery(section:HTMLElement) {
    try {
      const pair=await this.host.getDiscovery();
      if(!pair || !section.isConnected)return;
      const header=section.createDiv({cls:"lw-library-section"});
      header.createEl("h2",{text:"阅读发现"});
      const candidates=[pair.left,pair.right], grid=section.createDiv({cls:"lw-discovery-pair"});
      for(const record of candidates) {
        const card=grid.createDiv();
        card.createEl("small",{text:[record.title,record.chapter].filter(Boolean).join(" · ")});
        card.createEl("p",{text:record.text || record.quotes[0]});
      }
      button(section,"比较这两条阅读记录","git-compare-arrows",()=>this.host.openDiscovery(pair));
      const observer=new IntersectionObserver(entries=>{
        if(!grid.isConnected||!entries.some(e=>e.isIntersecting&&e.intersectionRatio>0))return;
        observer.disconnect();
        void this.host.discoveryDisplayed(pair.key).catch(error=>{
          if(section.isConnected)section.createEl('small',{cls:'lw-muted',text:'未能记录这次展示：'+String(error)});
        });
      });
      this.discoveryObserver=observer;observer.observe(grid);
    }catch(error){
      if(section.isConnected)section.createEl("small",{cls:"lw-muted",text:"阅读发现暂时不可用："+(error instanceof Error?error.message:String(error))});
    }
  }
  private materialRow(parent: HTMLElement, m: Material) {
    const row = parent.createDiv({ cls: "lw-library-row" });
    const kinds = [...new Set(m.sources.map(s => s.kind))];
    const folder = m.collection?.kind === "markdown-folder";
    const glyph = folder ? "folder" : kinds[0] === "epub" ? "book-open" : kinds[0] === "pdf" ? "file-type" : "file-text";
    setIcon(row.createSpan({ cls: "lw-library-glyph", attr: { "aria-hidden": "true" } }), glyph);
    const label = row.createDiv({ cls: "lw-library-label" });
    const link = label.createEl("button", { cls: "lw-library-title", text: m.title });
    link.onclick = () => run(() => this.host.enterMaterial(m));
    const chapters = m.sections.filter(s => s.level === 1).length;
    const info = [folder ? "Markdown · " + m.sources.length + " 个文件" : kinds.map(k => k === "markdown" ? "Markdown" : k.toUpperCase()).join(" / ")];
    if (chapters) info.push(chapters + " 个章节");
    if (m.topicPaths.length) info.push(m.topicPaths.length + " 个主题");
    label.createSpan({ text: info.join(" · "), cls: "lw-library-detail" });
    button(row, "阅读", "book-open", () => this.host.enterMaterial(m), "lw-library-read");
    const more = row.createEl("button", { cls: "clickable-icon lw-library-more", attr: { "aria-label": "管理《" + m.title + "》", "aria-haspopup": "menu" } });
    setIcon(more, "ellipsis");
    more.onclick = () => {
      const menu = new Menu();
      menuItem(menu, "打开 Literature", "notebook-pen", () => this.host.openLiterature(m));
      menuItem(menu, "核对章节", "list-tree", () => this.host.reviewOutline(m));
      menuItem(menu, "管理主题", "tags", () => this.host.manageTopics(m));
      if (folder) menuItem(menu, "同步目录", "refresh-cw", () => this.host.syncMarkdownFolder(m));
      if (kinds.includes("pdf")) menuItem(menu, "检测文字层", "scan-text", () => this.host.recheckPdfText(m));
      if (m.sources.some(s => s.kind === "pdf" && s.status === "needs-ocr"))
        menuItem(menu, "准备可搜索副本", "scan-line", () => this.host.prepareOcr(m));
      showMenu(more, menu);
    };
  }
  private topicButton(parent: HTMLElement, topic: TopicSummary) {
    const card = button(parent, topic.title, "tag", () => this.host.openTopic(topic), "lw-library-topic");
    card.createSpan({ cls: "lw-library-detail", text: topic.exists ? String(topic.materialIds.length) : "文件缺失" });
    card.disabled = !topic.exists;
  }
}
