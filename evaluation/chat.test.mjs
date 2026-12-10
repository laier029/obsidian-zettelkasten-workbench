import test from 'node:test';
import assert from 'node:assert/strict';
import {modelConnection} from '../learning-agent/connection.mjs';
import {readSourceIds,chatPrompt} from '../learning-agent/chat.mjs';
import {noteChange,explicitChange,unverifiedSave} from '../learning-agent/note-changes.mjs';
import {discoverNotes} from '../learning-agent/recall.mjs';

test('only successful evidence calls yield navigable attached IDs',()=>{
  const call=(name,callId)=>({type:'tool/call',data:{name,callId}});
  const result=(toolCallId,rows,isError=false)=>({type:'tool/result',data:{message:{toolCallId,isError,content:[{type:'text',text:JSON.stringify(rows)}]}}});
  const events=[call('learning_evidence','one'),result('unmatched',[{id:'R2'}]),
    call('other','two'),result('two',[{id:'R2'}]),call('learning_evidence','three'),result('three',[{id:'R2'}],true),
    result('one',[{id:'R1',text:'左端'},{id:'R9',text:'右端'},{id:'R2',text:'未在原文出现'}]),
    result('one',[{id:'R2',text:'右端'}])];
  assert.deepEqual(readSourceIds(events,[{id:'R1',text:'左端'},{id:'R2',text:'右端'}]),['R1']);
});

test('ordinary chat and evidence prompts expose only the requested context',()=>{
  assert.equal(chatPrompt({question:'Q'}),'Q');
  const prompt=chatPrompt({question:'Q',evidence:[{id:'R1',label:'Note',text:'source body'}]});
  assert.match(prompt,/learning_evidence/);assert.match(prompt,/R1 · Note/);
  assert.ok(!prompt.includes('source body'));
});

test('only user-given targets and literal edits execute directly; target and basis must have been read',()=>{
  const notes=[{id:'N1',title:'周报',kind:'ordinary',text:'均值。',version:'V'},
    {id:'N2',title:'来源',kind:'literature',text:'证据',topics:['领域/投资']}];
  const write={kind:'ordinary',targetId:'N1',append:'应按渠道分别核对。'};
  assert.throws(()=>noteChange('update',JSON.stringify(write),notes,new Set()));
  const {request}=noteChange('update',JSON.stringify(write),notes,new Set(['N1']));
  assert.equal(request.version,'V');
  assert.equal(explicitChange('请在周报里追加“应按渠道分别核对。”',request,notes),true);
  assert.equal(explicitChange('请帮我改进周报',request,notes),false);
  assert.equal(explicitChange('如果在周报里追加“应按渠道分别核对。”会怎样？',request,notes),false);
  assert.equal(explicitChange('把周报追加“应按渠道分别核对。”',request,[...notes,{...notes[0],id:'N3'}]),false);
  assert.throws(()=>noteChange('create',JSON.stringify({kind:'permanent',title:'判断',body:'我认为',addBasis:['N2']}),notes,new Set()));
  const original={kind:'permanent',title:'判断',body:'我更看重过程'};
  assert.equal(explicitChange('请新建永久笔记《判断》，写入“我更看重过程”',noteChange('create',JSON.stringify(original),notes,new Set()).request,notes),true);
  const mixed={op:'create',...original,body:'建议回看来源，状态是已核对',properties:{状态:'已核对'},addBasis:['N2']};
  assert.equal(explicitChange('请新建笔记《判断》，正文“建议回看来源，状态是已核对”',mixed,notes),false);
  assert.equal(explicitChange('请新建笔记《判断》，正文“建议回看来源，状态是已核对”，属性 状态=已核对，把《来源》作为依据。',mixed,notes),true);
  const base={...notes[0],properties:{tags:['原标签']}};
  const instruction='请在周报添加标签“观察”';
  const merged=noteChange('update',JSON.stringify({kind:'ordinary',targetId:'N1',properties:{tags:['观察']}}),[base],new Set(['N1']),instruction);
  assert.deepEqual(merged.request.properties.tags,['原标签','观察']);
  assert.equal(explicitChange(instruction,merged.request,[base]),true);
  assert.equal(explicitChange(instruction,{...merged.request,properties:{tags:['观察']}},[base]),false);
  const turn={allowNoteWrites:true,question:'请新建普通笔记《周报》'};
  assert.ok(unverifiedSave('已为你创建《周报》。',turn,[]));
  assert.ok(!unverifiedSave('请指定标题。',turn,[]));
  assert.ok(!unverifiedSave('已创建',turn,[request]));
});

