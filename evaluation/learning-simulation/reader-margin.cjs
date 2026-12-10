(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('仅试用库');
  const wb=app.plugins.plugins['learning-workbench'],id='test-margin-'+crypto.randomUUID(),v=app.vault;
  const original=wb.store.findByPath,own=Object.hasOwn(wb.store,'findByPath'),previous=app.workspace.activeLeaf,wait=ms=>new Promise(r=>setTimeout(r,ms));
  let folder,leaf,source,lit,m,custom;
  const raw='# 合成测试\n\n课后核对。 ^verify\n';
  try{
    folder=await v.createFolder(id);source=await v.create(id+'/原件.md',raw);
    const loc={kind:'markdown',path:source.path,sourceId:id,block:'verify',quote:{exact:'课后核对。'},startOffset:0,endOffset:0};
    const encoded=Buffer.from(JSON.stringify(loc)).toString('base64url');
    lit=await v.create(id+'/Literature.md','# Literature\n\n## 观察\n\n<!-- learning-entry:entry-one -->\n\n这是一条合成的批注。\n\n^entry-one\n\n<!-- lw-origin:'+encoded+' -->\n');
    leaf=app.workspace.getLeaf('tab');await leaf.openFile(source,{state:{mode:'source'}});
    for(let i=0;i<80&&!app.metadataCache.getFileCache(source)?.blocks?.verify;i++)await wait(50);
    const first=app.metadataCache.getFileCache(source);if(!first?.blocks?.verify)throw Error('缺少原生文档块');
    const src={id,kind:'markdown',path:source.path,title:'合成原件'};
    const material={id,title:'受控右栏',sources:[src],sections:[],literaturePath:lit.path,topicPaths:[]};
    wb.store.findByPath=function(path){return path===source.path?{material,source:src}:original.call(this,path);};
    wb.syncMargins();m=wb.margins.get(leaf);
    if(!m)throw Error('没有阅读右栏');
    await m.refresh();if(m.cards.length!==1||m.cards[0].locations.length!==1)throw Error('合成定位未被解析');
    const locator=m.cards[0].locations[0];
    let native=m.app.metadataCache,current={...first,blocks:{}};
    custom=Object.create(native);custom.getFileCache=f=>f===source?current:native.getFileCache(f);
    const fake=Object.create(m.app);Object.defineProperty(fake,'metadataCache',{value:custom});m.app=fake;
    let attempts=0;const set=m.offsets.set.bind(m.offsets);m.offsets.set=(k,v)=>{if(k===locator)attempts++;return set(k,v);};
    m.offsets.clear();for(let i=0;i<20;i++)m.layout();
    const missingAttempts=attempts,missing=m.offsets.get(locator)===undefined;
    native.trigger('changed',lit,await v.read(lit),native.getFileCache(lit));
    m.layout();const unrelatedAttempts=attempts-missingAttempts;
    current=first;native.trigger('changed',source,raw,first);
    m.layout();const recovered=m.offsets.get(locator)===raw.indexOf('课后核对。');
    const before=attempts;for(let i=0;i<20;i++)m.layout();
    const stableAttempts=attempts-before;
    current={...first,blocks:{}};
    native.trigger('changed',source,raw,current);m.layout();const vanished=m.offsets.get(locator)===undefined;
    current=first;native.trigger('changed',source,raw,current);m.layout();const restored=m.offsets.get(locator)===raw.indexOf('课后核对。');
    const shifted='提前一行。\n'+raw;
    leaf.view.editor.setValue(shifted);m.layout();const staleCleared=m.offsets.get(locator)===undefined;
    const b=first.blocks.verify;
    const shift=point=>({...point,line:point.line+1,offset:point.offset+'提前一行。\n'.length});
    current={...first,blocks:{verify:{...b,position:{start:shift(b.position.start),end:shift(b.position.end)}}}};
    native.trigger('changed',source,shifted,current);m.layout();
    const newPosition=m.offsets.get(locator)===shifted.indexOf('课后核对。');
    const result={missingAttempts,unrelatedAttempts,stableAttempts,missing,recovered,vanished,restored,staleCleared,newPosition};
    if(missingAttempts!==1||unrelatedAttempts!==0||stableAttempts!==0||!missing||!recovered||!vanished||!restored||!staleCleared||!newPosition)
      throw Error('阅读边注定位计数或恢复错误 '+JSON.stringify(result));
    return result;
  }finally{
    if(own)wb.store.findByPath=original;else delete wb.store.findByPath;
    if(m)m.app=app;if(leaf){leaf.detach();wb.syncMargins();}
    if(previous?.view.containerEl.isConnected)app.workspace.setActiveLeaf(previous,{focus:false});
    if(folder)await app.fileManager.trashFile(folder);
  }
})()
