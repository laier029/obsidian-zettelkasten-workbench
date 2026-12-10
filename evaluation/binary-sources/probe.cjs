(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('仅允许合成试用库');
  const plugin=app.plugins.plugins['learning-workbench'],v=app.vault,fs=require('node:fs/promises'),p=require('node:path');
  const crypto=require('node:crypto'),key=crypto.randomUUID(),folder='合成原件回查-'+key;
  const fixture=__FIXTURE_PATH__;
  const material={id:'probe-'+key,title:'合成组',literaturePath:folder+'/Literature.md',sources:[],sections:[],topicPaths:[]};
  const owned=Object.create(plugin);owned.materials=()=>[material];
  const created=[],result={};
  const cache=v.configDir+'/learning-workbench/index-v1/'+material.id+'.json';
  if(await v.adapter.exists(cache)||v.getAbstractFileByPath(folder))throw Error('预期新建的路径已存在');
  const old='Sample group has 12 cases.',newQuote='Sample group has 19 cases.';
  const bytes=(revision,kind)=>fs.readFile(p.join(fixture,revision+'.'+kind));
  const asArray=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  try{
    await v.createFolder(folder);
    const raw='# 合成摘记\n\n用于核对原件字节。',lit=await v.create(material.literaturePath,raw);created.push(lit);
    for(const kind of ['epub','pdf']){
      const src={id:kind+'-'+key,kind,path:folder+'/原件.'+kind,title:'合成原件'};
      const fixed=Date.now()-30000,epoch=Math.floor(fixed/1000)*1000;
      const initial=await bytes('old',kind),file=await v.createBinary(src.path,asArray(initial),{mtime:epoch,ctime:epoch});created.push(file);
      material.sources=[src];
      material.sections=kind==='epub'?await plugin.adapters.get(kind).getOutline(src):[];
      plugin.indexService.invalidate(material.id);
      const index=await plugin.indexService.load(material);
      const units=index.index.allUnits().filter(u=>u.sourceId===src.id);
      if(!units[0]?.text.includes(old))throw Error('合成'+kind+'提取未读到原值。'+index.warnings.join(' '));
      const loc={...units[0].locator,quote:{exact:old}};
      const record={id:'s-'+kind,path:lit.path,kind:'literature',title:'合成组',text:'核对数字',address:{path:lit.path},
        version:crypto.createHash('sha256').update(raw).digest('hex'),basis:[],origins:[{locator:loc,precision:'selection',label:'合成原件'}],quotes:[old]};
      const reported=async(locator,quote)=>await owned.readOriginal(record.id,{...record,quotes:[quote],origins:[{...record.origins[0],locator:{...locator,quote:{exact:quote}}}]});
      const baseline=await reported(loc,old);
      const range=kind==='epub'?{...loc,cfi:'epubcfi(/6/2!/4/4,/1:0,/1:'+old.length+')'}:undefined;
      const rangeBeforeMove=range?await reported(range,old):undefined;
      const hiddenRange=range?await reported({...range,cfi:range.cfi.replace('!/4/4','!/4/2')},old):undefined;
      const malformedChapter=range?await reported({...loc,cfi:loc.cfi+'broken'},old):undefined;
      const absolute=p.join(v.adapter.getBasePath(),file.path);
      const overwrite=async revision=>{
        const b=await bytes(revision,kind);
        if(b.length!==initial.length)throw Error('合成包长度发生变化');
        await fs.writeFile(absolute,b);await fs.utimes(absolute,epoch/1000,epoch/1000);
      };
      const firstStat={mtime:file.stat.mtime,size:file.stat.size};
      await overwrite('new');
      const live=(await plugin.adapters.get(kind).getText(src)).map(u=>u.text);
      const afterOld=await reported(loc,old),afterNew=await reported(loc,newQuote);
      result[kind]={baseline,afterOld,afterNew,sameStat:firstStat.mtime===file.stat.mtime&&firstStat.size===file.stat.size,
        freshFirstHasOld:live[0].includes(old),freshFirstHasNew:live[0].includes(newQuote),freshSecondHasOld:live[1]?.includes(old)};
      if(kind==='pdf'){
        result.pdf.otherPage=await reported({...loc,page:2},old);
        result.pdf.invalidPage=await reported({...loc,page:3},old);
        await overwrite('blank');result.pdf.blank=await reported(loc,old);
      }else{
        result.epub.cfi=loc.cfi;result.epub.other=units[1].locator.cfi;
        result.epub.conflictingLocator=await reported({...units[1].locator,spineIndex:0},newQuote);
        const {spineHref,...legacy}=loc;
        result.epub.legacyNew=await reported(legacy,newQuote);
        await overwrite('reordered');result.epub.afterReorder=await reported(loc,old);
        result.epub.legacyReorder=await reported(legacy,old);
        await overwrite('moved');
        Object.assign(result.epub,{rangeBeforeMove,hiddenRange,malformedChapter});
        result.epub.rangeAfterMove=await reported(range,old);
        result.epub.chapterAfterMove=await reported(loc,old);
        material.sections=[];
        result.epub.uncorroboratedLegacy=await reported(legacy,old);
      }
    }
    return result;
  }finally{
    plugin.indexService.invalidate(material.id);
    if(await v.adapter.exists(cache))await v.adapter.remove(cache);
    for(const f of created.reverse())if(f.parent?.path===folder)await app.fileManager.trashFile(f);
    const dir=v.getFolderByPath(folder);if(dir&&!dir.children.length)await app.fileManager.trashFile(dir);
  }
})()
