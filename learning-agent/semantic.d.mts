export interface SemanticOrigin {precision:string; locator:{kind:string; sourceId:string}}
export interface SemanticRecord {
  id:string; kind:string; text:string; quotes?:string[]; topics?:string[];
  materialId?:string; address?:{materialId?:string;entryId?:string}; origins?:SemanticOrigin[];
}
export type SemanticScope = 'all' | 'same' | 'cross';
export interface SearchOptions {
  topic?:string; query?:string; anchorId?:string; scope?:SemanticScope; limit?:number; strategy?:'keyword';
}
export interface SemanticHit {id:string; score:number}
export function keywordLiteratureHits(records:SemanticRecord[],options:SearchOptions):SemanticHit[];
export interface SemanticCandidate {key:string; topic:string; leftId:string; rightId:string; score:number}
export interface DiscoveryStatus {mode:'semantic'|'keyword'; warning?:string; embedded?:number}
export interface SemanticSearchResult extends DiscoveryStatus {hits:SemanticHit[]}
export interface SemanticPeekResult extends DiscoveryStatus {candidate?:SemanticCandidate}
export class SemanticDiscovery {
  constructor(options:{projectRoot:string; cacheDirectory:string; python?:string; modelDirectory?:string});
  search(records:SemanticRecord[],options:SearchOptions):Promise<SemanticSearchResult>;
  peek(records:SemanticRecord[],options?:{topic?:string;scope?:SemanticScope}):Promise<SemanticPeekResult>;
  markSeen(key:string):Promise<void>;
  markOpened(key:string):Promise<void>;
}
