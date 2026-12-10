import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {apply} from '../../learning-agent/plugin.mjs';
import {SemanticDiscovery} from '../../learning-agent/semantic.mjs';
import d2l from '../../example/learning-simulation/d2l.mjs';
import google from '../../example/learning-simulation/google.mjs';

// Freeze the sources, target IDs, paraphrases and placement before comparing rankings.
const topic='主题/机器学习评估.md';
const additions={
  'ann-google-05':'我会先把信件大小写、落款和空格统一，再给每封信算哈希摘要。同一个摘要放进同一组。',
  'ann-d2l-12':'我想把转载的上游地址画成一棵树，沿着父节点回去找最早的现场记者。这样可以分清原始消息与转述。',
  'ann-d2l-09':'按类别分层抽取子集可以让每一折都保留少数类，这样不会有某一折完全没有阳性病例。',
};
const cases=[
  ['tail-mail','信件格式不一致，用什么办法把相同的内容登记成同一个指纹？','ann-google-05'],
  ['tail-news','多篇报道互相抄录，怎样还原第一手消息从哪位目击者传来？','ann-d2l-12'],
  ['tail-quote','轮流留出验证时，怎样避免某一批完全找不到患病者？','ann-d2l-09'],
  ['head-mail','两份清单的编号没重合，可电邮正文抄了一遍，怎么比对？','ann-google-05'],
  ['head-news','一件事被转发许多次，如何避免把消息条数当成独立的证据？','ann-d2l-12'],
  ['head-quote','在交叉验证里，原有训练实例应该切成怎样的几组？','ann-d2l-09'],
  ['short-scale','开发环境的特征与上线输入该怎样使用相同的单位？','ann-google-11'],
  ['short-coin','多掷几轮硬币，先前的多数那面能预测下一次结果吗？','ann-d2l-04'],
];
const root=fileURLToPath(new URL('../../',import.meta.url));
const base=[d2l,google].flatMap(src=>src.notes.map(n=>({id:n.id,kind:'literature',title:src.title,
  chapter:src.sections.find(s=>s.id===n.section).title,text:n.thought,quotes:[n.excerpt],
  materialId:src.id,address:{materialId:src.id,entryId:n.id},topics:[topic]})));
assert.equal(base.length,24);
const noteSet=placement=>base.map(note=>{
  const end=additions[note.id];
  if(!end)return note;
  const head=note.text||note.quotes[0];
  const intro='读到这里先把前面的记录重看一次，再对照这一章的上下文。';
  const repeated=Array(20).fill(head+' '+intro);
  const text=placement==='short' ? head+'\n\n'+end :
    placement==='unbroken' ? repeated.join('')+end :
    repeated.join('\n')+'\n\n'+end+(placement==='postscript'?'\n明天再读。':'');
  // Querying the thoughts must not vectorize a borrowed quote attached to an authored record.
  return note.text?{...note,text,quotes:[...note.quotes,additions['ann-d2l-09']]}:{...note,quotes:[text]};
});

const directory=await mkdtemp(join(tmpdir(),'learning-semantic-length-'));
const cacheDirectory=join(directory,'semantic');
try{
  let projectRoot=root;
  // Run the same registered tool and identical model with only the second vector disabled.
  if(process.argv.includes('--baseline')){
    projectRoot=join(directory,'baseline');
    await mkdir(join(projectRoot,'scripts'),{recursive:true});
    await mkdir(join(projectRoot,'.local'));
    await symlink(join(root,'.local','semantic'),join(projectRoot,'.local','semantic'),'dir');
    await writeFile(join(projectRoot,'scripts','semantic-worker.py'),
      "import runpy,json\nmain=runpy.run_path("+JSON.stringify(join(root,'scripts','semantic-worker.py'))+")['main']\n"+
      "main.__globals__['search_tails']=lambda docs, directory: {}\nprint(json.dumps(main(),allow_nan=False))\n");
  }
  const results=[];
  for(const placement of ['short','long',...(process.argv.includes('--layout-check')?['unbroken','postscript']:[])]){
    const dir=join(directory,placement);await mkdir(dir);
    const notes=noteSet(placement), noteFile=join(dir,'notes.json');
    await writeFile(noteFile,JSON.stringify(notes));await writeFile(join(dir,'context.json'),'{}');
    const registered=new Map(),service=new SemanticDiscovery({projectRoot,cacheDirectory});
    apply({tools:{register:tool=>registered.set(tool.name,tool)}},{directory:dir,projectRoot,semanticCache:cacheDirectory,noteFile,evidenceOnly:true});
    for(const [id,query,gold] of cases){
      if(['unbroken','postscript'].includes(placement)&&!id.startsWith('tail-'))continue;
      const args={kind:'literature',topic,query};
      const response=JSON.parse(await registered.get('learning_search_notes').execute(args));
      assert.equal(response.mode,'semantic','此对照要求本机已安装 E5');
      const raw=await service.search(notes,{query,topic,scope:'all',limit:20});
      assert.equal(raw.mode,'semantic');
      const candidates=response.matches.map(hit=>hit.id);
      const vectorRank=raw.hits.findIndex(hit=>hit.id===gold)+1;
      results.push({placement,id,query,gold,toolRank:candidates.includes(gold)?candidates.indexOf(gold)+1:null,
        candidates,vectorRank:vectorRank||null,vectorCandidates:raw.hits.map(hit=>hit.id)});
    }
  }
  if(process.argv.includes('--check')){
    const file=process.argv.includes('--baseline')?'long-semantic-baseline.json':'long-semantic-results.json';
    const frozen=JSON.parse(await readFile(new URL(file,import.meta.url)));
    const ranks=rows=>rows.map(({placement,id,toolRank,vectorRank})=>[placement,id,toolRank,vectorRank]);
    assert.deepEqual(ranks(results),ranks(frozen.results.slice(0,results.length)));
  }
  console.log(JSON.stringify({model:'multilingual-e5-small:761b726',pool:base.length,toolDepth:3,diagnosticVectorDepth:20,results},null,2));
}finally{await rm(directory,{recursive:true,force:true});}
