import {runTurn} from '../learning-agent/runtime.mjs';
import {fileURLToPath} from 'node:url';

const controller = new AbortController();
process.on('SIGTERM', () => controller.abort());
const emit = event => process.stdout.write(JSON.stringify(event)+'\n');
try {
  const chunks=[];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const {snapshot, directory, connection, chatPlugins,semanticCache,originalLookup}=JSON.parse(Buffer.concat(chunks).toString());
  const chat=snapshot.mode==='chat';
  const result=await runTurn(snapshot,{
    directory, connection, chatPlugins, semanticCache,originalLookup,projectRoot:fileURLToPath(new URL('../',import.meta.url)), signal:controller.signal,
    onTool:chat ? name=>emit({tool:name}) : undefined
  });
  emit(chat?{answer:result.answer,read:result.read,evidenceCoverage:result.evidenceCoverage,edit:result.edit,recall:result.recall,agreement:result.agreement,changes:result.changes,projectRead:result.projectRead}:result);
} catch(e) {
  console.error(e.message);
  process.exitCode=1;
}
