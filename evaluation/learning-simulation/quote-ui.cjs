(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('仅测试试用库');
  const fs=require('node:fs/promises'),assert=require('node:assert/strict');
  const fixture=JSON.parse(await fs.readFile(__QUOTE_FIXTURE__,'utf8'));
  const fileName='合成引文回查-'+crypto.randomUUID()+'.md',targetLine=4;
  const remaining=fixture.notebook,quote=fixture.note.quotes[1];
  for(const hit of remaining.searches.flatMap(s=>s.hits))hit.address.path=fileName;
  for(const q of remaining.quoteReads)q.address.path=fileName;
  let pane,file,own;
  const old=app.workspace.activeLeaf;
  try{
    file=await app.vault.create(fileName,['# 临时合成材料','','另一条摘录。','','选用的第二条摘录 ^saved-quote',quote].join('\n'));
    pane=app.workspace.getLeavesOfType('learning-workbench-chat')[0];
    if(!pane){own=app.workspace.getLeaf('tab');await own.setViewState({type:'learning-workbench-chat',active:false});pane=own;}
    const root=document.createElement('div');pane.view.showNotebook(root,remaining);
    const cards=[...root.querySelectorAll('.lc-read-note')];
    assert.equal(cards.length,2);assert.deepEqual(cards.map(c=>c.querySelector('blockquote').textContent),[quote.slice(0,1),quote.slice(-64)]);
    assert(!root.textContent.includes('本轮已回查原段'));assert(!root.textContent.includes('本人思考'));
    assert(cards.every(c=>c.textContent.includes('保存的原文摘录 2')));
    await cards[1].querySelector('button').onclick();
    const landed=app.workspace.activeLeaf;assert.equal(landed?.view.file?.path,fileName);
    const mode=landed.view.getMode(),line=mode==='source'?landed.view.editor.getCursor().line:undefined;
    if(mode==='source')assert.equal(line,targetLine);
    return {count:cards.length,preciseSlices:true,preservedAttribution:true,openedExpectedNote:true,mode,line,expectedLine:targetLine};
  }finally{
    if(file?.path===fileName){for(const leaf of app.workspace.getLeavesOfType('markdown'))if(leaf.view.file===file)leaf.detach();await app.fileManager.trashFile(file);}
    if(own)own.detach();if(old&&old.view?.containerEl?.isConnected)app.workspace.setActiveLeaf(old,{focus:false});
  }
})()
