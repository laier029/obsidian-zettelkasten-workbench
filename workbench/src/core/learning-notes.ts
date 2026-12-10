import { Buffer } from 'node:buffer';
import type { SourceLocator } from './types';
import { basisLink, readIdeas } from './idea';
import { sourceLink } from './anchors';
import type { LiteratureEntry, ViewRecord } from './learning-agent';
import { parseViews } from '../../../learning-agent/core.mjs';

export class LiteratureEntryConflict extends Error {
  constructor(){super('同一条 Literature 已有不同内容。当前草稿已保留，再次保存可另存一条。');}
}

function chapterHeadings(rows:string[],content:string,materialId:string):number[]{
  const thoughtEnds=new Map<number,number>();
  for(const view of parseViews(content,materialId,'')){
    const line=view.line;
    if(line!==undefined && rows[line-2]==='<!-- learning-entry:'+view.id+' -->'){
      thoughtEnds.set(line-2,rows.indexOf('^'+view.id,line));
    }
  }
  const headings:number[]=[];
  let fence='';
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(fence){
      if(row.trim().startsWith(fence) && [...row.trim()].every(ch=>ch===fence[0]))fence='';
      continue;
    }
    const end=thoughtEnds.get(i);
    if(end!==undefined && end>i){i=end;continue;}
    const delimiter=/^ {0,3}(`{3,}|~{3,})/.exec(row);
    if(delimiter){fence=delimiter[1];continue;}
    if(/^##\s/.test(row))headings.push(i);
  }
  return headings;
}

export function appendEntry(content:string, entry:LiteratureEntry):string {
  const marker='<!-- learning-entry:'+entry.id+' -->';
  if(!entry.thought.trim() && !entry.facts.length) throw Error('请写一个观点或选择一条原文事实。');
  const lines=[marker];
  if(entry.thought.trim()) lines.push('',entry.thought.trim(),'','^'+entry.id);
  if(entry.sectionId)lines.push('', '<!-- lw-section:'+Buffer.from(entry.sectionId,'utf8').toString('base64url')+' -->');
  if(entry.origin) lines.push('', '<!-- lw-origin:'+Buffer.from(JSON.stringify(entry.origin),'utf8').toString('base64url')+' -->');
  if(entry.facts.length) {
    lines.push('','> [!quote]- 原文与出处 · '+entry.facts.length+' 条');
    entry.facts.forEach((fact,index)=>{
      const key=entry.id+':'+index;
      const quote=fact.text.replace(/\r?\n/g,'\n> ');
      lines.push('> '+quote, '> '+sourceLink(fact.locator));
      if(fact.locator.kind==='markdown') {
        const params=new URLSearchParams({kind:'quote',entry:entry.id,n:String(index),sourceId:fact.locator.sourceId});
        lines[lines.length-1]+=' · [定位选段](obsidian://learning-workbench/open?'+params+')';
      }
      lines.push('> <!-- lw-quote:'+key+':'+Buffer.from(JSON.stringify(fact.locator),'utf8').toString('base64url')+' -->');
      lines.push('>');
    });
  }
  if(!entry.thought.trim()) lines.push('', '^'+entry.id);
  if(entry.ai?.trim()) lines.push('','> [!info]- AI 解释',...entry.ai.trim().split('\n').map(line=>'> '+line));
  const heading='## '+(entry.chapter.trim()||'阅读记录').replace(/\n/g,' ');
  const eol=content.includes('\r\n')?'\r\n':'\n';
  const rows=content.trimEnd().split(/\r?\n/);
  const headings=chapterHeadings(rows,content,entry.materialId);
  const at=rows.indexOf(marker);
  const block=lines.join('\n').split(/\r?\n/);
  if(at>=0){
    const owner=headings.filter(i=>i<at).at(-1);
    const next=rows.slice(at+block.length).find(row=>row.trim());
    // An existing quote/locator after this prefix also belongs to the saved entry.
    const hasMore=!!next && /^(?:<!-- lw-(?:origin|section):|> \[!(?:quote|info)\]- )/.test(next)
      || !!entry.ai?.trim() && rows[at+block.length]?.startsWith('>');
    if(owner!==undefined && rows[owner]===heading && rows.lastIndexOf(marker)===at && block.every((row,i)=>row===rows[at+i]) && !hasMore)return content;
    throw new LiteratureEntryConflict();
  }
  const start=headings.find(i=>rows[i]===heading);
  const body=block.join(eol);
  if(start===undefined)return content.trimEnd()+eol+eol+heading+eol+eol+body+eol;
  const end=headings.find(i=>i>start);
  if(end===undefined)return content.trimEnd()+eol+eol+body+eol;
  const insertAt=content.split('\n',end).join('\n').length+1;
  return content.slice(0,insertAt)+eol+body+eol+eol+content.slice(insertAt);
}
export function storedQuote(content:string,entry:string,index:string):SourceLocator | undefined {
  if(!/^[a-zA-Z0-9-]+$/.test(entry)||!/^\d+$/.test(index)) return;
  const prefix='> <!-- lw-quote:'+entry+':'+index+':';
  const row=content.split(/\r?\n/).find(line=>line.startsWith(prefix)&&line.endsWith(' -->'));
  if(row) return JSON.parse(Buffer.from(row.slice(prefix.length,-4),'base64url').toString('utf8'));
}
export function ensureAnchor(content:string,view:ViewRecord):string {
  if(readIdeas(content,view.path).some(idea=>idea.id===view.id && idea.text===view.text)) return content;
  const current=parseViews(content,view.materialId,view.path).find(v=>v.id===view.id&&v.text===view.text);
  if(!current || current.line===undefined){
    if(readingCards(content,view.materialId,view.path).some(c=>c.blockId===view.id&&c.thought===view.text))return content;
    // Older quote-only records have a private entry marker but no native block link.
    const lines=content.split('\n');
    const marker='<!-- learning-entry:'+view.id+' -->';
    const start=lines.indexOf(marker);
    if(start>=0 && lines.lastIndexOf(marker)===start){
      const quotes=evidenceForView(content,{...view,line:start});
      if(!quotes.includes(view.text))throw Error('摘录已变化，请重新读取。');
      let end=start+1;
      while(end<lines.length && !/^##? |^<!-- learning-entry:|^- \*\*我的|^> \[!info\]/.test(lines[end]))end++;
      if(lines.slice(start,end).includes('^'+view.id))return content;
      lines.splice(end,0,'','^'+view.id,'');
      return lines.join('\n');
    }
    const at=content.indexOf(view.text);
    if(/^N-[\da-f]+$/.test(view.id) && view.text && at>=0 && content.lastIndexOf(view.text)===at){
      const stop=at+view.text.length;
      if(content.slice(stop).startsWith(' ^'+view.id))return content;
      return content.slice(0,stop)+' ^'+view.id+content.slice(stop);
    }
    throw Error('旧批注已变化，请重新查找观点。');
  }
  if(current.anchored)return content;
  const rows=content.split('\n');
  rows[current.line]=rows[current.line].trimEnd()+' ^'+view.id;
  return rows.join('\n');
}
export function permanentText(body:string,refs:ViewRecord[],id:string) {
  const links=refs.map(basisLink);
  return '\n'+body.trim()+'\n\n依据：'+links.join(' · ')+'\n<!-- learning-draft:'+id+' -->\n';
}

export function isQuoteSourceLine(part:string){
  return /^(?:<!-- lw-quote:|\[\[.*\]\](?: · |$)|\[(?:EPUB|视频).+?\]\(obsidian:)/.test(part);
}

export function evidenceForView(content:string, view:ViewRecord):string[] {
  const lines=content.split(/\r?\n/);
  const start=lines.indexOf('<!-- learning-entry:'+view.id+' -->');
  if(start >= 0){
    const result:string[]=[];
    for(let i=start+1;i<lines.length;i++){
      const line=lines[i];
      if(line.startsWith('<!-- learning-entry:') || /^- \*\*我的理解 \/ 问题\*\*/.test(line)) break;
      if(line.startsWith('- **原文事实**：')) result.push(line.slice('- **原文事实**：'.length).split(' · ')[0]);
      if(line.startsWith('> [!info]')) break;
      if(!line.startsWith('> [!quote]- 原文与出处')) continue;
      let quote:string[]=[];
      for(i++;i<lines.length && lines[i].startsWith('>');i++){
        const part=lines[i].replace(/^> ?/,'');
        if(lines[i]==='>'){if(quote.length)result.push(quote.join('\n'));quote=[];}
        else if(!isQuoteSourceLine(part))quote.push(part);
      }
      if(quote.length)result.push(quote.join('\n'));
      break;
    }
    return result;
  }
  if(view.line===undefined) return [];
  const end=lines.indexOf('</details>',view.line);
  if(end<0)return [];
  const legacy=lines.slice(view.line,end);
  const label=legacy.indexOf('**原文摘录**');
  if(label<0 || legacy.slice(1,label).some(l=>l.startsWith('- **我的理解 / 问题**')))return [];
  const quote=legacy.slice(label+1).join('\n').split(/\n(?:\*\*AI 交互与解释\*\*|<!-- learning-workbench:annotation:)/)[0].trim();
  return quote?[quote]:[];
}

export interface ReadingCard {id:string;chapter:string;thought:string;quotes:string[];view?:ViewRecord;blockId?:string}

export function readingCards(markdown:string,materialId:string,path:string):ReadingCard[] {
  const lines=markdown.split(/\r?\n/);
  const views=parseViews(markdown,materialId,path);
  const rows=new Map(views.map(v=>[v.line,v]));
  const seen=new Set(views.map(v=>v.id));
  const cards:ReadingCard[]=[];
  let chapter='',free:string[]=[];
  const flush=()=>{
    const text=free.join('\n').trim();
    if(text){
      const anchor=/\s+\^([\w-]+)$/.exec(text);
      cards.push({id:anchor?.[1]??'paragraph-'+cards.length,chapter,thought:anchor?text.slice(0,anchor.index).trimEnd():text,
        quotes:[],...(anchor?{blockId:anchor[1]}:{})});
    }
    free=[];
  };
  let i=0;
  if(lines[0]==='---'){
    const end=lines.indexOf('---',1);
    if(end>=0)i=end+1;
  }
  for(;i<lines.length;i++){
    const line=lines[i];
    const view=rows.get(i);
    if(view){
      flush();cards.push({id:view.id,chapter,thought:view.text,quotes:evidenceForView(markdown,view),view});
      if(lines[i-2]==='<!-- learning-entry:'+view.id+' -->'){
        const end=lines.indexOf('^'+view.id,i);if(end>=0)i=end;
      }else if(line.startsWith('- **我的理解 / 问题**')){
        const start=lines.indexOf('<details>',i+1);
        if(start>=0 && !lines.slice(i+1,start).some(l=>l.startsWith('## ')||l.startsWith('- **我的理解 / 问题**')))i=start-1;
      }
      continue;
    }
    if(/^#{1,2} /.test(line)){flush();if(line.startsWith('## '))chapter=line.slice(3).trim();continue;}
    const marker=/^<!-- learning-entry:([\w-]+) -->$/.exec(line);
    if(marker){
      flush();
      if(!seen.has(marker[1])){
        const stub:ViewRecord={id:marker[1],text:'',materialId,path,line:i,anchored:false};
        const quotes=evidenceForView(markdown,stub);
        if(quotes.length)cards.push({id:stub.id,chapter,thought:'',quotes});
      }
      continue;
    }
    if(/^> \[!(?:quote|info)\]- (?:原文与出处|AI 解释)/.test(line)){
      flush();while(lines[i+1]?.startsWith('>'))i++;continue;
    }
    if(line==='<details>'){
      const end=lines.indexOf('</details>',i+1);
      if(end>=0){flush();i=end;continue;}
    }
    if(!line.trim() || /^\^[\w-]+$/.test(line) || line.startsWith('<!--') || /^- \*\*原文事实\*\*[：:]/.test(line) || line.startsWith('> 这里集中记录每章真正学到的内容。')){flush();continue;}
    const fence=/^ {0,3}(`{3,}|~{3,})/.exec(line);
    if(fence){
      free.push(line);
      while(++i<lines.length){free.push(lines[i]);if(lines[i].trim().startsWith(fence[1]))break;}
    }else free.push(line);
  }
  flush();
  return cards;
}
