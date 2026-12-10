import { IdeasModal, ReadingRecordPicker } from "./views/ideas";
import { readIdeas, type Idea } from "./core/idea";
import { basisLinkResolver, indexLiteratureBlocks, linkedSourceChapter, literatureRecall, permanentRecall, recallPosition, standaloneLiterature, type RecallAddress, type RecallRecord } from "./core/vault-recall";
import { type Editor, Modal, FileView, FileSystemAdapter, MarkdownView, Menu, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder, normalizePath, type WorkspaceLeaf } from "obsidian";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildStudyPrompt, OpenAiCompatibleProvider, TavilySearchProvider } from "./core/ai";
import { parseViews, stableId, checkProposal } from "../../learning-agent/core.mjs";
import { appendEntry, ensureAnchor, storedQuote } from "./core/learning-notes";
import { modelConnection, type ModelConnection } from "../../learning-agent/connection.mjs";
import type {OriginalLookupReport} from "../../learning-agent/original-lookup.mjs";
import type { Attachment } from "./core/chat";
import { openSharedChat, OPEN_SELECTION, READ_DRAFT, APPLY_DRAFT, OPEN_RECALL, READ_RECALL, READ_ORIGINAL, PREPARE_NOTE_CHANGE, APPLY_NOTE_CHANGE, UNDO_NOTE_CHANGE, OPEN_NOTE_HISTORY, READ_NOTE_STATUS } from "./core/chat-bridge";
import { callWorker, type RuntimeConfig, type LiteratureEntry, type Turn, type ViewRecord, type StudyContext } from "./core/learning-agent";
import { excerptLocator, makeQuote, resolveLearningSection, sourceLabel } from "./core/anchors";
import { safeBinaryName, safeName } from "./core/file-names";
import { IndexService } from "./core/index-service";
import { appendAnnotation, remapLiteratureSourcePaths } from "./core/literature";
import { MaterialStore, normalizePluginData } from "./core/material-store";
import { TopicService, type TopicSelection } from "./core/topic-service";
import { newId, type LearningAnnotation, type LocalEvidence, type Material, type MaterialSection, type MaterialSource, type PluginData, type SelectionContext, type SourceAdapter, type SourceLocator, type TopicSummary, type WebEvidence } from "./core/types";
import { remapVaultPath } from "./core/vault-path";
import { EpubSourceAdapter } from "./epub/adapter";
import { EPUB_VIEW_TYPE, EpubReaderView, type EpubReaderHost } from "./epub/reader-view";
import { MarkdownSourceAdapter } from "./markdown/adapter";
import { chapterTitleKey, isExcludedCollectionMarkdown, markdownRegistrationStatus, outlineForCollectionMarkdown, planMarkdownDocuments, relativeToRoot, reorderCollectionState, uniqueChapterTitle, type MarkdownDocumentInput, type PlannedMarkdownDocument } from "./markdown/collection";
import { PdfSourceAdapter } from "./pdf/adapter";
import { checkOcrDependencies, hasSearchablePdfText, runOcr } from "./pdf/extraction";
import { ReaderMargin } from "./views/reader-margin";
import { NAVIGATOR_VIEW, NavigatorView } from "./views/navigator";
import { FolderPickerModal, ImportSourceModal, MarkdownFolderPreviewModal, MaterialTopicsModal, NewTopicModal, OutlineModal, type MarkdownFolderPreviewItem } from "./views/modals";
import { STUDY_VIEW, StudyPanelView } from "./views/study-panel";
import { WORKBENCH_VIEW, WorkbenchView } from "./views/workbench";
import type { ReadingPair, WorkbenchHost } from "./views/contracts";

import { IDEAS_VIEW, IdeasView } from "./views/permanent";
import {readWikiGroups} from "./views/wiki-groups";
import { NoteJournal } from "./core/note-journal";
import { planNoteChange, noteVersion, noteProperties, type NoteChangeRequest, type NoteChangePreview } from "./core/note-actions";
import { NoteHistory } from "./views/note-history";
import {markdownOriginalPassage} from "./core/original-passage";
import {pdfOriginalPassages} from "./pdf/extraction";
import {epubOriginalPassages} from "./epub/extraction";
import { comparisonDocument, comparisonPrompt, parseComparison } from "./core/semantic-comparison";
import { SemanticDiscovery } from "./core/semantic-discovery";
import {isProjectMemoryFile,isProjectMemoryPath} from "./core/learning-projects";

export default class LearningWorkbenchPlugin extends Plugin implements WorkbenchHost, EpubReaderHost {
  data!: PluginData;
  private journal!:NoteJournal;
  private semantic?:Promise<SemanticDiscovery>;
  private discovery?:ReadingPair;
  private discoveryLoading?:Promise<typeof this.discovery>;
  private discoveryEpoch=0;
  store!: MaterialStore;
  private topicService!: TopicService;
  private adapters = new Map<MaterialSource["kind"], SourceAdapter>();
  private indexService!: IndexService;
  private activeMaterialId?: string;
  private selection: SelectionContext | null = null;
  private lastAi?: { question: string; answer: string; localSources: LocalEvidence[]; webSources: WebEvidence[] };


  private margins=new Map<WorkspaceLeaf,ReaderMargin>();
  private syncMargins():void {
    const keep=new Set<WorkspaceLeaf>();
    for(const type of ['markdown','pdf',EPUB_VIEW_TYPE]){
      for(const leaf of this.app.workspace.getLeavesOfType(type)){
        if(leaf.isDeferred || !(leaf.view instanceof FileView) || !leaf.view.file)continue;
        const view=leaf.view;
        const found=this.store.findByPath(view.file!.path);
        if(!found?.source)continue;
        keep.add(leaf);
        const old=this.margins.get(leaf);
        if(old?.view===view && old.source===found.source && old.material===found.material && old.connected())continue;
        if(old)this.removeChild(old);
        const margin=new ReaderMargin(this.app,view,found.material,found.source,this,id=>{
          if(leaf!==this.app.workspace.getMostRecentLeaf(this.app.workspace.rootSplit))return;
          for(const s of this.app.workspace.getLeavesOfType(STUDY_VIEW))
            if(s.view instanceof StudyPanelView)s.view.readingSection(found.material.id,id);
          for(const nav of this.app.workspace.getLeavesOfType(NAVIGATOR_VIEW))
            if(nav.view instanceof NavigatorView)nav.view.markSection(found.material.id,id);
        });
        this.margins.set(leaf,this.addChild(margin));
      }
    }
    for(const [leaf,margin] of this.margins){
      if(!keep.has(leaf)){this.removeChild(margin);this.margins.delete(leaf);}
    }
  }

