// Entry i is the one-based origin that confirmed the whole saved quotation i+1, or zero.
export interface QuoteCheck {total:number;verifiedAt:number[]}
export interface OriginalLookupReport {originals:string[];quoteCheck?:QuoteCheck}
export function checkedQuoteScope(check:unknown,total?:number,originCount?:number):QuoteCheck|undefined;
export function withOriginalLookup<T>(lookup:(id:string)=>Promise<string[]|OriginalLookupReport>,run:(directory:string)=>Promise<T>):Promise<T>;
