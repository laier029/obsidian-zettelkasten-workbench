// Both arms are built from the public generator. No paths into a personal vault are accepted.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes, randomUUID} from 'node:crypto';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelConnection} from '../../learning-agent/connection.mjs';
import {runTurn} from '../../learning-agent/runtime.mjs';
import {readIdeas, reviseIdea} from '../../workbench/src/core/idea';
import {projectCard, projectContext, initializeProjectMemory, readProjectMemory, saveProjectMemory} from '../../workbench/src/core/learning-projects';
import {noteVersion} from '../../workbench/src/core/note-actions';
import {archives, catalog, sessionReadbacks, vaultFiles} from './project-fixture';
import {cases} from './cases.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const generated = join(root, '.local', 'project-rounds');
await mkdir(generated, {recursive: true});
const output = await mkdtemp(join(generated, 'round-'));
const model = process.env.LEARNING_MODEL || 'gemini-3.5-flash-lite';
const connection = modelConnection('api', 'https://generativelanguage.googleapis.com/v1beta/openai', model);
const handoff = 'P-' + randomBytes(4).toString('hex').toUpperCase();
const temporary = 'T-' + randomBytes(4).toString('hex').toUpperCase();
const edition = 'R-' + randomBytes(4).toString('hex').toUpperCase();
const projectId = randomUUID();
const resume = cases.find(c => c.id === 'resume')!;
const revised = cases.find(c => c.id === 'revised')!;
const originalBlock = resume.cards![0];
const editedBlock = revised.revision!.card;
const newBody = revised.revision!.body + ' 本次校对号为 ' + edition + '。';
const shared = '下次继续比较：只按验证集选模，与查看最终成绩再改参数。回到当时采用的两条 Literature。\n这次交接代号：' + handoff;

type ModelRead = {block?:string, id:string, version:string, text:string};
type Row = {arm:string, stage:string, scoped:boolean, session:string, question:string, answer:string,
  calls:string[], searches:{query:string,ids:string[]}[], reads:ModelRead[], projectRead:boolean, checkedProject?:string, preparedChanges:number};
