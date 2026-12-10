(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('仅用于 trial-vault。');
  const type='learning-workbench-permanent',base=app.viewRegistry.getViewCreatorByType(type)(app.workspace.activeLeaf);
  const view=Object.create(Object.getPrototypeOf(base)),wb=Object.create(app.plugins.plugins['learning-workbench']),store=new Map();
  const truth=(ok,label)=>{if(!ok)throw Error(label);};
  view.app={loadLocalStorage:key=>store.get(key),saveLocalStorage:(key,v)=>store.set(key,v)};
  view.topic='公开模拟';view.visible=true;view.revision=1;view.loading=0;view.groups=new Map();
  const cards=Array.from({length:49},(_,i)=>({id:'sim-'+i,kind:'permanent',title:'合成初稿 '+i,text:'课堂问题 '+i,address:{path:'demo-'+i+'.md'}}));
  let records=cards,release,started;const start=new Promise(r=>started=r),waiting=new Promise(r=>release=r),batches=[];
  wb.readWithDsh=async(_q,rows,signal)=>{
    batches.push({count:rows.length,signal});if(batches.length===1){started();await waiting;}
    return {answer:'[]',read:[],evidenceCoverage:[]};
  };
  view.current=()=>records;view.host=wb;
  const page=()=>document.createElement('div'),first=page();
  view.wiki(first,view.revision);const run=first.querySelector('button').onclick();await start;
  await view.onClose();release();await run;
  const stopped={batches:batches.map(batch=>batch.count),aborted:batches[0].signal.aborted,cacheWrites:store.size};

  view.visible=true;view.revision=2;records=[cards[0]];
  let finishOld,oldStarted;const oldReady=new Promise(r=>oldStarted=r);
  view.host={groupIdeas:async rows=>{
    if(rows[0].title===cards[0].title){oldStarted();await new Promise(r=>finishOld=r);}
    return [{question:rows[0].title,ids:[rows[0].id]}];
  }};
  const old=page();view.wiki(old,view.revision);const pending=old.querySelector('button').onclick();await oldReady;
  records=[{...cards[0],title:'修订后的问题'}];view.revision++;
  const fresh=page();view.wiki(fresh,view.revision);await fresh.querySelector('button').onclick();finishOld();await pending;
  const reopened=page();view.wiki(reopened,view.revision);
  const persisted=[...store.values()][0],current=reopened.querySelector('h2')?.textContent;
  const report={stopped,current,keyContainsBody:persisted.key.includes(cards[0].text)};
  truth(stopped.batches.length===1&&stopped.aborted&&!stopped.cacheWrites,'离开 Wiki 后仍处理后续卡片。'+JSON.stringify(report));
  truth(current==='修订后的问题'&&!report.keyContainsBody,'缓存未保留当前观点分组。'+JSON.stringify(report));
  return report;
})()
