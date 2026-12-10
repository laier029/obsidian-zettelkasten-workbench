interface ComparisonRow {text:string; quotes?:string[]}
export interface EvidenceRead {id:string;ranges:[number,number][];complete:boolean}
export interface ComparisonDocument {text:string;spans:{role:string;start:number;end:number}[]}
export function comparisonDocument(row:ComparisonRow,locations?:string[],verifiedOriginals?:string[]):ComparisonDocument;
export function comparisonPrompt(rows:ComparisonRow[]):string;
export function parseComparison(answer:string,documents:ComparisonDocument[],coverage:EvidenceRead[]|undefined):string;
