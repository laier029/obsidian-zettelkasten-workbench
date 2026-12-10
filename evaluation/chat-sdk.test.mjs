import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runTurn} from '../learning-agent/runtime.mjs';
import {withOriginalLookup} from '../learning-agent/original-lookup.mjs';
import d2l from '../example/learning-simulation/d2l.mjs';
import google from '../example/learning-simulation/google.mjs';
import {stableId} from '../learning-agent/core.mjs';

test('DSH can search other materials from a reading selection with no saved Literature anchor',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-material-scope-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const notes=[google,d2l].flatMap(source=>source.notes.map(note=>({id:stableId('N',note.id),materialId:source.id,
    kind:'literature',title:source.title,text:note.thought,quotes:[note.excerpt],topics:['评估']})));
  const chat={mode:'chat',chatId:'bound',question:'material scope fixture 另一份材料里有没有关于选模型的类似问题？',notes,evidence:[]};
  const result=await runTurn({...chat,readingMaterialId:google.id},{directory,fixture:true});
  const candidates=result.recall?.searches[0].ids??[];
  assert.ok(candidates.length>0);
  assert.ok(candidates.every(id=>notes.find(n=>n.id===id)?.materialId===d2l.id));
  assert.deepEqual(result.recall.read,[candidates[0]]);
  const unbound=await runTurn({...chat,chatId:'unbound'},{directory,fixture:true});
  assert.equal(unbound.recall,undefined);
  assert.match(unbound.answer,/选定起点/);
});

test('looking back at old observations in a project goes beyond browsing its member cards',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-project-recall-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const card={kind:'permanent',id:'N-c00',title:'清点卡片',text:'两人分别点数。'};
  // An unlinked Literature should be discoverable outside the project directory.
  const old={kind:'literature',id:'N-a01',title:'盘点观察',text:'记录清点误差时，要区分漏数和重复。'};
  const project={id:'P1',title:'仓储学习',memory:'',cards:[{id:card.id,title:card.title}]};
  const chat={mode:'chat',chatId:'recall',question:'directory fixture 昨天两人点货结果不同。我以前记过哪些类似的观察？',notes:[card,old],project,evidence:[]};
  const answer=await runTurn(chat,{directory,fixture:true});
  assert.deepEqual(answer.metrics.calls,['learning_read_project','learning_read_note','learning_search_notes','learning_read_note']);
  assert.deepEqual(answer.recall.read,[card.id,old.id]);
  assert.match(answer.answer,/\[N-a01\]/);
  const previewOnly=await runTurn({...chat,chatId:'preview',question:chat.question+' preview only'},{directory,fixture:true});
  assert.deepEqual(previewOnly.metrics.calls,['learning_read_project','learning_read_note','learning_search_notes']);
  assert.deepEqual(previewOnly.recall.read,[card.id]);
  assert.match(previewOnly.answer,/阅读记录尚未核实/);
});

test('project tool reads the selected memory afresh and scopes the DSH transcript even with the same chat ID',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-project-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const options={directory,fixture:true};
  const base={mode:'chat',chatId:'same-id',question:'project fixture temporary marker',evidence:[],notes:[]};
  const temporary=await runTurn(base,options);
  assert.equal(temporary.projectRead,undefined);
  const project={id:'P1',title:'模拟项目',memory:'OPEN-QUESTION-V1',cards:[]};
  const first=await runTurn({...base,project,question:'project fixture first session marker'},options);
  assert.deepEqual(first.projectRead,{id:'P1'});
  assert.match(first.answer,/OPEN-QUESTION-V1/);
  assert.doesNotMatch(first.answer,/temporary marker/);
  const second=await runTurn({...base,project:{...project,memory:'OPEN-QUESTION-V2',unavailableCards:['MOVED-CARD']},chatId:'second',question:'project fixture new session'},options);
  assert.match(second.answer,/OPEN-QUESTION-V2/);
  assert.match(second.answer,/MOVED-CARD/);
  assert.doesNotMatch(second.answer,/first session marker|OPEN-QUESTION-V1|temporary marker/);
  const other=await runTurn({...base,project:{...project,id:'P2',memory:'ANOTHER-PROJECT'},question:'project fixture other'},options);
  assert.match(other.answer,/ANOTHER-PROJECT/);
  assert.doesNotMatch(other.answer,/first session marker|OPEN-QUESTION-V1|temporary marker/);
  const back=await runTurn({...base,question:'project fixture temporary again'},options);
  assert.match(back.answer,/temporary marker/);
  assert.equal(back.projectRead,undefined);
  assert.doesNotMatch(back.answer,/first session marker|OPEN-QUESTION|ANOTHER-PROJECT/);
});

