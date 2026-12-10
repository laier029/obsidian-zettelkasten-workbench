import type { Material, MaterialSection, SelectionContext, SourceLocator, TopicSummary } from "../core/types";

import type { LearningHost } from "../core/learning-agent";
import type { ViewRecord } from "../core/learning-agent";
import type { RecallAddress, RecallRecord } from "../core/vault-recall";
import type { Idea } from "../core/idea";

export interface ReadingPair {key:string;topic:string;left:RecallRecord;right:RecallRecord}
export interface WorkbenchHost extends LearningHost {
  getDiscovery():Promise<ReadingPair|undefined>;
  discoveryDisplayed(key:string):Promise<void>;
  releaseDiscovery():void;
  openDiscovery(pair:ReadingPair):Promise<void>;
  groupIdeas(records:RecallRecord[],signal?:AbortSignal):Promise<{question:string;ids:string[]}[]>;
  openNoteHistory(path?:string):void;
  vaultRecall():Promise<RecallRecord[]>;
  openRecall(address:RecallAddress):Promise<void>;
  editIdea(previous:Idea,body:string,ref?:ViewRecord|ViewRecord[]):Promise<void>;
  openChat():Promise<void>;
  chatSelection(item:SelectionContext):Promise<void>;
  chatDraft():Promise<void>;
  materials(): Material[];
  topics(): TopicSummary[];
  activeMaterial(): Material | undefined;
  currentSelection(): SelectionContext | null;
  enterMaterial(material: Material, locator?: SourceLocator): Promise<void>;
  importSource(): void;
  registerCurrentMarkdown(): Promise<void>;
  registerMarkdownFolder(): Promise<void>;
  syncMarkdownFolder(material: Material): Promise<void>;
  reviewOutline(material: Material): Promise<void>;
  recheckPdfText(material: Material): Promise<void>;
  prepareOcr(material: Material): Promise<void>;
  openLiterature(material: Material): Promise<void>;
  manageTopics(material: Material): void;
  createTopic(): void;
  openTopic(topic: TopicSummary): Promise<void>;
  captureSelection(): Promise<SelectionContext | null>;
  saveUnderstanding(understanding: string, includeAi: boolean): Promise<void>;
  ask(input: { question: string; wholeMaterial: boolean; web: boolean; signal: AbortSignal }): Promise<{ answer: string; localCount: number; webCount: number }>;
  outlineLocator(material: Material, section: MaterialSection): SourceLocator | null;
}
