import test from "node:test";
import assert from "node:assert/strict";
import { annotationBlock, appendAnnotation, parseAnnotationMetadata, remapLiteratureSourcePaths } from "../src/core/literature";
import type { LearningAnnotation } from "../src/core/types";

const annotation: LearningAnnotation = {
  schemaVersion: 1, id: "annotation_test", materialId: "material_test", sourceId: "source_test", sectionId: "section_1", sectionTitle: "第一章",
  locator: { kind: "pdf", sourceId: "source_test", path: "资料/书/附件/书.pdf", page: 12, quote: { exact: "原文" } },
  excerpt: "这是原文。", understanding: "这是我自己的理解。", createdAt: "2026-10-20T00:00:00.000Z",
};

test("annotation block keeps only own understanding visible and folds supporting material together", () => {
  const block = annotationBlock(annotation);
  assert.match(block, /我的理解 \/ 问题.*这是我自己的理解/);
  assert.match(block, /<summary>来源与原文 · PDF 第 12 页<\/summary>/);
  assert.match(block, /\*\*来源\*\*[\s\S]*PDF 第 12 页/);
  assert.match(block, /\*\*原文摘录\*\*[\s\S]*这是原文/);
  assert.equal((block.match(/<details>/g) ?? []).length, 1);
  assert.ok(block.indexOf("learning-workbench:annotation:") > block.indexOf("<details>"));
  assert.ok(block.indexOf("learning-workbench:annotation:") < block.indexOf("</details>"));
});

test("AI explanation shares the same collapsed supporting block", () => {
  const block = annotationBlock({
    ...annotation,
    ai: { question: "为什么？", answer: "因为趋势连续。", localSources: [], webSources: [] },
  });
  assert.match(block, /<summary>来源、原文与 AI 解释 · PDF 第 12 页<\/summary>/);
  assert.match(block, /\*\*AI 交互与解释\*\*[\s\S]*因为趋势连续/);
  assert.equal((block.match(/<details>/g) ?? []).length, 1);
});

test("append inserts under exact chapter without creating a chapter file", () => {
  const output = appendAnnotation("# Literature\n\n## 第一章\n\n## 第二章\n", annotation);
  assert.ok(output.indexOf("annotation_test") > output.indexOf("## 第一章"));
  assert.ok(output.indexOf("annotation_test") < output.indexOf("## 第二章"));
  assert.equal(parseAnnotationMetadata(output)[0].locator.kind, "pdf");
  assert.throws(() => appendAnnotation(output, annotation), /已经存在/);
});

test("formal annotation requires the learner's own words", () => {
  assert.throws(() => appendAnnotation("# Literature", { ...annotation, understanding: "  " }), /自己的理解/);
});

test("renaming a source folder updates visible links and hidden annotation locators", () => {
  const markdown: LearningAnnotation = {
    ...annotation,
    locator: { kind: "markdown", sourceId: "source_test", path: "资料/旧项目/01/正文.md", heading: "第一节", startOffset: 10, endOffset: 12, quote: { exact: "原文" } },
  };
  const before = `# Literature\n\n## 第一章\n\n${annotationBlock(markdown)}\n`;
  const after = remapLiteratureSourcePaths(before, "资料/旧项目", "资料/新项目");
  assert.match(after, /\[\[资料\/新项目\/01\/正文\.md#第一节\|/);
  const locator = parseAnnotationMetadata(after)[0].locator;
  assert.equal(locator.kind === "markdown" ? locator.path : "", "资料/新项目/01/正文.md");
});
