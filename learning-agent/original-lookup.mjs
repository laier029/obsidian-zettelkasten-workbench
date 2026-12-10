import {watch} from 'node:fs';
import {mkdtemp,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

// Only indexes travel with verification; source paths and unverified source text stay in Obsidian.
export function checkedQuoteScope(check,total=check?.total,originCount=6){
  if(!check||!Number.isSafeInteger(total)||total<0||check.total!==total||!Array.isArray(check.verifiedAt)||
     check.verifiedAt.length!==Math.min(total,32)||!check.verifiedAt.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=Math.min(6,originCount)))return;
  return {total,verifiedAt:check.verifiedAt};
}

// DSH's tool process and Obsidian share only a private, turn-scoped mailbox.
// No vault paths or general file commands cross this boundary.
export async function withOriginalLookup(lookup,run){
  const directory=await mkdtemp(join(tmpdir(),'learning-original-'));
  const active=new Map();
  const watcher=watch(directory,(_event,filename)=>{
    const match=/^request-([0-9a-f-]{36})\.json$/.exec(String(filename));
    if(!match||active.has(filename))return;
    const task=(async()=>{
      let result;
      try{
        const {id}=JSON.parse(await readFile(join(directory,filename),'utf8'));
        const response=await lookup(id),rows=Array.isArray(response)?response:response.originals;
        result={originals:rows.filter(s=>typeof s==='string'&&s.trim()).slice(0,5).map(s=>s.slice(0,1000))};
        const check=checkedQuoteScope(response.quoteCheck);
        if(check)result.quoteCheck=check;
      }catch{result={originals:[],unavailable:true};}
      const dest=join(directory,'reply-'+match[1]+'.json');
      await writeFile(dest+'.tmp',JSON.stringify(result),{mode:0o600});
      await rename(dest+'.tmp',dest);
    })().catch(()=>{});
    active.set(filename,task);
  });
  try{return await run(directory);}
  finally{watcher.close();await Promise.allSettled(active.values());await rm(directory,{recursive:true,force:true});}
}

export async function requestOriginal(directory,id){
  const key=randomUUID(),reply='reply-'+key+'.json',req=join(directory,'request-'+key+'.json');
  let ready,reject;
  const notified=new Promise((resolve,fail)=>{ready=resolve;reject=fail;});
  const watcher=watch(directory,(_e,name)=>{if(name===reply)ready();});
  watcher.on('error',reject);
  const timeout=setTimeout(()=>ready(),20000);
  try{
    await writeFile(req+'.tmp',JSON.stringify({id}),{mode:0o600});
    await rename(req+'.tmp',req);
    await notified;
    return JSON.parse(await readFile(join(directory,reply),'utf8'));
  }catch{return {originals:[],unavailable:true};}
  finally{clearTimeout(timeout);watcher.close();}
}