  async onload(): Promise<void> {
    this.data = normalizePluginData(await this.loadData());
    this.store = new MaterialStore(this.app, this.data, () => this.saveData(this.data));
    this.topicService = new TopicService(this.app, () => this.data.settings.topicsFolder, () => this.data.materials);
    if (!this.data.materials.length) await this.store.rebuildFromNotes();
    const markdown = new MarkdownSourceAdapter(this.app, (path) => this.materialForPath(path));
    const pdf = new PdfSourceAdapter(this.app, this, (path) => this.materialForPath(path));
    const epub = new EpubSourceAdapter(this.app, (path) => this.materialForPath(path));
    this.adapters.set("markdown", markdown); this.adapters.set("pdf", pdf); this.adapters.set("epub", epub);
    this.indexService = new IndexService(this.app, this.adapters);


    const adapter=this.app.vault.adapter;
    if(!(adapter instanceof FileSystemAdapter))throw Error("学习工作台需要 Obsidian 桌面版。");
    this.journal=new NoteJournal(path.join(adapter.getBasePath(),this.app.vault.configDir,"plugins",this.manifest.id,"operations"),{
      read:async pathname=>{
        const file=this.app.vault.getFileByPath(pathname);
        return file?this.app.vault.read(file):null;
      },
      swap:async (pathname,expected,next)=>{
        const file=this.app.vault.getFileByPath(pathname);
        if(expected===null){
          if(file || next===null)throw Error("目标已存在或无效。");
          const folder=path.posix.dirname(pathname);
          if(folder!=="." && !this.app.vault.getAbstractFileByPath(folder))await this.app.vault.createFolder(folder);
          await this.app.vault.create(pathname,next);
        }else if(!file)throw Error("目标已移走。");
        else if(next===null){
          if(await this.app.vault.read(file)!==expected)throw Error("文件已变化。");
          await this.app.fileManager.trashFile(file);
        }else await this.app.vault.process(file,current=>{if(current!==expected)throw Error("文件已变化，请重新读取。");return next;});
      }
    });
    await this.journal.recover();
    this.registerView(IDEAS_VIEW,leaf=>new IdeasView(leaf,this));
    this.registerEvent(this.app.workspace.on(PREPARE_NOTE_CHANGE,(req,accept)=>accept(this.prepareNoteChange(req))));
    this.registerEvent(this.app.workspace.on(APPLY_NOTE_CHANGE,(p,accept)=>accept(this.applyNoteChange(p))));
    this.registerEvent(this.app.workspace.on(READ_NOTE_STATUS,(id,accept)=>accept(this.journal.status(id))));
    this.registerEvent(this.app.workspace.on(UNDO_NOTE_CHANGE,(receipt,accept)=>accept(this.journal.undo(receipt.id).then(result=>{this.refreshWorkbench();return result;}))));
    this.registerEvent(this.app.workspace.on(OPEN_NOTE_HISTORY,(path,accept)=>{this.openNoteHistory(path);accept(Promise.resolve());}));
    this.addCommand({id:"open-note-history",name:"查看笔记操作回放",callback:()=>this.openNoteHistory()});

    this.registerView(WORKBENCH_VIEW, (leaf) => new WorkbenchView(leaf, this));
    this.registerView(NAVIGATOR_VIEW, (leaf) => new NavigatorView(leaf, this));
    this.registerEvent(this.app.workspace.on(OPEN_SELECTION,(locator,accept)=>accept(this.revealSource(locator))));
    this.registerEvent(this.app.workspace.on(READ_ORIGINAL,(id,accept,snapshot,detailed)=>accept(detailed?this.readOriginalReport(id,snapshot):this.readOriginal(id,snapshot))));
    this.registerEvent(this.app.workspace.on(READ_RECALL,accept=>accept(this.recallNotes())));
    this.registerEvent(this.app.workspace.on(OPEN_RECALL,(address,accept)=>{
      if(address.path.startsWith("永久笔记/")&&address.block)accept(this.openIdeas({path:address.path,id:address.block,materialId:address.path,text:"",anchored:true}));
      else accept(this.revealRecallNote(address));
    }));
    const activePanel=()=>this.app.workspace.getLeavesOfType(STUDY_VIEW).find(l=>!l.isDeferred)?.view as StudyPanelView|undefined;
    this.registerEvent(this.app.workspace.on(READ_DRAFT,(target,reply)=>{
      const snap=activePanel()?.snapshot(target);if(snap)reply(snap);
    }));
    this.registerEvent(this.app.workspace.on(APPLY_DRAFT,(target,version,change,done)=>{
      if(activePanel()?.applyChatEdit(target,version,change))done();
    }));
    this.registerView(STUDY_VIEW, (leaf) => new StudyPanelView(leaf, this));
    this.registerView(EPUB_VIEW_TYPE, (leaf) => new EpubReaderView(leaf, this));
    this.registerExtensions(["epub"], EPUB_VIEW_TYPE);
    this.addSettingTab(new WorkbenchSettings(this));
    this.addRibbonIcon("graduation-cap", "个人学习工作台", () => void this.openWorkbench());
    this.addCommand({ id: "open-workbench", name: "打开个人学习工作台", callback: () => void this.openWorkbench() });
    this.addCommand({id:"open-ideas",name:"浏览永久观点与使用处",callback:()=>this.openIdeas()});
    this.addCommand({id:"cite-idea",name:"在当前段落引用永久观点",editorCallback:(editor,view)=>{
      if(view instanceof MarkdownView && view.file) new IdeasModal(this.app,this,undefined,{editor,file:view.file,view}).open();
    }});
    this.addCommand({ id: "import-source", name: "导入 PDF / EPUB 资料", callback: () => this.importSource() });
    this.addCommand({id:"rescan-registered",name:"重新扫描已登记资料",callback:()=>void this.rebuildRegistered().catch(e=>new Notice(message(e)))});
    this.addCommand({ id: "register-markdown", name: "将当前 Markdown 登记为学习资料", callback: () => void this.registerCurrentMarkdown() });
    this.addCommand({ id: "capture-selection", name: "捕获当前原文选段", callback: () => void this.captureSelection().then((value) => new Notice(value ? "已送到学习批注面板。" : "没有检测到已登记资料中的选段。")) });
    this.addCommand({id:"chat-reading-selection",name:"将阅读选段送到 Literature 对话",hotkeys:[{modifiers:["Mod","Shift"],key:"L"}],
      callback:()=>void this.captureForChat().catch(error=>new Notice(message(error)))});
    this.addCommand({ id: "open-study-panel", name: "打开学习批注面板", callback: () => void this.ensureStudyPanel() });
    this.addCommand({
      id: "prepare-searchable-pdf",
      name: "为当前 PDF 资料准备可搜索副本",
      callback: () => {
        const file = this.app.workspace.getActiveFile();
        const material = this.activeMaterial() ?? (file ? this.store.findByPath(file.path)?.material : undefined);
        if (!material?.sources.some((source) => source.kind === "pdf")) { new Notice("请先进入一份 PDF 资料。"); return; }
        void this.prepareOcr(material).catch((error) => new Notice(message(error), 10000));
      },
    });
    this.registerEvent(this.app.workspace.on("editor-menu", (menu, editor, info) => this.editorMenu(menu, editor, info.file)));
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => { if (file instanceof TFile) this.fileMenu(menu, file); }));
    const sync=()=>this.syncMargins();
    this.registerEvent(this.app.workspace.on("layout-change",sync));
    this.registerEvent(this.app.workspace.on("file-open",sync));
    this.app.workspace.onLayoutReady(sync);
    let indexTimer:number|undefined;
    const refreshMargins=(file:{path:string})=>{
      if(this.data.materials.some(m=>m.literaturePath===file.path)){
        this.releaseDiscovery();
        window.clearTimeout(indexTimer);
        indexTimer=window.setTimeout(()=>{
          if(this.app.workspace.getLeavesOfType(WORKBENCH_VIEW).some(leaf=>!leaf.isDeferred))this.refreshWorkbench();
          else void this.warmSemantic().catch(()=>{});
        },1200);
      }
      for(const margin of this.margins.values())
        if(margin.material.literaturePath===file.path)void margin.refresh();
    };
    this.register(()=>window.clearTimeout(indexTimer));
    this.registerEvent(this.app.vault.on("modify",refreshMargins));
    this.registerEvent(this.app.vault.on("create",refreshMargins));
    this.registerEvent(this.app.vault.on("delete",refreshMargins));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.syncActiveMaterial()));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => void this.handleRename(file, oldPath)));
    this.registerObsidianProtocolHandler("learning-workbench/open", (params) => void this.handleProtocol(params));
    this.app.workspace.onLayoutReady(() => void this.finishStartup());
  }

  materials(): Material[] { return [...this.data.materials].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  topics(): TopicSummary[] { return this.topicService.list(); }
  activeMaterial(): Material | undefined { return this.activeMaterialId ? this.store.get(this.activeMaterialId) : undefined; }
  currentSelection(): SelectionContext | null { return this.selection; }
  materialForPath(path: string): Material | undefined { return this.store.findByPath(path)?.material; }

  private async rebuildRegistered(){
    const count=await this.store.rebuildFromNotes();
    this.releaseDiscovery();
    await this.syncTopicNotes(this.materials().flatMap(m=>m.topicPaths));
    this.refreshWorkbench();this.refreshNavigator();this.refreshStudy();
    new Notice("已读取 "+count+" 份已登记的资料。");
  }

  private async finishStartup(): Promise<void> {
    try {
      if (!this.data.materials.length) {
        const restored = await this.store.rebuildFromNotes();
        if (restored) { this.refreshWorkbench(); this.refreshNavigator(); }
      }
      if (this.data.settings.workbenchOnStartup) await this.openWorkbench();
    } catch (error) { new Notice(`学习工作台启动恢复未完成：${message(error)}`, 10000); }
  }

  selectionChanged(selection: SelectionContext): void {
    this.activeMaterialId = selection.materialId; this.selection = selection; this.lastAi = undefined; this.refreshStudy(true); this.refreshNavigator();
  }
  readingMoved(selection: SelectionContext): void {
    this.activeMaterialId = selection.materialId;
    void this.store.remember({ materialId: selection.materialId, sourceId: selection.sourceId, locator: selection.locator, updatedAt: new Date().toISOString() });
  }

  async openWorkbench(): Promise<void> {
    const homes = this.app.workspace.getLeavesOfType(WORKBENCH_VIEW);
    let leaf = homes.find(item => !item.isDeferred) ?? homes[0];
    if (!leaf) { leaf = this.app.workspace.getLeaf("tab"); await leaf.setViewState({ type: WORKBENCH_VIEW, active: true }); }
    await leaf.loadIfDeferred(); (leaf.view as WorkbenchView).render(); await this.app.workspace.revealLeaf(leaf);
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }

  importSource(): void { new ImportSourceModal(this.app, this.topics(), (title, topics, file) => this.importBinary(title, topics, file)).open(); }

  async registerCurrentMarkdown(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!(file instanceof TFile) || file.extension !== "md") throw new Error("请先打开要登记的 Markdown 文件。");
    if (this.store.findByPath(file.path)) { new Notice("这个文件已经属于一份学习资料。"); return; }
    new MaterialTopicsModal(this.app, {
      title: "登记当前 Markdown",
      description: `资料名称：${file.basename}。原文件不会移动或改写。`,
      topics: this.topics(), initialPaths: [], confirmLabel: "确认登记",
      submit: (topics) => this.createCurrentMarkdown(file, topics),
    }).open();
  }

  private async createCurrentMarkdown(file: TFile, topics: TopicSelection): Promise<void> {
    const material = await this.withResolvedTopics(topics, async (topicPaths) => {
      const created = await this.store.createMaterial(file.basename, { kind: "markdown", path: file.path, status: "ready" }, topicPaths);
      created.sections = await this.adapters.get("markdown")!.getOutline(created.sources[0]); await this.store.update(created);
      return created;
    });
    this.refreshWorkbench(); await this.enterMaterial(material); new Notice("已登记当前 Markdown；原文件没有移动或改写。");
  }

  manageTopics(material: Material): void {
    new MaterialTopicsModal(this.app, {
      title: `管理主题 · ${material.title}`,
      description: "主题用于跨资料汇总；取消关联不会删除主题笔记或 Literature。",
      topics: this.topics(), initialPaths: material.topicPaths, confirmLabel: "保存主题关联",
      submit: (topics) => this.updateMaterialTopics(material, topics),
    }).open();
  }

  createTopic(): void {
    new NewTopicModal(this.app, async (title) => {
      const path = await this.topicService.create(title); this.refreshWorkbench();
      const topic = this.topics().find((item) => item.path === path); if (topic) await this.openTopic(topic);
    }).open();
  }

  async openTopic(topic: TopicSummary): Promise<void> {
    if (!topic.exists) throw new Error(`主题笔记不存在：${topic.path}`);
    await this.app.workspace.openLinkText(topic.path, "", false);
  }

  private async withResolvedTopics<T>(selection: TopicSelection, run: (topicPaths: string[]) => Promise<T>): Promise<T> {
    const resolved = await this.topicService.resolve(selection);
    let result: T;
    try { result = await run(resolved.paths); }
    catch (error) { await this.topicService.discardUnused(resolved.createdPaths); throw error; }
    await this.syncTopicNotes(resolved.paths);
    return result;
  }

  private async updateMaterialTopics(material: Material, selection: TopicSelection): Promise<void> {
    const previous = [...material.topicPaths];
    const resolved = await this.topicService.resolve(selection);
    try { material.topicPaths = resolved.paths; await this.store.update(material); }
    catch (error) { material.topicPaths = previous; await this.topicService.discardUnused(resolved.createdPaths); throw error; }
    await this.syncTopicNotes([...previous, ...resolved.paths]);
    this.releaseDiscovery();
    this.refreshWorkbench();
    new Notice("主题关联已更新；Literature 内容没有移动或复制。", 5000);
  }

  private async syncTopicNotes(paths: string[]): Promise<void> {
    try { await this.topicService.sync(paths); }
    catch (error) { new Notice(`主题页汇总暂未更新：${message(error)}`, 10000); }
  }

  async registerMarkdownFolder(): Promise<void> {
    new FolderPickerModal(this.app, (folder) => void this.previewMarkdownFolder(folder.path).catch((error) => new Notice(message(error), 10000))).open();
  }

  async syncMarkdownFolder(material: Material): Promise<void> {
    if (material.collection?.kind !== "markdown-folder") throw new Error("这份资料不是 Markdown 文件夹集合。");
    await this.previewMarkdownFolder(material.collection.rootPath, material);
  }

  async enterMaterial(material: Material, locator?: SourceLocator): Promise<void> {
    this.activeMaterialId = material.id; this.selection = null; this.lastAi = undefined;
    const source = locator ? material.sources.find((item) => item.id === locator.sourceId) : material.sources[0];
    if (!source) throw new Error("资料没有可打开的来源。");
    let centerLeaf: WorkspaceLeaf | undefined;
    if (locator) {
      const opened=await this.adapters.get(locator.kind === "media" ? source.kind : locator.kind)?.open(locator);
      if(!opened)new Notice("未能精确定位，请对照保存的原句。");
      centerLeaf = this.app.workspace.activeLeaf ?? undefined;
    } else {
      await this.app.workspace.openLinkText(source.readingPath || source.path, material.notePath, false);
      centerLeaf = this.app.workspace.activeLeaf ?? undefined;
    }
    const nav = await this.ensureNavigator(); nav.setMaterial(material); await this.app.workspace.revealLeaf(nav.leaf); this.app.workspace.setActiveLeaf(nav.leaf, { focus: false });
    const study = await this.ensureStudyPanel(); await this.app.workspace.revealLeaf(study.leaf); this.app.workspace.setActiveLeaf(study.leaf, { focus: false }); this.refreshStudy(true);
    this.app.workspace.leftSplit.expand(); this.app.workspace.rightSplit.expand();
    if (centerLeaf) { await this.app.workspace.revealLeaf(centerLeaf); this.app.workspace.setActiveLeaf(centerLeaf, { focus: true }); }
    this.syncMargins();
    if(centerLeaf)this.margins.get(centerLeaf)?.updatePosition();
  }

  async reviewOutline(material: Material): Promise<void> {
    if (!material.sections.length) {
      try { material.sections = await this.generateOutline(material); }
      catch (error) { new Notice(`自动识别章节未完成：${message(error)}`, 8000); }
    }
    new OutlineModal(this.app, material, () => this.generateOutline(material), async (entries) => {
      material.sections = entries; await this.store.update(material); await this.syncTopicNotes(material.topicPaths); this.indexService.invalidate(material.id); this.refreshWorkbench(); this.refreshNavigator();
    }).open();
  }

  async recheckPdfText(material: Material): Promise<void> {
    const source = material.sources.find((item) => item.kind === "pdf");
    if (!source) { new Notice("当前资料没有 PDF 来源。"); return; }
    let searchable = false;
    try { searchable = hasSearchablePdfText(await this.adapters.get("pdf")!.getText(source)); }
    catch { searchable = false; }
    source.status = searchable ? "ready" : "needs-ocr";
    await this.store.update(material);
    this.indexService.invalidate(material.id);
    this.refreshWorkbench(); this.refreshNavigator();
    new Notice(searchable ? "已检测到可选择的文字层。" : "没有检测到可用文字层；现在可以准备可搜索副本。", 8000);
  }

  async prepareOcr(material: Material): Promise<void> {
    let source = material.sources.find((item) => item.kind === "pdf" && item.status === "needs-ocr");
    if (!source) {
      await this.recheckPdfText(material);
      source = material.sources.find((item) => item.kind === "pdf" && item.status === "needs-ocr");
      if (!source) { new Notice("当前 PDF 已有可用文字层，无需 OCR。"); return; }
    }
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) throw new Error("OCR 目前仅支持桌面端本地知识库。");
    const issues = await checkOcrDependencies(this.data.settings.ocrPath, this.data.settings.tesseractPath);
    if (issues.length) throw new Error(issues.join("\n"));
    const folder = source.path.slice(0, source.path.lastIndexOf("/"));
    const outputPath = normalizePath(`${folder}/${source.title.replace(/\.pdf$/i, "")} · 阅读版.pdf`);
    if (await adapter.exists(outputPath)) throw new Error(`阅读版已经存在：${outputPath}。当前版本不会自动覆盖。`);
    new Notice("正在后台准备可搜索 PDF；原文件不会被修改。", 5000);
    const tempFolder = await fs.mkdtemp(path.join(tmpdir(), "learning-workbench-ocr-"));
    const tempOutput = path.join(tempFolder, "阅读版.pdf");
    try {
      await runOcr(adapter.getFullPath(source.path), tempOutput, { ocrPath: this.data.settings.ocrPath, tesseractPath: this.data.settings.tesseractPath, language: this.data.settings.ocrLanguage });
      const bytes = await fs.readFile(tempOutput);
      await this.app.vault.createBinary(outputPath, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    } finally { await fs.rm(tempFolder, { recursive: true, force: true }); }
    source.readingPath = outputPath; source.status = "ready";
    material.sections = await this.adapters.get("pdf")!.getOutline(source); await this.store.update(material); await this.syncTopicNotes(material.topicPaths); this.indexService.invalidate(material.id); this.refreshWorkbench();
    new Notice("可搜索副本已生成并通过 PDF 完整性检查；请核对章节导航。", 8000);
  }

  async openLiterature(material: Material): Promise<void> { await this.app.workspace.openLinkText(material.literaturePath, material.notePath, false); }

  private async previewMarkdownFolder(rootPath: string, material?: Material): Promise<void> {
    const documents = await this.scanMarkdownFolder(rootPath);
    const items: MarkdownFolderPreviewItem[] = documents.map((document) => {
      const currentSource = material?.sources.find((source) => source.path === document.path);
      const owner = this.store.findByPath(document.path)?.material;
      const status = markdownRegistrationStatus(owner?.id, material?.id);
      if (status === "existing" && currentSource) {
        const chapter = material?.sections.find((section) => section.sourceId === currentSource.id && section.level === 1);
        return { path: document.path, relativePath: document.relativePath, chapterTitle: chapter?.title ?? currentSource.title, status: "existing" };
      }
      if (status === "conflict" && owner) return { path: document.path, relativePath: document.relativePath, chapterTitle: document.chapterTitle, status: "conflict", conflictMaterial: owner.title };
      return { path: document.path, relativePath: document.relativePath, chapterTitle: document.chapterTitle, status: "new" };
    });
    const present = new Set(documents.map((document) => document.path));
    const missingPaths = material?.sources.filter((source) => !present.has(source.path)).map((source) => source.path) ?? [];
    new MarkdownFolderPreviewModal(this.app, {
      mode: material ? "sync" : "create",
      rootPath,
      title: material?.title ?? folderName(rootPath),
      items,
      topics: this.topics(),
      missingPaths,
      submit: async (title, topics, selectedPaths) => {
        if (material) await this.applyMarkdownFolderSync(material, documents, selectedPaths);
        else await this.createMarkdownFolderMaterial(rootPath, title, topics, documents, selectedPaths);
      },
    }).open();
  }

  private async createMarkdownFolderMaterial(rootPath: string, title: string, topics: TopicSelection, preview: PlannedMarkdownDocument[], selectedPaths: string[]): Promise<void> {
    const selected = new Set(selectedPaths);
    const planned = planMarkdownDocuments(preview.filter((document) => selected.has(document.path)).map(({ path, relativePath, content }) => ({ path, relativePath, content })));
    if (!planned.length) throw new Error("至少选择一个可登记的 Markdown 文件。");
    for (const document of planned) {
      const owner = this.store.findByPath(document.path)?.material;
      if (owner) throw new Error(`${document.relativePath} 已属于资料“${owner.title}”，请重新预览。`);
    }
    const sources: MaterialSource[] = [];
    const sections: MaterialSection[] = [];
    for (const document of planned) {
      const source: MaterialSource = { id: newId("source"), kind: "markdown", title: document.chapterTitle, path: document.path, status: "ready" };
      sources.push(source);
      sections.push(...outlineForCollectionMarkdown(document.content, source.id, source.title));
    }
    const ordered = reorderCollectionState(sources, sections, rootPath);
    const materialsFolder = normalizePath(this.data.settings.materialsFolder);
    const managementFolder = pathWithin(rootPath, materialsFolder) ? normalizePath(rootPath) : normalizePath(`${materialsFolder}/${safeName(title)}`);
    const material = await this.withResolvedTopics(topics, (topicPaths) => this.store.createMaterialGroup({
      title, sources: ordered.sources, sections: ordered.sections, topics: topicPaths, managementFolder,
      collection: { kind: "markdown-folder", rootPath: normalizePath(rootPath), recursive: true },
    }));
    this.indexService.invalidate(material.id); this.refreshWorkbench(); await this.enterMaterial(material);
    new Notice(`已登记 ${material.sources.length} 个 Markdown；原文件没有移动或改写。`, 7000);
  }

  private async applyMarkdownFolderSync(material: Material, preview: PlannedMarkdownDocument[], selectedPaths: string[]): Promise<void> {
    if (material.collection?.kind !== "markdown-folder") throw new Error("这份资料不是 Markdown 文件夹集合。");
    const selected = new Set(selectedPaths);
    const existingPaths = new Set(material.sources.map((source) => source.path));
    const additions = preview.filter((document) => selected.has(document.path) && !existingPaths.has(document.path));
    for (const document of additions) {
      const owner = this.store.findByPath(document.path)?.material;
      if (owner && owner.id !== material.id) throw new Error(`${document.relativePath} 已属于资料“${owner.title}”，请重新预览。`);
    }
    const sources = [...material.sources];
    const sections = [...material.sections];
    const reserved = new Set<string>();
    for (const source of material.sources) {
      const chapter = material.sections.find((section) => section.sourceId === source.id && section.level === 1);
      reserved.add(chapterTitleKey(chapter?.title ?? source.title));
    }
    for (const document of additions) {
      const chapterTitle = uniqueChapterTitle(document.baseTitle, document.relativePath, reserved);
      reserved.add(chapterTitleKey(chapterTitle));
      const source: MaterialSource = { id: newId("source"), kind: "markdown", title: chapterTitle, path: document.path, status: "ready" };
      sources.push(source);
      sections.push(...outlineForCollectionMarkdown(document.content, source.id, chapterTitle));
    }
    const ordered = reorderCollectionState(sources, sections, material.collection.rootPath);
    material.sources = ordered.sources; material.sections = ordered.sections;
    await this.store.update(material); await this.syncTopicNotes(material.topicPaths); this.indexService.invalidate(material.id); this.refreshWorkbench(); this.refreshNavigator();
    new Notice(additions.length ? `已加入 ${additions.length} 个新文件；缺失文件与既有 Literature 均已保留。` : "目录已核对；没有新增文件，既有记录保持不变。", 7000);
  }

  private async scanMarkdownFolder(rootPath: string): Promise<PlannedMarkdownDocument[]> {
    const root = this.app.vault.getAbstractFileByPath(normalizePath(rootPath));
    if (!(root instanceof TFolder)) return [];
    const inputs: MarkdownDocumentInput[] = [];
    for (const file of collectMarkdownFiles(root)) {
      const content = await this.app.vault.cachedRead(file);
      if (!isExcludedCollectionMarkdown(file.path, root.path, content)) inputs.push({ path: file.path, relativePath: relativeToRoot(root.path, file.path), content });
    }
    return planMarkdownDocuments(inputs);
  }

  async captureSelection(notify = true): Promise<SelectionContext | null> {
    const active = this.activeMaterial();
    const preferred = active?.sources.map((source) => source.kind) ?? [];
    const kinds = [...new Set([...preferred, "epub", "pdf", "markdown"] as const)];
    for (const kind of kinds) {
      const captured = await this.adapters.get(kind)?.capture();
      if (captured && (!active || captured.materialId === active.id)) { this.selectionChanged(captured); if (notify) { const panel = await this.ensureStudyPanel(); await this.app.workspace.revealLeaf(panel.leaf); } return captured; }
    }
    return null;
  }

  async saveUnderstanding(understanding: string, includeAi: boolean): Promise<void> {
    const selection = this.selection; if (!selection) throw new Error("请先在原文中选择内容，确保批注有可追溯来源。");
    if (!understanding.trim()) throw new Error("请先写下自己的理解或问题。");
    const material = this.store.get(selection.materialId); if (!material) throw new Error("找不到这条选段所属的资料。");
    const annotation: LearningAnnotation = {
      schemaVersion: 1, id: newId("annotation"), materialId: material.id, sourceId: selection.sourceId, sectionId: selection.sectionId,
      sectionTitle: selection.sectionTitle || "全文", locator: selection.locator, excerpt: selection.excerpt, understanding: understanding.trim(), createdAt: new Date().toISOString(),
      ...(includeAi && this.lastAi?.answer ? { ai: { ...this.lastAi } } : {}),
    };
    await this.writeReading(material.literaturePath,current=>appendAnnotation(current,annotation));
  }

  async ask(input: { question: string; wholeMaterial: boolean; web: boolean; signal: AbortSignal }): Promise<{ answer: string; localCount: number; webCount: number }> {
    const material = this.activeMaterial(); if (!material) throw new Error("请先进入一份资料。");
    const { index, warnings } = await this.indexService.load(material);
    let local: LocalEvidence[] = [];
    if (this.selection?.excerpt) local.push({ id: "S1", label: `当前选段 · ${this.selection.sectionTitle}`, text: this.selection.excerpt, locator: this.selection.locator });
    const currentSectionId = this.selection?.sectionId ?? this.currentCollectionSectionId(material);
    const currentFile = index.section(currentSectionId, 18000);
    const contextual = input.wholeMaterial ? index.search(input.question, 7) : (currentFile.length ? currentFile : index.search(input.question, 6));
    local = uniqueEvidence([...local, ...contextual]).slice(0, 8).map((item, index) => ({ ...item, id: `S${index + 1}` }));
    if (!local.length && warnings.length) throw new Error(`资料内索引不可用：${warnings.join("；")}`);
    let web: WebEvidence[] = [];
    if (input.web) web = await new TavilySearchProvider(this.app.secretStorage.getSecret(this.data.settings.tavilySecretName) ?? "").search(input.question, input.signal);
    const prompt = buildStudyPrompt({ question: input.question, selection: this.selection?.excerpt, localSources: local, webSources: web, materialTitle: material.title, sectionTitle: this.selection?.sectionTitle });
    const ai = new OpenAiCompatibleProvider(this.data.settings.aiEndpoint, this.data.settings.aiModel, this.app.secretStorage.getSecret(this.data.settings.aiSecretName) ?? "");
    const answer = await withTimeout((signal) => ai.complete({ system: prompt.system, messages: [{ role: "user", content: truncate(prompt.user, this.data.settings.maxInputTokens * 4) }], signal }), input.signal, 120000);
    this.lastAi = { question: input.question, answer, localSources: local, webSources: web };
    return { answer, localCount: local.length, webCount: web.length };
  }

  outlineLocator(material: Material, section: MaterialSection): SourceLocator | null {
    const source = material.sources.find((item) => item.id === section.sourceId); if (!source) return null;
    if (section.start.kind === "pdf") return { kind: "pdf", sourceId: source.id, path: source.readingPath || source.path, page: section.start.page };
    if (section.start.kind === "markdown") return { kind: "markdown", sourceId: source.id, path: source.path, heading: section.start.heading, startOffset: section.start.offset, endOffset: section.start.offset, quote: { exact: "" } };
    return { kind: "epub", sourceId: source.id, path: source.path, cfi: section.start.cfi || "", spineIndex: section.start.spineIndex, chapter: section.title };
  }

  private async importBinary(title: string, topics: TopicSelection, file: File): Promise<void> {
    const extension = file.name.toLowerCase().endsWith(".epub") ? "epub" : file.name.toLowerCase().endsWith(".pdf") ? "pdf" : null;
    if (!extension) throw new Error("当前只接受 PDF 或 EPUB；Markdown 请使用“登记当前 Markdown”。");
    const folder = normalizePath(`${this.data.settings.materialsFolder}/${safeName(title)}/附件`); await ensureFolder(this.app, folder);
    const sourcePath = normalizePath(`${folder}/${safeBinaryName(file.name)}`);
    if (this.app.vault.getAbstractFileByPath(sourcePath)) throw new Error(`附件已存在：${sourcePath}`);
    await this.app.vault.createBinary(sourcePath, await file.arrayBuffer());
    let material: Material;
    try { material = await this.withResolvedTopics(topics, (topicPaths) => this.store.createMaterial(title, { kind: extension, path: sourcePath, originalPath: sourcePath, status: "ready", title: file.name }, topicPaths)); }
    catch (error) { const created = this.app.vault.getAbstractFileByPath(sourcePath); if (created) await this.app.vault.delete(created); throw error; }
    const source = material.sources[0];
    if (extension === "pdf") {
      try { source.status = hasSearchablePdfText(await this.adapters.get("pdf")!.getText(source)) ? "ready" : "needs-ocr"; }
      catch { source.status = "needs-ocr"; }
    }
    try { material.sections = await this.generateOutline(material); }
    catch (error) { source.warnings = [`章节识别未完成：${message(error)}`]; }
    await this.store.update(material); await this.syncTopicNotes(material.topicPaths); this.refreshWorkbench(); await this.enterMaterial(material); await this.reviewOutline(material);
  }

  private async generateOutline(material: Material): Promise<MaterialSection[]> {
    const sections: MaterialSection[] = [];
    for (const source of material.sources) {
      if (material.collection?.kind === "markdown-folder" && source.kind === "markdown") {
        const file = this.app.vault.getAbstractFileByPath(source.path);
        if (file instanceof TFile) sections.push(...outlineForCollectionMarkdown(await this.app.vault.cachedRead(file), source.id, source.title));
        else sections.push(...material.sections.filter((section) => section.sourceId === source.id));
        continue;
      }
      const adapter = this.adapters.get(source.kind); if (!adapter) continue;
      sections.push(...await adapter.getOutline(source));
    }
    return sections.map((section, order) => ({ ...section, order }));
  }

  vaultRecall():Promise<RecallRecord[]>{return this.recallNotes();}
  private async recallNotes(literatureOnly=false):Promise<RecallRecord[]> {
    const records:RecallRecord[]=[], byBlock=new Map<string,RecallRecord|null>(), loaded=new Set<string>();
    const protectedPaths=new Set<string>();
    const addLit=(notes:RecallRecord[],raw:string,topics:string[])=>{
      if(isProjectMemoryFile(raw))return;
      const version=noteVersion(raw);
      indexLiteratureBlocks(byBlock,notes,raw);
      for(const note of notes){
        note.version=version;note.topics=topics;
        records.push(note);
      }
    };
    const markdownFiles=this.app.vault.getMarkdownFiles();
    const lookup=basisLinkResolver(markdownFiles.map(f=>f.path),(link,from)=>this.app.metadataCache.getFirstLinkpathDest(link,from)?.path);
    const quotedChapter=(link:string,from:string)=>linkedSourceChapter(link,from,(name,relative)=>{
      const path=lookup(name,relative),file=path&&this.app.vault.getFileByPath(path);
      if(file){
        const cache=this.app.metadataCache.getFileCache(file);
        return {path:file.path,headings:cache?.headings,blocks:cache?.blocks};
      }
    });
    for(const mat of this.materials()){
      protectedPaths.add(mat.notePath);
      for(const source of mat.sources)for(const name of [source.path,source.readingPath,source.originalPath])if(name)protectedPaths.add(name);
      const f=this.app.vault.getFileByPath(mat.literaturePath);
      if(!f)continue;
      loaded.add(f.path);
      const raw=await this.app.vault.cachedRead(f);
      addLit(literatureRecall(raw,mat,(m,s)=>this.outlineLocator(m,s),link=>quotedChapter(link,f.path)),raw,mat.topicPaths);
    }
    const files=markdownFiles.filter(f=>!isProjectMemoryPath(f.path)&&this.app.metadataCache.getFileCache(f)?.frontmatter?.type!=="dsh-project-memory");
    for(const f of files){
      if(loaded.has(f.path)||protectedPaths.has(f.path)||f.path.startsWith("永久笔记/"))continue;
      const standalone=standaloneLiterature(f.path,this.app.metadataCache.getFileCache(f)?.headings?.[0]?.heading);
      if(standalone){const raw=await this.app.vault.cachedRead(f);loaded.add(f.path);
        addLit(literatureRecall(raw,standalone,()=>null,link=>quotedChapter(link,f.path)),raw,[]);}
    }
    if(literatureOnly)return records;
    const topicsById=new Map(records.map(r=>[r.id,r.topics??[]]));
    for(const f of files){
      if(loaded.has(f.path)||protectedPaths.has(f.path)||f.path.startsWith(this.data.settings.topicsFolder+"/")||
        f.path.split("/").some(seg=>seg.startsWith("."))||f.basename==="学习约定")continue;
      const raw=await this.app.vault.cachedRead(f),version=noteVersion(raw),properties=noteProperties(raw);
      if(properties?.type==="dsh-project-memory")continue;
      if(f.path.startsWith("永久笔记/")){
        for(const note of permanentRecall(raw,f.path,byBlock,lookup)){
          note.version=version;note.properties=properties;note.topics=[...new Set(note.basis.flatMap(b=>b.id?topicsById.get(b.id)??[]:[]))];records.push(note);
        }
      }else records.push({id:stableId("N","ordinary:"+f.path),kind:"ordinary",title:f.basename,path:f.path,address:{path:f.path},
        text:raw,quotes:[],basis:[],origins:[],topics:[],version,properties});
    }
    return records;
  }

  private async focusFileTab(file: TFile): Promise<WorkspaceLeaf> {
    const workspace = this.app.workspace;
    const type = file.extension === "md" ? "markdown" : file.extension === "epub" ? EPUB_VIEW_TYPE : file.extension;
    let leaf = workspace.getLeavesOfType(type).find(l => l.getViewState().state?.file === file.path);
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.openFile(file);
    }
    await workspace.revealLeaf(leaf);
    workspace.setActiveLeaf(leaf, {focus: true});
    return leaf;
  }

  private async revealSource(locator: SourceLocator): Promise<void> {
    if (locator.kind === "media") throw Error("阅读器不支持此来源。");
    const savedSources = this.materials().flatMap(m => m.sources).filter(s => s.id === locator.sourceId && s.kind === locator.kind);
    const current = savedSources.length === 1 ? savedSources[0] : undefined;
    const path = current?.readingPath || current?.path || locator.path;
    const file = this.app.vault.getFileByPath(path);
    if (!file) throw Error("原材料已移动或删除，可先打开当时的笔记。");
    let target = {...locator, path};
    if (target.kind === "markdown" && !target.block && !target.quote.exact && target.heading) {
      const chapter = target.heading;
      const headings = this.app.metadataCache.getFileCache(file)?.headings?.filter(h => h.heading === chapter);
      if (headings?.length === 1) {
        const offset = headings[0].position.start.offset;
        target = {...target, startOffset: offset, endOffset: offset};
      } else {
        await this.focusFileTab(file);
        new Notice("原章节位置已变化，已打开原材料。");
        return;
      }
    }
    // Source adapters navigate the active tab. Keep the conversation available when following a receipt.
    if (this.app.workspace.activeLeaf?.getViewState().type === "learning-workbench-chat") await this.focusFileTab(file);
    if (!await this.adapters.get(target.kind)?.open(target,true)) throw Error("未能精确定位登记的选段，请在当前原材料中核对。");
  }

  private async revealRecallNote(address:RecallAddress):Promise<void> {
    const path=(address.materialId && this.store.get(address.materialId)?.literaturePath) || address.path;
    const file=this.app.vault.getFileByPath(path);
    if(!file)throw Error("这份笔记已移动或删除，请重新查找。");
    const leaf=await this.focusFileTab(file);
    const view=leaf.view;
    if(!(view instanceof MarkdownView))return;
    const liveContent=view.getMode()==="preview" ? await this.app.vault.cachedRead(file) : view.editor.getValue();
    const position=recallPosition(liveContent,address);
    if(position.line!==undefined){
      const from={line:position.line,ch:0};
      if(view.getMode()==="preview")view.previewMode.applyScroll(from.line);
      else{view.editor.setCursor(from);view.editor.scrollIntoView({from,to:from},true);}
    }
    if(!position.exact)new Notice(position.line!==undefined?"原记录位置已变化，已打开所属章节。":"原记录位置已变化，已打开当前笔记。");
  }

  async studyContext(materialId:string, selections:SelectionContext[], chapter:string, includeViews=true):Promise<StudyContext> {
    const material=this.store.get(materialId);
    if(!material) throw Error("资料已变化。");
    const evidence:StudyContext["evidence"]=[];
    if(selections.length) {
      for(const item of selections) {
        if(item.materialId!==materialId || !item.excerpt.trim()) continue;
        evidence.push({id:stableId("src",JSON.stringify(item.locator)+item.excerpt),label:sourceLabel(item.locator),text:item.excerpt,locator:item.locator});
      }
    } else if(chapter) {
      const {index}=await this.indexService.load(material);
      const units=index.allUnits().filter(u=>u.sectionId===chapter || resolveLearningSection(material,u.locator)?.id===chapter || (chapter==="__whole" && !material.sections.length));
      for(const unit of units.filter(u=>u.text.trim())) evidence.push({id:stableId("src",unit.id),text:unit.text,label:unit.title,locator:unit.locator});
    }
    const views:ViewRecord[]=[];
    if(!includeViews)return {materialId,evidence,views};
    for(const item of this.materials()) {
      const file=this.app.vault.getAbstractFileByPath(item.literaturePath);
      if(file instanceof TFile) views.push(...parseViews(await this.app.vault.cachedRead(file),item.id,file.path));
    }
    // Permanent notes saved by the learner are also eligible as future source viewpoints.
    for(const file of this.app.vault.getMarkdownFiles().filter(f=>f.path.startsWith("永久笔记/"))) {
      const content=await this.app.vault.cachedRead(file);
      for(const idea of readIdeas(content,file.path)) views.push({id:idea.id,text:idea.text,materialId:file.path,path:file.path,anchored:true});
    }
    return {materialId,evidence,views};
  }
  private async runtimeConfig():Promise<RuntimeConfig> {
    const base=this.app.vault.adapter;
    if(!(base instanceof FileSystemAdapter))throw Error("DSH 需要桌面版 Obsidian。");
    return JSON.parse(await fs.readFile(path.join(base.getBasePath(),this.manifest.dir!,"runtime.json"),"utf8"));
  }
  chatProfile():ModelConnection {
    const s=this.data.settings;
    return s.dshSource==="local"?modelConnection("local",s.dshLocalEndpoint,s.dshLocalModel):modelConnection("api",s.aiEndpoint,s.aiModel);
  }
  openChat(attachment?:Attachment):Promise<void> {
    return openSharedChat(this.app,attachment);
  }
  async captureForChat() {
    const selection=await this.captureSelection(false);
    if(!selection?.excerpt.trim())throw Error("请先在当前阅读材料中选中文字。");
    await this.chatSelection(selection);
  }
  async chatDraft() {
    const panel=await this.ensureStudyPanel();
    const target=panel.draftTarget();
    if(!target)throw Error("请先打开阅读材料。");
    await openSharedChat(this.app,undefined,target);
  }
  async chatSelection(item:SelectionContext):Promise<void> {
    const panel=await this.ensureStudyPanel();
    const target=panel.bindReading(item);
    await openSharedChat(this.app,{label:target.label+" · "+sourceLabel(item.locator),materialId:item.materialId,
      text:item.excerpt,target:{kind:"selection",locator:item.locator}},target);
  }
  async runStudyTurn(turn:Turn,signal:AbortSignal) {
    const config=await this.runtimeConfig(),profile=this.chatProfile();
    const result=await callWorker(config,turn,signal,profile.source==="local"?"":this.app.secretStorage.getSecret(this.data.settings.aiSecretName)??"",profile);
    if(result.kind==="facts" && !result.facts.length) return result;
    return checkProposal(turn,result);
  }
  async storeEntry(entry:LiteratureEntry) {
    const material=this.store.get(entry.materialId);
    const file=material && this.app.vault.getAbstractFileByPath(material.literaturePath);
    if(!(file instanceof TFile)) throw Error("找不到 Literature。");
    const facts = await Promise.all(entry.facts.map(async fact=>{
      const loc=fact.locator;
      if(loc.kind!=="markdown" || loc.quote.exact===fact.text) return fact;
      let quote=loc.quote;
      if(!quote.exact){
        const source=this.app.vault.getFileByPath(loc.path);
        if(!source)return fact;
        quote=makeQuote(await this.app.vault.cachedRead(source),loc.startOffset,loc.endOffset);
      }
      const located=excerptLocator({...loc,quote},quote.exact,fact.text);
      return located?{...fact,locator:located}:fact;
    }));
    await this.writeReading(file.path,current=>appendEntry(current,{...entry,facts}),entry.id);
  }
  private async writeReading(path:string,transform:(text:string)=>string,block?:string){
    const file=this.app.vault.getFileByPath(path);
    if(!file)throw Error("找不到 Literature。");
    const before=await this.app.vault.read(file),after=transform(before);
    if(before===after)return;
    // The entry block identifies the saved record; every actual write has its own receipt.
    const id=newId("reading");
    const request:NoteChangeRequest={op:"update",kind:"ordinary",operationId:id};
    await this.journal.apply(this.journal.stage({preview:{id,path,before,after,block,request},files:[{path,before,after}],sources:[]}));
  }
  async openView(view:ViewRecord) {
    const file=this.app.vault.getAbstractFileByPath(view.path);
    if(!(file instanceof TFile)) throw Error("找不到原批注。");
    if(view.anchored) {await this.app.workspace.openLinkText(view.path+"#^"+view.id,"");return;}
    const leaf=this.app.workspace.getLeaf(false);
    await leaf.openFile(file);
    const editor=leaf.view instanceof MarkdownView ? leaf.view.editor : null;
    if(editor) {const line=parseViews(editor.getValue(),view.materialId,view.path).find(v=>v.id===view.id)?.line??-1;if(line>=0){editor.setCursor(line,0);editor.scrollIntoView({from:{line,ch:0},to:{line,ch:0}},true);}}
  }
  async chooseReading(materialId:string) {
    const m=this.store.get(materialId);
    const file=m&&this.app.vault.getFileByPath(m.literaturePath);
    if(!file)return;
    const records=(await this.recallNotes(true)).filter(r=>r.path===file.path).map(r=>this.recordRef(r));
    if(!records.length){new Notice("这份材料还没有保存自己的阅读记录。");return;}
    new ReadingRecordPicker(this.app,records,ref=>this.openIdeas(ref)).open();
  }
  async openIdeas(ref?:ViewRecord) { const view=await this.ideasTab();await view.showRecord(ref); }
  private async ideasTab():Promise<IdeasView>{
    let leaf=this.app.workspace.getLeavesOfType(IDEAS_VIEW)[0];
    if(!leaf){leaf=this.app.workspace.getLeaf("tab");await leaf.setViewState({type:IDEAS_VIEW,active:true});}
    await leaf.loadIfDeferred();await this.app.workspace.revealLeaf(leaf);
    return leaf.view as IdeasView;
  }
  async anchorView(ref:ViewRecord) {
    const source=this.app.vault.getFileByPath(ref.path);
    if(!source) throw Error("关联的批注已不存在。");
    const before=await this.app.vault.cachedRead(source);
    if(ensureAnchor(before,ref)!==before) await this.app.vault.process(source,c=>ensureAnchor(c,ref));
  }
  private semanticService(){
    if(!this.semantic)this.semantic=this.runtimeConfig().then(config=>{
      const base=this.app.vault.adapter as FileSystemAdapter;
      return new SemanticDiscovery({projectRoot:path.dirname(path.dirname(config.worker)),cacheDirectory:path.join(base.getBasePath(),this.app.vault.configDir,"plugins",this.manifest.id,"semantic")});
    }).catch(e=>{this.semantic=undefined;throw e;});
    return this.semantic;
  }
  private async warmSemantic(){
    await (await this.semanticService()).peek(await this.recallNotes(true));
  }
  releaseDiscovery(){this.discoveryEpoch++;this.discovery=undefined;this.discoveryLoading=undefined;}
  async getDiscovery(){
    if(this.discovery)return this.discovery;
    if(this.discoveryLoading)return this.discoveryLoading;
    const epoch=this.discoveryEpoch;
    const find=async()=>{
      const service=await this.semanticService(),records=await this.recallNotes(true);
      const result=await service.peek(records);
      const pair=result.candidate;
      if(!pair||result.mode!=="semantic"||epoch!==this.discoveryEpoch)return;
      const left=records.find(r=>r.id===pair.leftId),right=records.find(r=>r.id===pair.rightId);
      if(!left||!right)return;
      this.discovery={key:pair.key,topic:pair.topic,left,right};
      return this.discovery;
    };
    const promise=find();this.discoveryLoading=promise;
    try{return await promise;}finally{if(this.discoveryLoading===promise)this.discoveryLoading=undefined;}
  }
  async discoveryDisplayed(key:string){await (await this.semanticService()).markSeen(key);}
  async readOriginal(id:string,snapshot?:RecallRecord):Promise<string[]> {
    return (await this.readOriginalReport(id,snapshot)).originals;
  }
  async readOriginalReport(id:string,snapshot?:RecallRecord):Promise<OriginalLookupReport> {
    const record=snapshot??(await this.recallNotes()).find(r=>r.id===id);
    if(!record || record.id!==id)return {originals:[]};
    const verifiedAt:number[]=Array(Math.min(record.quotes.length,32)).fill(0);
    const report=async()=>({originals:await this.originalFor(record,verifiedAt),quoteCheck:{total:record.quotes.length,verifiedAt}});
    if(!snapshot)return report();
    const current=this.app.vault.getFileByPath(record.path);
    const matches=async()=>!!current && !!record.version && noteVersion(await this.app.vault.read(current))===record.version;
    if(!await matches())return {originals:[]};
    const checked=await report();
    return await matches()?checked:{originals:[]};
  }
  private async originalFor(record:RecallRecord,verifiedAt?:number[]):Promise<string[]> {
    const found=new Set<string>();
    const origins=record.origins.slice(0,6);
    const binary=new Map<string,Promise<Map<SourceLocator,string>>>();
    for(const [originIndex,{locator,quoteIndexes}] of origins.entries()){
      if(locator.kind==="media")continue;
      const mat=this.materials().find(m=>m.sources.some(src=>src.id===locator.sourceId));
      const source=mat?.sources.find(src=>src.id===locator.sourceId);
      const bound=quoteIndexes?quoteIndexes.map(i=>record.quotes[i]):record.origins.length===1?record.quotes:[];
      const excerpts=[...new Set([locator.quote?.exact,...bound].filter((s):s is string=>!!s?.trim()))];
      if(!excerpts.length)continue;
      let passage="";
      if(locator.kind==="markdown"){
        const nativeLink=locator.sourceId==='vault-file:'+locator.path;
        const path=nativeLink?locator.path:source?.readingPath||source?.path;
        if(!path || path.split('/').some(part=>part.startsWith('.')) || isProjectMemoryPath(path) || path==='学习约定.md')continue;
        const file=this.app.vault.getFileByPath(path);
        if(!file||file.extension!=='md')continue;
        const text=await this.app.vault.read(file);
        if(isProjectMemoryFile(text))continue;
        const cache=this.app.metadataCache.getFileCache(file);
        passage=markdownOriginalPassage(text,locator,cache?.headings??[],locator.block?cache?.blocks?.[locator.block]:undefined);
      }else{
        if(!mat||!source||source.kind!==locator.kind)continue;
        let pending=binary.get(source.id);
        if(!pending){
          const path=source.kind==='pdf'?source.readingPath||source.path:source.path;
          const file=this.app.vault.getFileByPath(path);
          if(!file||file.extension.toLowerCase()!==locator.kind)continue;
          const selected=origins.map(o=>o.locator).filter(loc=>loc.sourceId===source.id&&loc.kind===source.kind);
          // Verification reads today's source bytes. The search cache may still match a replaced file's size and mtime.
          pending=this.app.vault.readBinary(file).then(bytes=>source.kind==='pdf'?pdfOriginalPassages(bytes,selected)
            :epubOriginalPassages(bytes,file.name,selected,mat.sections)).catch(()=>new Map());
          binary.set(source.id,pending);
        }
        passage=(await pending).get(locator)??"";
      }
      // Return only source text that uniquely matches a retained quotation at the recorded location.
      for(const excerpt of excerpts){
        const i=passage.indexOf(excerpt);
        if(i<0||i!==passage.lastIndexOf(excerpt))continue;
        found.add(passage.slice(i,i+Math.min(excerpt.length,800)));
        // Assign only the full quotation at its own location. Returned previews may share a prefix.
        if(verifiedAt)for(let q=0;q<verifiedAt.length;q++){
          const boundHere=quoteIndexes?quoteIndexes.includes(q):record.origins.length===1;
          if(!verifiedAt[q]&&boundHere&&record.quotes[q]===excerpt)verifiedAt[q]=originIndex+1;
        }
      }
    }
    return [...found];
  }
  private async readWithDsh(question:string,notes:{label:string;text:string}[],signal:AbortSignal,requireAllEvidence:boolean){
    const profile=this.chatProfile(),config=await this.runtimeConfig();
    const evidence=notes.map((n,i)=>({...n,id:"R"+(i+1)}));
    return callWorker(config,{mode:"chat",chatId:newId("review"),question,evidence,requireAllEvidence},signal,
      profile.source==="local"?"":this.app.secretStorage.getSecret(this.data.settings.aiSecretName)??"",profile,()=>{});
  }
  async openDiscovery(pair:ReadingPair){
    const notes=await this.recallNotes(true);
    const fresh=[pair.left,pair.right].map(old=>{
      const matches=notes.filter(n=>n.id===old.id),current=matches[0];
      if(matches.length!==1||current.text!==old.text||current.title!==old.title||current.chapter!==old.chapter||
        JSON.stringify(current.quotes)!==JSON.stringify(old.quotes)||JSON.stringify(current.origins)!==JSON.stringify(old.origins)||!current.topics?.includes(pair.topic))
        throw Error("这条阅读记录已经修改，请从最新线索重新打开。");
      return current;
    });
    await (await this.semanticService()).markOpened(pair.key);
    const controller=new AbortController(),modal=new Modal(this.app);
    modal.onClose=()=>controller.abort();modal.titleEl.setText("两条阅读记录");modal.open();
    for(const n of fresh){
      const p=modal.contentEl.createEl("section");
      p.createEl("h4",{text:n.title+" · "+(n.chapter??"全文")});
      if(n.text)p.createEl("p",{text:"我的记录："+n.text});
      for(const q of n.quotes)p.createEl("blockquote",{text:q});
      p.createEl("button",{text:"打开 Literature"}).onclick=()=>void this.openRecall(n.address);
      for(const o of n.origins)p.createEl("button",{text:o.label}).onclick=()=>void this.revealSource(o.locator).catch(e=>new Notice(message(e)));
    }
    const analysis=modal.contentEl.createEl("p",{text:"DSH 正在对读原话…"});
    modal.contentEl.createEl("button",{text:"用这两条形成或修订观点"}).onclick=async()=>{modal.close();await(await this.ideasTab()).showComparison(fresh.map(n=>this.recordRef(n)));};
    try{
      const checked=await Promise.all(fresh.map(n=>this.originalFor(n).catch(()=>[])));
      const documents=fresh.map((n,i)=>comparisonDocument(n,n.origins.map(o=>o.label),checked[i]));
      const rows=documents.map((doc,i)=>({label:fresh[i].title,text:doc.text}));
      analysis.style.whiteSpace="pre-line";
      const result=await this.readWithDsh(comparisonPrompt(fresh),rows,controller.signal,true);
      if(!['R1','R2'].every(id=>result.read.includes(id)))throw Error('未读到两边的记录，请重试。');
      analysis.setText(parseComparison(result.answer,documents,result.evidenceCoverage));
    }
    catch(e){if(!controller.signal.aborted)analysis.setText("对读未完成："+message(e));}
  }
  async groupIdeas(records:RecallRecord[],signal=new AbortController().signal){
    const permanent=records.filter(r=>r.kind==="permanent");if(!permanent.length)return [];
    const groups=new Map<string,string[]>();
    for(let start=0;start<permanent.length;start+=24){
      signal.throwIfAborted();
      const batch=permanent.slice(start,start+24);
      const prompt='请调用证据工具查阅观点卡，只归组本轮已完整读到的卡片；有 nextOffset 时可继续。按这些观点可以回答的问题分组，只给 JSON 数组，每项为 {"question":"问题","ids":["R1","R2"]}。ids 仅用本轮已读的附件编号，每个编号最多一次。';
      const rows=batch.map(r=>({label:r.title,text:r.text}));
      const result=await this.readWithDsh(prompt,rows,signal,false);
      signal.throwIfAborted();
      for(const group of readWikiGroups(result.answer,batch.map(r=>r.id),result.evidenceCoverage??[]))
        groups.set(group.question,[...(groups.get(group.question)??[]),...group.ids]);
    }
    return [...groups].map(([question,ids])=>({question,ids}));
  }
  private async prepareNoteChange(req:NoteChangeRequest, records?:RecallRecord[]){
    const notes=records??await this.recallNotes();
    if(req.trace?.selected?.length&&!req.trace.notes){
      const ids=new Set(req.trace.selected);
      req={...req,trace:{...req.trace,notes:notes.filter(r=>ids.has(r.id)).map(({id,title})=>({id,title}))}};
    }
    const plan=await planNoteChange(req,notes,async(p)=>{
      const f=this.app.vault.getFileByPath(p);return f?this.app.vault.read(f):null;
    },(name,from)=>this.app.metadataCache.getFirstLinkpathDest(name,from)?.path,
    ()=>this.app.vault.getMarkdownFiles().map(file=>file.path));
    return this.journal.stage(plan);
  }
  private async applyNoteChange(p:NoteChangePreview){
    if(!this.journal.hasPreview(p.id)){
      // A preview may have been left open across an Obsidian restart.
      const committed=(await this.journal.list(p.path)).some(r=>r.id===p.id);
      if(!committed){
        const fresh=await this.prepareNoteChange({...p.request,operationId:p.id});
        if(fresh.path!==p.path||fresh.before!==p.before||fresh.after!==p.after)throw Error("文件已变化，请重新预览。");
        p=fresh;
      }
    }
    const receipt=await this.journal.apply(p);
    this.refreshWorkbench();
    return receipt;
  }
  openNoteHistory(path?:string){new NoteHistory(this.app,this.journal,path,()=>this.recallNotes(),r=>this.openRecall(r.address),()=>this.refreshWorkbench()).open();}
  async openRecall(address:RecallAddress){await this.revealRecallNote(address);}
  private recordRef(r:RecallRecord):ViewRecord{
    return {id:r.address.entryId??r.address.block??r.id,path:r.path,text:r.text||r.quotes[0]||r.title,materialId:r.address.materialId??r.path,anchored:!!r.address.block};
  }
  private basisIds(refs:ViewRecord[],notes:RecallRecord[]){
    return refs.map(ref=>{
      const n=notes.find(r=>r.path===ref.path && (r.address.entryId===ref.id||r.address.block===ref.id||r.id===ref.id) && (r.text===ref.text||r.quotes.includes(ref.text)));
      if(!n)throw Error("依据已变化，请重新选取。");
      return n.id;
    });
  }
  async storePermanent(title:string,body:string,refs:ViewRecord[],id:string){
    const notes=await this.recallNotes(),ids=this.basisIds(refs,notes);
    const p=await this.prepareNoteChange({op:"create",kind:"permanent",title,body,addBasis:ids,operationId:id,trace:{searches:[],read:[],selected:ids}},notes);
    return (await this.applyNoteChange(p)).path;
  }
  async editIdea(previous:Idea,body:string,ref?:ViewRecord|ViewRecord[]){
    const notes=await this.recallNotes();
    const record=notes.find(r=>r.kind==="permanent"&&r.path===previous.path&&(r.address.block===previous.id||r.id===previous.id));
    const file=this.app.vault.getFileByPath(previous.path);
    const current=file&&readIdeas(await this.app.vault.read(file),previous.path).find(i=>i.id===previous.id);
    if(!record||record.text!==previous.text||(current&&current.basis!==previous.basis))throw Error("观点已变化，请重新打开。");
    const ids=this.basisIds(ref?(Array.isArray(ref)?ref:[ref]):[],notes);
    await this.applyNoteChange(await this.prepareNoteChange({op:"update",kind:"permanent",targetId:record.id,version:record.version,body,addBasis:ids,trace:{searches:[],read:[],selected:[record.id,...ids]}},notes));
  }
  private currentCollectionSectionId(material: Material): string | undefined {
    if (material.collection?.kind !== "markdown-folder") return undefined;
    const file = this.app.workspace.getActiveFile();
    const source = file ? material.sources.find((item) => item.path === file.path || item.readingPath === file.path) : undefined;
    return source ? material.sections.find((section) => section.sourceId === source.id && section.level === 1)?.id : undefined;
  }

  private async ensureNavigator(): Promise<NavigatorView> {
    let leaf = this.app.workspace.getLeavesOfType(NAVIGATOR_VIEW)[0];
    if (!leaf) { leaf = this.app.workspace.getLeftLeaf(false)!; await leaf.setViewState({ type: NAVIGATOR_VIEW, active: false }); }
    await leaf.loadIfDeferred(); return leaf.view as NavigatorView;
  }
  private async ensureStudyPanel(): Promise<StudyPanelView> {
    let leaf = this.app.workspace.getLeavesOfType(STUDY_VIEW)[0];
    if (!leaf) { leaf = this.app.workspace.getRightLeaf(false)!; await leaf.setViewState({ type: STUDY_VIEW, active: false }); }
    await leaf.loadIfDeferred(); this.app.workspace.rightSplit.expand(); return leaf.view as StudyPanelView;
  }
  private refreshWorkbench(): void { for (const leaf of this.app.workspace.getLeavesOfType(WORKBENCH_VIEW)) if (!leaf.isDeferred) (leaf.view as WorkbenchView).render(); }
  private refreshNavigator(): void { const material = this.activeMaterial(); if (material) for (const leaf of this.app.workspace.getLeavesOfType(NAVIGATOR_VIEW)) if (!leaf.isDeferred) (leaf.view as NavigatorView).setMaterial(material); }
  private refreshStudy(reset = false): void { for (const leaf of this.app.workspace.getLeavesOfType(STUDY_VIEW)) if (!leaf.isDeferred) (leaf.view as StudyPanelView).refresh(reset); }

  private syncActiveMaterial(): void {
    const file = this.app.workspace.getActiveFile(); if (!file) return;
    const context = this.store.findByPath(file.path); if (!context) return;
    const changed = this.activeMaterialId !== context.material.id;
    this.activeMaterialId = context.material.id;
    if (this.selection && this.selection.materialId !== context.material.id) { this.selection = null; this.lastAi = undefined; }
    this.refreshNavigator(); this.refreshStudy(changed);
  }
  private editorMenu(menu: Menu, editor:Editor, file:TFile|null):void {
    if(!editor.getSelection().trim() || !file)return;
    if(!this.store.findByPath(file.path))return;
    menu.addItem(item => item.setTitle("在右栏和 DSH 讨论选段").setIcon("messages-square").onClick(()=>void this.captureForChat().catch(error=>new Notice(message(error)))));
    menu.addItem((item) => item.setTitle("学习工作台：记录这段原文").setIcon("highlighter").onClick(() => void this.captureSelection()));
  }
  private fileMenu(menu: Menu, file: TFile): void {
    if (file.extension !== "md" || this.store.findByPath(file.path)) return;
    menu.addItem((item) => item.setTitle("登记为学习资料").setIcon("graduation-cap").onClick(async () => { await this.app.workspace.getLeaf(false).openFile(file); await this.registerCurrentMarkdown(); }));
  }
  private async handleProtocol(params: Record<string, string>): Promise<void> {
    if(params.kind==="chat"){await this.openChat();return;}
    const source = this.data.materials.flatMap((material) => material.sources.map((item) => ({ material, source: item }))).find((item) => item.source.id === params.sourceId);
    if (!source) { new Notice("找不到该来源；可能已移动或尚未迁移。"); return; }
    if(params.kind==="quote") {
      const file=this.app.vault.getFileByPath(source.material.literaturePath);
      const locator=file && storedQuote(await this.app.vault.read(file),params.entry,params.n);
      if(!locator || locator.kind!=="markdown" || locator.sourceId!==source.source.id) { new Notice("找不到保存的选段。");return; }
      const ok=await this.adapters.get("markdown")?.open({...locator,path:source.source.readingPath||source.source.path});
      if(!ok)new Notice("原文可能已改动，请对照保存的引文。");
      return;
    }
    if (params.kind === "study") await this.enterMaterial(source.material);
    else if (params.kind === "epub") await this.enterMaterial(source.material, { kind: "epub", sourceId: source.source.id, path: source.source.path, cfi: params.cfi || "" });
  }
  private async handleRename(file: { path: string }, oldPath: string): Promise<void> {
    let persisted = false;
    let topicPathsChanged = false;
    let topicNotesNeedRefresh = false;
    const nextTopicsFolder = remapVaultPath(this.data.settings.topicsFolder, oldPath, file.path);
    if (nextTopicsFolder !== this.data.settings.topicsFolder) { this.data.settings.topicsFolder = nextTopicsFolder; persisted = true; topicPathsChanged = true; }
    for (const material of this.data.materials) {
      let changed = false;
      const nextNotePath = remapVaultPath(material.notePath, oldPath, file.path); if (nextNotePath !== material.notePath) { material.notePath = nextNotePath; changed = true; }
      const nextLiteraturePath = remapVaultPath(material.literaturePath, oldPath, file.path); if (nextLiteraturePath !== material.literaturePath) { material.literaturePath = nextLiteraturePath; changed = true; }
      material.topicPaths = material.topicPaths.map((topicPath) => { const next = remapVaultPath(topicPath, oldPath, file.path); if (next !== topicPath) { changed = true; topicPathsChanged = true; } return next; });
      if (material.collection?.kind === "markdown-folder") {
        const nextRoot = remapVaultPath(material.collection.rootPath, oldPath, file.path);
        if (nextRoot !== material.collection.rootPath) { material.collection.rootPath = nextRoot; changed = true; }
      }
      for (const source of material.sources) {
        for (const key of ["path", "originalPath", "readingPath"] as const) {
          if (!source[key]) continue;
          const next = remapVaultPath(source[key]!, oldPath, file.path);
          if (next !== source[key]) { source[key] = next; changed = true; }
        }
      }
      if (!changed) continue;
      if (material.topicPaths.length) topicNotesNeedRefresh = true;
      if (material.collection?.kind === "markdown-folder") {
        const ordered = reorderCollectionState(material.sources, material.sections, material.collection.rootPath);
        material.sources = ordered.sources; material.sections = ordered.sections;
      }
      await this.store.update(material);
      persisted = true;
      const literature = this.app.vault.getAbstractFileByPath(material.literaturePath);
      if (literature instanceof TFile) await this.app.vault.process(literature, (content) => remapLiteratureSourcePaths(content, oldPath, file.path));
      this.indexService.invalidate(material.id);
    }
    if (this.data.recent) {
      const recent = remapLocatorPath(this.data.recent.locator, oldPath, file.path);
      if (recent !== this.data.recent.locator) { this.data.recent.locator = recent; persisted = true; }
    }
    if (this.selection) this.selection.locator = remapLocatorPath(this.selection.locator, oldPath, file.path);
    if (persisted) {this.releaseDiscovery();await this.saveData(this.data);}
    if (topicPathsChanged || topicNotesNeedRefresh) await this.syncTopicNotes(this.data.materials.flatMap((material) => material.topicPaths));
    this.lastAi = undefined; this.refreshWorkbench(); this.refreshNavigator(); this.refreshStudy();
  }
}

