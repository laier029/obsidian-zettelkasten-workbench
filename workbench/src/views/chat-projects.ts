import { Modal, type App } from 'obsidian';
import type { ChatController } from '../core/chat';
import { PROJECT_MEMORY_LIMIT, resolveProjectCard, type LearningProject } from '../core/learning-projects';
import type { RecallAddress, RecallRecord } from '../core/vault-recall';

// Keep a failed edit on screen, including when the Markdown was changed in another tab.
function submit(modal:Modal, form:HTMLFormElement, label:string, save:()=>Promise<void>) {
  const status=form.createEl('p',{cls:'lc-form-error',attr:{role:'alert'}});
  const buttons=form.createDiv({cls:'modal-button-container'});
  const cancel=buttons.createEl('button',{text:'取消',attr:{type:'button'}});
  cancel.onclick=()=>modal.close();
  const button=buttons.createEl('button',{text:label,cls:'mod-cta',attr:{type:'submit'}});
  form.onsubmit=async event=>{
    event.preventDefault();
    if(button.disabled)return;
    button.disabled=true;
    try { await save(); modal.close(); }
    catch(error) { status.setText(error instanceof Error?error.message:String(error)); }
    finally { button.disabled=false; }
  };
}

export class CreateProjectModal extends Modal {
  constructor(app:App,private create:(title:string)=>Promise<void>){super(app);}
  onOpen(){
    this.setTitle('新建学习项目');
    const form=this.contentEl.createEl('form',{cls:'lc-project-form'});
    const label=form.createEl('label',{cls:'lc-form-label',text:'项目名称'});
    const name=label.createEl('input',{type:'text',attr:{required:'',maxlength:'100',placeholder:'例如：验证集为什么会失效？'}});
    submit(this,form,'创建项目',()=>this.create(name.value.trim()));
    name.focus();
  }
}

export class ProjectMemoryModal extends Modal {
  constructor(app:App,private project:LearningProject,private previous:string,private question:string|undefined,private chat:ChatController){super(app);}
  onOpen(){
    this.setTitle('项目记忆');
    const form=this.contentEl.createEl('form',{cls:'lc-project-form'});
    form.createEl('p',{cls:'setting-item-description',text:'「'+this.project.title+'」中的会话都可以查阅这份 Markdown。'});
    const label=form.createEl('label',{cls:'lc-form-label',text:'交给下次会话的问题或进展'});
    const field=label.createEl('textarea',{cls:'lc-memory-text',attr:{rows:'10',maxlength:String(PROJECT_MEMORY_LIMIT),placeholder:'我在追问什么？已确认了什么？下次从哪里继续？'}});
    const previous=this.previous;
    field.value=this.question ? (previous.trimEnd()?previous.trimEnd()+'\n\n':'')+'- 待续问题：'+this.question : previous;
    submit(this,form,'保存项目记忆',()=>this.chat.saveProjectMemory(this.project.id,previous,field.value));
    field.focus();
    if(this.question){field.setSelectionRange(field.value.length,field.value.length);field.scrollTop=field.scrollHeight;}
  }
}

export class ProjectCardsModal extends Modal {
  constructor(app:App,private project:LearningProject,private records:RecallRecord[],private chat:ChatController,private openNote:(address:RecallAddress)=>Promise<void>){super(app);}
  onOpen(){
    this.setTitle('关联永久笔记');
    const form=this.contentEl.createEl('form',{cls:'lc-project-form'});
    const label=form.createEl('label',{cls:'lc-form-label',text:'为「'+this.project.title+'」选择卡片'});
    const filter=label.createEl('input',{type:'search',attr:{placeholder:'按观点、标题或路径筛选'}});
    const count=form.createEl('small',{cls:'lc-card-count',attr:{'aria-live':'polite'}});
    const list=form.createDiv({cls:'lc-card-list'});
    const linked=this.project.cards.map(card=>resolveProjectCard(card,this.records)??card);
    const selected=new Set(linked.map(card=>card.id));
    const available=new Map(this.records.map(card=>[card.id,card]));
    const entries=[...this.records,...linked.filter(card=>!available.has(card.id))];
    const original=new Set(selected);
    entries.sort((a,b)=>Number(original.has(b.id))-Number(original.has(a.id))||a.title.localeCompare(b.title));
    const changed=()=>selected.size!==original.size||[...selected].some(id=>!original.has(id));
    const refreshCount=()=>{
      count.setText('已选 '+selected.size+' 张');
      for(const button of list.querySelectorAll<HTMLButtonElement>('button[data-card-title]')){
        const label=changed()?'保存并查看':'查看';
        button.setText(label);button.setAttribute('aria-label',label+'：'+button.dataset.cardTitle);
      }
    };
    const render=()=>{
      const query=filter.value.trim().toLocaleLowerCase();
      list.empty();
      for(const card of entries){
        const snippet=available.get(card.id)?.text.trim()??'';
        if(![card.title,card.address.path,snippet].some(value=>value.toLocaleLowerCase().includes(query)))continue;
        const item=list.createDiv({cls:'lc-card-option'}),checkLabel=item.createEl('label');
        const check=checkLabel.createEl('input',{type:'checkbox'});check.checked=selected.has(card.id);
        check.onchange=()=>{if(check.checked)selected.add(card.id);else selected.delete(card.id);refreshCount();};
        const text=checkLabel.createSpan();text.createEl('strong',{text:card.title});
        if(snippet&&snippet!==card.title)text.createEl('span',{text:snippet.slice(0,120),cls:'lc-card-excerpt'});
        text.createEl('small',{text:available.has(card.id)?card.address.path:'原卡片暂时无法定位'});
        if(available.has(card.id)){
          const open=item.createEl('button',{attr:{type:'button','data-card-title':card.title}});
          open.onclick=async()=>{
            open.disabled=true;
            try{
              if(changed())await this.chat.setProjectCards(this.project.id,[...selected]);
              await this.openNote(card.address);this.close();
            }catch(error){count.setText(String(error));}finally{open.disabled=false;}
          };
        }
      }
      if(!list.childElementCount)list.createEl('p',{cls:'setting-item-description',text:entries.length?'没有匹配的永久笔记。':'库里还没有可关联的永久笔记。'});
      refreshCount();
    };
    filter.oninput=render;render();
    submit(this,form,'保存关联',()=>this.chat.setProjectCards(this.project.id,[...selected]));
    filter.focus();
  }
}
