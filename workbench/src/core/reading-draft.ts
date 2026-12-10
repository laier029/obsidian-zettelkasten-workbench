import type {Material, SelectionContext} from './types';
import type {LiteratureEntry, Evidence, ViewRecord} from './learning-agent';
import type {DraftSnapshot,LiteratureChange} from './chat-bridge';
import {LiteratureEntryConflict} from './learning-notes';
import {stableId} from '../../../learning-agent/core.mjs';

export type ReadingDraft = {
  origin?:SelectionContext; caret?:number; factReview?:boolean; chapter:string; clips:SelectionContext[]; thought:string; reply:string; title:string;
  factRows:{text:string;source:Evidence;checked:boolean}[]; relation?:string; views:ViewRecord[];
  chatQuotes?:LiteratureChange['quotes']; undo?:{thought:string;quotes:LiteratureChange['quotes'];after:string};
  savedView?:ViewRecord; linkedThought?:string; draftViews:ViewRecord[]; permanent:string; entryId:string; permanentId:string; chapterPinned?:boolean; chapterMode:boolean
};
export const newDraftId=()=>stableId('ann',crypto.randomUUID());
export function newReadingDraft(m:Pick<Material,'sections'>):ReadingDraft {return {chapter:m.sections[0]?.id??'__whole',clips:[],thought:'',reply:'',title:'',factRows:[],views:[],draftViews:[],permanent:'',entryId:newDraftId(),permanentId:newDraftId(),chapterMode:false};}
export function readingDraftVersion(d:ReadingDraft):string {
  return stableId('edit',JSON.stringify([d.thought,d.clips,d.factRows,d.chatQuotes??[],d.chapter,d.factReview??false,...(d.origin?[d.origin.locator]:[])]));
}

export function studyRequestVersion(d:ReadingDraft,mode:'facts'|'link'|'draft'):string {
  // Pending link/draft requests can replace these editable fields when they complete.
  return JSON.stringify([d.entryId,readingDraftVersion(d),d.chapterMode,d.savedView?.text,
    ...(mode==='facts'?[]:[d.reply,d.permanent,d.views.map(v=>v.id)])]);
}

type DraftQuote=LiteratureChange['quotes'][number];
function sameQuote(a:DraftQuote,b:DraftQuote):boolean {
  return a.text===b.text && JSON.stringify(a.locator)===JSON.stringify(b.locator);
}
function appendQuotes(existing:DraftQuote[],incoming:DraftQuote[]):DraftQuote[] {
  const facts=[...existing];
  for(const q of incoming)if(!facts.some(f=>sameQuote(f,q)))facts.push(q);
  return facts;
}

export function draftFacts(d:ReadingDraft):LiteratureEntry['facts'] {
  const facts=d.factReview?d.factRows.filter(row=>row.checked).map(row=>({text:row.text,locator:row.source.locator})):d.clips.map(c=>({text:c.excerpt,locator:c.locator}));
  return appendQuotes(facts,d.chatQuotes??[]);
}
export function readingDraftSnapshot(d:ReadingDraft):DraftSnapshot {
  const quoteFacts=structuredClone(draftFacts(d));
  return {version:readingDraftVersion(d),thought:d.thought,quotes:quoteFacts.map(q=>q.text),quoteFacts};
}
export function matchesDraftChange(before:DraftSnapshot,after:DraftSnapshot,change:LiteratureChange):boolean {
  if(after.thought!==(change.thought??before.thought))return false;
  if(before.quoteFacts){
    const expected=appendQuotes(before.quoteFacts,change.quotes),actual=after.quoteFacts;
    return !!actual && actual.length===expected.length && after.quotes.length===actual.length &&
      expected.every((q,i)=>sameQuote(q,actual[i]) && after.quotes[i]===q.text);
  }
  // Older editor bridges only report text. Preserve their field-level readback.
  return before.quotes.every((text,i)=>after.quotes[i]===text) &&
    change.quotes.every(q=>after.quotes.includes(q.text)) &&
    after.quotes.slice(before.quotes.length).every(text=>change.quotes.some(q=>q.text===text));
}

export function applyReadingDraftChange(d:ReadingDraft,version:string,change:LiteratureChange):boolean {
  if(readingDraftVersion(d)!==version)return false;
  const existing=draftFacts(d),added=appendQuotes(existing,change.quotes).slice(existing.length);
  const thought=change.thought??d.thought;
  if(thought===d.thought&&!added.length)return true;
  const before={thought:d.thought,quotes:d.chatQuotes??[]};
  d.thought=thought;d.chatQuotes=[...before.quotes,...added];
  d.undo={...before,after:readingDraftVersion(d)};
  return true;
}

export async function saveReadingDraft(d:ReadingDraft,m:Pick<Material,'id'|'sections'|'literaturePath'>,store:(entry:LiteratureEntry)=>Promise<void>):Promise<string> {
  const facts=draftFacts(d);
  const text=d.thought.trim(),id=d.entryId,submitted=readingDraftVersion(d);
  if(!text&&!facts.length)throw Error('请写下观察，或加入要保留的原文。');
  const section=m.sections.find(s=>s.id===d.chapter);
  try{
    await store({id,materialId:m.id,origin:d.origin?.locator,sectionId:section?.id,chapter:section?.title??'全文',thought:text,facts});
  }catch(error){
    if(error instanceof LiteratureEntryConflict)d.entryId=newDraftId();
    throw error;
  }
  d.savedView=text?{id,text,materialId:m.id,path:m.literaturePath,anchored:true}:undefined;
  d.entryId=newDraftId();
  if(readingDraftVersion(d)!==submitted)return '已保存提交时的记录；后续编辑仍在草稿中。';
  d.thought='';d.caret=0;d.chatQuotes=[];d.chapterPinned=false;d.undo=undefined;d.origin=undefined;
  d.clips=[];d.factRows=[];d.factReview=false;d.views=[];d.relation='';d.permanent='';
  return '已保存到 Literature';
}