class WorkbenchSettings extends PluginSettingTab {
  constructor(private readonly plugin: LearningWorkbenchPlugin) { super(plugin.app, plugin); }
  display(): void {
    const root = this.containerEl; root.empty(); root.createEl("h2", { text: "个人学习工作台" });
    root.createEl("p", { text: "API 密钥保存在 Obsidian SecretStorage，不写进插件 data.json。资料片段仅在你主动请求 AI 解释时发送。" });
    textSetting(root, "资料文件夹", this.plugin.data.settings.materialsFolder, async (value) => { this.plugin.data.settings.materialsFolder = normalizePath(value); await this.plugin.saveData(this.plugin.data); });
    textSetting(root, "主题文件夹", this.plugin.data.settings.topicsFolder, async (value) => { this.plugin.data.settings.topicsFolder = normalizePath(value); await this.plugin.saveData(this.plugin.data); });
    new Setting(root).setName("启动时打开工作台").addToggle((toggle) => toggle.setValue(this.plugin.data.settings.workbenchOnStartup).onChange(async (value) => { this.plugin.data.settings.workbenchOnStartup = value; await this.plugin.saveData(this.plugin.data); }));
    root.createEl("h3", { text: "DSH 模型" });
    const s=this.plugin.data.settings,save=()=>this.plugin.saveData(this.plugin.data);
    new Setting(root).setName("模型来源").setDesc("用于阅读面板中的学习任务。").addDropdown(d=>d.addOption("api","云端 API").addOption("local","本地服务").setValue(s.dshSource)
      .onChange(async value=>{s.dshSource=value==="local"?"local":"api";await save();this.display();}));
    if(s.dshSource==="local"){
      textSetting(root,"本地服务地址",s.dshLocalEndpoint,async value=>{s.dshLocalEndpoint=value.trim();await save();});
      textSetting(root,"本地模型名称",s.dshLocalModel,async value=>{s.dshLocalModel=value.trim();await save();});
    }
    root.createEl("h3", { text: "云端 API" });
    textSetting(root, "OpenAI-compatible Endpoint", this.plugin.data.settings.aiEndpoint, async (value) => { this.plugin.data.settings.aiEndpoint = value.trim(); await this.plugin.saveData(this.plugin.data); });
    textSetting(root, "模型", this.plugin.data.settings.aiModel, async (value) => { this.plugin.data.settings.aiModel = value.trim(); await this.plugin.saveData(this.plugin.data); });
    secretSetting(root, "AI API Key", this.plugin.data.settings.aiSecretName, this.plugin);
    secretSetting(root, "Tavily API Key（仅联网检索）", this.plugin.data.settings.tavilySecretName, this.plugin);
    root.createEl("h3", { text: "扫描 PDF" });
    textSetting(root, "OCRmyPDF 路径", this.plugin.data.settings.ocrPath, async (value) => { this.plugin.data.settings.ocrPath = value.trim(); await this.plugin.saveData(this.plugin.data); });
    textSetting(root, "Tesseract 路径", this.plugin.data.settings.tesseractPath, async (value) => { this.plugin.data.settings.tesseractPath = value.trim(); await this.plugin.saveData(this.plugin.data); });
    textSetting(root, "OCR 语言", this.plugin.data.settings.ocrLanguage, async (value) => { this.plugin.data.settings.ocrLanguage = value.trim(); await this.plugin.saveData(this.plugin.data); });
  }
}

