import type { App, TFile, Vault } from 'obsidian';

export const LEARNING_RULES_PATH = '学习约定.md';
const heading = '# 学习约定';
const creating = new WeakMap<Vault, Promise<TFile>>();

async function createRulesFile(vault: Vault, initial: string): Promise<TFile> {
  const pending = creating.get(vault);
  if (pending) return pending;
  const attempt = vault.create(LEARNING_RULES_PATH, initial).catch(error => {
    const other = vault.getFileByPath(LEARNING_RULES_PATH);
    if (other) return other;
    throw error;
  });
  creating.set(vault, attempt);
  try {
    return await attempt;
  } finally {
    creating.delete(vault);
  }
}

function activeRules(markdown: string): string {
  return markdown
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^# 学习约定\s*(?:\r?\n|$)/, '')
    .trim();
}

export async function readLearningRules(vault: Vault): Promise<string> {
  const file = vault.getFileByPath(LEARNING_RULES_PATH);
  return file ? activeRules(await vault.read(file)) : '';
}

export async function saveLearningRule(vault: Vault, text: string): Promise<void> {
  const rule = text.trim().replace(/\r\n?/g, '\n');
  if (!rule) throw Error('请先填写想保留的学习约定。');
  const entry = '- ' + rule.replace(/\n/g, '\n  ');
  let file = vault.getFileByPath(LEARNING_RULES_PATH);
  if (!file) file = await createRulesFile(vault, heading + '\n\n' + entry + '\n');

  const contains = (markdown: string) =>
    ('\n' + activeRules(markdown).replace(/\r\n?/g, '\n') + '\n').includes('\n' + entry + '\n');
  if (contains(await vault.read(file))) return;
  await vault.process(file, current => {
    if (contains(current)) return current;
    const newline = current.includes('\r\n') ? '\r\n' : '\n';
    const separator = current && !current.endsWith('\n') ? newline : '';
    return current + separator + entry.replace(/\n/g, newline) + newline;
  });
}

export async function openLearningRules(app: App): Promise<void> {
  const file = app.vault.getFileByPath(LEARNING_RULES_PATH) ??
    await createRulesFile(app.vault, heading + '\n\n');
  const opened = app.workspace.getLeavesOfType('markdown')
    .find(leaf => leaf.getViewState().state?.file === file.path);
  if (opened) await app.workspace.revealLeaf(opened);
  else await app.workspace.getLeaf('tab').openFile(file);
}