test('a prepared mutation must match the requested field and action, even if the model copies words from the instruction',()=>{
  const permanent={id:'N-p',kind:'permanent',title:'观察判断',text:'结论仍有待验证。',version:'v1',properties:{tags:['观察']}};
  const ordinary={id:'N-o',kind:'ordinary',title:'周报',text:'待复核',version:'v2'};
  const notes=[permanent,ordinary];
  const direct=(q,n,delta)=>{
    const prepared=noteChange('update',JSON.stringify({kind:n.kind,targetId:n.id,...delta}),notes,new Set([n.id]),q);
    return explicitChange(q,prepared.request,notes);
  };
  const tagOnly='请给《观察判断》只添加标签“待复核”。';
  assert.equal(direct(tagOnly,permanent,{body:'待复核'}),false,'a label is not a replacement permanent claim');
  assert.equal(direct(tagOnly,permanent,{properties:{tags:['待复核']}}),true);
  assert.equal(direct('请只给《周报》添加标签“待复核”。',ordinary,{append:'待复核'}),false);
  assert.equal(direct('请把《周报》的标签从“待复核”替换为“已复核”。',ordinary,{replace:{before:'待复核',after:'已复核'}}),false);
  assert.equal(direct('请先告诉我如何在《周报》里追加“核对样本数量”。',ordinary,{append:'核对样本数量'}),false);
  assert.equal(direct('请把《观察判断》的正文改为“先核对样本数量”。',permanent,{body:'先核对样本数量'}),true);
  assert.equal(direct('请在《周报》里追加“先不要写结论”。',ordinary,{append:'先不要写结论'}),true);
  assert.equal(direct('请在《周报》里追加“先不要写”，先不要写。',ordinary,{append:'先不要写'}),false,'a repeated instruction outside the quotation still applies');
  assert.equal(direct('请在《周报》末尾追加：先核对样本数量。',ordinary,{append:'样本数量。'}),false,'a suffix is not the literal append argument');
  assert.equal(direct('请在《周报》末尾追加：先核对样本数量。',ordinary,{append:'先核对样本数量。'}),true);
});

test('each named Literature link must match the requested direction and relationship',()=>{
  const card={id:'C1',kind:'permanent',version:'v1',title:'样本判断',text:'核对样本。'};
  const notes=[card,{id:'L1',kind:'literature',title:'阴天观察',text:'观察时下雨。'},
    {id:'L2',kind:'literature',title:'晴天观察',text:'观察时晴朗。'}];
  const direct=(question,delta)=>{
    const {request}=noteChange('update',JSON.stringify({kind:'permanent',targetId:'C1',...delta}),notes,new Set(notes.map(n=>n.id)),question);
    return explicitChange(question,request,notes);
  };
  const remove='请从《样本判断》移除《阴天观察》这条依据。';
  assert.equal(direct(remove,{removeBasis:['L1']}),true);
  assert.equal(direct(remove,{addBasis:['L1']}),false);
  assert.equal(direct('请把《阴天观察》作为《样本判断》的依据。',{addBasis:['L1']}),true);
  assert.equal(direct('请给《样本判断》把《阴天观察》补为依据。',{addBasis:['L1']}),true);
  const mixed='请给《样本判断》添加《晴天观察》作为依据，同时移除指向《阴天观察》的链接。';
  assert.equal(direct(mixed,{addBasis:['L2'],removeLinks:['L1']}),true);
  assert.equal(direct(mixed,{addBasis:['L1'],removeLinks:['L2']}),false);
  assert.equal(direct(mixed,{addLinks:['L2']}),false);
});

