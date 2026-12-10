import {relocateMarkdown} from './anchors';
import {markdownBodySyntax} from './markdown-body-links';
import type {MarkdownLocator} from './types';

interface Heading {heading:string;level:number;position:{start:{line:number};end:{line:number}}}
interface BlockPoint {line:number;col:number}
interface NativeBlock {id:string;position:{start:BlockPoint;end:BlockPoint}}

// Native block positions are line/column pairs. Editor offsets count LF even for a CRLF file.
export function resolveMarkdownOrigin(raw:string, locator:MarkdownLocator, block?:NativeBlock, headings?:readonly Heading[], requireExact=false){
  const missing={locator,confidence:0,orphaned:true};
  if(!locator.block){
    if(requireExact&&locator.quote.exact&&!raw.replace(/\r\n?/g,'\n').includes(locator.quote.exact))return missing;
    const resolved=relocateMarkdown(raw,locator);
    if(!headings||!locator.heading)return resolved;
    const content=raw.replace(/\r\n?/g,'\n'),section=headingSection(content,locator.heading,headings);
    if(!section)return missing;
    if(!locator.quote.exact)return {locator:{...locator,startOffset:section.start,endOffset:section.start},confidence:1,orphaned:false};
    if(!resolved.orphaned&&resolved.locator.startOffset>=section.start&&resolved.locator.startOffset<section.end)return resolved;
    const scoped=content.slice(section.start,section.end),at=scoped.indexOf(locator.quote.exact);
    if(at<0||at!==scoped.lastIndexOf(locator.quote.exact))return missing;
    const startOffset=section.start+at;
    return {locator:{...locator,startOffset,endOffset:startOffset+locator.quote.exact.length},confidence:1,orphaned:false};
  }
  if(block?.id!==locator.block||!/^[-\w]+$/.test(block.id))return missing;
  const content=raw.replace(/\r\n?/g,'\n'),lines=content.split('\n');
  const offsets:number[]=[];
  const {literals}=markdownBodySyntax(content);
  let offset=0,anchor:number|undefined;
  for(const line of lines){
    offsets.push(offset);
    const marker=/(?:^|[ \t])\^([\w-]+)[ \t]*$/.exec(line);
    if(marker?.[1]===block.id){
      const at=offset+marker.index+marker[0].indexOf('^');
      if(!literals.some(range=>range.start<=at&&at<range.end)){
        if(anchor!==undefined)return missing;
        anchor=at;
      }
    }
    offset+=line.length+1;
  }
  const point=(p:BlockPoint)=>Number.isInteger(p.line)&&Number.isInteger(p.col)&&p.col>=0&&p.col<=lines[p.line]?.length
    ?offsets[p.line]+p.col:undefined;
  let start=point(block.position.start);
  const end=point(block.position.end);
  if(anchor===undefined||start===undefined||end===undefined||start>=end)return missing;
  const span=content.slice(start,end);
  const marker=/(?:^|\s)\^([\w-]+)[ \t]*$/.exec(span);
  if(marker?.[1]!==block.id || start+marker.index+marker[0].indexOf('^')!==anchor || !/^[ \t]*(?:\n|$)/.test(content.slice(end)))return missing;
  const body=span.slice(0,marker.index).trimEnd();
  if(!body.trim() || /\n[ \t]*\n|(?:^|[ \t])\^[\w-]+[ \t]*$/m.test(body))return missing;
  const exact=locator.quote.exact;
  if(exact){
    const i=body.indexOf(exact);if(i<0||i!==body.lastIndexOf(exact))return missing;
    start+=i;
  }
  return {locator:{...locator,startOffset:start,endOffset:start+(exact||body).length},confidence:1,orphaned:false};
}

// The native heading list resolves names (and ignores examples inside code fences).
// Use fresh file text for the quotation; a cached position alone is not evidence.
export function markdownOriginalPassage(raw:string, locator:MarkdownLocator, headings:readonly Heading[],block?:NativeBlock):string {
  const content=raw.replace(/\r\n?/g,'\n');
  if(locator.quote.exact||locator.block){
    const at=resolveMarkdownOrigin(content,locator,block,headings,true);
    if(at.orphaned)return '';
    const passage=content.slice(at.locator.startOffset,at.locator.endOffset);
    return !locator.quote.exact||passage===locator.quote.exact?passage:'';
  }
  return locator.heading?headingSection(content,locator.heading,headings)?.body??'':'';
}

function headingSection(content:string,title:string,headings:readonly Heading[]){
  const matching=headings.filter(h=>h.heading===title);
  if(matching.length!==1)return;
  const heading=matching[0], lines=content.split('\n'), start=heading.position.start.line;
  const at=lines[start]?.trim()??'';
  const atx=/^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?$/.exec(at);
  const setext=/^\s*(=+|-+)\s*$/.exec(lines[start+1]??'');
  if(atx?atx[1].length!==heading.level||atx[2].trim()!==heading.heading
    :at!==heading.heading||!setext||heading.level!==(setext[1][0]==='='?1:2))return;
  const first=Math.max(heading.position.end.line+1,start+(atx?1:2));
  const next=headings.find(h=>h.position.start.line>start && h.level<=heading.level);
  let end=Math.min(next?.position.start.line??lines.length,lines.length);
  // If a new sibling has appeared before Obsidian re-indexes, never read through it.
  let fence='';
  for(let i=first;i<end;i++){
    const row=lines[i], marker=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(row);
    if(marker){
      if(!fence)fence=marker[1];
      else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence='';
      continue;
    }
    if(fence)continue;
    const sibling=/^ {0,3}(#{1,6})(?:[ \t]+|$)/.exec(row);
    if(sibling && sibling[1].length<=heading.level){end=i;break;}
    const underline=/^ {0,3}(=+|-+)[ \t]*$/.exec(row);
    if(underline&&i>first&&lines[i-1].trim()&&(underline[1][0]==='='?1:2)<=heading.level){end=i-1;break;}
  }
  const startOffset=lines.slice(0,start).reduce((n,line)=>n+line.length+1,0);
  const span=lines.slice(start,end).join('\n');
  return {start:startOffset,end:startOffset+span.length,body:lines.slice(first,end).join('\n')};
}
