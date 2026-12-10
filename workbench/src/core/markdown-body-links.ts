// Offsets in the exact Markdown being staged. A cached editor index can describe a
// different revision when a single request replaces a paragraph and edits links.
export function markdownBodySyntax(text:string){
  const offsets=new Set<number>(),literals:{start:number;end:number}[]=[];
  const unfinished=(start:number)=>{literals.push({start,end:text.length});return {offsets,literals,openBlock:true};};
  const tokens=/^(?: {0,3}>[ \t]?)* {0,3}(`{3,}|~{3,})([^\r\n]*)|<!--|%%|\\[^\r\n]|`+|!?\[\[[^\[\]|\r\n]+(?:\|[^\]\r\n]*)?\]\]/gm;
  const header=/^\uFEFF?---[ \t]*\r?\n/.exec(text);
  if(header){
    const end=/^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/gm;end.lastIndex=header[0].length;
    if(!end.exec(text))return unfinished(0);
    literals.push({start:0,end:end.lastIndex});
    tokens.lastIndex=end.lastIndex;
  }
  for(let token; (token=tokens.exec(text));){
    const [part,fence,info]=token;
    if(fence && !(fence[0]==='`'&&info.includes('`'))){
      const end=new RegExp('^(?: {0,3}>[ \\t]?)* {0,3}'+fence[0]+'{'+fence.length+',}[ \\t]*\\r?$','gm');
      end.lastIndex=tokens.lastIndex;
      if(!end.exec(text))return unfinished(token.index);
      literals.push({start:token.index,end:end.lastIndex});
      tokens.lastIndex=end.lastIndex;
    }else if(part==='<!--'||part==='%%'){
      const closing=part==='<!--'?'-->':'%%',at=text.indexOf(closing,tokens.lastIndex);
      if(at<0)return unfinished(token.index);
      tokens.lastIndex=at+closing.length;
      literals.push({start:token.index,end:tokens.lastIndex});
    }else if(fence||part.startsWith('`')){
      const delimiter=fence??part;
      if(fence)tokens.lastIndex=token.index+part.indexOf(fence)+fence.length;
      const end=/`+|^[ \t]*\r?$|^ {0,3}~{3,}/gm;end.lastIndex=tokens.lastIndex;
      for(let next; (next=end.exec(text));){
        if(!next[0].startsWith('`'))break; // a code span cannot cross a paragraph boundary
        if(next[0]===delimiter){tokens.lastIndex=end.lastIndex;literals.push({start:token.index,end:end.lastIndex});break;}
      }
    }else if(part.startsWith('[['))offsets.add(token.index);
  }
  return {offsets,literals,openBlock:false};
}
