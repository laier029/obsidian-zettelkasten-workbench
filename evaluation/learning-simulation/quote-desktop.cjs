(async () => {
  const vault = app.vault, workspace = app.workspace;
  if (vault.getName() !== 'trial-vault') throw Error('此核验仅在 trial-vault 运行。');
  const wb = app.plugins.plugins['learning-workbench'];
  const folder = '逐句回跳模拟-' + crypto.randomUUID();
  const quoteA = '甲组清单在周一登记了十二个样本。';
  const currentA = '甲组清单在周一登记了十七个样本。';
  const quoteB = '乙组核对时使用的是白色登记表。';
  const ownTabs = [], ownFiles = [], initial = workspace.activeLeaf;
  async function tab() { const leaf = workspace.getLeaf('tab'); ownTabs.push(leaf); return leaf; }
  async function file(name, text) {
    const created = await vault.create(folder + '/' + name + '.md', text);
    ownFiles.push(created);
    return created;
  }
  async function until(check, label) {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(label);
  }
  const result = {clicks: []};
  try {
    await vault.createFolder(folder);
    const a = await file('甲材料', '# 甲材料\n\n## 导读\n\n' + quoteA + '\n\n## 甲组\n\n' + currentA + '\n');
    const b = await file('乙材料', '# 乙材料\n\n## 导读\n\n另一种登记习惯。\n\n## 乙组\n\n' + quoteB + ' ^b-row\n');
    const memo = await file('Literature', '# 观察记录 · Literature\n\n## 两组\n\n<!-- learning-entry:ann-demo -->\n\n我想比较两组。\n\n^ann-demo\n\n> [!quote]- 原文与出处 · 2 条\n> ' + quoteA + '\n> [[' + a.path + '#甲组]]\n>\n> ' + quoteB + '\n> [[' + b.path + '#^b-row]]\n>\n');
    await until(() => app.metadataCache.getFileCache(a)?.headings?.length === 3 && app.metadataCache.getFileCache(b)?.blocks?.['b-row'], '原材料未进入 Obsidian 索引。');
    const entry = await until(async () => (await wb.vaultRecall()).find(r => r.path === memo.path && r.origins.length === 2), '试用库里未读到两条模拟出处。');
    const report = await wb.readOriginalReport(entry.id, entry);
    if (JSON.stringify(report.quoteCheck) !== '{"total":2,"verifiedAt":[0,2]}' || report.originals.length !== 1 || report.originals[0] !== quoteB) throw Error('逐句核对结果有误。' + JSON.stringify(report));
    result.check = report.quoteCheck;
    // Existing source tabs keep the editor mode explicit without changing user preferences.
    for (const source of [a, b]) {
      const leaf = await tab();
      await leaf.openFile(source, {state: {mode: 'source'}});
    }
    const chat = await tab();
    await chat.setViewState({type: 'learning-workbench-chat', active: true});
    const trace = {read: [entry], searches: [], originals: [{id: entry.id, status: 'verified', excerpts: report.originals, quoteCheck: report.quoteCheck}]};
    for (const [i, target] of [a, b].entries()) {
      await workspace.revealLeaf(chat);
      workspace.setActiveLeaf(chat, {focus: true});
      const reply = chat.view.contentEl.createDiv();
      chat.view.showNotebook(reply, trace);
      const prefix = i ? '第 2 条 · 已核实' : '第 1 条 · 本轮未核实';
      const button = [...reply.querySelectorAll('button')].find(el => el.textContent.startsWith(prefix));
      if (!button?.isConnected || !button.getClientRects().length) throw Error('真实对话中找不到可见的逐句回执：' + prefix);
      button.click();
      await until(() => !button.disabled && workspace.activeLeaf?.view.file?.path === target.path, '未从聊天打开' + target.basename);
      const view = workspace.activeLeaf.view, editor = view.editor;
      const cursor = editor.getCursor('from');
      const click = {label: button.textContent, file: view.file.name, mode: view.getMode(), line: cursor.line + 1, currentLine: editor.getLine(cursor.line), selected: editor.getSelection()};
      result.clicks.push(click);
      reply.remove();
      if (click.mode !== 'source' || (i ? click.selected !== quoteB : (click.currentLine !== '## 甲组' || click.selected !== ''))) throw Error('实际编辑器落点有误：' + JSON.stringify(click));
    }
  } finally {
    for (const leaf of ownTabs.reverse()) leaf.detach();
    if (initial?.view) await workspace.revealLeaf(initial);
    for (const f of ownFiles.reverse()) if (f.parent?.path === folder) await app.fileManager.trashFile(f);
    const dir = vault.getFolderByPath(folder);
    if (dir && !dir.children.length) await app.fileManager.trashFile(dir);
    result.cleaned = !vault.getAbstractFileByPath(folder);
  }
  if (!result.cleaned) throw Error('临时材料尚未清理。');
  return result;
})()
