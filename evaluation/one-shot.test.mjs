import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { oneShot, modelCost } from './learning-simulation/one-shot.mjs';

test('single-call comparator gets one model response and no tools', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'learning-one-shot-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const result = await oneShot('只读合成示例', {directory, fixture:true});
  assert.deepEqual(result.metrics.calls, []);
  assert.equal(modelCost(result.metrics).requests, 1);
});

test('cost counts every completed model response and preserves unknown token totals', () => {
  const metrics = {events:['assistant/message','tool/result','assistant/message'], calls:['read'],
    usage:[{inputTokens:3, outputTokens:2}, {inputTokens:8, outputTokens:1}]};
  assert.deepEqual(modelCost(metrics), {requests:2, inputTokens:11, outputTokens:3, toolCalls:1});
  assert.equal(modelCost({...metrics, usage:metrics.usage.slice(1)}).inputTokens, null);
  assert.equal(modelCost({...metrics, usage:[metrics.usage[0], {inputTokens:8}]}).outputTokens, null);
  assert.deepEqual(modelCost({events:[], calls:[], usage:[]}), {requests:0, inputTokens:0, outputTokens:0, toolCalls:0});
});
