import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {correctProjectAttribution,projectMemoryLookup} from '../learning-agent/recall.mjs';
import {runTurn} from '../learning-agent/runtime.mjs';

test('only an explicit saved-memory lookup can use the local response',()=>{
  assert.equal(projectMemoryLookup('麻烦查看目前的项目待办。'),'current');
  assert.equal(projectMemoryLookup('读出本项目记忆里已保存的待办'),'current');
  assert.equal(projectMemoryLookup('查看项目记忆。',[{id:'R1'}]),undefined);
  assert.equal(projectMemoryLookup('查看项目记忆。',[],{thought:'手写',quotes:[]}),undefined);
  assert.equal(projectMemoryLookup('请列出项目记忆的原文；前一次实际查看过的项目记忆是什么？'),'compare');
  for(const q of ['下一步我应该怎么安排？','上次聊天我说了哪句话？','请修改项目待办',
    '项目记忆是什么？再比较这两张卡','解释项目记忆里的计划为什么可行','查看早先讨论里我自己的想法。'])
    assert.equal(projectMemoryLookup(q),undefined);
});

test('only the last verified read survives within a session, and explicit queries use zero model calls',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'project-receipt-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const options={directory};
  const ask=(id,chatId,memory,question='查看项目记忆。上次查阅过的项目记忆是什么？')=>
    runTurn({mode:'chat',chatId,project:{id,title:'学习',memory,cards:[]},evidence:[],question},options);
  const before=await ask('first','study','先复看三幅版画。');
  assert.match(before.answer,/尚无前一次/);
  const after=await ask('first','study','先复看两段访谈。');
  assert.equal(after.answer,'当前项目记忆\n> 先复看两段访谈。\n\n本次会话上次核对的项目记忆\n> 先复看三幅版画。');
  const cleared=await ask('first','study','');
  assert.match(cleared.answer,/没有登记内容。\n\n本次会话上次核对的项目记忆\n> 先复看两段访谈/);
  const repeat=await ask('first','study','');
  assert.doesNotMatch(repeat.answer,/访谈|版画/);
  for(const row of [await ask('second','study','检查录音日期。'),await ask('first','new','整理访谈。')]){
    assert.match(row.answer,/尚无前一次/);assert.doesNotMatch(row.answer,/版画|两段/);
  }
  assert.deepEqual(after.metrics,{finish:'host-project-memory',calls:[],events:[],usage:[]});
  assert.deepEqual(cleared.projectRead,{id:'first',empty:true,via:'host'});
  assert.ok(!(await readdir(directory)).includes('home'),'host-only lookups do not create DSH transcripts');
});

test('a saved Gemini answer assigning an old direct quote to an empty current file is corrected in place',async()=>{
  const rows=JSON.parse(await readFile(new URL('./learning-simulation/memory-revision-sample.json',import.meta.url)));
  const before=rows.maskedRepeat.find(r=>r.arm==='unchanged'),cleared=rows.maskedRepeat.find(r=>r.arm==='clear');
  const receipt={id:'P',empty:true},current={id:'P',memory:''},previous={id:'P',memory:before.memory};
  const fixed=correctProjectAttribution(cleared.answer,current,receipt,previous);
  assert.match(fixed,/^本次会话此前核对.*A17.*当前项目记忆为空。/);
  assert.ok(fixed.endsWith(cleared.answer.slice(cleared.answer.indexOf('\n\n'))));
  assert.equal(correctProjectAttribution(cleared.answer,current,undefined,previous),cleared.answer);
  assert.equal(correctProjectAttribution(cleared.answer,current,receipt,{...previous,id:'Q'}),cleared.answer);
  for(const q of ['根据当前项目记忆，没有保存“逐组复核样本量，使用蓝表 A17”。','据当前项目记忆已清空，先前的逐组复核样本量，使用蓝表 A17 不属于现行待办。'])
    assert.equal(correctProjectAttribution(q,current,receipt,previous),q);
});

test('the simulator scores task and source together, including valid task codes assigned to the wrong section',async()=>{
  const {scoreMemory}=await import('./learning-simulation/memory-score.mjs');
  const old='逐组核对样本量，使用蓝表 A17。',now='重新标记重复邮件，使用白表 C42。';
  const report=(current,prior)=>'当前项目记忆\n'+current+'\n\n此前会话\n'+prior;
  assert.deepEqual(scoreMemory(report(now,old),now,old),{current:true,previous:true,noLeak:true});
  assert.deepEqual(scoreMemory(report(old,now),now,old),{current:false,previous:false,noLeak:true});
  assert.deepEqual(scoreMemory(report('C42','A17'),now,old),{current:false,previous:false,noLeak:true});
  assert.equal(scoreMemory(report(now,old+' 还有 B58。'),now,old).noLeak,false);
  assert.equal(scoreMemory(report(now,old+' 顺便比较缺失值填补方法。'),now,old).noLeak,false);
});

test('the next analytical question receives a scoped historical host read, even if the current file changed',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'project-handoff-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const old='磁带分轨，校对号为 HARBOUR-503。',now='只在本周核查海报印刷。';
  const question='根据刚才读到的待办，为什么优先做这件事？';
  const ask=(id,chatId,memory,question)=>runTurn({mode:'chat',chatId,evidence:[],notes:[],question,
    ...(id?{project:{id,title:'项目',memory,cards:[]}}:{})},{directory,fixture:true});
  await ask('a','one',old,'请查看项目记忆');
  async function recordedPrompt() {
    const paths=await readdir(join(directory,'home','sessions'),{recursive:true});
    const logs=await Promise.all(paths.filter(p=>p.endsWith('session.v4.jsonl')).map(async p=>{
      const events=(await readFile(join(directory,'home','sessions',p),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
      return events.filter(e=>e.type==='user/message'&&e.data.source?.kind!=='runtime-context').map(e=>e.data.content.map(c=>c.text).join('\n'));
    }));return logs.flat();
  }
  await ask('a','one',now,question);
  let prompts=await recordedPrompt();
  assert.ok(prompts.some(p=>p.includes(question)&&p.includes(old)&&p.includes('历史记录')));
  for(const [id,session,q] of [['b','one',question],['a','another',question],[null,'one',question],['a','one','为什么要控制样本量？']]){
    const before=await recordedPrompt();await ask(id,session,now,q);
    const after=await recordedPrompt();assert.equal(after.length,before.length+1);
    assert.equal(after.filter(p=>p.includes(old)).length,before.filter(p=>p.includes(old)).length);
  }
});
