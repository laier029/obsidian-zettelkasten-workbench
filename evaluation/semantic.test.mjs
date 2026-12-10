import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SemanticDiscovery } from '../learning-agent/semantic.mjs';
import {discoverNotes} from '../learning-agent/recall.mjs';
import {rankViews} from '../learning-agent/core.mjs';

const projectRoot=dirname(dirname(fileURLToPath(import.meta.url)));
const enabled=existsSync(join(projectRoot,'.local/semantic/model/model_quantized.onnx')) && existsSync(join(projectRoot,'.local/semantic/venv/bin/python'));
const topic='主题/摄影.md';
const note=(id,materialId,text,extra={})=>({id,kind:'literature',text,quotes:[],topics:[topic],address:{materialId,entryId:id},...extra});
const a=note('A','书一','第一眼先落在窗户上，因为那里最亮。');
const b=note('B','书二','漆黑街道的霓虹灯抢走了我的注意力，即使人物在画面中央。');
const c=note('C','书一','画面上最亮的窗子比阴影里的桌子更吸引目光。');
const place={precision:'selection',locator:{kind:'markdown',sourceId:'md',startOffset:6,endOffset:14}};

async function setup(t,extra={}) {
  const cacheDirectory=await mkdtemp(join(tmpdir(),'learning-semantic-test-'));
  t.after(()=>rm(cacheDirectory,{recursive:true,force:true}));
  return {cacheDirectory,service:new SemanticDiscovery({projectRoot,cacheDirectory,...extra})};
}

test('unavailable model reports keyword fallback and never pushes a suggestion',async t=>{
  const {service}=await setup(t,{python:'/absent/semantic-python'});
  const unrelated=note('X','书四','第一眼先落在窗户上，因为那里最亮。',{topics:['主题/投资.md']});
  const permanent={...a,kind:'permanent',id:'P'};
  const aiOnly=note('AI','书五','',{ai:'最亮的窗子'});
  const result=await service.search([a,c,unrelated,permanent,aiOnly],{topic,query:'最亮的窗子'});
  assert.equal(result.mode,'keyword');assert.match(result.warning,/关键词/);
  assert.ok(result.hits.some(hit=>hit.id==='C'));
  assert.ok(result.hits.every(({id})=>id==='A'||id==='C'));
  assert.equal((await service.peek([a,c],{topic})).candidate,undefined);
});

test('anchored chat compares by keyword even with no semantic service or a failed one',async()=>{
  const anchor={...a,origins:[place]}, duplicate=note('duplicate','书三','窗户最亮',{origins:[place]});
  const cross=note('cross','书二','橱窗最亮，因为照着一盏灯。');
  const outside=note('other-topic','书三',a.text,{topics:['主题/投资.md']});
  const docs=[anchor,c,cross,duplicate,outside].map(n=>({...n,title:n.id,materialId:n.address.materialId}));
  for(const service of [undefined,{async search(){throw Error('index unavailable');}}]){
    const filters={kind:'literature',anchorId:a.id,topic:'摄影'};
    for(const [scope,target] of [['same',c.id],['cross',cross.id]]){
      const result=await discoverNotes(docs,'画面明暗',{...filters,scope},service);
      assert.deepEqual(result.matches.map(n=>n.id),[target]);
      assert.equal(result.mode,'keyword');assert.match(result.warning,/关键词/);
    }
    const target=await discoverNotes(docs,'画面明暗',{...filters,scope:'cross',materialId:cross.address.materialId},service);
    assert.deepEqual(target.matches.map(n=>n.id),[cross.id]);
    assert.deepEqual((await discoverNotes(docs,'类似的问题',filters,service)).matches,[]);
    assert.deepEqual((await discoverNotes(docs,'光线',{...filters,topic:'投资'},service)).matches,[]);
    await assert.rejects(discoverNotes(docs,'光线',{...filters,anchorId:'陌生记录'},service));
  }
});

test('keyword and vector evaluations can request the same candidate depth while ordinary chat keeps three',async t=>{
  const {service}=await setup(t);
  const docs=Array.from({length:8},(_,i)=>note('item'+i,'书'+i,'抽样设计 '+i));
  assert.equal(rankViews(docs,'抽样',n=>n.text).length,3);
  assert.equal((await service.search(docs,{topic,query:'抽样',strategy:'keyword',limit:5})).hits.length,5);
  assert.equal((await service.search(docs,{topic,query:'完全不相关',strategy:'keyword',limit:5})).hits.length,0);
});

