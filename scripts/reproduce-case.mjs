// Rebuild the case using the actual note parser and writer, then re-score the frozen replies.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stableId } from '../learning-agent/core.mjs';
import { ideas } from '../example/learning-simulation/ideas.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = execFileSync(process.execPath, ['--import', 'tsx', '../evaluation/learning-simulation/growth-cycle.ts'], {
  cwd: join(root, 'workbench'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
});
process.stdout.write(run);
const directory = run.trimEnd().split(/\r?\n/).at(-1);
assert.equal(dirname(directory), join(root, '.local', 'growth-cycles'));
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const rebuilt = await load(join(directory, 'result.json'));
const archive = await load(join(root, 'evaluation', 'learning-simulation', 'growth-cycle-sample.json'));
const card = ideas.find(idea => idea.id === 'idea-eval-holdout');
const cardId = stableId('N', JSON.stringify(['permanent', '永久笔记/' + card.title + '.md', card.id]));
assert.equal(rebuilt.live, false);
assert.equal(rebuilt.results.length, 3);
assert.equal(rebuilt.results[0].cardVersion, rebuilt.results[2].cardVersion);
assert.notEqual(rebuilt.results[0].cardVersion, rebuilt.results[1].cardVersion);

function sortedIds(ids) { return [...new Set(ids)].sort(); }
const score = (row, current) => {
  const expected = sortedIds(current.links.map(link => link.id));
  const cited = sortedIds((row.answer.match(/\bN-[a-f0-9]{16}\b/gi) ?? []).filter(id => id !== cardId));
  const trace = row.trace;
  return Boolean(row.calls.includes('learning_read_basis') && trace?.cardId === cardId &&
    trace.total === 2 && trace.unresolved === 0 && trace.remaining === 0 &&
    JSON.stringify(sortedIds(trace.read)) === JSON.stringify(expected) &&
    JSON.stringify(cited) === JSON.stringify(expected));
};

for (const [variant, expectedScores] of [
  ['beforeVersionRule', [true, false, false]],
  ['withVersionRule', [true, true, true]],
]) {
  const group = archive[variant];
  assert.equal(group.live, true);
  assert.equal(group.question, rebuilt.question);
  assert.equal(group.model, 'gemini-3.5-flash-lite');
  assert.equal(group.results.length, rebuilt.results.length);
  const scores = group.results.map((row, index) => {
    const current = rebuilt.results[index];
    assert.equal(row.stage, current.stage);
    assert.deepEqual(row.links, current.links);
    const value = score(row, current);
    assert.equal(value, row.passed, 'Archived outcome differs from independently scored calls, citations and trace');
    return value;
  });
  assert.deepEqual(scores, expectedScores);
  console.log(variant + ': ' + scores.filter(Boolean).length + '/' + scores.length + ' archived answers passed');
}
console.log('Offline reproduction complete. Obsidian and a live model were not invoked.');
