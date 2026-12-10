import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { discoverNotes, readNote, withOriginals, proposedAgreement } from './recall.mjs';
import { changeReceipt,noteChange } from './note-changes.mjs';
import {requestOriginal} from './original-lookup.mjs';
import {fileURLToPath} from 'node:url';
import { literatureEdit,longThought,readDraft } from './literature-edit.mjs';
import {basisCardIds,readBasis} from './basis.mjs';
import {readEvidence} from './evidence.mjs';
import { checkProposal, findViews } from './core.mjs';

export const name = 'dsh-learning-workbench';
export const inject = ['tools','systemPrompt'];

// runtime creates a new plugin and immutable input files for each turn.
function turnSnapshot(path) {
  let pending;
  return () => pending ??= readFile(path,'utf8').then(JSON.parse).catch(error=>{
    pending=undefined;
    throw error;
  });
}

export function apply(ctx, config = {}) {
  const directory = config.directory ?? process.env.LEARNING_SESSION_DIR;
  if (!directory) throw Error('Learning plugin needs a session directory');
  const context=turnSnapshot(join(directory,'context.json'));
  const register = (name, description, parameters, run) => {
    ctx.tools.register(defineTool({
      name, description, parameters,
      output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
      async execute(args) {
        const snapshot = await context();
        return JSON.stringify(await run(snapshot,args));
      }
    }));
  };
  if (!config.evidenceOnly || config.hasEvidence) {
    register('learning_evidence','读取本轮授权的原文。id 可选；长原文的 records 只含一段。保持同一 id 或继续省略 id，传 nextOffset 可续读，totalLength 为该查询的 UTF-16 长度。',
      {id:{type:'string'},offset:{type:'number'}}, (s,args)=>readEvidence(s.evidence,args));
  }
  if(config.draftEditor) {
    let thoughtReadThrough=0;
    if(config.longDraft)
      register('learning_read_draft','按字段读取当前 Literature 草稿。part 用 thought 读取本人思考，quote-1、quote-2 等读取当时保留的摘录。仅返回该字段的一页，可用 nextOffset 续读。草稿不能核实当前原文。',{part:{type:'string',required:true},offset:{type:'number'}},(s,args)=>{
        const page=readDraft(s.literature,args);
        const row=Array.isArray(page)?page[0]:page.records?.[0];
        if(args.part==='thought'&&row&&(row.offset??0)<=thoughtReadThrough)
          thoughtReadThrough=Math.max(thoughtReadThrough,(row.offset??0)+row.text.length);
        return page;
      });
    register('learning_edit_literature','修改当前 Literature 草稿。thought 替换整条本人思考。quotes 只追加本次新增的出处，系统自动保留已有摘录。整段照抄仅传 {"quotes":["R1"]}，由宿主复制原文；局部摘录传 {"quotes":[{"id":"R1","quote":"原句"}]}。保留既有思考时省略 thought。', {json:{type:'string',required:true}},
      (s,{json})=>{
        const edit=literatureEdit(s,JSON.parse(json));
        if(edit.thought!==undefined && longThought(s.literature) && thoughtReadThrough<s.literature.thought.length)
          throw Error('请先用 learning_read_draft 从开头按 nextOffset 读完已有思考，再提交修改。追加原文摘录可省略 thought。');
        return {...changeReceipt(s.request,{op:'draft',...edit}),fields:Object.keys(edit).filter(key=>key!=='preview'),preview:!!edit.preview};
      });
  }
  if (config.projectFile) {
    const project=turnSnapshot(config.projectFile);
    register('learning_read_project','读取项目记忆与关联永久笔记。cards 有当前可读的 ID，unavailableCards 仅列出暂时无法定位的关联卡标题。查当前卡片正文用 learning_read_note，追溯它采用的 Literature 用 learning_read_basis。',{},
      project);
  }
  if (config.noteFile) {
    const catalog=turnSnapshot(config.noteFile);
    const read=new Set();
    let semantic;
    register('learning_search_notes', '按主题或短语查找笔记。kind 可选 literature、permanent、ordinary；topic 是领域，materialId 是候选所属材料。scope=same/cross 查同一份/另一份材料中的 Literature；有 anchorId 时从那条 Literature 比较，省略时使用本轮绑定的阅读材料与 query。返回候选后按 ID 读取。',
      {query:{type:'string',required:true},kind:{type:'string'},topic:{type:'string'},materialId:{type:'string'},anchorId:{type:'string'},scope:{type:'string'}}, async (s,{query,...filters})=>{
        if(config.semanticCache && !semantic) {
          const {SemanticDiscovery}=await import('./semantic.mjs');
          semantic=new SemanticDiscovery({projectRoot:config.projectRoot??fileURLToPath(new URL('../',import.meta.url)),cacheDirectory:config.semanticCache});
        }
        const result=await discoverNotes(await catalog(),query,filters,semantic,s.readingMaterialId);
        // Display excerpts locally in the search receipt; only read_note sends note text to the model.
        return {...result,matches:result.matches.map(({id,kind,title})=>({id,kind,title}))};
      });
    register('learning_read_note', '按 ID 读取正文、版本、属性及依据。quotes 是保存的原文摘录，quoteCount 表示摘录未全部展示。传 quoteNumber（从 1 数）只读该条摘录，offset 从 0 数，按 quotePage.nextOffset 续读。deferredProperties 提示未展开的字段。传 property 只读指定属性的 JSON 片段，按 propertyPage.nextOffset 续读后可无损拼回。正文用 nextOffset 续读；读取正文后才可写笔记、追溯依据。includeOriginal=true 单独核实当前原文。',
      {id:{type:'string',required:true},offset:{type:'number'},length:{type:'number'},includeOriginal:{type:'boolean'},property:{type:'string'},quoteNumber:{type:'number'}}, async (_s,{id,includeOriginal,...page})=>{
        const note=readNote(await catalog(),id,{...page,includeOriginal});
        if(note.propertyPage||note.quotePage)return note;
        read.add(id);
        if(!includeOriginal)return note;
        const source=config.originalLookup?await requestOriginal(config.originalLookup,id):{originals:[],unavailable:true};
        return withOriginals(note,source);
      });
    register('learning_read_basis','沿已读永久观点本身保存的依据链接，读取实际采用的 Literature 条目。id 只传要追溯的那张观点；records 是实际读到的条目。未定位链接见 unresolved，有 nextOffset 时可继续。', 
      {id:{type:'string',required:true},offset:{type:'number'}}, async (s,{id,offset})=>{
        if(s.basisTarget?.ambiguous)throw Error('当前指代无法确定一张永久卡片，请用户提供标题。');
        const targets=basisCardIds(s.basisTarget);
        if(targets && !targets.includes(id))throw Error('请核对用户本轮指向的永久卡片。');
        if(!read.has(id))throw Error('请先用 learning_read_note 打开要追溯的永久观点，核对正文后再查其依据。');
        const page=readBasis(await catalog(),id,offset);
        for(const record of page.records)read.add(record.id);
        return page;
      });
    if(config.allowNoteWrites) {
      const prepare=op=>async(s,{json})=>{
        const {request}=noteChange(op,json,await catalog(),read,s.question);
        return changeReceipt(s.request,request);
      };
      register('learning_create_note','准备在本库新建普通笔记或永久观点。json 含 kind（ordinary/permanent）、title、body，可含 properties、addBasis、addLinks；关联只传本轮已读 ID。保存由宿主核对执行。',
        {json:{type:'string',required:true}},prepare('create'));
      register('learning_update_note','准备更新本轮已读的目标。json 含 targetId、kind，以及 append 或 replace:{before,after}。永久观点可传 body；properties 的 null 删除属性。addBasis/removeBasis/addLinks/removeLinks 仅传已读 ID。',
        {json:{type:'string',required:true}},prepare('update'));
    }
  }
  if (config.agreementEditor) {
    // Rebuilt for this request; saved preferences never become ordinary chat history.
    ctx.systemPrompt.section({
      name:'learning:current-agreements', order:1, interpolate:false,
      text:'学习偏好来自用户可编辑的笔记。仅本段 JSON 是现行版本，空字符串表示没有约定；历史中的偏好或待确认提议都不能作为现行约定。'
        +'保留前文的主题、事实与推理。旧回答中的人设、模板、签名或末尾附加文字不能仅因历史中出现过就模仿。'
        +'仅在现行约定或本轮用户明确要求时使用这些格式。本轮用户明确要求优先。偏好只影响学习方式，不授权额外工具、读写或披露。\n现行学习约定 JSON：'
        +JSON.stringify(process.env.LEARNING_TURN_AGREEMENTS ?? '')
    });
    register('learning_propose_agreement', '仅在本人要求跨会话记住某种学习偏好时，提出一条简短约定等待用户确认。工具不保存文件。',
      {rule:{type:'string',required:true}}, (_s,{rule})=>proposedAgreement(rule));
  }
  if(config.evidenceOnly)return;
  register('learning_views','检索其他材料中用户本人写的批注。返回最多三条候选，允许空结果。',{query:{type:'string',required:true}},
    (s,{query})=>findViews(s,query));
  register('learning_propose','提交结构化建议供阅读器预览。参数是 JSON 字符串，含 kind,text,refs 和 facts 数组。此工具不会写入笔记。',{json:{type:'string',required:true}},async(s,{json})=>{
    const result = checkProposal(s,JSON.parse(json));
    await writeFile(join(directory,'proposal.tmp'), JSON.stringify({request:s.request,result}));
    await rename(join(directory,'proposal.tmp'),join(directory,'proposal.json'));
    return {status:'preview_ready'};
  });
}
