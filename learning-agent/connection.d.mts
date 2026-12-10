export interface ModelConnection {source:'api'|'local'; baseURL:string; model:string; google:boolean}
export function modelConnection(source:'api'|'local',endpoint:string,model:string):ModelConnection;
