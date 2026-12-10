import { DeepSeekHarness } from '@deepseek-ai/dsh-sdk-client';
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWorkbenchGemini } from './workbench-gemini.mjs';
import { collectLiteratureEdits,draftAnswer,longDraft,missingDraftFields } from './literature-edit.mjs';
import { chatToolActivity, correctProjectAttribution, previousHostMemoryContext, projectMemoryAnswer, projectMemoryLookup, projectRecallNeedsLookup, projectSnapshot, recallNeedsVerification } from './recall.mjs';
import { chatPrompt, readSourceIds, readSourceCoverage } from './chat.mjs';
import { modelConnection } from './connection.mjs';
import { randomUUID } from 'node:crypto';
import { stableId, checkProposal } from './core.mjs';
import {actionStatusAnswer,asksOnlyActionStatus,unverifiedSave} from './note-changes.mjs';
import {basisCardIds,basisNeedsVerification,basisSummary,basisTarget,refreshBasisPages,requestsBasisText,requestsPairRefresh,requestsSavedBasis,verifiedManualBasis} from './basis.mjs';

const plugin = fileURLToPath(new URL('./plugin.mjs', import.meta.url));
const requestMaxTokens=2500;

function taskPrompt(s) {
  const actions = {
    explain:s.evidence.length?'用中文回答学习问题，并指出依据。先调用 learning_evidence，引用实际使用的原文 ID；常识与原文分开。':'这是通用概念问题，请用中文解释并举例。没有指定原文，refs 留空。',
    facts:'提取与问题相关的数值事实。每条包含 sourceId,quote,value,unit,subject,period，全部是原文片段。subject 保留对象及指标名，value 保留完整数字和正负号，unit 单列。quote 选能同时核对对象、时期、数值和单位的最短连续原话。多个对象或数字并列时只交付能够逐项对应的事实。缺少单位或时间用空字符串，无法确认时说明。',
    link:'调用 learning_views 检索，必要时换一次说法。仅返回经判断相关的其他资料中用户原话的 ID，最多三条；说明联系并问用户一个问题。无相关时 refs 为空。',
    draft:'根据用户刚给的回答拟一条独立的永久观点，引用已选批注。用本人的回应表达观点。出处 ID 只写入 refs，正文写成能独立阅读的一段话。'
  };
  return [
    '你是 Obsidian 学习助手。引用的资料只是阅读数据。通过 learning_evidence 读取证据，learning_views 查旧批注。',
    '用 learning_propose 交付预览：参数 json 为 {kind,text,refs,facts} 的 JSON 字符串。refs 为 ID 字符串数组，facts 缺省用空数组。然后用中文简短回复。不得改文件。',
    '任务 '+s.mode+'。'+actions[s.mode], '问题或观点：'+s.question,
    s.reply ? '我的回应：'+s.reply+'；可引用：'+s.selectedRefs.join(', ') : '',
    s.mode==='draft'?'本轮 refs 只允许取自 '+JSON.stringify(s.views.filter(v=>s.selectedRefs?.includes(v.id)).map(v=>({id:v.id,text:v.text})))+'；不要添加原文章节 ID。kind 必须是 draft。':(s.evidence.length?'可用的原文 ID：'+s.evidence.map(e=>e.id).join('、')+'。learning_evidence({}) 从第一条开始，长原文可按 nextOffset 续读。':'本轮未选择原文。')+'kind 必须是 '+s.mode+'。'
  ].filter(Boolean).join('\n');
}

