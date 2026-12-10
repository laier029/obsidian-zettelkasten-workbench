"""Local-only E5 inference and vault-private derived state. JSON on stdin/stdout."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

MODEL_VERSION = 'multilingual-e5-small:761b726:query-prefix:v1'
MIN_DISCOVERY_SCORE = 0.85


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def encode(texts, directory):
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer
    tokenizer = Tokenizer.from_file(str(directory / 'tokenizer.json'))
    tokenizer.enable_truncation(max_length=512)
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id('<pad>'), pad_token='<pad>')
    config = ort.SessionOptions()
    config.intra_op_num_threads = 2
    config.inter_op_num_threads = 1
    session = ort.InferenceSession(str(directory / 'model_quantized.onnx'), sess_options=config,
                                   providers=['CPUExecutionProvider'])
    names = {item.name for item in session.get_inputs()}
    for start in range(0, len(texts), 8):
        batch = tokenizer.encode_batch(['query: ' + text for text in texts[start:start + 8]])
        mask = np.asarray([entry.attention_mask for entry in batch], dtype=np.int64)
        inputs = {'input_ids': np.asarray([entry.ids for entry in batch], dtype=np.int64), 'attention_mask': mask}
        if 'token_type_ids' in names:
            inputs['token_type_ids'] = np.zeros_like(mask)
        hidden = session.run(None, inputs)[0]
        pooled = (hidden * mask[..., None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
        pooled /= np.linalg.norm(pooled, axis=1, keepdims=True)
        yield from pooled.astype('<f4')


def vectors_for(conn, docs, query, model_dir):
    import numpy as np
    texts = dict.fromkeys(d['input'] for d in docs)
    if query:
        texts[query] = None
    vectors, missing = {}, []
    for text in texts:
        row = conn.execute('select vec from vectors where hash=?', (digest([MODEL_VERSION, text]),)).fetchone()
        if row and len(row[0]) == 384 * 4:
            vectors[text] = np.frombuffer(row[0], dtype='<f4')
        else:
            missing.append(text)
    if missing:
        for text, vector in zip(missing, encode(missing, model_dir), strict=True):
            if vector.shape != (384,) or not np.all(np.isfinite(vector)):
                raise ValueError('E5 返回了无效向量')
            vectors[text] = vector
            conn.execute('insert or ignore into vectors values(?, ?)', (digest([MODEL_VERSION, text]), vector.tobytes()))
        conn.commit()
    return vectors, len(missing)


def compare(a, b, scope):
    if a['id'] == b['id'] or not (set(a['topics']) & set(b['topics'])):
        return False
    same = a['materialId'] == b['materialId']
    if scope == 'same' and not same or scope == 'cross' and same:
        return False
    if set(a['locations']) & set(b['locations']):
        return False
    # Equal quoted words in different original sources can still be useful;
    # reject the same claim captured twice from the same material without a precise anchor.
    return not (same and a['input'] == b['input'])


def search_tails(docs, model_dir):
    # Keep the existing lead vector and reuse its cache key. Only manual search needs
    # a second vector for a closing thought that exceeded the model's token window.
    possible = {d['input'] for d in docs if len(d['input'].encode('utf-8')) >= 512}
    if not possible:
        return {}
    from tokenizers import Tokenizer
    tokenizer = Tokenizer.from_file(str(model_dir / 'tokenizer.json'))
    tokenizer.enable_truncation(max_length=512)
    tails = {}
    for text in possible:
        # Bound the diagnostic tokenizer input as well as the extra model input.
        if not tokenizer.encode('query: ' + text[:4096]).overflowing:
            continue
        last = text.rstrip()[-256:].strip()
        if last and last != text:
            tails[text] = last
    return tails


def rank_search(docs, vectors, opts, tails):
    anchor = next((d for d in docs if d['id'] == opts.get('anchorId')), None)
    text = anchor['input'] if anchor else opts.get('query')
    if not text:
        return []
    def parts(value):
        return (vectors[value], vectors[tails[value]]) if value in tails else (vectors[value],)
    queries = parts(text) if anchor else (vectors[text],)
    hits = [{'id': d['id'], 'score': max(float(q @ v) for q in queries for v in parts(d['input']))}
            for d in docs if not anchor or compare(anchor, d, opts.get('scope'))]
    return sorted(hits, key=lambda hit: (-hit['score'], hit['id']))[:opts['limit']]


def discover(conn, docs, vectors, opts):
    scan = digest([opts.get('topic'), opts.get('scope') or 'all', MODEL_VERSION])
    row = conn.execute('select snapshot,pending from scans where scope=?', (scan,)).fetchone()
    previous = json.loads(row[0]) if row else {}
    snapshot = {d['id']: [d['hash'], sorted(d['topics'])] for d in docs}
    pending = json.loads(row[1]) if row and row[1] else None
    if pending and all(snapshot.get(key) == previous.get(key) and key in snapshot for key in [pending['leftId'], pending['rightId']]):
        if not conn.execute('select 1 from seen where pair=?', (pending['key'],)).fetchone():
            return pending
    changed = [d for d in docs if snapshot[d['id']] != previous.get(d['id'])]
    seen = {row[0] for row in conn.execute('select pair from seen')} if changed else set()
    best = None
    for a in changed:
        for b in docs:
            if not compare(a, b, opts.get('scope')):
                continue
            score = float(vectors[a['input']] @ vectors[b['input']])
            if score < MIN_DISCOVERY_SCORE or (best and score <= best['score']):
                continue
            key = digest(sorted([[a['id'], a['hash']], [b['id'], b['hash']]]))
            if key not in seen:
                best = {'key': key, 'leftId': a['id'], 'rightId': b['id'], 'topic': opts.get('topic') or sorted(set(a['topics']) & set(b['topics']))[0], 'score': score}
    conn.execute('insert or replace into scans values(?,?,?)', (scan, json.dumps(snapshot), json.dumps(best) if best else None))
    return best


def main():
    req = json.load(sys.stdin)
    cache = Path(req['cacheDirectory'])
    cache.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(cache / 'e5-v1.sqlite3', timeout=45)
    conn.executescript('''create table if not exists vectors(hash text primary key,vec blob not null);
        create table if not exists seen(pair text primary key,opened integer not null);
        create table if not exists scans(scope text primary key,snapshot text not null,pending text);''')
    action = req['action']
    if action in ['seen', 'opened']:
        with conn:
            conn.execute('insert into seen values(?,?) on conflict(pair) do update set opened=max(opened,excluded.opened)',
                         (req['key'], int(action == 'opened')))
        return {}
    opts, docs = req['options'], req['records']
    model_dir = Path(req['modelDirectory'])
    if not (model_dir / 'model_quantized.onnx').is_file() or not (model_dir / 'tokenizer.json').is_file():
        raise FileNotFoundError('本地 multilingual-e5-small 尚未就绪')
    tails = search_tails(docs, model_dir) if action == 'search' else {}
    inputs = docs + [{'input': value} for value in sorted(set(tails.values()))]
    vecs, count = vectors_for(conn, inputs, opts.get('query'), model_dir)
    result = {'mode': 'semantic', 'embedded': count}
    if action == 'search':
        result['hits'] = rank_search(docs, vecs, opts, tails)
    elif action == 'peek':
        # Transactions cover reading and reserving the displayed pair across DSH/UI processes.
        with conn:
            conn.execute('begin immediate')
            pair = discover(conn, docs, vecs, opts)
        if pair:
            result['candidate'] = pair
    return result


if __name__ == '__main__':
    try:
        json.dump(main(), sys.stdout, ensure_ascii=False, allow_nan=False)
    except Exception as err:
        print(str(err), file=sys.stderr)
        sys.exit(1)
