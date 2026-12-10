// A deterministic model double for exercising the real SDK, tool registry and session protocol.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require=createRequire(import.meta.url);
const toolRequire=createRequire(require.resolve('@deepseek-ai/dsh-tools'));
const {LlmAdapter}=await import(pathToFileURL(toolRequire.resolve('@deepseek-ai/dsh-llm')).href);
export const name='learning-fixture-provider';
export const inject=['llm'];
export function apply(ctx) {
  class Fixture extends LlmAdapter {
    async *stream(options) {
      const messages=options.messages;
      const lastUser=messages.findLastIndex(m=>m.role==='user' && m.source?.kind!=='runtime-context'
        && !m.content?.some?.(block=>block.text?.startsWith('<system-reminder>')));
      const turn=JSON.stringify(messages.slice(lastUser+1));
      const asked=JSON.stringify(messages[lastUser]);
      const count=messages.filter(m=>m.role==='user').length;
      const tools=new Set(options.tools?.map(t=>t.name));
      let block;
      if(asked.includes('partial-draft fixture')){
        if(!turn.includes('learning_evidence')&&!asked.includes('草稿尚缺'))block={name:'learning_evidence',arguments:'{}'};
        else if(!turn.includes('learning_edit_literature')){
          const patch=asked.includes('草稿尚缺')&&!asked.includes('never complete')?{quotes:['R1']}:{thought:'我的修订。'};
          block={name:'learning_edit_literature',arguments:JSON.stringify({json:JSON.stringify(patch)})};
        }
      } else if(asked.includes('CONTROLLED-DRAFT-INTENT')){
        if(!turn.includes('learning_evidence'))block={name:'learning_evidence',arguments:'{}'};
        else if(!turn.includes('learning_edit_literature'))block={name:'learning_edit_literature',
          arguments:JSON.stringify({json:JSON.stringify({thought:'模拟模型改写后的判断。',quotes:['R1']})})};
      } else if(asked.includes('saved quote tail fixture')){
        const schema=options.tools?.find(tool=>tool.name==='learning_read_note')?.parameters;
        if(schema?.properties?.quoteNumber?.type!=='number')throw Error('模型实际收到的读取工具未公开 quoteNumber。');
        const id=turn.match(/N-[a-f0-9]{16}/i)?.[0];
        if(!turn.includes('learning_search_notes')){
          block={name:'learning_search_notes',arguments:JSON.stringify({query:'类别分层',kind:'literature'})};
        } else if(id&&!turn.includes('quotePage')){
          block={name:'learning_read_note',arguments:JSON.stringify({id,quoteNumber:2,length:1})};
        } else if(id&&!turn.includes('阳性病例。')){
          const total=Number(turn.match(/totalLength[^0-9]*(\d+)/)?.[1]);
          if(total)block={name:'learning_read_note',arguments:JSON.stringify({id,quoteNumber:2,offset:Math.max(0,total-64),length:64})};
        }
      } else if(asked.includes('range pair fixture')){
        if(!turn.includes('VISIBLE-ONE'))block={name:'learning_evidence',arguments:JSON.stringify({id:'R1'})};
        else if(!turn.includes('VISIBLE-TWO'))block={name:'learning_evidence',arguments:JSON.stringify({id:'R2'})};
      } else if (asked.includes('material scope fixture')) {
        const hit=turn.match(/N-[a-f0-9]{16}/i)?.[0];
        if(!turn.includes('learning_search_notes'))
          block={name:'learning_search_notes',arguments:JSON.stringify({query:'验证数据 选模型',kind:'literature',scope:'cross'})};
        else if(hit && !turn.includes('learning_read_note'))
          block={name:'learning_read_note',arguments:JSON.stringify({id:hit})};
      } else if (asked.includes('reading pair fixture')) {
        if(!turn.includes('learning_evidence')){
          const id=asked.includes('仍需查阅')&&!asked.includes('ignore correction')?'R2':'R1';
          block={name:'learning_evidence',arguments:JSON.stringify({id})};
        }
      } else if (asked.includes('directory fixture')) {
        const followup=asked.includes('kind=literature');
        if(!followup && !turn.includes('learning_read_project'))
          block={name:'learning_read_project',arguments:'{}'};
        else if(!followup && !turn.includes('learning_read_note'))
          block={name:'learning_read_note',arguments:JSON.stringify({id:'N-c00'})};
        else if(followup && !turn.includes('learning_search_notes'))
          block={name:'learning_search_notes',arguments:JSON.stringify({query:'清点误差',kind:'literature'})};
        else if(followup && !asked.includes('preview only') && turn.includes('N-a01') && !turn.includes('learning_read_note'))
          block={name:'learning_read_note',arguments:JSON.stringify({id:'N-a01'})};
      } else if (asked.includes('two basis fixture')) {
        const step=messages.slice(lastUser+1).filter(message=>message.role==='tool').length;
        const ids=['N-c00','N-d00'];
        if(step<4)block={name:step%2?'learning_read_basis':'learning_read_note',arguments:JSON.stringify({id:ids[Math.floor(step/2)]})};
      } else if (tools.has('learning_read_note') && asked.includes('basis fixture') && !turn.includes('learning_read_note'))
        block={name:'learning_read_note',arguments:JSON.stringify({id:'N-c00'})};
      else if (tools.has('learning_read_basis') && asked.includes('basis fixture') && !turn.includes('learning_read_basis'))
        block={name:'learning_read_basis',arguments:JSON.stringify({id:'N-c00'})};
      else if (tools.has('learning_read_note') && asked.includes('extra card fixture') && !turn.includes('N-d00'))
        block={name:'learning_read_note',arguments:JSON.stringify({id:'N-d00'})};
      else if (tools.has('learning_read_project') && asked.includes('project fixture') && !turn.includes('learning_read_project'))
        block={name:'learning_read_project',arguments:'{}'};
      else if (tools.has('learning_search_notes') && asked.includes('change fixture update') && !turn.includes('learning_search_notes'))
        block={name:'learning_search_notes',arguments:JSON.stringify({query:'周报',kind:'ordinary'})};
      else if (tools.has('learning_read_note') && asked.includes('change fixture update') && !turn.includes('learning_read_note'))
        block={name:'learning_read_note',arguments:JSON.stringify({id:'N-b01'})};
      else if (tools.has('learning_update_note') && asked.includes('change fixture update') && !turn.includes('learning_update_note'))
        block={name:'learning_update_note',arguments:JSON.stringify({json:JSON.stringify({kind:'ordinary',targetId:'N-b01',append:'只比较相同条件。'})})};
      else if (tools.has('learning_create_note') && asked.includes('change fixture create') && !turn.includes('learning_create_note'))
        block={name:'learning_create_note',arguments:JSON.stringify({json:JSON.stringify({kind:'permanent',title:'比较条件',body:'只比较相同条件。'})})};
      else if (tools.has('learning_search_notes') && asked.includes('recall fixture') && !turn.includes('learning_search_notes'))
        block={name:'learning_search_notes',arguments:JSON.stringify({query:asked.includes('无匹配样本')?'橄榄油':'高价商品'})};
      else if (tools.has('learning_read_note') && asked.includes('recall fixture') && turn.includes('N-a01') && !turn.includes('learning_read_note'))
        block={name:'learning_read_note',arguments:JSON.stringify({id:'N-a01',...(asked.includes('original fixture')?{includeOriginal:true}:{})})};
      else if (tools.has('learning_propose_agreement') && asked.includes('rules fixture') && !turn.includes('learning_propose_agreement'))
        block={name:'learning_propose_agreement',arguments:JSON.stringify({rule:'逐字摘录时保留单位。'})};
      else if (tools.has('learning_evidence') && !turn.includes('learning_evidence') && !asked.includes('recall fixture') && !asked.includes('rules fixture')) block={name:'learning_evidence',arguments:'{}'};
      else if (tools.has('learning_propose') && !turn.includes('learning_propose')) block={name:'learning_propose',arguments:JSON.stringify({json:JSON.stringify({kind:'explain',text:'协议测试：已读取原文；用户轮次 '+count,refs:['source-demo'],facts:[]})})};
      if (block) {
        const id=crypto.randomUUID();
        yield {type:'block-start',index:0,blockType:'tool-call'};
        yield {type:'tool-call-delta',index:0,id,name:block.name,argumentsDelta:block.arguments};
        yield {type:'block-end',index:0,block:{type:'tool-call',id,...block}};
        yield {type:'finish',reason:{kind:'tool-calls'}};
      } else {
        let text=asked?'协议测试已完成':'';
        if(asked.includes('saved quote tail fixture')&&turn.includes('阳性病例。')){
          text='第二条已保存摘录的结尾写到了阳性病例。 ['+turn.match(/N-[a-f0-9]{16}/i)?.[0]+']';
        }
        if(asked.includes('material scope fixture')) {
          const hit=turn.match(/N-[a-f0-9]{16}/i)?.[0];
          text=hit?'已打开其他材料的记录 ['+hit+']。':'请先选定起点材料。';
        }
        if (asked.includes('directory fixture')) text=turn.includes('"learning_read_note"') && turn.includes('N-a01') ? '读到当时的观察 [N-a01]。' : '读到清点卡片 [N-c00]。';
        if (asked.includes('basis fixture')) text='已采用的两条 Literature：[N-a01]、[N-a02]。';
        if (asked.includes('extra card fixture')) text+='另有 [N-d00] 也被采用。';
        if (asked.includes('project fixture')) text+=turn;
        if(asked.includes('wiki coverage fixture'))text=JSON.stringify([{question:'证据覆盖',ids:['R1','R2']}]);
        if(asked.includes('range pair fixture'))text=JSON.stringify({relation:'条件不同',focus:'基数',
          ground:[{id:'R1',role:'我的记录',quote:'分组时要核对基数'},{id:'R2',role:'原文摘录',quote:asked.includes('report tail')?'末段才写出复核后的基数':'两组使用不同基数'}]});
        if(asked.includes('partial-draft fixture'))text='分母不同会影响比较。已写入右栏草稿。';
        else if(!tools.has('learning_propose') && !asked.includes('directory fixture') && !asked.includes('range pair fixture') && !asked.includes('wiki coverage fixture')){
          const prior=messages.slice(0,lastUser).filter(m=>m.role==='user');
          text+='；先前收到的消息 '+JSON.stringify(prior.map(m=>m.content));
        }
        yield {type:'block-start',index:0,blockType:'text'};
        yield {type:'text-delta',index:0,text};
        yield {type:'block-end',index:0,block:{type:'text',text}};
        yield {type:'finish',reason:{kind:'stop'}};
      }
    }
  }
  ctx.llm.registerAdapter(['learning-fixture'],new Fixture());
}