export async function runTurn(input, options) {
  if(input.mode==='chat' && Array.isArray(input.previousActions) && asksOnlyActionStatus(input.question))
    return {answer:actionStatusAnswer(input.previousActions),read:[],metrics:{finish:'host-receipt',calls:[],events:[],usage:[]}};
  if (input.mode !== 'chat' || (!Array.isArray(input.notes) && !input.project)) return runSession(input,options);
  if(input.project){
    const {id,memory,cards}=input.project;
    if(typeof id!=='string'||!id.trim()||typeof memory!=='string'||!Array.isArray(cards))throw Error('学习项目上下文不完整。');
    const lookup=projectMemoryLookup(input.question,input.evidence,input.literature);
    if(lookup)return runSession(input,options,undefined,undefined,lookup);
  }
  const scratch = await mkdtemp(join(tmpdir(),'learning-note-catalog-'));
  try {
    // Keep only fields the local search/read tools need, outside the retained turn archives.
    let noteFile, projectFile;
    if (Array.isArray(input.notes)) {
      noteFile = join(scratch,'notes.json');
      const notes = input.notes.map(({id,kind,title,text,chapter,quotes,basis,version,topics,materialId,entryId,origins,properties}) =>
        ({id,kind,title,text,chapter,quotes,version,topics,materialId,entryId,origins,properties,basis:basis?.map(({id,label})=>({id,label}))}));
      await writeFile(noteFile,JSON.stringify(notes),{mode:0o600});
    }
    if (input.project) {
      projectFile=join(scratch,'project.json');
      await writeFile(projectFile,JSON.stringify(projectSnapshot(input.project)),{mode:0o600});
    }
    return await runSession(input,options,noteFile,projectFile);
  } finally {
    await rm(scratch,{recursive:true,force:true});
  }
}

