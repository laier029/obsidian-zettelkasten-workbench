export const SCHEMA_VERSION = 2 as const;

export type SourceKind = "pdf" | "epub" | "markdown";

export interface TextQuote {
  exact: string;
  prefix?: string;
  suffix?: string;
}

export interface PdfRect {
  pageNumber: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PdfTextRange {
  beginIndex: number;
  beginOffset: number;
  endIndex: number;
  endOffset: number;
}

export interface PageText {
  pdfPage: number;
  label?: string;
  text: string;
}

export interface TocEntry {
  title: string;
  page: number;
  level: number;
}

export interface MarkdownLocator {
  kind: "markdown";
  sourceId: string;
  path: string;
  heading?: string;
  block?: string;
  startOffset: number;
  endOffset: number;
  quote: TextQuote;
}

export interface PdfLocator {
  kind: "pdf";
  sourceId: string;
  path: string;
  page: number;
  textRange?: PdfTextRange;
  rects?: PdfRect[];
  quote?: TextQuote;
}

export interface EpubLocator {
  kind: "epub";
  sourceId: string;
  path: string;
  cfi: string;
  spineIndex?: number;
  spineHref?: string;
  chapter?: string;
  quote?: TextQuote;
}

export interface MediaLocator {
  kind: "media";
  sourceId: string;
  pathOrUrl: string;
  startSeconds: number;
  endSeconds?: number;
  transcriptQuote?: TextQuote;
}

export type SourceLocator = MarkdownLocator | PdfLocator | EpubLocator | MediaLocator;

export interface MaterialSource {
  id: string;
  kind: SourceKind;
  title: string;
  path: string;
  originalPath?: string;
  readingPath?: string;
  hash?: string;
  status?: "ready" | "needs-ocr" | "indexing" | "error";
  warnings?: string[];
}

export interface MaterialSection {
  id: string;
  sourceId: string;
  title: string;
  level: number;
  order: number;
  start:
    | { kind: "pdf"; page: number }
    | { kind: "epub"; spineIndex: number; cfi?: string; href?: string }
    | { kind: "markdown"; offset: number; heading: string };
}

export interface MarkdownFolderCollection {
  kind: "markdown-folder";
  rootPath: string;
  recursive: true;
}

export interface Material {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  title: string;
  notePath: string;
  literaturePath: string;
  topicPaths: string[];
  sources: MaterialSource[];
  sections: MaterialSection[];
  collection?: MarkdownFolderCollection;
  createdAt: string;
  updatedAt: string;
}

export interface TopicSummary {
  path: string;
  title: string;
  materialIds: string[];
  exists: boolean;
}

export interface LocalEvidence {
  id: string;
  label: string;
  text: string;
  locator: SourceLocator;
}

export interface WebEvidence {
  id: string;
  title: string;
  url: string;
  text: string;
  publishedDate?: string;
}

export interface SavedAiExplanation {
  question: string;
  answer: string;
  localSources: LocalEvidence[];
  webSources: WebEvidence[];
}

export interface LearningAnnotation {
  schemaVersion: 1;
  id: string;
  materialId: string;
  sourceId: string;
  sectionId?: string;
  sectionTitle: string;
  locator: SourceLocator;
  excerpt: string;
  understanding: string;
  createdAt: string;
  ai?: SavedAiExplanation;
}

export interface SelectionContext {
  materialId: string;
  sourceId: string;
  sectionId?: string;
  sectionTitle: string;
  locator: SourceLocator;
  excerpt: string;
}

export interface ReadingPosition {
  materialId: string;
  sourceId: string;
  locator: SourceLocator;
  updatedAt: string;
}

export interface PluginSettings {
  materialsFolder: string;
  topicsFolder: string;
  workbenchOnStartup: boolean;
  ocrPath: string;
  tesseractPath: string;
  ocrLanguage: string;
  dshSource: 'api'|'local';
  dshLocalEndpoint: string;
  dshLocalModel: string;
  aiEndpoint: string;
  aiModel: string;
  aiSecretName: string;
  maxInputTokens: number;
  tavilySecretName: string;
}

export interface PluginData {
  schemaVersion: typeof SCHEMA_VERSION;
  settings: PluginSettings;
  materials: Material[];
  recent?: ReadingPosition;
}

export interface IndexedUnit {
  id: string;
  materialId: string;
  sourceId: string;
  sectionId?: string;
  title: string;
  text: string;
  locator: SourceLocator;
}

export interface MaterialIndexFile {
  schemaVersion: 1;
  materialId: string;
  sourceHashes: Record<string, string>;
  builtAt: string;
  units: IndexedUnit[];
  warnings: string[];
}

export interface SourceAdapter {
  readonly kind: SourceKind;
  capture(): Promise<SelectionContext | null>;
  open(locator: SourceLocator, requireExact?:boolean): Promise<boolean>;
  render(locator: SourceLocator): string;
  resolve(locator: SourceLocator): Promise<{ locator: SourceLocator; confidence: number; orphaned: boolean }>;
  getOutline(source: MaterialSource): Promise<MaterialSection[]>;
  getText(source: MaterialSource): Promise<IndexedUnit[]>;
}

export interface SelectionOwner {
  setSelection(selection: SelectionContext | null): void;
}

export interface AiProvider {
  complete(request: { system: string; messages: Array<{ role: "user" | "assistant"; content: string }>; signal?: AbortSignal }): Promise<string>;
}

export interface SearchProvider {
  search(query: string, signal?: AbortSignal): Promise<WebEvidence[]>;
}

export function newId(prefix: string): string {
  const raw = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${raw}`;
}