test('file receiving a relation and each property operation stay bound to the corresponding instruction',()=>{
  const a={id:'A',kind:'ordinary',version:'v1',title:'甲页',text:'甲',properties:{状态:'录入中',tags:['旧','保留']}};
  const b={id:'B',kind:'ordinary',version:'v1',title:'乙页',text:'乙'};
  const direct=(question,targetId,fields)=>{
    const {request}=noteChange('update',JSON.stringify({kind:'ordinary',targetId,...fields}),[a,b],new Set(['A','B']),question);
    return explicitChange(question,request,[a,b]);
  };
  const link='请给《甲页》添加指向《乙页》的链接。';
  assert.equal(direct(link,'A',{addLinks:['B']}),true);
  assert.equal(direct(link,'B',{addLinks:['A']}),false);
  assert.equal(direct('请从《甲页》删除指向《乙页》的链接。','A',{addLinks:['B']}),false);
  assert.equal(direct('请从《甲页》删除指向《乙页》的链接。','A',{removeLinks:['B']}),true);
  const edit='请在《甲页》删除标签“旧”，同时将状态属性设为“核准”。';
  assert.equal(direct(edit,'A',{properties:{tags:['保留'],状态:'核准'}}),true);
  assert.equal(direct(edit,'A',{properties:{状态:null}}),false);
  assert.equal(direct(edit,'A',{properties:{tags:null}}),false);
  assert.equal(direct(edit,'A',{properties:{状态:'旧'}}),false);
  assert.equal(direct('请把《甲页》的标签属性移除。','A',{properties:{tags:null}}),true);
  assert.equal(direct('请从《甲页》的标签属性中删除“旧”。','A',{properties:{tags:null}}),false);
  assert.equal(direct('请将《甲页》的状态属性设为“核准”。','A',{properties:{状态:'核'}}),false);
});

test('same-domain semantic search forwards the actual query and preserves source provenance',async()=>{
  const items=[{id:'N1',title:'甲',kind:'literature',text:'',quotes:['强光'],topics:['主题/创作.md'],materialId:'A'},
    {id:'N2',title:'乙',kind:'literature',text:'肖像的视觉重心',topics:['主题/创作.md'],materialId:'B'}];
  const semantic={async search(records,opts){assert.equal(opts.topic,'主题/创作.md');assert.equal(opts.query,undefined);assert.equal(opts.anchorId,'N1');assert.equal(opts.scope,'cross');return {mode:'semantic',hits:[{id:'N2',score:0.8}]};}};
  const out=await discoverNotes(items,'视觉', {topic:'创作',kind:'literature',scope:'cross',anchorId:'N1'},semantic);
  assert.deepEqual(out.matches.map(n=>n.id),['N2']);
  assert.match(readNote(items,'N1').attribution,/仅原文摘录/);
  assert.deepEqual(searchNotes(items,'肖像',{materialId:'A'}).matches,[]);
  const long={...items[1],id:'N3',kind:'ordinary',text:'a'.repeat(5100)+'最后一段',version:'v1',properties:{tags:['原标签']}};
  assert.equal(readNote([long],'N3').nextOffset,5000);
  const last=readNote([long],'N3',{offset:5100,length:80});
  assert.equal(last.text,'最后一段');assert.equal(last.version,'v1');assert.deepEqual(last.properties,{tags:['原标签']});
  assert.throws(()=>readNote([long],'N3',{offset:-1}));
});

