import type {EvidenceRead} from '../../../learning-agent/semantic-comparison.mjs';
import type {ModelConnection} from '../../../learning-agent/connection.mjs';
import type {QuoteCheck} from '../../../learning-agent/original-lookup.mjs';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import type { DraftSnapshot } from './chat-bridge';
import type { SelectionContext, SourceLocator } from './types';
import type {NoteChangeRequest,NoteProperty} from './note-actions';

export type StudyMode = 'explain'|'facts'|'link'|'draft';
export interface Evidence {id:string; label:string; text:string; locator:SourceLocator}
export interface ViewRecord {id:string; text:string; materialId:string; path:string; line?:number; anchored:boolean}
export interface Fact {sourceId:string; quote:string; value:string; unit:string; subject:string; period:string}
export interface Suggestion {kind:StudyMode; text:string; refs:string[]; facts:Fact[]}
export interface StudyContext {materialId:string; evidence:Evidence[]; views:ViewRecord[]}
export interface Turn extends StudyContext {mode:StudyMode; question:string; reply?:string; selectedRefs?:string[]}
export interface RuntimeConfig {node:string; worker:string; directory:string; ownerVault?:string; chatPlugins?:string; semanticCache?:string;originalLookup?:string}
export interface LiteratureEntry {origin?:SourceLocator;materialId:string; sectionId?:string; chapter:string; thought:string; facts:{text:string; locator:SourceLocator}[]; ai?:string; id:string}
export interface LearningHost {
  studyContext(materialId:string, selections:SelectionContext[], chapter:string, includeViews?:boolean):Promise<StudyContext>;
  runStudyTurn(turn:Turn, signal:AbortSignal):Promise<Suggestion>;
  storeEntry(entry:LiteratureEntry):Promise<void>;
  storePermanent(title:string, body:string, refs:ViewRecord[], id:string):Promise<string>;
  anchorView(ref:ViewRecord):Promise<void>;
  chooseReading(materialId:string):Promise<void>;
  openIdeas(ref?:ViewRecord):void;
  openView(view:ViewRecord):Promise<void>;
}
export interface DraftEdit {thought?:string;quotes?:{id:string;quote:string}[];preview?:boolean}
type DraftContent = Pick<DraftSnapshot,'thought'|'quotes'>;
export interface SearchableNote {
  id:string; kind:'literature'|'permanent'|'ordinary'; title:string; text:string; chapter?:string;
  materialId?:string;entryId?:string;version?:string;topics?:string[];
  properties?:Record<string,NoteProperty>;
  origins?:{precision:string;locator:SourceLocator}[];
  quotes:string[]; basis?:{id?:string;label:string}[];
}
export interface ChatTurn {
  requireAllEvidence?:boolean;
  previousActions?:{status:'preview'|'saved'|'dismissed'|'undone'|'failed'|'unchanged'|'unverified';title:string;id?:string;receiptId?:string}[];
  literature?:DraftContent; mode:'chat'; chatId:string; question:string;
  focusedCardId?:string; readingMaterialId?:string;
  evidence:{id:string;label:string;text:string}[];
  notes?:SearchableNote[]; agreements?:string; allowNoteWrites?:boolean;
  project?:{id:string;title:string;memory:string;cards:{id:string;title:string}[];unavailableCards?:string[]};
}
export interface OriginalReceipt {id:string;status:'verified'|'unverified'|'unavailable';excerpts:string[];quoteCheck?:QuoteCheck}
export interface BasisReceipt {cardId:string;read:string[];unresolved:number;total:number;remaining:number}
export interface PartialRead {id:string;ranges:[number,number][];quoteLengths:number[]}
export interface PropertyRead {id:string;name:string;start:number;end:number;totalLength:number;version?:string}
export interface QuoteRead {id:string;number:number;start:number;end:number;totalLength:number;version?:string;excerpt?:string}
export interface RecallReceipt {searches:{query:string;ids:string[];mode?:'semantic'|'keyword';warning?:string}[];read:string[];partial?:PartialRead[];propertyReads?:PropertyRead[];quoteReads?:QuoteRead[];originals?:OriginalReceipt[];basis?:BasisReceipt[]}
export interface ChatAnswer {
  edit?:DraftEdit; answer:string; read:string[]; evidenceCoverage?:EvidenceRead[]; recall?:RecallReceipt; agreement?:string;changes?:NoteChangeRequest[];
  projectRead?:{id:string;empty?:true;via?:'host'};
}

export function callWorker(config:RuntimeConfig, snapshot:Turn, signal:AbortSignal, key:string, profile:ModelConnection):Promise<Suggestion>;
export function callWorker(config:RuntimeConfig, snapshot:ChatTurn, signal:AbortSignal, key:string, profile:ModelConnection, onTool:(name:string)=>void):Promise<ChatAnswer>;
export function callWorker(config:RuntimeConfig, snapshot:Turn|ChatTurn, signal:AbortSignal, key:string, profile:ModelConnection, onTool?:(name:string)=>void):Promise<ChatAnswer|Suggestion> {
  return new Promise((resolve,reject)=>{
    const env={...process.env};
    if(profile.source==='local'){
      delete env.GEMINI_API_KEY; delete env.LEARNING_API_KEY; delete env.LEARNING_OWNER_VAULT;
    } else {
      if(key) env[profile.google?'GEMINI_API_KEY':'LEARNING_API_KEY']=key;
      if(config.ownerVault && profile.google) env.LEARNING_OWNER_VAULT=config.ownerVault;
    }
    const child=spawn(config.node,[config.worker],{env,stdio:['pipe','pipe','pipe'],signal});
    const lines=createInterface({input:child.stdout});
    let result:ChatAnswer|Suggestion|undefined, errors='';
    lines.on('line',line=>{
      try {
        const frame=JSON.parse(line);
        if(typeof frame.tool==='string')onTool?.(frame.tool);
        else if(snapshot.mode==='chat'){
          if(typeof frame.answer!=='string'||!Array.isArray(frame.read))throw Error();
          result={answer:frame.answer,read:frame.read,evidenceCoverage:frame.evidenceCoverage,edit:frame.edit,recall:frame.recall,agreement:frame.agreement,changes:frame.changes,projectRead:frame.projectRead};
        }else result=frame.proposal;
      }catch{reject(Error('DSH 返回格式无效'));}
    });
    child.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-1400);});
    child.on('error',error=>{if(!signal.aborted)reject(error);});
    child.stdin.on('error',reject);
    child.on('close',code=>{
      if(signal.aborted)reject(Error('已停止'));
      else if(code!==0)reject(Error(errors.trim()||'DSH 进程已停止'));
      else if(result===undefined)reject(Error('DSH 未返回回答'));
      else resolve(result);
    });
    child.stdin.end(JSON.stringify({snapshot,directory:config.directory,connection:profile,chatPlugins:config.chatPlugins,semanticCache:config.semanticCache,originalLookup:config.originalLookup}));
  });
}
