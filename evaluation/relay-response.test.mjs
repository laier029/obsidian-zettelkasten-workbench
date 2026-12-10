import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,chmod,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {openWorkbenchGemini,completionStream} from '../learning-agent/workbench-gemini.mjs';

test('a published desktop response reaches the client even if the CLI stays open or exits with an error',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-relay-result-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const sample=JSON.parse(await readFile(new URL('./learning-simulation/action-status-sample.json',import.meta.url),'utf8'));
  const body=JSON.stringify({id:'synthetic',model:sample.provider,choices:[{index:0,finish_reason:'stop',
    message:{role:'assistant',content:sample.historicalTransportFailure.rawProviderAnswer}}],usage:{completion_tokens:37}});
  const result={status:200,body};
  const cli=join(directory,'synthetic-cli');
  // Emulate the desktop side publishing this request's response by atomic rename.
  await writeFile(cli,'#!'+process.execPath+'\n'+`
    const fs=require('node:fs'), path=require('node:path');
    const request=fs.readdirSync(__dirname).find(name=>/^gemini-.*\\.json$/.test(name));
    const out=path.join(__dirname,request+'.response');
    if(fs.existsSync(path.join(__dirname,'queue-only'))){
      fs.writeFileSync(path.join(__dirname,'destination'),out);process.stdout.write('=> queued\\n');
    }else if(fs.existsSync(path.join(__dirname,'fail-only')))process.exitCode=1;
    else {
      fs.writeFileSync(out+'.tmp',fs.readFileSync(path.join(__dirname,'envelope')));fs.renameSync(out+'.tmp',out);
      if(fs.existsSync(path.join(__dirname,'delay'))){
        const timer=setInterval(()=>{if(fs.existsSync(path.join(__dirname,'release')))clearInterval(timer);},30);
      }else process.exitCode=1;
    }
  `);
  await chmod(cli,0o700);
  await writeFile(join(directory,'envelope'),JSON.stringify(result));
  const relay=await openWorkbenchGemini({cli,vault:'synthetic',directory,model:sample.provider,chatModel:true});
  t.after(()=>relay.close());
  const send=()=>fetch(relay.baseURL+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+relay.token,'Content-Type':'application/json'},
    body:JSON.stringify({model:sample.provider,stream:true,messages:[]})});
  const checked=async res=>{
    assert.equal(res.status,200);assert.equal(await res.text(),completionStream(body));
  };
  // The completed response is authoritative even if the dispatcher reports failure.
  await checked(await send());
  // The second dispatcher stays open until the receiver has consumed the response.
  await writeFile(join(directory,'delay'),'');
  try{await checked(await Promise.race([send(),new Promise((_,fail)=>{
    const timer=setTimeout(()=>fail(Error('Published response still waiting for CLI exit')),4000);timer.unref();
  })]));}finally{await writeFile(join(directory,'release'),'');}
  await writeFile(join(directory,'fail-only'),'');
  assert.equal((await send()).status,502,'a failing CLI alone cannot acknowledge a result');
  // The usual desktop order is the inverse: acknowledge the queue, then publish the cloud reply.
  await writeFile(join(directory,'queue-only'),'');
  const queued=send();let destination;
  for(let i=0;i<100&&!destination;i++){
    try{destination=await readFile(join(directory,'destination'),'utf8');}
    catch(e){if(e.code!=='ENOENT')throw e;await delay(20);}
  }
  assert.ok(destination);
  await writeFile(destination+'.tmp',JSON.stringify(result));await rename(destination+'.tmp',destination);
  await checked(await queued);
});
