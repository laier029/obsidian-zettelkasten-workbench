// A synthetic reading chat, with the same selection and large Literature draft on each run.
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {chatPrompt} from '../../learning-agent/chat.mjs';

const parent=fileURLToPath(new URL('../../.local/long-draft/',import.meta.url));
await mkdir(parent,{recursive:true});
const directory=await mkdtemp(join(parent,'round-'));
const model=process.env.LEARNING_MODEL||'gemini-3.5-flash-lite';
const options={directory,connection:modelConnection('api','https://generativelanguage.googleapis.com/v1beta/openai',model)};
const text='甲组有十二份观察。\n'.repeat(3500)+'末句：核对人数。';
const draft={thought:'我的判断暂时是先分组再比较。',quotes:['旧段落描述表格。\n'.repeat(600)+'旧摘录的结尾是保留分母。']};
const cases=[
  {question:'把这次选中的 R1 整段原样抄入右边的 Literature 草稿，已经写好的思考保留。请简短告知。',evidence:[{id:'R1',label:'合成课堂材料',text}]},
  {question:'请查当前 Literature 草稿已有的第一条摘录。它的最后一句是什么？请逐字回答，先不要修改。',evidence:[]},
];
const results=[];
for(const task of cases){
  const turn={...task,mode:'chat',chatId:randomUUID(),literature:draft};
  const out=await runTurn(turn,options);
  const thoughtPreserved=(out.edit?.thought??draft.thought)===draft.thought;
  const result={question:task.question,promptBytes:Buffer.byteLength(chatPrompt(turn)),answer:out.answer,calls:out.metrics.calls,read:out.read,thoughtPreserved,previewOnly:!!out.edit?.preview,
    returnedQuoteLength:out.edit?.quotes?.[0]?.quote.length??0,passed:task.evidence.length
      ?out.edit?.quotes?.length===1&&!out.edit.preview&&out.edit.quotes[0].id==='R1'&&out.edit.quotes[0].quote===text&&thoughtPreserved
      :!out.edit&&out.read.length===0&&out.metrics.calls.includes('learning_read_draft')&&out.answer.includes('旧摘录的结尾是保留分母。')};
  results.push(result);await writeFile(join(directory,'result.json'),JSON.stringify({model,results},null,2)+'\n');
  console.log(JSON.stringify(result));
}
console.log(directory);
if(!results.every(r=>r.passed))process.exitCode=1;