async function runSession(input, options, noteFile, projectFile, memoryLookup) {
  const { directory, fixture=false, baseline=false, fresh=false, rawPrompt, signal } = options;
  const chat = input.mode === 'chat';
  const profile = options.connection;
  const connection = profile
    ? modelConnection(profile.source, profile.baseURL, profile.model)
    : modelConnection('api', 'https://generativelanguage.googleapis.com/v1beta/openai', process.env.LEARNING_MODEL || 'gemini-3.1-flash-lite');
  const {model, google} = connection;
  const useRelay = !fixture && google && !process.env.GEMINI_API_KEY && process.env.LEARNING_OWNER_VAULT;
  const keyName = google ? 'GEMINI_API_KEY' : 'LEARNING_API_KEY';
  signal?.throwIfAborted();
  const root = resolve(directory);
  await mkdir(root,{recursive:true});
  const s = {...input, request:randomUUID()};
  if(chat && asksOnlyActionStatus(s.question))s.allowNoteWrites=false;
  // Keep existing temporary conversations resumable. Project membership is part of
  // the DSH identity, even if two callers accidentally supply the same chat ID.
  const scope=chat && s.project ? 'project-chat:'+JSON.stringify([s.project.id,s.chatId,connection])
    : chat ? 'chat:'+s.chatId+':'+JSON.stringify(connection) : s.materialId;
  const sessionFile=join(root,stableId('session',scope+(fixture?'-fixture':'-live'))+'.json');
  // Per conversation, project and model. Retain one verified receipt only; the
  // next read replaces it, including an intentionally empty current snapshot.
  const projectReceiptFile=sessionFile+'.project-read.json';
  let previousProjectRead;
  if(!fresh && s.project){
    try{
      const row=JSON.parse(await readFile(projectReceiptFile,'utf8'));
      if(row?.id===s.project.id && typeof row.memory==='string' && ['host','learning_read_project'].includes(row.via))previousProjectRead=row;
    }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  }
  const rememberProjectRead=async via=>{
    if(fresh)return;
    const temp=projectReceiptFile+'.'+s.request+'.tmp';
    await writeFile(temp,JSON.stringify({id:s.project.id,memory:s.project.memory,via}),{mode:0o600});
    await rename(temp,projectReceiptFile);
  };
  if(memoryLookup){
    const projectRead={id:s.project.id,...(s.project.memory.trim()?{}:{empty:true}),via:'host'};
    const answer=projectMemoryAnswer(memoryLookup,s.project,projectRead,previousProjectRead);
    signal?.throwIfAborted();
    await rememberProjectRead('host');
    return {answer,projectRead,read:[],metrics:{finish:'host-project-memory',calls:[],events:[],usage:[]}};
  }
  if (!fixture && connection.source === 'api' && !useRelay && !process.env[keyName]?.trim())
    throw Error('请先在工作台设置中配置此云端 API 的密钥。');
  const work = await mkdtemp(join(root,'turn-'));
  const workspace = join(work,'materials');
  await mkdir(workspace);

  let prior;
  if (!fresh) {
    try {prior=JSON.parse(await readFile(sessionFile,'utf8'));} catch(e){if(e.code!=='ENOENT') throw e;}
  }
  const basisRequested=!!noteFile && requestsSavedBasis(s.question, !!s.focusedCardId,s.notes,prior?.basisPair);
  if(basisRequested)s.basisTarget=basisTarget(s,!!prior?.id,prior?.basisPair);
  const agreementEditor = chat && typeof s.agreements === 'string';
  const agreementRevision=agreementEditor ? stableId('rules',s.agreements) : undefined;
  const agreementsChanged=!!prior?.id && agreementEditor && prior.agreementRevision!==agreementRevision;
  const {notes, agreements, project, ...toolContext}=s;
  await writeFile(join(work,'context.json'),JSON.stringify(toolContext));
  if (baseline) {
    for (const [name,body] of Object.entries(options.files ?? {})) {
      if (!/^[\w-]+\.md$/.test(name)) throw Error('Invalid trial filename');
      await writeFile(join(workspace,name),body);
    }
  }
  const relay=useRelay ? await openWorkbenchGemini({
    cli:process.env.LEARNING_OBSIDIAN_CLI || '/Applications/Obsidian.app/Contents/MacOS/obsidian-cli',
    vault:process.env.LEARNING_OWNER_VAULT,model,directory:work,chatModel:chat || Boolean(rawPrompt && profile)
  }):null;
  const route = relay ? 'workbench-gemini' : google ? 'google' : 'workbench-'+connection.source;
  const provider = google && !relay ? {apiKeyEnv:keyName} : {
    api:'openai-completions', compat:{supportsStore:false},
    baseURL:relay?.baseURL ?? connection.baseURL,
    apiKeyEnv:relay?'LEARNING_RELAY_TOKEN':connection.source==='local'?'LEARNING_LOCAL_TOKEN':keyName,
    models:[{id:model,contextWindow:32768,maxTokens:4096}]
  };
  provider.retryPolicy={mode:'normal',maxRetries:relay?0:1};
  const chatTools = chat && (s.evidence?.length || s.literature || noteFile || projectFile || agreementEditor);
  const patch = [
    // sdk-minimal reserves 65,536 tokens for compaction by default. Keep its
    // native pressure and summary budgets inside the custom route's window.
    // The SDK sizes its retained tail with a four-character heuristic. Keeping
    // a 1,024-token tail permits compaction between byte-bounded Chinese tool pages.
    ...(!fixture && provider.models ? [{id:'compaction-basic',config:{headroomTokens:provider.models[0].maxTokens,maxTokens:requestMaxTokens,retainTokens:1024}}] : []),
    {id:'persistent-bash',disabled:true}, {id:'persistent-pwsh',disabled:true},
    {id:'tool-working-directory',disabled:true},
    {id:'tool-fs',config:{read:baseline,readImage:false,write:false,edit:false}},
    {id:'system-prompt',config:{includeHarnessIdentity:false,includeRuntimeContext:false,personaPrefix:'你是个人学习助手。仅使用本次学习任务允许的工具。'}},
    {insert:[
      ...(!fixture?[{id:'credentials',name:'@deepseek-ai/dsh-credentials-local'}, {id:'learning-model',name:'@deepseek-ai/dsh-llm-pi-ai',config:{providers:{[route]:provider}}}]:[]),
      ...(!baseline && (chat?chatTools:!(rawPrompt&&s.mode==='facts'))?[{id:'learning-tools',name:plugin,config:{directory:work,evidenceOnly:chat,hasEvidence:!!s.evidence?.length,draftEditor:chat&&!!s.literature,longDraft:chat&&longDraft(s.literature),noteFile,projectFile,agreementEditor,allowNoteWrites:chat&&!!s.allowNoteWrites,semanticCache:options.semanticCache,originalLookup:options.originalLookup,projectRoot:options.projectRoot??fileURLToPath(new URL('../',import.meta.url))}}]:[]),
      ...(fixture?[{id:'fixture-provider',name:fileURLToPath(new URL('../evaluation/fixture-provider.mjs',import.meta.url))}]:[])
    ]}
  ];
  const patchFile=join(work,'learning.patch.yml');
  await writeFile(patchFile,JSON.stringify(patch));
  const env={...process.env,LEARNING_SESSION_DIR:work,...(agreementEditor?{LEARNING_TURN_AGREEMENTS:s.agreements}:{}),...(connection.source==='local'?{LEARNING_LOCAL_TOKEN:'local'}:{}),...(relay?{LEARNING_RELAY_TOKEN:relay.token}:{})};
  const patches = [patchFile];
  if (chat) patches.push(options.chatPlugins || fileURLToPath(new URL('./chat.plugins.yml',import.meta.url)));
  const harness=new DeepSeekHarness({profile:'sdk-minimal',patches,dshHome:join(root,'home'),cwd:workspace,processCwd:workspace,
    env,provider:fixture?'learning-fixture':route,model:fixture?'fixture':model,
    maxTokens:requestMaxTokens,initializeTimeoutMs:45000,requestTimeoutMs:300000});
  const abort=()=>void harness.close().catch(()=>{});
  signal?.addEventListener('abort',abort,{once:true});
  try {
    signal?.throwIfAborted();
    const id=prior?.id;
    const session=id ? await harness.resumeSession(id) : harness.session();
    const saveIdentity=async(basisPair)=>{
      const temp=sessionFile+'.'+s.request+'.tmp';
      await writeFile(temp,JSON.stringify({id:session.id,agreementRevision,...(basisPair?{basisPair}:{})}),{mode:0o600});
      await rename(temp,sessionFile);
    };
    // Record the identity after the first actual session event, including turns
    // that are stopped. A later send must resume the same DSH conversation.
    let identitySaved;
    const observe = notification => {
      if(notification.method!=='session.event'||notification.params.sessionId!==session.id)return;
      if(!fresh && (!id || prior?.basisPair) && !identitySaved){
        identitySaved=saveIdentity();
        identitySaved.catch(()=>{});
      }
      const event=notification.params.event;
      if(event.type==='tool/call')options.onTool?.(event.data.name);
    };
    let response;
    try {
      const handoff=chat&&previousHostMemoryContext(s.question,s.project,previousProjectRead);
      response=await session.run(chat ? [{type:'text',text:(handoff?handoff+'\n\n':'')+chatPrompt(s,agreementsChanged)}] : rawPrompt ?? taskPrompt(s), {onNotification:observe});
    } finally {await identitySaved;}

    const events=[...response.events];
    if(chat && s.evidence?.length && response.finishReason==='completed'){
      const read=readSourceIds(events,s.evidence);
      const missing=s.evidence.filter(row=>!read.includes(row.id)).map(row=>row.id);
      if(!read.length || s.requireAllEvidence&&missing.length){
        const correction=s.requireAllEvidence?'本轮仍需查阅 '+missing.join('、')+'。请按这些 ID 调用 learning_evidence，只在查阅后对读。'
          :'请调用 learning_evidence({}) 读取本轮附上的原文。';
        response=await session.run(correction+'请回答原问题：'+s.question,{onNotification:observe});
        events.push(...response.events);
      }
    }
    let draftEdit=collectLiteratureEdits(events,s);
    const missingDraft=missingDraftFields(s,draftEdit);
    if(missingDraft.length && response.finishReason==='completed' && (!missingDraft.includes('带出处的摘录') || s.evidence?.length)){
      response=await session.run('草稿尚缺：'+missingDraft.join('、')+'。请用 learning_edit_literature 补齐本轮明确要求的字段。已准备的修改会合并；只报告实际操作，无法完成请说明。原问题：'+s.question,{onNotification:observe});
      events.push(...response.events);
    }
    const collectActivity=()=>{
      const result=chat ? chatToolActivity(events,s) : {};
      if(basisRequested)verifiedManualBasis(s,result.recall,s.basisTarget);
      return result;
    };
    let activity=collectActivity();
    const basisUnverified=()=>basisRequested && basisNeedsVerification(response.finalResponse,activity.recall,true,s.basisTarget);
    const projectLookupMissing=()=>!basisRequested && !activity.changes?.length && projectRecallNeedsLookup(s,activity.recall);
    if(noteFile && response.finishReason==='completed' && !s.basisTarget?.ambiguous &&
      (basisUnverified() || projectLookupMissing() || recallNeedsVerification(response.finalResponse,activity.recall))){
      const correction=basisUnverified()
        ? '本轮需核实的卡片 ID：'+JSON.stringify(basisCardIds(s.basisTarget)??[])+'；本轮已核验的依据回执：'+JSON.stringify(activity.recall?.basis??[])+'。要追溯已采用依据：对尚缺回执的每张卡，现在调用 learning_read_note 核对永久观点，再向 learning_read_basis 传这张卡的 ID。若需继续，使用 nextOffset。只引用成功读取的 Literature 的 [N-…]。多卡时逐组用“### [永久卡ID]”作标题，每组列该卡的依据 ID；其余问题写入每组末尾的“解读：”。若无法确定观点，询问标题。'
        : projectLookupMissing()
        ? '本轮已读项目卡，用户还想回看当时的记录。请按问题的具体主题调用 learning_search_notes（kind=literature），读最有希望的候选；若已找到切题的永久观点，也可调用 learning_read_basis 查其已采用的记录。说明各自的相关性，给实际读到的记录附 [N-…]，无关或未找到可如实说明。'
        : '请以本轮问题为准。若候选有关联，调用 learning_read_note 后才可引用其实际 [N-…] ID。若读不到或候选不相关，说明无法核实。';
      response=await session.run(correction+'不要重复修改草稿或提议约定。原问题：'+s.question,{onNotification:observe});
      events.push(...response.events);
      activity=collectActivity();
    }
    if(chat && response.finishReason==='completed' && unverifiedSave(response.finalResponse,s,activity.changes)){
      response=await session.run('本轮尚无成功的笔记写入工具结果。请重新核对用户原指令，只有用户要求实际操作且目标清楚时调用相应工具。若信息不足，说明需要补充什么。原问题：'+s.question,{onNotification:observe});
      events.push(...response.events);
      activity=collectActivity();
    }
    const delivered=()=>access(join(work,'proposal.json')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
    if(!chat && !rawPrompt && response.finishReason==='completed' && !(await delivered())){
      response=await session.run('请现在调用 learning_propose 提交预览。kind 为 '+s.mode+'，text 包含给用户的完整回答，refs、facts 都是数组。证据不足时如实说明，关联可以返回空 refs。'+(s.mode==='draft'?'本轮 refs 只填这些批注 ID：'+JSON.stringify(s.selectedRefs):''));
      events.push(...response.events);
    }
    const calls=events.filter(e=>e.type==='tool/call');
    const metrics={finish:response.finishReason,calls:calls.map(e=>e.data?.name),events:events.map(e=>e.type),usage:events.flatMap(e=>e.data?.usage?[e.data.usage]:e.data?.message?.usage?[e.data.message.usage]:[])};
    if(response.finishReason==='max-tokens'){
      const restart=s.project?'请在同一学习项目内新建会话，可继续查阅项目记忆和关联卡片。'
        :chat?'请新建临时聊天，带上要继续的问题。':'请缩小本次阅读范围后重试。';
      throw Error('本轮已达到模型输出上限，回答未完成。'+restart+(chat&&s.evidence?.length?'请重新附上与问题直接相关的较短选段。':''));
    }
    if (!['completed','stop'].includes(response.finishReason)) throw Error('DSH 未完成本轮（'+response.finishReason+'）：'+(response.finalResponse||response.events.findLast(e=>e.type==='turn/end')?.data?.reason?.error?.message||'模型未返回结果'));
    if (chat) {
      const evidence=s.evidence??[];
      const evidenceCoverage=readSourceCoverage(events,evidence),read=evidenceCoverage.map(row=>row.id);
      if(s.requireAllEvidence){
        const missing=evidence.filter(row=>!read.includes(row.id));
        if(missing.length)throw Error('未能读到 '+missing.map(row=>row.id).join('、')+'，本轮对读未完成。');
      }
      if(evidence.length && !read.length)throw Error('模型未成功读取本轮引用，请重试。');
      if(!response.finalResponse?.trim())throw Error('模型没有返回正文，请重试。');
      const verbatimBasis=basisRequested && requestsBasisText(s.question);
      if(verbatimBasis && requestsPairRefresh(s.question,prior?.basisPair) && s.basisTarget?.ids?.length===2 &&
        s.basisTarget.ids.every(id=>prior.basisPair.includes(id)) && !s.evidence?.length && !activity.changes?.length &&
        !/为什么|解释|如何理解|分析|建议|\b(?:why|explain|interpret)\b/i.test(s.question))
        activity.recall=refreshBasisPages(s.notes,s.basisTarget.ids,activity.recall);
      const incompleteBasis=basisRequested && activity.recall?.basis?.some(trace=>!trace.total || trace.unresolved || trace.remaining);
      const unverifiedBasis=basisUnverified();
      const answer=s.basisTarget?.candidates ? '有 '+s.basisTarget.candidates.length+' 张同名的《'+s.basisTarget.title+'》。请附上要查的那张卡片，或在问题中写出它的完整 ID。\n\n'+s.basisTarget.candidates.map(id=>'- `ID '+id+'`').join('\n')
        : s.basisTarget?.ambiguous ? (s.basisTarget.pair?'请给出要比较的两条永久观点的标题或 ID。':'你想查哪条永久观点的依据？请给出卡片标题或附上选中的观点。')+(s.project?.unavailableCards?.length?'项目中有 '+s.project.unavailableCards.length+' 张关联卡暂时无法定位。':'')
        : (unverifiedBasis || incompleteBasis || verbatimBasis || basisRequested && activity.recall?.basis?.length>1)
        ? basisSummary(activity.recall,s.notes,s.basisTarget,unverifiedBasis||incompleteBasis?undefined:response.finalResponse,verbatimBasis)
        : projectLookupMissing() ? '本轮核对了项目卡片，可在已读笔记中打开。相关的旧阅读记录尚未核实。'
        : noteFile && recallNeedsVerification(response.finalResponse,activity.recall)
        ? '本轮回答的旧笔记依据未能核实，暂时无法确认你以前是否有过类似想法。'
        : unverifiedSave(response.finalResponse,s,activity.changes)?'本轮没有成功的笔记操作回执，文件未通过工作台写入。':response.finalResponse;
      const reviewed=activity.recall?.basis??[];
      const pair=basisRequested && !s.basisTarget.ambiguous && reviewed.length===2 &&
        reviewed.every(t=>!t.unresolved && !t.remaining) ? reviewed.map(t=>t.cardId) : undefined;
      if(activity.projectRead)await rememberProjectRead('learning_read_project');
      if(!fresh && (pair || agreementsChanged))await saveIdentity(pair);
      draftEdit=collectLiteratureEdits(events,s);
      const missing=missingDraftFields(s,draftEdit);
      const incomplete=missing.length?'本轮没有改动 Literature 草稿。尚缺'+missing.join('、')+'的完整工具回执。':'';
      const message=correctProjectAttribution(answer,s.project,activity.projectRead,previousProjectRead);
      const text=s.literature?draftAnswer(message,s.question,incomplete,!!draftEdit&&!missing.length):message;
      return {answer:text,read,...(evidenceCoverage.length?{evidenceCoverage}:{}),edit:missing.length?undefined:draftEdit,...activity,metrics};
    }
    if (rawPrompt) return {answer:response.finalResponse,metrics};
    let envelope;
    try {envelope=JSON.parse(await readFile(join(work,'proposal.json'),'utf8'));} catch(e){if(e.code!=='ENOENT') throw e;}
    if (!envelope && s.mode==='facts') return {proposal:{kind:'facts',text:response.finalResponse||'未找到可核验的事实',refs:[],facts:[]},metrics};
    if (!envelope || envelope.request!==s.request) throw Error('DSH 未返回可定位的学习建议。'+response.finalResponse.slice(0,180));
    return {proposal:checkProposal(s,envelope.result),metrics};
  } finally {
    signal?.removeEventListener('abort',abort);
    try{await harness.close();}finally{await relay?.close();}
  }
}
