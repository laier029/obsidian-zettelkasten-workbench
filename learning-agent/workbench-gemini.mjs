// For a second local trial vault, use the already configured Workbench to send
// Gemini requests. The real credential stays inside the owning Obsidian process.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes,createHash} from 'node:crypto';
import {writeFile,unlink,readFile,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const exec=promisify(execFile);

// The CLI dispatches the request. The desktop publishes the authoritative result
// independently by atomic rename, sometimes before the dispatcher exits.
async function desktopResponse(cli,vault,code,resultFile){
  for(let warmup=0;warmup<2;warmup++){
    const command=exec(cli,['vault='+vault,'eval','code='+code],{timeout:15000,maxBuffer:400000});
    let exit;
    command.then(({stdout})=>{exit={stdout};},()=>{exit={failed:true};});
    try {
      let deadline=Date.now()+95000;
      while(Date.now()<deadline){
        const completed=exit;
        exit=undefined;
        // Take the exit snapshot first so a concurrently published response wins.
        try {return JSON.parse(await readFile(resultFile,'utf8'));}
        catch(e){if(e.code!=='ENOENT')throw e;}
        if(completed?.failed)throw Error('无法联系配置 Gemini 的 Obsidian 窗口');
        if(completed){
          if(/Command ["']eval["'] not found/i.test(completed.stdout) && !/=> queued/.test(completed.stdout)){
            if(warmup===1)throw Error('请打开配置 Gemini 的原库，等插件加载完成后重试。');
            await delay(1500);break;
          }
          deadline=Date.now()+95000;
        }
        await delay(200);
      }
      if(Date.now()>=deadline)throw Error('等待原库的 Gemini 连接超时，请确认原库窗口已加载后再试。');
    } finally {
      // Only the per-request CLI child is ours. Its reply is no longer needed.
      if(command.child.exitCode===null && command.child.signalCode===null)command.child.kill();
    }
  }
}
// The desktop relay already buffers the full response. Project a complete
// Google response onto the stream expected by the DSH OpenAI adapter.
export function completionStream(body){
  const completion=JSON.parse(body);
  if(!completion.choices?.length || completion.choices.some(choice=>!choice.finish_reason))
    throw Error(completion.error?.message || 'Gemini 未返回完整回答。');
  const {id,model,created,usage}=completion;
  const frame=choices=>'data: '+JSON.stringify({id,model,created,object:'chat.completion.chunk',choices})+'\n\n';
  const content=completion.choices.map(({index,message})=>{
    const delta={...message};
    if(delta.tool_calls)delta.tool_calls=delta.tool_calls.map((call,i)=>({...call,index:i}));
    return {index,delta,finish_reason:null};
  });
  const end=completion.choices.map(({index,finish_reason})=>({index,finish_reason,delta:{}}));
  const cost=usage?'data: '+JSON.stringify({id,model,object:'chat.completion.chunk',choices:[],usage})+'\n\n':'';
  return frame(content)+frame(end)+cost+'data: [DONE]\n\n';
}
export async function openWorkbenchGemini({cli,vault,model,directory,chatModel=false}){
  if(chatModel && !/^gemini-[a-z0-9.-]+$/.test(model))throw Error('原库的 Gemini 连接需要 Google Gemini 模型名称。');
  const token=randomBytes(32).toString('hex');
  // The OpenAI-compatible DSH adapter strips provider-specific call metadata.
  // Gemini 3 requires the original thought signature on subsequent tool-result turns.
  const cache=join(dirname(directory),'google-call-context');
  await mkdir(cache,{recursive:true,mode:0o700});
  const signatureFile=id=>join(cache,createHash('sha256').update(id).digest('hex')+'.json');
  async function restore(body){
    for(const message of body.messages??[]) for(const call of message.tool_calls??[]){
      if(!call.id||call.extra_content?.google?.thought_signature) continue;
      try{call.extra_content=JSON.parse(await readFile(signatureFile(call.id),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  async function remember(text){
    const chunks=text.startsWith('data:')||text.includes('\ndata:')?text.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim()).filter(l=>l&&l!=='[DONE]'):[text];
    const pending=new Map();
    for(const raw of chunks){
      let result;try{result=JSON.parse(raw);}catch{continue;}
      for(const choice of result.choices??[])for(const call of (choice.delta??choice.message)?.tool_calls??[]){
        const i=call.index??0, known=pending.get(i)??{};
        if(call.id)known.id=call.id;
        if(call.extra_content?.google?.thought_signature)known.extra=call.extra_content;
        pending.set(i,known);
      }
    }
    for(const {id,extra} of pending.values())if(id&&extra)await writeFile(signatureFile(id),JSON.stringify(extra),{mode:0o600});
  }
  const server=createServer(async(req,res)=>{
    if(req.method!=='POST'||req.url!=='/v1/chat/completions'||req.headers.authorization!=='Bearer '+token){res.writeHead(403).end();return;}
    const file=join(directory,'gemini-'+randomBytes(12).toString('hex')+'.json');
    const resultFile=file+'.response';
    try{
      const chunks=[];let length=0;
      for await(const part of req){length+=part.length;if(length>2_000_000)throw Error('本轮输入过大');chunks.push(part);}
      const body=JSON.parse(Buffer.concat(chunks).toString());
      const stream=!!body.stream;
      if(chatModel && stream){
        body.stream=false;
        delete body.stream_options;
      }
      if(body.model!==model)throw Error('请求的模型与现有 Workbench 配置不符。');
      await restore(body);
      await writeFile(file,JSON.stringify(body),{flag:'wx',mode:0o600});
      // Only fixed Google endpoints are accepted. Never return the key or request headers.
      const send=`async()=>{const p=app.plugins.plugins["learning-workbench"];if(!p)throw Error("原 Workbench 未启用");const s=p.data.settings;const endpoint=new URL(s.aiEndpoint);if(endpoint.origin!=="https://generativelanguage.googleapis.com"||endpoint.pathname!=="/v1beta/openai/chat/completions"||(${!chatModel}&&s.aiModel!==${JSON.stringify(model)}))throw Error("Workbench Gemini 配置不匹配");const key=app.secretStorage.getSecret(s.aiSecretName);if(!key)throw Error("Workbench 未配置 Gemini 凭据");const data=await fs.readFile(${JSON.stringify(file)},"utf8");const response=await fetch(endpoint.href,{method:"POST",redirect:"error",signal:AbortSignal.timeout(90000),headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:data});return {status:response.status,body:await response.text()}}`;
      // CLI stdout multiplexes multiple vault windows. Return each result through
      // its own local file, atomically, independently of any concurrent CLI output.
      const code=`(()=>{if(app.vault.getName()!==${JSON.stringify(vault)})return "different vault";const fs=require("node:fs/promises"),out=${JSON.stringify(resultFile)};void (${send})().catch(e=>({status:502,body:JSON.stringify({error:{message:String(e.message)}})})).then(async r=>{await fs.writeFile(out+".tmp",JSON.stringify(r),{mode:384});await fs.rename(out+".tmp",out)});return "queued"})()`;
      for(let attempt=0;;attempt++){
        const result=await desktopResponse(cli,vault,code,resultFile);
        if(result.status===503 && attempt<2 && !res.destroyed){
          await unlink(resultFile);
          await delay(1500 * (attempt+1));
          if(res.destroyed)break;
          continue;
        }
        if(result.status===429 && attempt===0 && /per minute/i.test(result.body) && !/per day|limit: 0/i.test(result.body)){
          const seconds=Number(/retry in ([\d.]+)s/i.exec(result.body)?.[1]);
          if(seconds>0&&seconds<=60){await unlink(resultFile);await delay((seconds+1)*1000);continue;}
        }
        if(result.status===200)await remember(result.body);
        const output=chatModel&&stream&&result.status===200?completionStream(result.body):result.body;
        res.writeHead(result.status,{'content-type':stream&&result.status===200?'text/event-stream':'application/json'}).end(output);break;
      }
    }catch(e){if(!res.headersSent)res.writeHead(502,{'content-type':'application/json'});res.end(JSON.stringify({error:{message:e.message}}));}
    finally{await Promise.all([file,resultFile,resultFile+'.tmp'].map(path=>unlink(path).catch(()=>{})));}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  return {baseURL:'http://127.0.0.1:'+server.address().port+'/v1',token,close:async()=>{server.closeAllConnections();await new Promise(ok=>server.close(ok));}};
}