test('a DSH read requests originals from the host only on demand and records the actual result',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-read-original-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const chat={mode:'chat',chatId:'originals',evidence:[],notes:[{id:'N-a01',kind:'literature',title:'高价商品',text:'我的感想。',quotes:['保存时的旧摘录。']}]};
  const calls=[];
  await withOriginalLookup(async id=>{calls.push(id);return ['试验源文件的精确原句。'];},async originalLookup=>{
    const options={directory,fixture:true,originalLookup};
    const read=await runTurn({...chat,question:'recall fixture 普通查找'},options);
    assert.deepEqual(calls,[]);assert.equal(read.recall.originals,undefined);
    const checked=await runTurn({...chat,question:'recall fixture original fixture 回查原文'},options);
    assert.deepEqual(calls,['N-a01']);
    assert.deepEqual(checked.recall.originals,[{id:'N-a01',status:'verified',excerpts:['试验源文件的精确原句。']}]);
    assert.deepEqual(checked.metrics.calls,['learning_search_notes','learning_read_note']);
  });
});

test('real DSH tools prepare original viewpoints and version-checked ordinary note changes',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-note-actions-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const chat={mode:'chat',chatId:'actions',allowNoteWrites:true,evidence:[],notes:[{id:'N-b01',kind:'ordinary',title:'周报',text:'记录分组。',version:'fixture-file-version'}]};
  const created=await runTurn({...chat,question:'change fixture create'}, {directory,fixture:true});
  assert.deepEqual(created.changes,[{op:'create',kind:'permanent',title:'比较条件',body:'只比较相同条件。'}]);
  const updated=await runTurn({...chat,question:'change fixture update'}, {directory,fixture:true});
  assert.deepEqual(updated.metrics.calls,['learning_search_notes','learning_read_note','learning_update_note']);
  assert.deepEqual(updated.recall,{searches:[{query:'周报',kind:'ordinary',ids:['N-b01']}],read:['N-b01']});
  assert.deepEqual(updated.changes,[{op:'update',kind:'ordinary',targetId:'N-b01',append:'只比较相同条件。',version:'fixture-file-version'}]);
});

test('the external DSH process reads an attachment and resumes a plain follow-up',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-chat-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const options={directory,fixture:true};
  const chat={mode:'chat',chatId:'sample',question:'Read my note.',evidence:[{id:'R1',label:'Note',text:'Every Friday.'}]};
  const one=await runTurn(chat,options);
  assert.deepEqual(one.read,['R1']);assert.deepEqual(one.metrics.calls,['learning_evidence']);
  const two=await runTurn({...chat,question:'Continue.',evidence:[]},options);
  assert.deepEqual(two.read,[]);assert.match(two.answer,/Read my note\./);
  const separate=await runTurn({...chat,chatId:'separate',question:'Continue.',evidence:[]},options);
  assert.deepEqual(separate.metrics.calls,[]);assert.doesNotMatch(separate.answer,/Read my note\./);
});

