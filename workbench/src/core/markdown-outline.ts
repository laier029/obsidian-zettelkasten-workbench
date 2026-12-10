import type { MaterialSection } from "./types";
import { markdownBodySyntax } from "./markdown-body-links";

// Use editor (LF) coordinates even before the vault's metadata cache is ready.
export function markdownHeadings(raw:string){
  const text=raw.replace(/\r\n?/g,'\n'),lines=text.split('\n'),{literals}=markdownBodySyntax(text);
  const headings=[];
  let offset=0,literal=0,atxIndex=0,otherIndex=0;
  for(let line=0;line<lines.length;line++){
    const row=lines[line],start=offset;
    offset+=row.length+1;
    // Keep existing :hN links when old outlines counted a fenced example as a heading.
    const numbered=/^#{1,6}[ \t]+\S/.test(row);
    if(numbered)atxIndex++;
    while(literals[literal]&&literals[literal].end<=start)literal++;
    if(literals[literal]?.start<=start)continue;
    const atx=/^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(row);
    const setext=!atx && /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[line+1]??'');
    if(!atx&&(!setext||!row.trim()||/^(?: {4}|\t| {0,3}(?:>|[-*+] |[0-9]+[.)] |[-=*_\x60~#]+[ \t]*$))/.test(row)))continue;
    const heading=(atx?.[2]??row).trim();
    if(!heading)continue;
    const level=atx?atx[1].length:setext&&setext[1][0]==='='?1:2;
    headings.push({heading,level,key:numbered?'h'+atxIndex:'s'+(++otherIndex),
      position:{start:{line,offset:start},end:{line:line+(atx?0:1)}}});
  }
  return headings;
}

export function markdownHeadingAt(content:string,offset:number){
  const headings=markdownHeadings(content);
  const current=headings.reverse().find(h=>h.position.start.offset<=offset);
  return current&&{title:current.heading,unique:!headings.some(h=>h!==current&&h.heading===current.heading)};
}

export function outlineFromMarkdown(content: string, sourceId: string): MaterialSection[] {
  const sections:MaterialSection[]=markdownHeadings(content).map(({heading,level,key,position},order)=>({
    id:sourceId+':'+key,sourceId,title:heading,level,order,start:{kind:'markdown',offset:position.start.offset,heading}
  }));
  const hasSingleDocumentTitle = sections.length > 1 && sections[0].level === 1 && sections.filter((section) => section.level === 1).length === 1;
  return hasSingleDocumentTitle
    ? sections.slice(1).map((section, order) => ({ ...section, level: Math.max(1, section.level - 1), order }))
    : sections;
}
