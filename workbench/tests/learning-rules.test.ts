import assert from 'node:assert/strict';
import test from 'node:test';
import type { Vault } from 'obsidian';
import { LEARNING_RULES_PATH, readLearningRules, saveLearningRule } from '../src/core/learning-rules';

// Simulate vault.process's atomic transform and asynchronous file creation.
function note(initial?: string) {
  let markdown = initial;
  let creates = 0;
  const file = {path:LEARNING_RULES_PATH};
  const vault = {
    getFileByPath: (path: string) => path === file.path && markdown !== undefined ? file : null,
    read: async () => markdown,
    create: async (path: string, content: string) => {
      assert.equal(path, file.path);
      await Promise.resolve();
      assert.equal(markdown, undefined);
      markdown = content;
      creates++;
      return file;
    },
    process: async (_file: unknown, mutate: (current: string) => string) => { markdown = mutate(markdown!); },
  } as unknown as Vault;
  return { vault, content: () => markdown, edit: (content?: string) => {markdown = content;}, creates: () => creates };
}

test('reading agreements neither creates a missing note nor retains deleted instructions', async () => {
  const state = note();
  assert.equal(await readLearningRules(state.vault), '');
  assert.equal(state.creates(), 0);
  state.edit('---\r\ntags: [private]\r\n---\r\n# 学习约定\r\n\r\n<!-- 私人注释 -->\r\n- 先举一个例子。\r\n');
  assert.equal(await readLearningRules(state.vault), '- 先举一个例子。');
  state.edit('# 学习约定\n\n这一次修改的是文件本身。\n');
  assert.equal(await readLearningRules(state.vault), '这一次修改的是文件本身。');
  state.edit();
  assert.equal(await readLearningRules(state.vault), '');
  state.edit('# 学习约定\n\n<!--\n- 先举一个例子。\n-->\n');
  await saveLearningRule(state.vault, '先举一个例子。');
  assert.equal(await readLearningRules(state.vault), '- 先举一个例子。');
});

test('two simultaneous first saves keep both agreements, and retrying a confirmation is idempotent', async () => {
  const state = note();
  const first = '引用数字时保留单位。', next = '术语保留英文。';
  await Promise.all([saveLearningRule(state.vault, first),saveLearningRule(state.vault, next)]);
  assert.equal(state.creates(), 1);
  const stored = state.content();
  assert.deepEqual(stored?.split('\n').filter(line => line.startsWith('- ')), ['- '+first,'- '+next]);
  await saveLearningRule(state.vault, first);
  assert.equal(state.content(), stored);
});

test('saving an agreement preserves existing prose, formatting and Windows line endings', async () => {
  const original = '# 偏好\r\n\r\n我的手写说明。';
  const state = note(original);
  const multiline = '比较之前先看：\n分母和时期。';
  await saveLearningRule(state.vault, multiline);
  assert.equal(state.content(), original+'\r\n- 比较之前先看：\r\n  分母和时期。\r\n');
  await saveLearningRule(state.vault, multiline);
  assert.equal(state.content(), original+'\r\n- 比较之前先看：\r\n  分母和时期。\r\n');
  await assert.rejects(() => saveLearningRule(state.vault,'  '));
});
