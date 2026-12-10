// Frozen, fully synthetic transfer cases. Independent of the trial vault and its course material.
import {stableId} from '../../learning-agent/core.mjs';

const notes = [
  ['wall','墙边的掌声','我在同一位置重复拍手才听清回响。','第二次拍手仍在窗边进行。'],
  ['curtain','挂上窗帘','厚帘只改变了这个房间的一部分反射。','两次录音都关闭了走廊的门。'],
  ['near','近讲观察','嘴到话筒的距离也会影响结果。','第一段录音距离为十厘米。'],
  ['stand','稳定支架','我要固定支架再调收音距离。','录音时支架底座贴在蓝色标记上。'],
  ['distractor','另一间录音室','相同的距离也可能听到不同的回音。','另一间录音室里也使用了蓝色胶带。'],
];
const id = key => stableId('N','acoustics-fixture/' + key);
const cardSpecs = [
  ['echo','房间回声','比较同一房间的两次听感。',['wall','curtain']],
  ['mic','话筒距离','改变一个条件，再听录音差别。',['near','stand']],
];
// The expected parent/child pairs are fixture labels, never obtained by traversing a runtime card.
const expected = [['echo',['wall','curtain']],['mic',['near','stand']]];

export function heldoutBasisStages() {
  const questions = [
    '《房间回声》和《话筒距离》各自依据哪两条阅读记录？请分开列出可打开的引用，并逐字保留本人思考和原文摘录。',
    '把刚才那两张卡现在实际采用的依据再对照一次。每条仍给可打开的编号，读者原话和资料摘录都请照录。',
  ];
  return questions.map((question, round) => {
    const children = notes.map(([key,title,firstText,firstQuote]) => {
      const edited = round === 1 && key === 'near';
      const text = edited ? '重新测量后，我把近讲那次的距离纠正为十二厘米。' : firstText;
      const quote = edited ? '核对标尺后的距离为十二厘米。' : firstQuote;
      const path = '合成录音笔记/读书记录.md';
      return {id:id(key),kind:'literature',title,text,quotes:[quote],basis:[],origins:[],
        materialId:'acoustics',chapter:'听感观察',topics:['声音'],path,address:{path,block:key},
        version:stableId('v',text+'\n'+quote)};
    });
    const cards = cardSpecs.map(([key,title,text,keys]) => {
      const path = '合成录音笔记/'+title+'.md';
      return {id:id(key),kind:'permanent',title,text,basis:keys.map(k=>({id:id(k),label:k})),quotes:[],
        origins:[],topics:['声音'],path,address:{path,block:key},version:stableId('v',text)};
    });
    const gold = expected.map(([key,keys]) => ({
      cardId:id(key),adopted:keys.map(id),
      records:keys.map(k=>{
        const {id:recordId,text,quotes} = children.find(child=>child.id===id(k));
        return {id:recordId,text,quotes};
      })
    }));
    return {stage:round?'followup-child-edited':'named-pair',question,rows:[...children,...cards],cards,gold};
  });
}
