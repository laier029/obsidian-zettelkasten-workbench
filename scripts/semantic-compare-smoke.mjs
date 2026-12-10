// Only synthetic teaching text enters this optional live check. No vault files are read.
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runTurn} from '../learning-agent/runtime.mjs';
import {comparisonDocument,comparisonPrompt,parseComparison} from '../learning-agent/semantic-comparison.mjs';

const pairs=[
  [{text:'我的预测是，就同一张蓝纸而言，只要灯光更亮，我就一定先看到上面的白点。',quotes:['观察记录']},
   {text:'刚才在同一张蓝纸和同一盏灯前，调亮灯光后，我先注意到的是黑点。',quotes:[]}],
  [{text:'我想给玩具柜每层隔板画一个三角形，方便在教室里定位它。',quotes:[]},
   {text:'',quotes:['夜空里三颗星在照片上看起来构成了三角形。']}],
];
const directory=await mkdtemp(join(tmpdir(),'semantic-comparison-fixture-'));
try {
  for(const [index, pair] of pairs.entries()) {
    const documents=pair.map(row=>comparisonDocument(row,['虚构章节']));
    const evidence=documents.map((doc,i)=>({id:'R'+(i+1),label:'虚构教学材料 '+(i+1),text:doc.text}));
    const tools=[];
    const out=await runTurn({mode:'chat',chatId:'comparison-'+index,question:comparisonPrompt(pair),evidence,requireAllEvidence:true},
      {directory,fresh:true,onTool:name=>tools.push(name)});
    if(!evidence.every(item=>out.read?.includes(item.id)))throw Error('Gemini 未查阅两边的虚构材料');
    console.log(JSON.stringify({index,read:out.read,tools,display:parseComparison(out.answer,documents,out.evidenceCoverage)}));
  }
} finally {await rm(directory,{recursive:true,force:true});}
