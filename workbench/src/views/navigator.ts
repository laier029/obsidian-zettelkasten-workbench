import { ItemView, setIcon, type WorkspaceLeaf } from 'obsidian';
import type { Material, MaterialSection } from '../core/types';
import type { WorkbenchHost } from './contracts';

export const NAVIGATOR_VIEW = 'learning-workbench-navigator';

export class NavigatorView extends ItemView {
  private material?: Material;
  private activeId?: string;
  private collapsed=new Set<string>();
  constructor(leaf:WorkspaceLeaf,private host:WorkbenchHost){super(leaf);}
  getViewType(){return NAVIGATOR_VIEW;}
  getDisplayText(){return '资料章节';}
  getIcon(){return 'list-tree';}
  async onOpen(){this.render();}
  setMaterial(material:Material){
    if(this.material?.id!==material.id){this.activeId=undefined;this.collapsed.clear();}
    this.material=material;this.render();
  }
  markSection(materialId:string,id:string){
    if(materialId!==this.material?.id || this.activeId===id)return;
    this.activeId=id;this.markCurrent();
  }
  private markCurrent(){
    const buttons=this.contentEl.querySelectorAll<HTMLElement>('.lw-outline-link');
    for(const button of buttons){
      if(button.dataset.section===this.activeId)button.setAttribute('aria-current','location');
      else button.removeAttribute('aria-current');
    }
  }
  render(){
    const root=this.contentEl,scroll=root.scrollTop;
    root.empty();root.addClass('lw-navigator');
    const material=this.material??this.host.activeMaterial();
    if(!material){root.createEl('p',{cls:'lw-empty',text:'打开学习资料后，可以在这里跳转章节。'});return;}
    const head=root.createEl('header',{cls:'lw-nav-heading'});
    const kicker=head.createDiv({cls:'lw-nav-caption'});
    setIcon(kicker.createSpan(),'list-tree');kicker.createSpan({text:'阅读目录'});
    head.createEl('h2',{text:material.title});
    const formats=[...new Set(material.sources.map(s=>s.kind==='markdown'?'Markdown':s.kind.toUpperCase()))];
    head.createEl('small',{text:formats.join(' / ')+' · '+material.sections.length+' 个章节'});
    if(material.sources.length>1 && !material.collection){
      const select=head.createEl('select',{attr:{'aria-label':'切换原文'}});
      for(const src of material.sources)select.createEl('option',{text:src.title,value:src.id});
      const active=material.sections.find(s=>s.id===this.activeId)?.sourceId;
      if(active)select.value=active;
      select.onchange=()=>{
        const sec=material.sections.find(s=>s.sourceId===select.value);
        if(sec)this.jump(material,sec);
        else {const src=material.sources.find(s=>s.id===select.value);if(src)void this.app.workspace.openLinkText(src.readingPath||src.path,material.notePath);}
      };
    }
    const tree=root.createEl('nav',{cls:'lw-outline',attr:{'aria-label':'阅读目录'}});
    if(!material.sections.length)tree.createEl('p',{cls:'lw-empty',text:'还没有章节，可在下方核对目录。'});
    const stack:{level:number;children:HTMLElement}[]=[];
    material.sections.forEach((section,index)=>{
      while(stack.length && section.level<=stack.at(-1)!.level)stack.pop();
      const parent=stack.at(-1)?.children??tree;
      const row=parent.createDiv({cls:'lw-nav-row'});
      const hasChildren=(material.sections[index+1]?.level??0)>section.level;
      const disclosure=row.createEl(hasChildren?'button':'span',{cls:'lw-nav-marker'});
      const link=row.createEl('button',{cls:'lw-outline-link',text:section.title});
      link.dataset.section=section.id;link.onclick=()=>this.jump(material,section);
      if(hasChildren){
        const children=parent.createDiv({cls:'lw-nav-children'});
        const refresh=()=>{
          const open=!this.collapsed.has(section.id);
          children.hidden=!open;setIcon(disclosure,open?'chevron-down':'chevron-right');
          disclosure.setAttribute('aria-expanded',String(open));
          disclosure.setAttribute('aria-label',(open?'收起':'展开')+section.title);
        };
        disclosure.onclick=()=>{if(this.collapsed.has(section.id))this.collapsed.delete(section.id);else this.collapsed.add(section.id);refresh();};
        refresh();stack.push({level:section.level,children});
      }
    });
    const footer=root.createDiv({cls:'lw-nav-footer'});
    for(const [name,icon,action] of [
      ['打开 Literature','notebook-pen',()=>this.host.openLiterature(material)],
      ['核对章节','list-checks',()=>this.host.reviewOutline(material)],
    ] as const){
      const b=footer.createEl('button');setIcon(b.createSpan(),icon);b.createSpan({text:name});b.onclick=()=>void action();
    }
    this.markCurrent();root.scrollTop=scroll;
  }
  private jump(material:Material,section:MaterialSection){
    const target=this.host.outlineLocator(material,section);
    if(target){this.markSection(material.id,section.id);void this.host.enterMaterial(material,target);}
  }
}