test('a material-bound query scopes the evaluation pool before either ranking method',async()=>{
  const docs=[a,c,b,{...b,id:'anonymous',address:{}}].map(n=>({...n,title:n.id,materialId:n.address.materialId}));
  const semantic={async search(pool,opts){
    assert.equal(opts.scope,'all');
    assert.equal(opts.query,'画面');
    assert.ok(pool.every(n=>n.materialId===b.address.materialId));
    return {mode:'semantic',hits:[{id:b.id,score:0.9}]};
  }};
  assert.deepEqual((await discoverNotes(docs,'画面',{scope:'cross'},semantic,a.address.materialId)).matches.map(n=>n.id),[b.id]);
  const same=await discoverNotes(docs,'窗户',{scope:'same'},undefined,a.address.materialId);
  assert.ok(same.matches.length>0 && same.matches.every(n=>[a.id,c.id].includes(n.id)));
  const missing=await discoverNotes(docs,'窗户',{scope:'same'},undefined,'brand-new-material');
  assert.deepEqual(missing.matches,[]);
  await assert.rejects(discoverNotes(docs,'画面',{scope:'cross',kind:'permanent'},undefined,a.address.materialId));
});

test('E5 ranks actual local vectors, excludes duplicated selections and scopes sources', {skip:!enabled},async t=>{
  const {service}=await setup(t);
  const original={...a,origins:[place]};
  const duplicate=note('dup','书一','同一段选区的另一种感想',{origins:[place]});
  const quote=note('quote','书三','',{quotes:['明亮的白墙先吸引目光']});
  const outside=note('others','书四','窗户最亮',{topics:['投资']});
  const docs=[original,b,c,duplicate,quote,outside];
  const full=await service.search(docs,{topic,anchorId:'A'});
  assert.equal(full.mode,'semantic');assert.equal(full.embedded,5);
  assert.deepEqual(full.hits.map(h=>h.id).sort(),['B','C','quote']);
  assert.ok(full.hits.every(h=>h.score>0 && h.score<=1.00001));
  const same=await service.search(docs,{topic,anchorId:'A',scope:'same'});
  assert.equal(same.embedded,0);assert.deepEqual(same.hits.map(h=>h.id),['C']);
  const cross=await service.search(docs,{topic,anchorId:'A',scope:'cross'});
  assert.deepEqual(cross.hits.map(h=>h.id).sort(),['B','quote']);
});

test('one home candidate, restart deduplication and rediscovery after revision', {skip:!enabled},async t=>{
  const {service,cacheDirectory}=await setup(t);
  const first=await service.peek([a,b],{topic});
  assert.equal(first.mode,'semantic');assert.ok(first.candidate);
  const key=first.candidate.key;
  const reopened=new SemanticDiscovery({projectRoot,cacheDirectory});
  assert.equal((await reopened.peek([b,a],{topic})).candidate.key,key);
  await reopened.markSeen(key);await reopened.markOpened(key);
  assert.equal((await service.peek([a,b],{topic})).candidate,undefined);
  const revised=await reopened.peek([a,{...b,text:b.text+'当招牌变暗时，我看回了人物。'}],{topic});
  assert.equal(revised.embedded,1);assert.notEqual(revised.candidate?.key,key);assert.ok(revised.candidate);
  const deleted=await service.peek([a],{topic});assert.equal(deleted.candidate,undefined);
});

test('manual search reuses lead vectors and at most one closing vector per truncated Literature', {skip:!enabled}, async t=>{
  const {service}=await setup(t);
  const thought='每次整理书目时，我先只抄下本章页码，再核对现有记录。'.repeat(65);
  const closing='我会沿着报道的转载链回去找第一位目击者。';
  const mine=note('mine','书一',thought+'\n'+closing,{quotes:['这条摘录是作者讨论的硬币投掷。']});
  const short=note('short','书二','我想确认两套输入是不是用了不同单位。');
  // Hundreds of bytes can still fit E5's token window.
  const fits=note('fits','书三','A '.repeat(265)+'B');
  const docs=[mine,short,fits],query='最先看到这条新闻的人是谁？';
  const warm=await service.peek(docs,{topic});
  assert.equal(warm.mode,'semantic');assert.equal(warm.embedded,3);
  const first=await service.search(docs,{topic,query});
  assert.equal(first.mode,'semantic');assert.equal(first.embedded,2,'one new query plus one tail');
  assert.equal(first.hits[0].id,'mine');
  const revisedQuote={...mine,quotes:['替换借来的引文，仍然不把它当成本人说的话。']};
  const repeated=await service.search([revisedQuote,short,fits],{topic,query});
  assert.equal(repeated.embedded,0);assert.deepEqual(repeated.hits,first.hits);
  const pureQuote={...mine,text:'',quotes:[mine.text]};
  const pure=await service.search([pureQuote,short,fits],{topic,query});
  assert.equal(pure.embedded,0);assert.deepEqual(pure.hits,first.hits);
  const fromNote=await service.search([mine,short,fits],{topic,anchorId:short.id,scope:'cross'});
  assert.ok(!fromNote.hits.some(h=>h.id===short.id));
});
