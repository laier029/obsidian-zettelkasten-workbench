import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {apply} from '../learning-agent/plugin.mjs';

test('tools in one turn share their input snapshot; a new turn reads the latest note', async t=>{
  const directory=await mkdtemp(join(tmpdir(),'learning-snapshot-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const noteFile=join(directory,'notes.json');
  const note={id:'N-1',kind:'ordinary',title:'比较的条件',text:'按人数比较。',quotes:[],version:'v1'};
  await writeFile(join(directory,'context.json'),'{}');
  const turn=()=>{
    const tools=new Map();
    apply({tools:{register:tool=>tools.set(tool.name,tool)}},{directory,noteFile,evidenceOnly:true});
    return async()=>JSON.parse(await tools.get('learning_read_note').execute({id:note.id}));
  };
  const first=turn();
  await assert.rejects(first(),/ENOENT/);
  await writeFile(noteFile,JSON.stringify([note]));
  assert.deepEqual((await Promise.all([first(),first()])).map(n=>n.version),['v1','v1']);
  await writeFile(noteFile,JSON.stringify([{...note,text:'改用固定时段。',version:'v2'}]));
  assert.equal((await first()).text,note.text);
  assert.equal((await turn()()).text,'改用固定时段。');
});
