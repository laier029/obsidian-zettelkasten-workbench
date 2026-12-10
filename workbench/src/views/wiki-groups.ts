import type {EvidenceRead} from '../../../learning-agent/semantic-comparison.mjs';

export interface WikiGroup {question:string;ids:string[]}

/** R1, R2, ... belong only to this batch. Link to the corresponding local card after checking the receipt. */
export function readWikiGroups(json:string, ids:string[], coverage:EvidenceRead[]):WikiGroup[]{
  const groups=JSON.parse(json.trim().replace(/^`{3}(?:json)?\s*/i,'').replace(/\s*`{3}$/,''));
  if(!Array.isArray(groups))throw Error('分组格式无法读取，可使用全部观点列表。');
  const read=new Set(coverage.filter(row=>row.complete).map(row=>row.id));
  const remaining=new Map(ids.map((id,i)=>['R'+(i+1),id] as const).filter(([ref])=>read.has(ref)));
  const result:WikiGroup[]=[];
  for(const group of groups){
    if(typeof group?.question!=='string'||!group.question.trim()||!Array.isArray(group.ids))continue;
    const saved:string[]=[];
    for(const ref of group.ids){
      const id=remaining.get(ref);
      if(id){saved.push(id);remaining.delete(ref);}
    }
    if(saved.length)result.push({question:group.question.trim(),ids:saved});
  }
  return result;
}

/** Only group records supplied by the reader. Preserve the ungrouped tail. */
export function completeGroups(ids:string[], groups:WikiGroup[]):WikiGroup[] {
  const left=new Set(ids);
  const result:WikiGroup[]=[];
  for(const group of groups) {
    if(!group.question?.trim() || !Array.isArray(group.ids))continue;
    const accepted=group.ids.filter(id=>left.delete(id));
    if(accepted.length)result.push({question:group.question.trim(),ids:accepted});
  }
  if(left.size)result.push({question:"尚未归组",ids:[...left]});
  return result;
}