test('local model configuration accepts loopback only and requires an explicit model',()=>{
  const route=modelConnection('local','http://127.0.0.1:1234/v1/chat/completions','model-id');
  assert.equal(route.baseURL,'http://127.0.0.1:1234/v1');assert.equal(route.google,false);
  assert.throws(()=>modelConnection('local','http://example.com/v1','m'));
  assert.throws(()=>modelConnection('local','http://127.0.0.1:1234/v1',''));
  assert.throws(()=>modelConnection('api','http://example.com/v1','m'));
  assert.ok(modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai/chat/completions','m').google);
});

test('desktop Gemini responses preserve tool IDs, signatures and completion boundaries',async()=>{
  const {completionStream}=await import('../learning-agent/workbench-gemini.mjs');
  const tool={id:'call-1',type:'function',function:{name:'learning_evidence',arguments:'{}'},extra_content:{google:{thought_signature:'sample-signature'}}};
  const stream=completionStream(JSON.stringify({id:'reply',model:'demo',choices:[{index:0,message:{role:'assistant',tool_calls:[tool]},finish_reason:'tool_calls'}]}));
  const frames=stream.split('\n\n').filter(f=>f.startsWith('data: {')).map(f=>JSON.parse(f.slice(6)));
  assert.deepEqual(frames[0].choices[0].delta.tool_calls,[{...tool,index:0}]);
  assert.equal(frames[1].choices[0].finish_reason,'tool_calls');assert.ok(stream.endsWith('data: [DONE]\n\n'));
  assert.throws(()=>completionStream('{"choices":[]}'));
});

import {chatToolActivity, readNote, searchNotes, projectRecallNeedsLookup, recallNeedsVerification} from '../learning-agent/recall.mjs';

const catalog = [
  {id:'N-a01',kind:'permanent',title:'投诉与分母',text:'季度投诉数需要看发货总量。',quotes:['每千次配送'],basis:[{id:'N-a02',label:'比较口径'}]},
  {id:'N-a02',kind:'literature',title:'抽样观察',text:'供货周期也变化了。',quotes:['季度配送观察记录']},
  {id:'N-a03',kind:'literature',title:'离题内容',text:'旧书修补',quotes:[],path:'/private/notes/a.md'}
];

test('vault searches expose bounded previews, distinct read calls expose the selected note and basis only',()=>{
  assert.deepEqual(searchNotes(catalog,'橄榄油').matches,[]);
  const vague=searchNotes([{id:'N-a04',kind:'permanent',title:'教育问题',text:'怎么提出问题。'}],'我以前有没有想过类似的问题？');
  assert.ok(vague.needsTopic);assert.deepEqual(vague.matches,[]);
  const search=searchNotes(catalog,'投诉分母');
  assert.equal(search.matches[0].id,'N-a01');
  assert.deepEqual(Object.keys(search.matches[0]).sort(),['id','kind','preview','title']);
  const note=readNote(catalog,'N-a01');
  assert.equal(note.text,catalog[0].text);
  assert.equal(note.basis[0].id,'N-a02');
  assert.throws(()=>readNote(catalog,'missing'));
  const prompt=chatPrompt({question:'我以前怎样想？',notes:catalog,agreements:'按需要提供反例'});
  assert.doesNotMatch(prompt,/按需要提供反例/);
  assert.ok(!prompt.includes('旧书修补')&&!prompt.includes('季度投诉数'));
});

test('only matched successful tool results are allowed to describe note activity and proposed agreements',()=>{
  const call=(name,callId)=>({type:'tool/call',data:{name,callId}});
  const result=(toolCallId,payload,isError=false)=>({type:'tool/result',data:{message:{toolCallId,isError,content:[{type:'text',text:JSON.stringify(payload)}]}}});
  const stream=[
    call('learning_search_notes','search'),result('search',{query:'投诉',matches:[{id:'N-a01'},{id:'not-in-vault'}]}),
    call('learning_read_note','fail'),result('fail',catalog[1],true),result('phantom',catalog[1]),
    call('learning_read_note','ok'),result('ok',catalog[0]),result('ok',catalog[1]),
    call('learning_propose_agreement','new'),result('new',{agreement:'保留单位',status:'awaiting_confirmation'})
  ];
  assert.deepEqual(chatToolActivity(stream,{notes:catalog,agreements:''}),{
    recall:{searches:[{query:'投诉',ids:['N-a01']}],read:['N-a01']},agreement:'保留单位'});
  assert.deepEqual(chatToolActivity(stream,{}),{});
});

test('a candidate preview or a model-generated ID cannot serve as a checked source',()=>{
  assert.ok(recallNeedsVerification('两条记录类似',{searches:[{query:'旧想法',ids:['N-a01']}],read:[]}));
  assert.ok(recallNeedsVerification('引用了 [N-dead]',{searches:[],read:['N-a01']}));
  assert.ok(!recallNeedsVerification('依据 [N-a01]',{searches:[],read:['N-a01']}));
  const inlineCode = 'N-f23f677908d1dc00';
  assert.ok(recallNeedsVerification('出处 `'+inlineCode+'`',{searches:[],read:[]}));
  assert.ok(!recallNeedsVerification('出处 `'+inlineCode+'`',{searches:[],read:[inlineCode]}));
  assert.ok(!recallNeedsVerification('缺少可核实的依据。',{searches:[{query:'旧想法',ids:[]}],read:[]}));
});

test('a previous successful read from the same project cannot verify rewritten or cleared memory',()=>{
  const id='project-a',result=memory=>[
    {type:'tool/call',data:{name:'learning_read_project',callId:'p'}},
    {type:'tool/result',data:{message:{toolCallId:'p',content:[{type:'text',text:JSON.stringify({id,memory,cards:[]})}]}}}
  ];
  const receipt=(events,memory)=>chatToolActivity(events,{project:{id,memory,cards:[]}}).projectRead;
  const older=result('逐组复核样本量');
  assert.deepEqual(receipt(older,'逐组复核样本量'),{id});
  assert.equal(receipt(older,'重新标记重复邮件'),undefined);
  assert.equal(receipt(older,''),undefined);
  assert.deepEqual(receipt(result(''),''),{id,empty:true});
  const changedCards={id,memory:'逐组复核样本量',cards:[{id:'n1',title:'现有关联卡'}],unavailableCards:['移出的卡']};
  assert.equal(chatToolActivity(older,{project:changedCards}).projectRead,undefined);
  const correct=result(changedCards.memory);
  correct[1].data.message.content[0].text=JSON.stringify(changedCards);
  assert.deepEqual(chatToolActivity(correct,{project:changedCards}).projectRead,{id});
  assert.equal(chatToolActivity(correct,{project:{...changedCards,unavailableCards:[]}}).projectRead,undefined);
  assert.equal(chatToolActivity(correct,{project:{...changedCards,cards:[{id:'n1',title:'已改名'}]}}).projectRead,undefined);
});

test('project history lookup accepts real alternatives, empty searches and explicit narrower scopes',()=>{
  const card=catalog[0], old=catalog[1];
  const turn={project:{cards:[card]},notes:catalog,question:'我的到货批次对不上。我以前记过什么类似的情况？'};
  const directory={searches:[],read:[card.id]};
  assert.equal(projectRecallNeedsLookup(turn,directory),true);
  assert.equal(projectRecallNeedsLookup(turn,{...directory,searches:[{kind:'permanent',ids:[card.id]}]}),true);
  assert.equal(projectRecallNeedsLookup(turn,{...directory,searches:[{ids:[],needsTopic:true}]}),true);
  assert.equal(projectRecallNeedsLookup(turn,{...directory,searches:[{kind:'literature',ids:[old.id]}]}),true,'a candidate title alone is insufficient');
  assert.equal(projectRecallNeedsLookup(turn,{...directory,searches:[{kind:'literature',ids:[]}]}),false,'no hits is a valid outcome');
  assert.equal(projectRecallNeedsLookup(turn,{...directory,searches:[{ids:[card.id]}]}),false,'a project card may be the only vault-wide match');
  assert.equal(projectRecallNeedsLookup(turn,{...directory,read:[card.id,old.id]}),false,'opening an adopted record directly is enough');
  for(const question of ['我以前写过哪些永久卡？','我以前记过什么？只看当前项目的卡。','不要搜索，只说我以前记过的库存数字。','项目里上次准备做什么？','临时聊天里我以前记过什么？','我以前写过这句，请帮我润色。'])
    assert.equal(projectRecallNeedsLookup({...turn,question},directory),false,question);
  assert.equal(projectRecallNeedsLookup({...turn,notes:[card]},directory),false);
});

test('partial note reads retain only the actual merged body ranges and returned quotation lengths',()=>{
  const note={id:'N-f01',kind:'ordinary',title:'实验记录',text:'未读开头。'+ '甲'.repeat(20)+'未读结尾。',quotes:['引文'.repeat(350)],version:'v1'};
  const turn={notes:[note]};
  const stream=[];
  function page(id,offset,length){
    const args={id:note.id,offset,length};
    stream.push({type:'tool/call',data:{name:'learning_read_note',callId:id,arguments:JSON.stringify(args)}},
      {type:'tool/result',data:{message:{toolCallId:id,content:[{type:'text',text:JSON.stringify(readNote([note],note.id,args))}]}}});
  }
  page('b',13,5);page('a',8,5);page('again',12,3);
  const result=chatToolActivity(stream,turn).recall;
  assert.deepEqual(result.partial,[{id:note.id,ranges:[[8,18]],quoteLengths:[600]}]);
});
