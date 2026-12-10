// Bound the actual UTF-8 tool receipt, including JSON escaping, independently of model tokenization.
const PAGE_BYTES = 4096;
const encodedBytes = value => Buffer.byteLength(JSON.stringify(value));

export function readEvidence(evidence, {id, offset = 0} = {}) {
  const rows = evidence.filter(item => id == null || item.id === id)
    .map(({id, text, label}) => ({id, text, label}));
  if (id != null && !rows.length) return {error:'未知来源 ID。请使用本轮列出的原文 ID。'};
  const totalLength = rows.reduce((total, row) => total + row.text.length, 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || (offset && offset >= totalLength))
    return {error:'原文位置无效，请使用同一查询返回的 nextOffset。'};
  if (offset === 0 && encodedBytes(rows) <= PAGE_BYTES) return rows;

  const records = [];
  let room = PAGE_BYTES - encodedBytes({records:[], totalLength, nextOffset:totalLength});
  let skipped = 0, nextOffset = offset;
  for (const row of rows) {
    const start = Math.max(0, offset - skipped);
    skipped += row.text.length;
    if (start >= row.text.length) continue;
    if (start && /[\uD800-\uDBFF]/u.test(row.text[start-1]) && /[\uDC00-\uDFFF]/u.test(row.text[start]))
      return {error:'位置落在字符中间，请使用同一查询返回的 nextOffset。'};
    // The prompt already contains the full source labels. Leave room for original text even with a long heading.
    const label = Array.from(row.label ?? '').slice(0,160).join('');
    const record = {id:row.id,label,offset:start,text:''};
    const available = room - encodedBytes(record) - (records.length ? 1 : 0);
    let size = 0, end = start;
    for (const character of row.text.slice(start)) {
      const bytes = encodedBytes(character) - 2;
      if (size + bytes > available) break;
      size += bytes;
      end += character.length;
    }
    if (end === start) break;
    record.text = row.text.slice(start,end);
    records.push(record);
    nextOffset += end - start;
    room = available - size;
    if (end < row.text.length) break;
  }
  return {records,totalLength,...(nextOffset < totalLength ? {nextOffset} : {})};
}
