import { Buffer } from 'node:buffer';
import { isQuoteSourceLine, readingCards } from './learning-notes';
import type { Material, SourceLocator } from './types';

// Look only inside a recorded entry. Ordinary paragraphs remain material or chapter notes.
export function readerNotes(markdown:string, material:Pick<Material,'id'|'sources'|'literaturePath'>, resolveQuoteLink?:(link:string)=>SourceLocator|undefined) {
  const cards=readingCards(markdown,material.id,material.literaturePath);
  const byLine=new Map(cards.filter(c=>c.view).map(c=>[c.view!.line,c]));
  const sections=new Map<string,string>();
  const locations=new Map<string,SourceLocator[]>();
  const bindings=new Map<string,{locator:SourceLocator;text:string}[]>();
  let quotedLines:string[]=[];
  let id:string|undefined;
  let inQuote=false;
  let thoughtEnds=-1;
  for(const [line,row] of markdown.split(/\r?\n/).entries()){
    if(line<=thoughtEnds)continue;
    const marker=/^<!-- learning-entry:([\w-]+) -->$/.exec(row);
    if(marker){id=marker[1];continue;}
    if(/^##? /.test(row))id=undefined;
    const card=byLine.get(line);
    if(card){
      id=card.id;
      if(!row.startsWith('- **')){
        thoughtEnds=line+card.thought.split('\n').length-1;
        continue;
      }
    }
    if(!id)continue;
    const section=/^<!-- lw-section:([\w-]+) -->$/.exec(row);
    if(section)sections.set(id,Buffer.from(section[1],'base64url').toString('utf8'));
    if (row.startsWith('> [!')){
      inQuote=row.startsWith('> [!quote]- 原文与出处');
      quotedLines=[];
      if(inQuote&&!bindings.has(id))bindings.set(id,[]);
    }
    else if (!row.startsWith('>')) inQuote=false;
    else if(inQuote){
      const part=row.replace(/^> ?/,'');
      if(row==='>')quotedLines=[];
      else if(!isQuoteSourceLine(part))quotedLines.push(part);
    }
    const encoded=/^(?:> <!-- lw-quote:([\w-]+):\d+:|<!-- lw-origin:|<!-- learning-workbench:annotation:)([\w-]+) -->$/.exec(row);
    let loc:SourceLocator|undefined;
    if(encoded){
      try{
        if(encoded[1]&&(!inQuote||encoded[1]!==id))continue;
        const value=JSON.parse(Buffer.from(encoded[2],'base64url').toString());
        const item=value.locator??value;
        const source=material.sources.find(s=>s.id===item.sourceId && s.kind===item.kind);
        if(source && (item.kind==='markdown' && Number.isInteger(item.startOffset) && typeof item.quote?.exact==='string'
          || item.kind==='pdf' && item.page>0 || item.kind==='epub' && typeof item.cfi==='string'))
          loc={...item,path:source.readingPath||source.path};
      }catch{ /* Other records can still be displayed when a locator has been edited. */ }
    }else if(row.startsWith('> [[') || row.startsWith('- **原文事实**')){
      const pdf=/\[\[([^|\]]+?)#page=(\d+)(?:\||\]\])/.exec(row);
      const source=pdf&&material.sources.find(s=>s.kind==='pdf' && [s.readingPath,s.path].includes(pdf[1]));
      if(pdf&&source)loc={kind:'pdf',page:Number(pdf[2]),sourceId:source.id,path:source.readingPath||source.path};
      if (!loc && inQuote && resolveQuoteLink) {
        const wiki=/^> \[\[([^|\]]+)(?:\|[^\]]*)?\]\]\s*$/.exec(row);
        if(wiki)loc=resolveQuoteLink(wiki[1]);
      }
    }else if(row.startsWith('> [EPUB')){
      const href=/\]\(obsidian:\/\/learning-workbench\/open\?([^)]*)\)/.exec(row);
      const params=new URLSearchParams(href?.[1]);
      const source=material.sources.find(s=>s.kind==='epub'&&s.id===params.get('sourceId'));
      if(source&&params.get('cfi'))loc={kind:'epub',sourceId:source.id,path:source.path,cfi:params.get('cfi')!};
    }
    if(loc){
      if(inQuote&&quotedLines.length)bindings.get(id)?.push({locator:loc,text:quotedLines.join('\n')});
      const list=locations.get(id)??[];
      // A historical page link can precede the full PDF geometry in the same callout.
      if(loc.kind==='pdf' && loc.rects?.length){
        const index=list.findIndex(l=>l.kind==='pdf'&&l.sourceId===loc!.sourceId&&l.page===loc.page&&!l.rects?.length);
        if(index>=0){
          const coarse=JSON.stringify(list[index]),active=quotedLines.join('\n');
          const shared=bindings.get(id)?.some(b=>JSON.stringify(b.locator)===coarse&&b.text!==active);
          if(!shared)list.splice(index,1);
        }
      }
      if(!list.some(l=>JSON.stringify(l)===JSON.stringify(loc)))list.push(loc);
      locations.set(id,list);
    }
    if(row==='</details>')id=undefined;
  }
  return cards.map(card=>({...card,sectionId:sections.get(card.id),locations:locations.get(card.id)??[],quoteBindings:bindings.get(card.id)}));
}
export type ReaderNote=ReturnType<typeof readerNotes>[number];
