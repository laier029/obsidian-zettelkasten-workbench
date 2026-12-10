// In a disposable trial-vault tab, click the actual rendered [R1] citation in both Markdown modes.
(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('仅测试试用库');
  if(document.visibilityState==='hidden'){
    const remote=require('@electron/remote'),win=remote.getCurrentWindow();win.show();remote.app.focus({steal:true});win.focus();
  }
  const previous=app.workspace.activeLeaf,chat=app.plugins.plugins['learning-chat'];
  const words='原始样本分组的唯一复核句。',title='合成引文滚动-'+crypto.randomUUID();
  const paragraphs=Array.from({length:180},(_,i)=>i===145?words:'样本 '+i+'。 '+('依次核对阅读段落的位置。'.repeat(4)));
  const raw='# 合成材料\n\n'+paragraphs.join('\n\n')+'\n';
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const until=async fn=>{for(let i=0;i<120;i++){if(fn())return true;await wait(35);}return false;};
  let file,leaf,ownChat;
  try{
    file=await app.vault.create(title+'.md',raw);
    let chatView=app.workspace.getLeavesOfType('learning-workbench-chat')[0]?.view;
    if(!chatView){ownChat=app.workspace.getLeaf('tab');await ownChat.setViewState({type:'learning-workbench-chat',active:false});chatView=ownChat.view;}
    leaf=app.workspace.getLeaf('tab');await leaf.openFile(file,{state:{mode:'preview'}});await app.workspace.revealLeaf(leaf);
    const ref={id:'R1',label:title,text:words,target:{kind:'selection',locator:{kind:'markdown',sourceId:file.path,path:file.path,
      startOffset:raw.indexOf(words),endOffset:raw.indexOf(words)+words.length,quote:{exact:words}}}};
    let opened;
    const proxy=Object.create(chatView);proxy.host={openChatSource:r=>opened=chat.openChatSource(r)};
    const click=async()=>{
      const body=document.createElement('div');body.textContent='查看 [R1]';
      proxy.citationButtons(body,{refs:[ref]},new Set(['R1']),[]);
      const button=body.querySelector('button.lc-inline');if(!button)throw Error('引用未渲染');
      button.click();if(!opened)throw Error('来源按钮未调用宿主');await opened;opened=undefined;
    };
    const switchMode=async mode=>{const state=leaf.getViewState();await leaf.setViewState({...state,state:{...state.state,mode}});
      if(!await until(()=>leaf.view.getMode()===mode))throw Error('模式切换失败');};
    await switchMode('preview');
    const view=leaf.view,scroller=view.contentEl.querySelector('.markdown-preview-view');
    if(!scroller)throw Error('缺少原生预览滚动区');
    const visible=()=>{
      const para=[...scroller.querySelectorAll('p')].find(p=>p.textContent===words);
      if(!para)return false;
      const rect=para.getBoundingClientRect(),port=scroller.getBoundingClientRect();
      return port.height>0&&rect.height>0&&rect.top<port.bottom&&rect.bottom>port.top;
    };
    app.workspace.setActiveLeaf(leaf,{focus:true});
    const ready=()=>Boolean([...scroller.querySelectorAll('p')].find(p=>p.textContent.startsWith('样本 0。')))&&scroller.scrollHeight>scroller.clientHeight;
    if(!await until(ready))throw Error('原生阅读页首段未渲染，不能验证回跳');
    view.previewMode.applyScroll(0);await wait(120);
    if(visible())throw Error('夹具原本已能看到末段');
    const fromOld=view.editor.offsetToPos(raw.indexOf(words)),toOld=view.editor.offsetToPos(raw.indexOf(words)+words.length);
    const native=view.previewMode.applyScroll;
    view.previewMode.applyScroll=function(){
      view.editor.setSelection(fromOld,toOld);view.editor.scrollIntoView({from:fromOld,to:toOld},true);
    };
    let legacyVisible,legacyScroll;
    try{await click();await wait(320);legacyVisible=visible();legacyScroll=scroller.scrollTop;}
    finally{view.previewMode.applyScroll=native;}
    view.previewMode.applyScroll(0);await until(()=>scroller.scrollTop<16&&!visible());
    const before=scroller.scrollTop;await click();const previewVisible=await until(visible);
    const after=scroller.scrollTop;
    await switchMode('source');const editor=leaf.view.editor;
    editor.setCursor({line:0,ch:0});editor.scrollIntoView({from:{line:0,ch:0},to:{line:0,ch:0}},true);
    await click();const editSelected=await until(()=>editor.getSelection()===words);
    const from=editor.getCursor('from'),targetLine=raw.slice(0,raw.indexOf(words)).split('\n').length-1;
    const result={legacyVisible,legacyScroll,previewVisible,before,after,editSelected,editorLine:from.line,targetLine};
    if(!previewVisible||after<=before||!editSelected||from.line!==targetLine)throw Error('引文回跳错误 '+JSON.stringify(result));
    return result;
  }finally{
    if(leaf)leaf.detach();if(ownChat)ownChat.detach();
    if(previous?.view.containerEl.isConnected)app.workspace.setActiveLeaf(previous,{focus:false});
    if(file)await app.fileManager.trashFile(file);
  }
})()
