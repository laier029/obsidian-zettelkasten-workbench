import type { IndexedUnit, LocalEvidence, SourceLocator } from "./types";

const STOP_WORDS = new Set(["什么", "怎么", "为什么", "如何", "哪些", "这个", "那个", "这些", "那些", "我们", "可以", "是否", "以及", "请问", "一下", "本书", "作者", "章节", "the", "a", "an", "is", "are", "of", "to", "and", "in", "for"]);
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });

interface Chunk {
  unit: IndexedUnit;
  start: number;
  end: number;
  terms: Map<string, number>;
  length: number;
}

export class MaterialIndex {
  private readonly chunks: Chunk[];
  private readonly frequencies = new Map<string, number>();
  private readonly averageLength: number;

  constructor(private readonly units: IndexedUnit[]) {
    this.chunks = units.flatMap(makeChunks);
    this.averageLength = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0) / Math.max(1, this.chunks.length);
    for (const chunk of this.chunks) for (const term of chunk.terms.keys()) this.frequencies.set(term, (this.frequencies.get(term) ?? 0) + 1);
  }

  section(sectionId: string | undefined, maxCharacters = 24_000): LocalEvidence[] {
    if (!sectionId) return [];
    const matches = this.units.filter((unit) => unit.sectionId === sectionId);
    return evidenceFromUnits(matches, maxCharacters, "S");
  }

  search(query: string, limit = 6): LocalEvidence[] {
    const queryTerms = [...new Set(tokens(query.slice(0, 2_000)))];
    if (!queryTerms.length) return [];
    const ranked = this.chunks.map((chunk) => {
      let score = 0;
      for (const term of queryTerms) {
        const count = chunk.terms.get(term) ?? 0;
        if (!count) continue;
        const df = this.frequencies.get(term) ?? 0;
        const idf = Math.log(1 + (this.chunks.length - df + 0.5) / (df + 0.5));
        score += idf * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * chunk.length / this.averageLength));
      }
      if (chunk.unit.title) score += queryTerms.some((term) => chunk.unit.title.toLocaleLowerCase().includes(term)) ? 0.35 : 0;
      return { chunk, score };
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.chunk.start - b.chunk.start);

    const used = new Set<string>();
    const output: LocalEvidence[] = [];
    for (const { chunk } of ranked) {
      const key = `${chunk.unit.id}:${chunk.start}`;
      if (used.has(key)) continue;
      used.add(key);
      output.push({
        id: `S${output.length + 1}`,
        label: chunk.unit.title,
        text: chunk.unit.text.slice(Math.max(0, chunk.start - 240), Math.min(chunk.unit.text.length, chunk.end + 240)),
        locator: cloneLocator(chunk.unit.locator),
      });
      if (output.length >= Math.max(1, Math.min(limit, 12))) break;
    }
    return output;
  }

  allUnits(): IndexedUnit[] { return this.units.map((unit) => ({ ...unit, locator: cloneLocator(unit.locator) })); }
}

function makeChunks(unit: IndexedUnit): Chunk[] {
  const chunks: Chunk[] = [];
  for (let start = 0; start < unit.text.length;) {
    const target = Math.min(start + 3_200, unit.text.length);
    let end = target;
    if (target < unit.text.length) {
      const boundary = Math.max(unit.text.lastIndexOf("\n", target), unit.text.lastIndexOf("。", target), unit.text.lastIndexOf(". ", target));
      if (boundary >= start + 1_600) end = boundary + 1;
    }
    const words = tokens(unit.text.slice(start, end), true);
    const terms = new Map<string, number>();
    for (const token of words) terms.set(token, (terms.get(token) ?? 0) + 1);
    if (words.length) chunks.push({ unit, start, end, terms, length: words.length });
    if (end <= start) break;
    start = Math.max(end - 480, start + 1);
  }
  return chunks;
}

function tokens(text: string, includeSingle = false): string[] {
  const normalized = text.normalize("NFKC").toLocaleLowerCase().replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu, "$1");
  const output: string[] = [];
  for (const part of segmenter.segment(normalized)) {
    if (part.isWordLike && !STOP_WORDS.has(part.segment) && (/^[a-z0-9]/.test(part.segment) || Array.from(part.segment).length > 1)) output.push(part.segment);
  }
  for (const run of normalized.match(/\p{Script=Han}+/gu) ?? []) {
    const characters = Array.from(run);
    if (includeSingle) output.push(...characters);
    for (let index = 0; index < characters.length - 1; index += 1) {
      const pair = characters[index] + characters[index + 1];
      if (!STOP_WORDS.has(pair)) output.push(pair);
    }
  }
  if (/^\p{Script=Han}$/u.test(normalized.trim())) output.push(normalized.trim());
  return output;
}

function evidenceFromUnits(units: IndexedUnit[], maxCharacters: number, prefix: string): LocalEvidence[] {
  const output: LocalEvidence[] = [];
  let remaining = maxCharacters;
  for (const unit of units) {
    if (remaining <= 0) break;
    const text = unit.text.slice(0, remaining);
    output.push({ id: `${prefix}${output.length + 1}`, label: unit.title, text, locator: cloneLocator(unit.locator) });
    remaining -= text.length;
  }
  return output;
}

function cloneLocator(locator: SourceLocator): SourceLocator {
  return JSON.parse(JSON.stringify(locator)) as SourceLocator;
}
