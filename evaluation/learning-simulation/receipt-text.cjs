(async()=>{
  if(app.vault.getName()!=='trial-vault')throw Error('此回执核验仅用于试用库。');
  const type='learning-workbench-chat',view=app.viewRegistry.getViewCreatorByType(type)(app.workspace.activeLeaf);
  const text='前文属本人阅读时的记录。'.repeat(24)+'核对号甲，仍写作“开发用”。';
  const quote='作者的原句，和读者判断分开。',other='另一次留下的原句。';
  const note={id:'N-aaaaaaaaaaaaaaaa',kind:'literature',title:'公开合成课堂记录',text,
    partial:true,quotes:[quote,other],origins:[],basis:[],path:'合成.md',address:{path:'合成.md'}};
  const panel=document.createElement('div');
  view.showNotebook(panel,{read:[note],searches:[]});
  const [thought,sources]=panel.querySelectorAll('details');
  if(!thought||!sources||thought.open||sources.open)throw Error('长记录或摘录没有折叠。');
  thought.querySelector('summary').click();sources.querySelector('summary').click();
  const thoughtExact=thought.querySelector('p')?.textContent===text;
  const quotesExact=[...sources.querySelectorAll('blockquote')].map(e=>e.textContent).join('\n')===[quote,other].join('\n');
  const partial=panel.textContent.includes('本轮仅读取了部分正文或摘录');
  if(!thought.open||!sources.open||!thoughtExact||!quotesExact||!partial)throw Error('展开后的记录与收到的文字不一致。');
  return {thoughtExact,quotesExact,partial,storedQuotes:2};
})()
