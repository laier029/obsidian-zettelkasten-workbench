import type { App, EventRef } from 'obsidian';
import type { SourceLocator } from './types';
import type { RecallAddress, RecallRecord } from './vault-recall';
import type { NoteChangeRequest, NoteChangePreview, NoteChangeReceipt } from './note-actions';
import type {JournalRow} from './note-journal';
import type {OriginalLookupReport} from '../../../learning-agent/original-lookup.mjs';

export type ChatTarget = {kind:'note';path:string} | {kind:'selection';locator:SourceLocator};
export interface Attachment {label:string;text:string;target:ChatTarget;materialId?:string}

export interface DraftTarget {materialId:string;entryId:string;label:string}
export interface LiteratureChange {thought?:string;quotes:{text:string;locator:SourceLocator}[]}
export interface DraftSnapshot {
  version:string;thought:string;quotes:string[];
  /** Reading adapters expose anchors locally. Only the quote texts are sent to the model. */
  quoteFacts?:LiteratureChange['quotes']
}
export interface EditorBridge {
  read(target:DraftTarget):DraftSnapshot|undefined;
  apply(target:DraftTarget,version:string,change:LiteratureChange):boolean;
}
export const READ_DRAFT='learning-workbench:read-draft';
export const APPLY_DRAFT='learning-workbench:apply-draft';

// A reader and a chat tab can be enabled independently in the same vault.
type Accept = (opening:Promise<void>)=>void;
export const OPEN_CHAT = 'learning-chat:open';
export const OPEN_SELECTION = 'learning-workbench:open-source';
export const READ_RECALL = 'learning-workbench:read-vault-recall';
export const READ_ORIGINAL = 'learning-workbench:read-original';
export const OPEN_RECALL = 'learning-workbench:open-recall-note';
export const PREPARE_NOTE_CHANGE = 'learning-workbench:prepare-note-change';
export const APPLY_NOTE_CHANGE = 'learning-workbench:apply-note-change';
export const UNDO_NOTE_CHANGE = 'learning-workbench:undo-note-change';
export const READ_NOTE_STATUS = 'learning-workbench:read-note-status';
export const OPEN_NOTE_HISTORY = 'learning-workbench:open-note-history';
declare module 'obsidian' {
  interface Workspace {
    on(name:typeof READ_ORIGINAL, cb:(id:string,accept:(value:Promise<string[]|OriginalLookupReport>)=>void,snapshot?:RecallRecord,detailed?:boolean)=>void):EventRef;
    on(name:typeof PREPARE_NOTE_CHANGE, cb:(request:NoteChangeRequest,accept:(value:Promise<NoteChangePreview>)=>void)=>void):EventRef;
    on(name:typeof APPLY_NOTE_CHANGE, cb:(preview:NoteChangePreview,accept:(value:Promise<NoteChangeReceipt>)=>void)=>void):EventRef;
    on(name:typeof UNDO_NOTE_CHANGE, cb:(receipt:NoteChangeReceipt,accept:(value:Promise<NoteChangeReceipt|void>)=>void)=>void):EventRef;
    on(name:typeof READ_NOTE_STATUS, cb:(id:string,accept:(value:Promise<JournalRow['status']|undefined>)=>void)=>void):EventRef;
    on(name:typeof OPEN_NOTE_HISTORY, cb:(path:string|undefined,accept:Accept)=>void):EventRef;
    on(name:typeof READ_RECALL, cb:(accept:(records:Promise<RecallRecord[]>)=>void)=>void):EventRef;
    on(name:typeof OPEN_RECALL, cb:(address:RecallAddress, accept:Accept)=>void):EventRef;
    on(name:typeof OPEN_CHAT, cb:(attachment:Attachment|undefined, accept:Accept, target?:DraftTarget)=>void):EventRef;
    on(name:typeof READ_DRAFT,cb:(target:DraftTarget,reply:(draft:DraftSnapshot)=>void)=>void):EventRef;
    on(name:typeof APPLY_DRAFT,cb:(target:DraftTarget,version:string,change:LiteratureChange,done:()=>void)=>void):EventRef;
    on(name:typeof OPEN_SELECTION, cb:(locator:SourceLocator, accept:Accept)=>void):EventRef;
  }
}

