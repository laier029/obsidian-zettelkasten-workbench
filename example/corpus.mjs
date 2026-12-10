// All instructional figures and learner quotations are original, fictional examples.
export const readings=[
 {id:'inventory',title:'库存试点',section:'试点记录',paragraphs:[
 '2025年春季，甲店整体缺货率为12%。2025年春季，甲店高价组缺货率为18%。',
 '2025年夏季，甲店整体缺货率为8%。2025年夏季，甲店高价组缺货率为21%。',
 '2025年夏季，甲店标准组的安全库存为24件。2025年夏季，乙店标准组的安全库存为12件。'],
 thought:'我想知道总体缺货率改善时，高价值商品的风险为什么反而上升。'},
 {id:'forecast',title:'预测评估',section:'误差与代价',paragraphs:[
 '2025年验证期，基础模型平均绝对误差为12件。2025年验证期，新模型平均绝对误差为9件。',
 '2025年验证期，新模型在促销周的平均绝对误差为16件。2025年验证期，新模型在常规周的平均绝对误差为8件。'],
 thought:'平均指标会遮住少数严重错误，必须分组检查风险。'},
 {id:'service',title:'服务台观察',section:'分组与口径',paragraphs:[
 '第一轮观察，夜班响应中位数为12分钟。第二轮观察，夜班响应中位数为9分钟。',
 '第二轮观察，白班响应中位数为9秒。第二轮观察，白班人工复核率为12%。'],
 thought:'单位会改变比较的意义；只看相同的数字会误以为效果相同。'},
 {id:'sampling',title:'抽样札记',section:'抽样范围',paragraphs:['便利抽样只记录了愿意回复的参与者。'],thought:'观察窗口过短，样本扩大也未必能消除选择偏差。'},
 {id:'cost',title:'决策代价',section:'评价',paragraphs:['同样数量的错误，在不同业务中可能带来截然不同的损失。'],thought:'预测准确度和实际决策成本可能朝不同方向变化。'},
 {id:'time',title:'时间序列阅读',section:'验证方法',paragraphs:['按时间顺序划分训练与验证才能模拟上线后的预测。'],thought:'未来信息泄漏会让回测成绩虚高。'},
 {id:'retrieval',title:'检索实验',section:'证据',paragraphs:['相关标题不能保证引用段落支持结论。'],thought:'找到同主题文章以后，还要核对具体引文能否支持结论。'}];

export function publicFiles(){
  return Object.fromEntries(readings.map(r=>[r.id+'.md','# '+r.title+'\n'+r.paragraphs.join('\n')+'\n我的观点：'+r.thought+' ^ann-'+r.id+'\n']));
}
export function snapshot(materialId,mode,question){
  const r=readings.find(r=>r.id===materialId);
  return {materialId,mode,question,evidence:r.paragraphs.map((text,i)=>({id:r.id+'-'+i,text,label:r.title+' · '+r.section})),
    views:readings.map(r=>({id:'ann-'+r.id,materialId:r.id,text:r.thought,path:'10 资料/'+r.title+'/Literature.md',anchored:true}))};
}
