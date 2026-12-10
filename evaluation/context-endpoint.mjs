import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Both policies below belong to the synthetic endpoint. The SDK and tool transport are real.
export async function boundedEndpoint(t, priceInput, readMode = 'normal', checkpoint = 'ARCHIVED READING CHECKPOINT') {
  const windowSize=32768, requests=[],receivedPages=new Map();
  const server=createServer(async(req,res)=>{
    const parts=[];
    for await(const part of req)parts.push(part);
    const request=JSON.parse(Buffer.concat(parts).toString());
    const {messages}=request;
    const price=await priceInput(JSON.stringify([messages,request.tools]));
    const maxTokens=request.max_tokens??request.max_completion_tokens;
    const latestUser=messages.findLast(m=>m.role==='user'&&!JSON.stringify(m.content).includes('<system-reminder>'));
    const summary=JSON.stringify(latestUser?.content).includes('acting as a compaction engine');
    const after=messages.slice(messages.indexOf(latestUser)+1);
    const exhausted=price+maxTokens>windowSize;
    requests.push({price,maxTokens,summary,exhausted,prompt:JSON.stringify(messages.filter(m=>m.role==='system'||m.role==='developer')),
      receivedCheckpoint:messages.some(m=>JSON.stringify(m.content).includes('ARCHIVED READING CHECKPOINT')),
      retainedDetail:messages.some(m=>JSON.stringify(m.content).includes('SYNTHETIC-PREVIOUS-DETAIL'))});
    if(exhausted){
      res.writeHead(400,{'content-type':'application/json'});
      res.end(JSON.stringify({error:{code:'context_length_exceeded',message:'maximum context length is 32768 tokens'}}));return;
    }
    const results=after.filter(m=>m.role==='tool').map(m=>m.content);
    const hasRead=results.length>0;
    const last=hasRead ? JSON.parse(results.at(-1)) : null;
    if(!summary && readMode!=='normal') {
      for(const row of last?.records??[])receivedPages.set(row.offset,row.text);
    }
    const evidence=(request.tools??[]).some(t=>t.function?.name==='learning_evidence');
    const reopening=JSON.stringify(latestUser?.content).includes('REOPEN-CARD');
    let tool;
    if(!summary){
      if(reopening && !hasRead)tool={name:'learning_read_project',arguments:'{}'};
      else if(reopening && results.length===1)tool={name:'learning_read_note',arguments:JSON.stringify({id:JSON.parse(results[0]).cards[0].id})};
      else if(evidence && !hasRead)tool={name:'learning_evidence',arguments:'{}'};
      else if(evidence && last?.nextOffset!==undefined) {
        const offset=readMode==='tail' ? Math.max(last.nextOffset,last.totalLength-24) : last.nextOffset;
        tool={name:'learning_evidence',arguments:JSON.stringify({offset})};
      }
    }
    let finish=tool?'tool_calls':'stop';
    const ending=(last?.records??(Array.isArray(last)?last:[])).at(-1)?.text?.slice(-24);
    let content=readMode==='output-limit'?'x'.repeat(3000):summary?checkpoint:reopening?JSON.stringify(results):!evidence?'合成回答。':readMode!=='normal'?ending:'已读 [R1]。';
    let outputPrice=await priceInput(tool ? JSON.stringify(tool) : content||'');
    if(outputPrice>maxTokens){
      requests.at(-1).truncatedOutput=true;
      // A provider cannot deliver the fixture's full checkpoint or tool call under this cap.
      // Emit an incomplete text response with its real finish reason.
      const characters=Array.from(tool?JSON.stringify(tool):content||'');
      let low=0,high=characters.length;
      while(low<high){
        const mid=Math.ceil((low+high)/2);
        if(await priceInput(characters.slice(0,mid).join(''))<=maxTokens)low=mid;else high=mid-1;
      }
      content=characters.slice(0,low).join('');tool=undefined;finish='length';
      outputPrice=await priceInput(content);
    }
    requests.at(-1).outputPrice=outputPrice;
    const delta=tool?{role:'assistant',tool_calls:[{index:0,id:'call-'+String(requests.length).padStart(3,'0'),type:'function',function:tool}]}:{role:'assistant',content};
    const frame=(choices,usage)=>'data: '+JSON.stringify({id:'bounded-context',created:1,model:request.model,object:'chat.completion.chunk',choices,usage})+'\n\n';
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.end(frame([{index:0,delta,finish_reason:null}])+frame([{index:0,delta:{},finish_reason:finish}])+
      frame([],{prompt_tokens:price,completion_tokens:outputPrice,total_tokens:price+outputPrice})+'data: [DONE]\n\n');
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const directory=await mkdtemp(join(tmpdir(),'learning-context-test-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  const options={directory,connection:{source:'local',model:'bounded-fixture',baseURL:'http://127.0.0.1:'+server.address().port+'/v1'}};
  return {options,requests,receivedPages};
}