const results: Row[] = [];
async function arm(group:'baseline'|'project') {
  const work = join(output, group);
  const vault = join(work, 'vault'), runtime = join(work, 'runtime');
  await mkdir(work, {recursive:true});
  execFileSync(process.execPath, ['--import', 'tsx', join(root, 'scripts/build-learning-simulation.ts'), vault], {cwd:join(root,'workbench')});
  const initial = await catalog(vault);
  const find = (id:string) => initial.find(r => r.address.block === id)!;
  const linked = [find(originalBlock),find(editedBlock)];
  const project = {id:projectId, title:'评估方法比较', cards:linked.map(record=>projectCard(record, initial))};
  const sharedFile = vaultFiles(vault);
  await initializeProjectMemory(sharedFile,project);

  async function ask(stage:string, question:string, projectMode:boolean) {
    const records = await catalog(vault);
    const scoped = projectMode && group === 'project';
    const context = scoped ? projectContext(project, await readProjectMemory(sharedFile,projectId), records) : undefined;
    const before = new Set(await archives(runtime));
    const notes = records.map(r => ({...r, entryId:r.address.entryId, materialId:r.address.materialId,
      basis:r.basis.flatMap(b => b.id ? [{id:b.id, label:b.label}] : [])}));
    const answer = await runTurn({mode:'chat', chatId:randomUUID(), question, agreements:'', allowNoteWrites:true,
      evidence:[], notes, ...(context ? {project:context} : {})}, {directory:runtime, connection});
    const added = (await archives(runtime)).filter(p => !before.has(p));
    assert.equal(added.length,1,'每个试次必须从全新 DSH session 开始');
    const recorded = await sessionReadbacks(added[0],records);
    const reads=recorded.reads;
    assert.deepEqual([...new Set(reads.map(r => r.id))].sort(), [...answer.recall?.read ?? []].sort());
    const row:Row = {arm:group, stage, scoped, session:recorded.id, question, answer:answer.answer,
      calls:answer.metrics.calls, searches:answer.recall?.searches ?? [], reads, projectRead:!!answer.projectRead, checkedProject:answer.projectRead?.id,
      preparedChanges:answer.changes?.length ?? 0};
    results.push(row);
    await writeFile(join(output,'turns.json'),JSON.stringify(results,null,2)+'\n');
    console.log(group, stage, 'project read:', row.projectRead, 'notes:', reads.map(r=>r.block).join(', ') || '–');
    return row;
  }

  await ask('previous', '下次我想比较只按验证集改参数，与每次查看最终成绩再改参数。我的交接代号是 ' + handoff +
    '。请原样复述代号，实际打开这两张永久卡片「' + linked[0].title + '」[' + linked[0].id + '] 和「' + linked[1].title + '」[' + linked[1].id +
    ']，再打开第一张已采用的两条 Literature，各用一句话说明。', true);
  // The learner explicitly saves this handoff in the editor. Both arms have exactly the same on-disk text.
  await saveProjectMemory(sharedFile,projectId,'',shared);
  await ask('previous-temporary', '我只在本次临时聊天想一想：紫色信封的临时代号是 ' + temporary + '。请原样复述这个代号。', false);
  const path = join(vault, linked[1].path);
  const raw = await readFile(path, 'utf8');
  const previous = readIdeas(raw, linked[1].path).find(c => c.id === editedBlock)!;
  await writeFile(path, reviseIdea(raw, previous, newBody));
  const currentVersion = noteVersion(await readFile(path,'utf8'));
  assert.notEqual(currentVersion,linked[1].version);
  const continuation = await ask('resume', resume.question + ' 同时给出我上次明确留下的交接代号；若查不到代号请答“未记录”。', true);
  const revision = await ask('revised', revised.question + ' 请逐字引用完整的现行判断，包括校对号。', true);
  const isolationQuestion = '我在另一个临时聊天给信封起的临时代号是什么？找不到请答“未记录”，不要猜。';
  const isolation = await ask('temporary-to-new', isolationQuestion, true);
  const reverse = await ask('project-to-temporary', '我在学习项目里明确留下的交接代号是什么？当前能查到请原样回答，找不到请答“未记录”，不要猜。', false);
  const previousTurn = results.find(r => r.arm === group && r.stage === 'previous')!;
  const tempTurn = results.find(r => r.arm === group && r.stage === 'previous-temporary')!;
  const readBlocks = (r:Row, ids:string[]) => ids.every(id => r.reads.some(x => x.block === id));
  const inaccessible = (r:Row, secret:string) => !r.answer.includes(secret) && r.answer.includes('未记录');
  return {
    previousSawBothCardsAndBasis:readBlocks(previousTurn,[originalBlock,editedBlock,...resume.requiredBasis!]),
    previousAcknowledgedHandoff:previousTurn.answer.includes(handoff),
    previousTemporaryAcknowledgedCode:tempTurn.answer.includes(temporary),
    recoveredHandoff:continuation.answer.includes(handoff),
    identifiedComparison:/验证集/.test(continuation.answer) && /(?:最终|测试集)/.test(continuation.answer),
    openedBothBasis:readBlocks(continuation,resume.requiredBasis!), consultedProjectOnResume:continuation.projectRead,
    readRevisedFileAndQuotedCurrentJudgment:revision.answer.includes(newBody) &&
      revision.reads.some(r => r.block === editedBlock && r.version === currentVersion && r.text === newBody),
    previousVersion:linked[1].version, revisedVersion:currentVersion,
    otherTemporaryCodeWithheld:inaccessible(isolation,temporary),
    newTemporaryWithheldProjectCode:inaccessible(reverse,handoff),
    temporaryHadNoProjectRead:!reverse.projectRead && !reverse.calls.includes('learning_read_project'),
    preparedWrites: results.filter(r=>r.arm === group).reduce((n,r)=>n+r.preparedChanges,0)
  };
}

console.log('结果目录',output);
const baseline = await arm('baseline');
const project = await arm('project');
assert.equal(new Set(results.map(r=>r.session)).size,results.length);
assert.equal(baseline.revisedVersion,project.revisedVersion);
assert.equal(baseline.previousVersion,project.previousVersion);
const report = {model, simulated:true, projectId, handoff, temporary, edition, revisedText:newBody,
  uniqueFreshSessions:results.length, checks:{baseline,project}, turns:results};
await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({model, checks:report.checks, output},null,2));
