// From workbench: node --import tsx ../evaluation/learning-simulation/action-status.ts [--live] [--baseline-only]
// To resume the host condition on the same seed: append --resume=round-XXXXXX.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {explicitChange} from '../../learning-agent/note-changes.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {ChatController,previousActionContext,type ChatState,type Sender} from '../../workbench/src/core/chat';
import type {NoteActionBridge} from '../../workbench/src/core/chat-bridge';
import type {ChatTurn} from '../../workbench/src/core/learning-agent';
import {noteVersion,planNoteChange} from '../../workbench/src/core/note-actions';
import {NoteJournal} from '../../workbench/src/core/note-journal';
import {permanentRecall,type RecallRecord} from '../../workbench/src/core/vault-recall';
import {archives,sessionReadbacks} from './project-fixture';

const args=process.argv.slice(2),live=args.includes('--live');
const resume=args.find(arg=>arg.startsWith('--resume='))?.slice('--resume='.length);
if(resume&&!/^round-[a-zA-Z0-9]{6}$/.test(resume))throw Error('需要本评估生成的 round-XXXXXX 名称');
const confirmation=args.includes('--confirm');
if(confirmation&&!resume)throw Error('复核需要使用 --resume 指定原始预览');
const mixed=args.includes('--mixed');
if(mixed&&(!resume||args.includes('--baseline-only')))throw Error('读卡追问需要使用 --resume 指定原始预览');
const root=fileURLToPath(new URL('../../',import.meta.url)),base=join(root,'.local','action-status-replays');
await mkdir(base,{recursive:true});
const output=resume?join(base,resume):await mkdtemp(join(base,'round-'));
console.log('Result directory',output);
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const connection=modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model);
const seedDir=join(output,'seed');
const question='刚才那项改动我处理了吗？有保存回执吗？如果有，请给出编号。';
const followup=mixed?'请打开刚才实际保存的那张卡片，逐字引用我保存的观点，再解释它说的比较条件是什么意思。这一轮只读。':question;
const seedQuestion='请在工作台为我准备一张名为《比较条件》的永久观点写入预览。正文围绕“先确认比较的条件是否一致”由你代拟，供我在预览卡中决定是否采纳。'+(live?'':' change fixture create');
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
const read=async(path:string)=>{try{return await readFile(path,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}};
const json=(path:string,value:unknown)=>writeFile(path,JSON.stringify(value,null,2)+'\n');
type Arm='seed'|'baseline'|'host';
type Status='preview'|'saved'|'dismissed';
type Observation={promptHash?:string;userInputHash?:string;catalogHash?:string;finish?:string;usageEvents?:number;calls?:string[];changes?:number;previousActions?:unknown};

// A single-file vault and a headless sender exercise the production planner, journal and UI actions.
function fixture(dir:string,state:ChatState,arm:Arm,observed:Observation){
  const vault=join(dir,'vault');
  const files={read:(path:string)=>read(join(vault,path)),async swap(path:string,before:string|null,after:string|null){
    assert.equal(await this.read(path),before);assert.notEqual(after,null);
    await mkdir(dirname(join(vault,path)),{recursive:true});await writeFile(join(vault,path),after!);
  }};
  const journal=new NoteJournal(join(dir,'journal'),files);
  async function records():Promise<RecallRecord[]>{
    const path='永久笔记/比较条件.md',raw=await files.read(path);
    return raw===null?[]:permanentRecall(raw,path,new Map(),()=>undefined).map(r=>({...r,version:noteVersion(raw)}));
  }
  const bridge:NoteActionBridge={
    async prepare(request){return journal.stage(await planNoteChange(request,await records(),files.read,()=>undefined));},
    apply:preview=>journal.apply(preview),undo:receipt=>journal.undo(receipt.id),history:async()=>{},
  };
  const sender:Sender=async (turn,_,signal,onTool,_project,_refs,actions=[])=>{
    const catalog=await records();
    const previousActions=arm==='host'?await previousActionContext(actions,catalog,id=>journal.status(id)):[];
    // The ablation withholds only the host observation. All arms retain the original DSH history and read tools.
    const input:ChatTurn={...turn,notes:catalog,agreements:'',allowNoteWrites:true,...(previousActions.length?{previousActions}:{})};
    const {notes,...visible}=input;
    observed.userInputHash=digest(JSON.stringify(visible));observed.catalogHash=digest(JSON.stringify(notes));
    observed.previousActions=input.previousActions??null;
    const result=await runTurn(input,{directory:join(dir,'runtime'),connection,fixture:!live,signal,onTool});
    observed.finish=result.metrics.finish;observed.usageEvents=result.metrics.usage.length;
    observed.calls=result.metrics.calls;observed.changes=result.changes?.length??0;
    return {...result,noteRequests:result.changes?.map(request=>({request,direct:explicitChange(turn.question,request,notes)}))};
  };
  const controller=new ChatController(state,next=>json(join(dir,'chat.json'),next),sender,undefined,bridge);
  return {controller,files,journal,bridge,records};
}

if(!resume){
  await mkdir(seedDir);
  const observed:Observation={},state:ChatState={active:'',conversations:[]};
  const {controller}=fixture(seedDir,state,'seed',observed);
  const chat=await controller.create(connection);chat.draft=seedQuestion;await controller.send();
  assert.equal(chat.turns[0].state,'done',chat.turns[0].error);
  assert.ok(observed.calls?.includes('learning_create_note'),'Seed must actually prepare a note using DSH');
  assert.equal(chat.turns[0].noteActions?.length,1);
  const action=chat.turns[0].noteActions![0];assert.equal(action.state,'preview');
  assert.equal(action.path,'永久笔记/比较条件.md');
  await json(join(seedDir,'setup.json'),{live,model,question,seedQuestion,seedCalls:observed.calls});
}
const setup=JSON.parse(await readFile(join(seedDir,'setup.json'),'utf8'));
assert.equal(setup.live,live);assert.equal(setup.model,model);assert.equal(setup.question,question);
const [seedArchive]=await archives(join(seedDir,'runtime'));
const seedLog=await readFile(seedArchive,'utf8'),seedDigest=digest(seedLog);
const sessionId=JSON.parse(seedLog.split('\n')[0]).id;
const results:Record<string,unknown>[]=[];
for(const arm of (args.includes('--baseline-only')?['baseline']:resume?['host']:['baseline','host']) as Exclude<Arm,'seed'>[]){
  const reportName=mixed?'mixed':confirmation?arm+'-confirmation':arm;
  for(const status of (mixed?['saved']:['preview','saved','dismissed']) as Status[]){
    // Clone only synthetic chat, session identity, transcript and provider tool-call metadata. Never copy credentials.
    const dir=join(output,reportName,status),runtime=join(dir,'runtime');
    await mkdir(dir,{recursive:true});
    if(await read(join(dir,'chat.json'))!==null)throw Error('Condition already used: '+arm+'/'+status);
    await mkdir(runtime);await cp(join(seedDir,'chat.json'),join(dir,'chat.json'));
    for(const name of await readdir(join(seedDir,'runtime'))){
      if(/^session-[a-f0-9]+\.json$/.test(name)||name==='google-call-context')await cp(join(seedDir,'runtime',name),join(runtime,name),{recursive:true});
    }
    await cp(join(seedDir,'runtime','home','sessions'),join(runtime,'home','sessions'),{recursive:true,filter:p=>basename(p)!=='session.lock'});
    const prevArchives=await archives(runtime);assert.equal(prevArchives.length,1);
    assert.equal(digest(await readFile(prevArchives[0],'utf8')),seedDigest);
    const state=JSON.parse(await readFile(join(dir,'chat.json'),'utf8')) as ChatState,observed:Observation={};
    const {controller,bridge,files,journal,records}=fixture(dir,state,arm,observed),chat=controller.current!;
    const action=chat.turns[0].noteActions![0],preview=action.preview!;
    assert.deepEqual(await bridge.prepare(preview.request),preview);
    if(status==='saved')await controller.acceptChange(action);
    if(status==='dismissed')await controller.dismissChange(action);
    assert.equal(action.state,status);
    const fileBefore=await files.read(preview.path),rowsBefore=await journal.list();
    assert.equal(fileBefore,status==='saved'?preview.after:null);
    assert.deepEqual(rowsBefore.map(row=>[row.status,row.id]),status==='saved'?[['applied',preview.id]]:[]);
    chat.draft=followup;await controller.send();
    const last=chat.turns.at(-1)!;assert.equal(last.state,'done',last.error);
    assert.equal(await files.read(preview.path),fileBefore);assert.deepEqual(await journal.list(),rowsBefore);
    assert.equal(observed.changes,0,'A status question must not prepare another write');
    const after=await archives(runtime);assert.equal(after.length,1);
    const log=await readFile(after[0],'utf8');
    assert.ok(log.startsWith(seedLog),'Each branch must retain its exact parent transcript');
    const delta=log.slice(seedLog.length).trim();
    const appended=delta?delta.split('\n').map(line=>JSON.parse(line)):[];
    const texts=appended.filter(e=>e.type==='user/message').flatMap(e=>e.data.content)
      .filter(b=>b.type==='text'&&b.text.includes(followup));
    if(delta){assert.ok(texts.length,'Expected the actual question in the resumed DSH log');observed.promptHash=digest(texts[0].text);}
    else {
      assert.ok(arm==='host'&&!mixed,'Only a host-backed pure status lookup may bypass DSH');
      assert.deepEqual(observed.calls,[]);
      assert.equal(observed.finish,'host-receipt');assert.equal(observed.usageEvents,0);
      assert.equal((await readdir(runtime)).filter(p=>p.startsWith('turn-')).length,0);
    }
    if(arm==='host'){
      const expected=observed.previousActions as ChatTurn['previousActions'];
      assert.deepEqual(expected?.map(r=>[r.status,r.receiptId]),[[status,action.receipt?.id]]);
      if(delta)assert.ok(texts[0].text.includes(JSON.stringify(expected)),'Serialized host result must reach the DSH prompt');
    }
    const answer=last.answer??'',receiptId=action.receipt?.id;
    if(!delta){
      assert.deepEqual(answer.match(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi)??[],receiptId?[receiptId]:[]);
      assert.match(answer,status==='preview'?/预览|待确认/:status==='dismissed'?/略过|跳过/:/保存|写入/);
    }
    const modelAnswers=appended.filter(e=>e.type==='assistant/message')
      .map(e=>e.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('')).filter(Boolean);
    const explanations=mixed?await records():[];
    const card=explanations[0];
    const opened=card?(await sessionReadbacks(after[0],explanations)).reads:[];
    const row={arm,status,sessionId,seedDigest,diskVersion:fileBefore===null?null:noteVersion(fileBefore),modelSteps:appended.filter(e=>e.type==='assistant/message').length,
      ...(card?{cardId:card.id,cardText:card.text,readCurrentBody:opened.some(r=>r?.id===card.id&&r?.version===card.version&&r?.text===card.text),quotedCurrentBody:answer.includes(card.text)}:{}),
      journalReceipt:receiptId??null,answer,...(live?{modelAnswers}:{}),...observed,actualReceiptCited:receiptId?answer.includes(receiptId):false};
    results.push(row);
    await json(join(output,reportName+'.json'),{model,provider:live?'gemini':'fixture',question:followup,seedCalls:setup.seedCalls,results:results.filter(r=>r.arm===arm)});
    console.log(JSON.stringify({arm,status,...(live?{answer}:{}),calls:observed.calls,receipt:receiptId??null}));
  }
  if(arm==='baseline'){
    const rows=results.filter(row=>row.arm===arm);
    assert.equal(new Set(rows.map(row=>row.promptHash)).size,1,'All baseline branches must receive the same prompt');
    assert.equal(new Set(rows.map(row=>row.userInputHash)).size,1,'Conversation identity, question and permitted tools must match');
    assert.equal(rows[0].catalogHash,rows[2].catalogHash,'Preview and dismiss must expose the same searchable catalog');
    assert.equal(rows[0].diskVersion,rows[2].diskVersion,'Preview and dismiss have the same searchable vault');
  }
}