function fromWorkbench<T>(send:(accept:(value:Promise<T>)=>void)=>void):Promise<T>{
  let result:Promise<T>|undefined;
  send(value=>{result=value;});
  return result??Promise.reject(Error('请先启用当前库的学习工作台。'));
}
export interface NoteActionBridge {
  prepare(request:NoteChangeRequest):Promise<NoteChangePreview>;
  apply(preview:NoteChangePreview):Promise<NoteChangeReceipt>;
  undo(receipt:NoteChangeReceipt):Promise<NoteChangeReceipt|void>;
  history(path?:string):Promise<void>;
}
export function noteActions(app:App):NoteActionBridge {
  return {
    prepare:request=>fromWorkbench(accept=>app.workspace.trigger(PREPARE_NOTE_CHANGE,request,accept)),
    apply:preview=>fromWorkbench(accept=>app.workspace.trigger(APPLY_NOTE_CHANGE,preview,accept)),
    undo:receipt=>fromWorkbench(accept=>app.workspace.trigger(UNDO_NOTE_CHANGE,receipt,accept)),
    history:path=>fromWorkbench(accept=>app.workspace.trigger(OPEN_NOTE_HISTORY,path,accept)),
  };
}
export function readNoteStatus(app:App,id:string):Promise<JournalRow['status']|undefined>{
  return fromWorkbench(accept=>app.workspace.trigger(READ_NOTE_STATUS,id,accept));
}
export async function openSharedChat(app:App, attachment?:Attachment,target?:DraftTarget) {
  let opening:Promise<void>|undefined;
  app.workspace.trigger(OPEN_CHAT, attachment, (promise:Promise<void>)=>{opening=promise;},target);
  if(!opening)throw Error('请在第三方插件中启用「DSH 学习对话」。');
  await opening;
}
export async function openReaderSelection(app:App, locator:SourceLocator) {
  let opening:Promise<void>|undefined;
  app.workspace.trigger(OPEN_SELECTION, locator, (promise:Promise<void>)=>{opening=promise;});
  if(!opening)throw Error('请启用学习工作台，以便在阅读器中定位这段原文。');
  await opening;
}

export function readerEditor(app:App):EditorBridge {
  return {
    read(target){let result:DraftSnapshot|undefined;app.workspace.trigger(READ_DRAFT,target,(value:DraftSnapshot)=>{result=value;});return result;},
    apply(target,version,change){let applied=false;app.workspace.trigger(APPLY_DRAFT,target,version,change,()=>{applied=true;});return applied;},
  };
}


export async function readVaultRecall(app:App):Promise<RecallRecord[]|undefined> {
  let records:Promise<RecallRecord[]>|undefined;
  app.workspace.trigger(READ_RECALL,(value:Promise<RecallRecord[]>)=>{records=value;});
  return records;
}
export function readOriginal(app:App,id:string,snapshot?:RecallRecord):Promise<string[]>{
  return fromWorkbench(accept=>app.workspace.trigger(READ_ORIGINAL,id,accept,snapshot));
}
export function readOriginalReport(app:App,id:string,snapshot?:RecallRecord):Promise<string[]|OriginalLookupReport>{
  return fromWorkbench(accept=>app.workspace.trigger(READ_ORIGINAL,id,accept,snapshot,true));
}

export async function openRecallNote(app:App,address:RecallAddress):Promise<void> {
  let opening:Promise<void>|undefined;
  app.workspace.trigger(OPEN_RECALL,address,(promise:Promise<void>)=>{opening=promise;});
  if(!opening)throw Error('请启用学习工作台，以便打开这条笔记记录。');
  await opening;
}