function textSetting(parent: HTMLElement, name: string, value: string, change: (value: string) => Promise<void>): void { new Setting(parent).setName(name).addText((input) => input.setValue(value).onChange((next) => void change(next))); }
function secretSetting(parent: HTMLElement, name: string, id: string, plugin: LearningWorkbenchPlugin): void {
  new Setting(parent).setName(name).setDesc(plugin.app.secretStorage.getSecret(id) ? "已保存；输入新值可替换。" : "未配置。密钥不会写进插件设置文件。")
    .addText((input) => { input.inputEl.type = "password"; input.setPlaceholder("输入后保存到 SecretStorage").onChange((value) => { if (value.trim()) plugin.app.secretStorage.setSecret(id, value.trim()); }); });
}
function uniqueEvidence(values: LocalEvidence[]): LocalEvidence[] { const seen = new Set<string>(); return values.filter((item) => { const key = `${item.locator.kind}:${sourceLabel(item.locator)}:${item.text.slice(0, 80)}`; if (seen.has(key)) return false; seen.add(key); return true; }); }
function truncate(value: string, max: number): string { return value.length <= max ? value : `${value.slice(0, max)}\n\n（上下文已按设置上限截断。）`; }
function folderName(value: string): string { return normalizePath(value).split("/").filter(Boolean).at(-1) || "Markdown 资料"; }
function pathWithin(value: string, parent: string): boolean { const path = normalizePath(value); const root = normalizePath(parent).replace(/\/$/u, ""); return path === root || path.startsWith(`${root}/`); }
function collectMarkdownFiles(folder: TFolder): TFile[] { return folder.children.flatMap((item) => item instanceof TFile ? (item.extension === "md" ? [item] : []) : item instanceof TFolder ? collectMarkdownFiles(item) : []); }
function remapLocatorPath(locator: SourceLocator, oldPath: string, newPath: string): SourceLocator {
  if ("path" in locator) { const path = remapVaultPath(locator.path, oldPath, newPath); return path === locator.path ? locator : { ...locator, path } as SourceLocator; }
  const pathOrUrl = remapVaultPath(locator.pathOrUrl, oldPath, newPath);
  return pathOrUrl === locator.pathOrUrl ? locator : { ...locator, pathOrUrl };
}
async function ensureFolder(app: LearningWorkbenchPlugin["app"], folder: string): Promise<void> { let current = ""; for (const part of folder.split("/")) { current = current ? `${current}/${part}` : part; if (!(await app.vault.adapter.exists(current))) await app.vault.adapter.mkdir(current); } }
async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, parent: AbortSignal, milliseconds: number): Promise<T> {
  const controller = new AbortController(); const abort = () => controller.abort(); parent.addEventListener("abort", abort, { once: true }); const timer = window.setTimeout(() => controller.abort(), milliseconds);
  try { return await run(controller.signal); } finally { window.clearTimeout(timer); parent.removeEventListener("abort", abort); }
}
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