test('local model requests retain the discussion topic and contain only the latest saved preferences',async t=>{
  const {createServer}=await import('node:http');
  const requests=[];
  const server=createServer(async(req,res)=>{
    const parts=[];for await(const part of req)parts.push(part);
    const request=JSON.parse(Buffer.concat(parts).toString());
    requests.push({path:req.url,model:request.model,messages:request.messages});
    const frame=(delta,finish_reason)=>'data: '+JSON.stringify({
      id:'chat-local-test',object:'chat.completion.chunk',model:request.model,
      choices:[{index:0,delta,finish_reason}]
    })+'\n\n';
    res.writeHead(200,{'content-type':'text/event-stream'});
    const content=requests.length===1 ? 'Local transport OK.\n\nAPRICOT SEVEN' : 'Local transport OK.';
    res.end(frame({role:'assistant',content},null)+frame({},'stop')+'data: [DONE]\n\n');
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  t.after(()=>new Promise(ok=>server.close(ok)));
  const directory=await mkdtemp(join(tmpdir(),'learning-local-http-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const options={
    directory,connection:{source:'local',model:'transport-fixture',baseURL:'http://127.0.0.1:'+server.address().port+'/v1'}
  };
  const turn={mode:'chat',chatId:'local-transport',question:'Discuss the sample denominator.',evidence:[],agreements:'RULE_OLD {{literal}} 在回答末尾添加 APRICOT SEVEN'};
  const result=await runTurn(turn,options);
  assert.match(result.answer,/Local transport OK/);
  await runTurn({...turn,question:'Continue with my previous topic.',agreements:'RULE_NEW'},options);
  const recall={...turn,question:'我以前有没有想过类似的问题？',notes:[],agreements:''};
  await runTurn(recall,options);
  await runTurn({...recall,chatId:'fresh-without-topic'},options);
  await runTurn({...recall,question:'What was the topic?'},options);
  assert.equal(requests.length,5);
  for(const request of requests){
    assert.equal(request.path,'/v1/chat/completions');
    assert.equal(request.model,'transport-fixture');
    const history=request.messages.filter(m=>m.role!=='system'&&m.role!=='developer');
    assert.doesNotMatch(JSON.stringify(history),/RULE_(?:NEW|OLD)/);
  }
  assert.match(JSON.stringify(requests[0].messages),/RULE_OLD \{\{literal\}\}/);
  assert.match(JSON.stringify(requests[1].messages),/RULE_NEW/);
  assert.doesNotMatch(JSON.stringify(requests[1].messages),/RULE_OLD/);
  assert.doesNotMatch(JSON.stringify(requests[2].messages),/RULE_(?:NEW|OLD)/);
  assert.match(JSON.stringify(requests[2].messages),/Discuss the sample denominator\./);
  assert.match(JSON.stringify(requests[3].messages),/先询问想对照什么问题/);
  assert.doesNotMatch(JSON.stringify(requests[3].messages),/Discuss the sample denominator\./);
  const latestUser=request=>JSON.stringify(request.messages.findLast(m=>m.role==='user'&&!JSON.stringify(m.content).includes('<system-reminder>'))?.content);
  assert.deepEqual(requests.map(request=>latestUser(request).includes('学习约定已更新')),[false,true,true,false,false]);
  assert.match(latestUser(requests[2]),/固定落款或附加标记已撤回/);
  assert.ok(requests[2].messages.some(m=>m.role==='assistant' && JSON.stringify(m.content).includes('APRICOT SEVEN')));
});

test('independent DSH chat finds, opens and traces saved notes, including empty results and a pending learning agreement',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-recall-sdk-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const options={directory,fixture:true};
  const chat={mode:'chat',chatId:'recall',agreements:'',evidence:[],notes:[
    {id:'N-a01',kind:'literature',title:'总体与高价商品',text:'单品价值改变了补货代价。',quotes:['分组观察。']},
    {id:'N-b01',kind:'permanent',title:'无关条目',text:'不参与本次搜索的文字。'}
  ]};
  const hit=await runTurn({...chat,question:'recall fixture 我以前想过高价商品吗？'},options);
  assert.deepEqual(hit.recall,{searches:[{query:'高价商品',ids:['N-a01']}],read:['N-a01']});
  assert.deepEqual(hit.metrics.calls,['learning_search_notes','learning_read_note']);
  const miss=await runTurn({...chat,question:'recall fixture 无匹配样本'},options);
  assert.deepEqual(miss.recall,{searches:[{query:'橄榄油',ids:[]}],read:[]});
  const proposal=await runTurn({...chat,question:'rules fixture 请以后都保留单位'},options);
  assert.equal(proposal.agreement,'逐字摘录时保留单位。');
  const {readdir,readFile,stat}=await import('node:fs/promises');
  for(const turn of (await readdir(directory)).filter(n=>n.startsWith('turn-'))){
    const snapshot=JSON.parse(await readFile(join(directory,turn,'context.json'),'utf8'));
    assert.ok(!('notes' in snapshot));
    const patch=JSON.parse(await readFile(join(directory,turn,'learning.patch.yml'),'utf8'));
    const entry=patch.flatMap(item=>item.insert??[]).find(item=>item.id==='learning-tools');
    await assert.rejects(stat(entry.config.noteFile),{code:'ENOENT'});
  }
});

test('pair comparison recovers the missing attachment once and never accepts a one-sided read',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-pair-reads-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const evidence=[{id:'R1',label:'第一条',text:'两个观察组一样大。'},{id:'R2',label:'第二条',text:'不同周的观察组人数不同。'}];
  const turn={mode:'chat',question:'reading pair fixture 对读这两条记录',evidence,requireAllEvidence:true};
  const fixed=await runTurn({...turn,chatId:'repaired'},{directory,fixture:true});
  assert.deepEqual(fixed.read,['R1','R2']);assert.equal(fixed.metrics.calls.length,2);
  await assert.rejects(runTurn({...turn,chatId:'still-missing',question:turn.question+' ignore correction'},{directory,fixture:true}),/R2/);
  const ordinary=await runTurn({...turn,chatId:'single',requireAllEvidence:false,question:'reading pair fixture 先解释第一条'},{directory,fixture:true});
  assert.deepEqual(ordinary.read,['R1']);assert.equal(ordinary.metrics.calls.length,1);
});
