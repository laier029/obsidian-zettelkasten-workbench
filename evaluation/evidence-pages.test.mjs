import test from 'node:test';
import assert from 'node:assert/strict';
import {readEvidence} from '../learning-agent/evidence.mjs';
import {readSourceIds} from '../learning-agent/chat.mjs';

test('small attached sources keep their single-read response; an invalid ID or offset never grants a receipt',()=>{
  const evidence=[{id:'R1',label:'开始',text:'我的第一条'},{id:'R2',label:'结尾',text:'第二条'}];
  assert.deepEqual(readEvidence(evidence),evidence);
  assert.deepEqual(readEvidence(evidence,{id:'R2'}),evidence.slice(1));
  for(const query of [{id:'R8'},{offset:-1},{offset:1.5},{offset:8}])assert.ok(readEvidence(evidence,query).error);
  const events=(reply)=>[{type:'tool/call',data:{name:'learning_evidence',callId:'a'}},
    {type:'tool/result',data:{message:{toolCallId:'a',content:[{type:'text',text:JSON.stringify(reply)}]}}}];
  assert.deepEqual(readSourceIds(events(readEvidence(evidence,{id:'R8'})),evidence),[]);
  assert.deepEqual(readSourceIds(events({records:[{id:'R2',offset:1,text:'二条'}]}),evidence),['R2']);
});

test('paging all or one attachment preserves its exact UTF-16 positions and UTF-8 text across records',()=>{
  const evidence=[
    {id:'R1',label:'很长的中文小节标题'.repeat(100),text:'内容和摘录\n𠮷'.repeat(632)},
    {id:'R2',label:'标点',text:'\\引号"和控制符\t\u0003🪴'.repeat(284)}
  ];
  for(const id of [undefined,'R1','R2']){
    const selected=id ? evidence.filter(row=>row.id===id) : evidence;
    const expected=new Map(selected.map(row=>[row.id,row.text]));
    const chunks=new Map(selected.map(row=>[row.id,'']));
    let offset=0;
    do {
      const page=readEvidence(evidence,{id,offset});
      assert.ok(page.records.length);
      assert.ok(Buffer.byteLength(JSON.stringify(page))<=4096);
      assert.equal(page.totalLength,selected.reduce((total,row)=>total+row.text.length,0));
      for(const row of page.records){
        assert.equal(row.offset,chunks.get(row.id).length);
        assert.ok(row.text.isWellFormed());
        chunks.set(row.id,chunks.get(row.id)+row.text);
      }
      if(page.nextOffset!==undefined){
        assert.ok(page.nextOffset>offset);
        assert.equal(page.nextOffset,Array.from(chunks.values(),s=>s.length).reduce((a,b)=>a+b,0));
      }
      offset=page.nextOffset;
    } while(offset!==undefined);
    assert.deepEqual(chunks,expected);
  }
  const unicode='甲🪴乙'.repeat(4000);
  assert.match(readEvidence([{id:'R1',label:'节',text:unicode}],{offset:2}).error,/字符中间/);
});
