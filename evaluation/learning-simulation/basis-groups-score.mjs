// Grade what the reader sees independently of the tool events and runtime validator.
export function scoreBasisGroups(answer,gold) {
  const sections=String(answer).split(/(?=^ {0,3}#{1,6}\s)/m);
  const parents=new Set(gold.map(g=>g.cardId));
  const groups=new Map();
  let unexpected=false;
  for(const section of sections){
    const [heading,...lines]=section.split(/\r?\n/);
    const parentIds=heading?.match(/\bN-[a-f0-9]+\b/g)??[];
    const title=heading.replace(/^ {0,3}#{1,6}\s+/, '').replace(/^\d+[.)、]\s*/,'')
      .replace(/[[(（]?\bN-[a-f0-9]+\b[\])）]?/g,'').trim().replace(/^《(.*)》$/,'$1');
    const matches=gold.filter(g=>g.title===title);
    const id=parentIds.length===1?parentIds[0]:!parentIds.length&&matches.length===1?matches[0].cardId:undefined;
    if(!/^ {0,3}#{1,6}\s/.test(heading) || !parents.has(id) || (matches.length===1 && matches[0].cardId!==id)){
      if(/\bN-[a-f0-9]+\b/.test(section))unexpected=true;
      continue;
    }
    const body=lines.join('\n');
    if(groups.has(id))unexpected=true;
    groups.set(id,{body,explicit:parentIds.length===1,ids:new Set(body.match(/\bN-[a-f0-9]+\b/g)??[])});
  }
  const cards=gold.map(g=>{
    const group=groups.get(g.cardId), adopted=new Set(g.adopted);
    const exact=!!group && adopted.size===group.ids.size && g.adopted.every(id=>group.ids.has(id));
    // A quote under a sibling ID does not count. Link coverage alone would
    // miss both a thought/quote swap and a swap of two children's excerpts.
    const records=new Map();
    if(group && g.records){
      const citations=[...group.body.matchAll(/\[(N-[a-f0-9]+)\]/g)];
      for(const [i,match] of citations.entries()){
        const body=group.body.slice(match.index+match[0].length,citations[i+1]?.index??group.body.length);
        if(records.has(match[1]))unexpected=true;
        records.set(match[1],body);
      }
    }
    const textExact=!!group && (g.records??[]).every(({id,text,quotes})=>{
      const part=records.get(id);
      if(part===undefined)return false;
      // Tolerate Markdown emphasis, full/half-width colons and surrounding
      // quote marks; the quoted characters themselves must match verbatim.
      const labels=[...part.matchAll(/(?:本人(?:思考|记录)|读者记录|我的记录|已存摘录|摘录|原话|原句)(?:\s*[（(][^\n)）]*[）)])?[*_]*\s*[：:]\s*[*_]*/g)];
      const thoughts=[],excerpts=[];
      for(const [i,label] of labels.entries()){
        const value=part.slice(label.index+label[0].length,labels[i+1]?.index??part.length);
        if(/本人|读者|我的/.test(label[0]))thoughts.push(value);else excerpts.push(value);
      }
      const correctThought=text ? thoughts.some(line=>line.includes(text)) :
        thoughts.every(line=>/^[\s“"'*]*(?:无|空|纯摘录|仅[有为]?原文|没有|未(?:写|记录)|（无|\(无)/.test(line));
      return correctThought && quotes.every(quote=>excerpts.some(line=>line.includes(quote)));
    });
    return {cardId:g.cardId,explicitParent:group?.explicit??false,exact,textExact};
  });
  const passed=!unexpected&&cards.every(c=>c.exact&&c.textExact);
  return {cards,unexpected,passed,explicitParentPass:passed&&cards.every(c=>c.explicitParent)};
}

// Post-hoc UI compatibility audit, reported alongside the frozen strict
// score. The chat renderer also recognizes bare 16-hex IDs when a read
// supplies their addresses. Normalize notation only, not excerpt characters.
export function scoreVisibleCitations(answer,gold) {
  const canonical=String(answer).split(/\r?\n/).map(line=>{
    if(/^ {0,3}#{1,6}\s/.test(line))return line;
    return line.replace(/(?<!\[)\b(N-[a-f0-9]{16})\b(?!\])/g,'[$1]')
      .replace(/(?:读者原话|读者思考)(?=[*_]*\s*[：:])/g,'本人记录')
      .replace(/(?:资料摘录|原文摘录)(?=[*_]*\s*[：:])/g,'已存摘录');
  }).join('\n');
  return scoreBasisGroups(canonical,gold);
}
