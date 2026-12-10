import type {Fact, StudyContext, Suggestion, Turn, ViewRecord} from '../workbench/src/core/learning-agent';
export function stableId(prefix:string,value:string):string;
export function parseViews(content:string,materialId:string,path:string):ViewRecord[];
export function findViews(snapshot:StudyContext,query:string):ViewRecord[];
export function verifyFact(snapshot:StudyContext,fact:Fact):boolean;
export function checkProposal(snapshot:Turn,proposal:Suggestion):Suggestion;
