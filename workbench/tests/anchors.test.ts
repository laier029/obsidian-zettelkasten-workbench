import test from "node:test";
import assert from "node:assert/strict";
import { locateMarkdownSelection, makeQuote, relocateMarkdown, resolveSection, sourceLink } from "../src/core/anchors";
import {findBestFuzzyMatch} from "../src/core/fuzzy-match";
import type { Material } from "../src/core/types";

test("markdown quote relocates after text is inserted before it", () => {
  const before = "前言\n这里是重要观点。\n结尾";
  const start = before.indexOf("重要观点");
  const locator = { kind: "markdown" as const, sourceId: "m", path: "文章.md", heading: "正文", startOffset: start, endOffset: start + 4, quote: makeQuote(before, start, start + 4) };
  const after = "新增内容\n" + before;
  const result = relocateMarkdown(after, locator);
  assert.equal(result.orphaned, false);
  assert.equal(after.slice(result.locator.startOffset, result.locator.endOffset), "重要观点");
});

test("logical section is selected by source position", () => {
  const material = { sections: [
    { id: "a", sourceId: "p", title: "一", level: 1, order: 0, start: { kind: "pdf" as const, page: 1 } },
    { id: "b", sourceId: "p", title: "二", level: 1, order: 1, start: { kind: "pdf" as const, page: 10 } },
  ] } as Material;
  assert.equal(resolveSection(material, { kind: "pdf", sourceId: "p", path: "x.pdf", page: 12 })?.id, "b");
  assert.match(sourceLink({ kind: "media", sourceId: "v", pathOrUrl: "https://example.com/v", startSeconds: 65 }), /视频 1:05.*start=65/);
});

test("markdown selection recovers from an unreliable editor cursor", () => {
  const content = "# 标题\n\n## 第一章\n摘录只是证据，不是学习成果。";
  const selected = "摘录只是证据";
  const range = locateMarkdownSelection(content, selected, 0, selected.length);
  assert.equal(content.slice(range.startOffset, range.endOffset), selected);
  assert.ok(range.startOffset > content.indexOf("第一章"));
});

test("identical passages without distinguishing context do not silently choose a new original",()=>{
  const locator={kind:"markdown" as const,sourceId:"s",path:"书.md",startOffset:20,endOffset:22,quote:{exact:"原话"}};
  assert.equal(relocateMarkdown("前面原话后面，前面原话后面",locator).orphaned,true);
});

test("reading margins can relocate a short edit or a long exact quote without an unbounded approximate scan",()=>{
  const old="这是课堂登记表上的二十条记录。";
  assert.ok(findBestFuzzyMatch(old.replace("二十","三十"),old,0));
  const long=old.repeat(750);
  assert.equal(findBestFuzzyMatch(long.slice(0,-1)+"？",long,0),null);
  assert.equal(findBestFuzzyMatch("附加前言\n"+long,long,0)?.startOffset,5);
});
