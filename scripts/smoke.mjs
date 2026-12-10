import {runTurn} from '../learning-agent/runtime.mjs';
import {snapshot} from '../example/corpus.mjs';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const fixture=!process.argv.includes('--live');
const directory=await mkdtemp(join(tmpdir(),'learning-smoke-'));
const context=snapshot('inventory','explain','总体缺货率和高价组缺货率有什么区别？');
if(fixture)context.evidence[0].id='source-demo';
for(const question of [context.question,'结合刚才的回答，用一句话概括。']){
  const result=await runTurn({...context,question},{directory,fixture});
  console.log(JSON.stringify({model:fixture?'protocol-fixture':process.env.LEARNING_MODEL,proposal:result.proposal,calls:result.metrics.calls,events:result.metrics.events.filter(e=>/tool/.test(e))}));
}
