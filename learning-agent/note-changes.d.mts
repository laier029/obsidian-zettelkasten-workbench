import type {NoteChangeRequest} from '../workbench/src/core/note-actions';
export function explicitChange(question:string,request:NoteChangeRequest,notes:ReadonlyArray<{id:string;kind:string;title:string;text:string}>):boolean;
export function asksOnlyActionStatus(question:string):boolean;
export function actionStatusAnswer(actions:NonNullable<import('../workbench/src/core/learning-agent').ChatTurn['previousActions']>):string;
