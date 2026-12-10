import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { rankViews } from './core.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const unavailable = '本地 multilingual-e5-small 暂不可用，当前按关键词查找。';

function preciseLocation({precision, locator: p}) {
  if (precision !== 'selection' || !p?.sourceId) return [];
  let position;
  if (p.kind === 'markdown' && p.endOffset > p.startOffset) position = [p.startOffset, p.endOffset];
  if (p.kind === 'pdf' && p.rects?.length) position = [p.page, p.rects.map(r => [r.left,r.top,r.width,r.height])];
  if (p.kind === 'epub' && p.cfi) position = p.cfi;
  return position ? [hash([p.sourceId, p.kind, position])] : [];
}

function entriesFor(records, topic) {
  const entries = new Map(), ambiguous = new Set();
  for (const record of records) {
    if (record.kind !== 'literature' || !record.id || !record.topics?.length || topic && !record.topics.includes(topic)) continue;
    const thought = record.text?.trim() ?? '';
    const quotes = [...new Set((record.quotes ?? []).map(text => text.trim()).filter(Boolean))];
    if (!thought && !quotes.length) continue;
    const materialId = record.address?.materialId || record.materialId;
    if (!materialId) continue;
    const locations = (record.origins ?? []).flatMap(preciseLocation);
    // Labels and menus add no meaning to an embedding. Preserve quote ownership for later reading.
    const input = thought || quotes.join('\n');
    const entry = {id:record.id, materialId, topics:record.topics, input, locations,
      hash:hash([materialId, thought, quotes, locations])};
    if (entries.has(entry.id) && entries.get(entry.id).hash !== entry.hash) ambiguous.add(entry.id);
    entries.set(entry.id,entry);
  }
  return [...entries.values()].filter(d => !ambiguous.has(d.id));
}

export function keywordLiteratureHits(records, options) {
  const entries=entriesFor(records,options.topic);
  const anchor = entries.find(row => row.id === options.anchorId);
  if (options.anchorId && !anchor) return [];
  const query = anchor?.input || options.query;
  if (!query) return [];
  const candidates = entries.filter(row => {
    if (!anchor) return true;
    const same = row.materialId === anchor.materialId;
    return row.id !== anchor.id && !(same && row.input === anchor.input) &&
      !(options.scope === 'same' && !same || options.scope === 'cross' && same) &&
      row.topics.some(name => anchor.topics.includes(name)) && !row.locations.some(l => anchor.locations.includes(l));
  });
  // Only lexical rank is available on this path; the response explicitly identifies keyword mode.
  return rankViews(candidates,query,d => d.input,options.limit).map(({id},i) => ({id,score:1/(i+1)}));
}

export class SemanticDiscovery {
  constructor({projectRoot, cacheDirectory, python, modelDirectory}) {
    this.worker = join(projectRoot, 'scripts', 'semantic-worker.py');
    this.python = python ?? join(projectRoot, '.local', 'semantic', 'venv', 'bin', 'python');
    this.modelDirectory = modelDirectory ?? join(projectRoot, '.local', 'semantic', 'model');
    this.cacheDirectory = cacheDirectory;
  }
  async run(action, payload) {
    const request = JSON.stringify({action, cacheDirectory:this.cacheDirectory, modelDirectory:this.modelDirectory, ...payload});
    return new Promise((resolve,reject) => {
      const child = spawn(this.python, ['-I', this.worker], {stdio:['pipe','pipe','pipe'], env:{...process.env,TOKENIZERS_PARALLELISM:'false'}});
      let output = '', message = '';
      const timeout = setTimeout(() => child.kill(), 120_000);
      child.stdout.setEncoding('utf8').on('data', chunk => {output += chunk;});
      child.stderr.setEncoding('utf8').on('data', chunk => {message = (message + chunk).slice(-1200);});
      child.on('error', err => {clearTimeout(timeout);reject(err);});
      child.stdin.on('error', () => { /* The process close event reports the worker failure. */ });
      child.on('close', code => {
        clearTimeout(timeout);
        try {
          if (code !== 0) throw Error(message.trim() || 'E5 worker 未完成');
          resolve(JSON.parse(output));
        } catch (err) {reject(err);}
      });
      child.stdin.end(request);
    });
  }
  async search(records, options) {
    const opts = {...options,query:options.query?.trim(),limit:Math.min(20,Math.max(1,options.limit ?? 6))};
    if (Boolean(opts.query) === Boolean(opts.anchorId)) throw Error('请提供一个查询或一条 Literature。');
    if (opts.scope && opts.scope !== 'all' && !opts.anchorId) throw Error('限定同资料或跨资料时，请选择起点 Literature。');
    if (opts.strategy === 'keyword') return {mode:'keyword',hits:keywordLiteratureHits(records,opts)};
    try {return await this.run('search',{records:entriesFor(records,opts.topic),options:opts});}
    catch {return {mode:'keyword',warning:unavailable,hits:keywordLiteratureHits(records,opts)};}
  }
  async peek(records, options={}) {
    const docs = entriesFor(records,options.topic);
    try {return await this.run('peek',{records:docs,options});}
    catch {return {mode:'keyword',warning:unavailable};}
  }
  async markSeen(key) {if (/^[a-f0-9]{64}$/.test(key)) await this.run('seen',{key});}
  async markOpened(key) {if (/^[a-f0-9]{64}$/.test(key)) await this.run('opened',{key});}
}
