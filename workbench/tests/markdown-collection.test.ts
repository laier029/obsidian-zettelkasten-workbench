import test from "node:test";
import assert from "node:assert/strict";
import { resolveLearningSection } from "../src/core/anchors";
import { materialNote, parseMaterialNote } from "../src/core/material-note";
import type { Material, MaterialSection, MaterialSource } from "../src/core/types";
import { remapVaultPath } from "../src/core/vault-path";
import { deriveMarkdownTitle, isExcludedCollectionMarkdown, markdownRegistrationStatus, outlineForCollectionMarkdown, planMarkdownDocuments, reorderCollectionState } from "../src/markdown/collection";

test("collection scan rules exclude root management notes and sort paths naturally", () => {
  assert.equal(isExcludedCollectionMarkdown("资料/项目/资料.md", "资料/项目", "普通文字"), true);
  assert.equal(isExcludedCollectionMarkdown("资料/项目/01/正文.md", "资料/项目", "<!-- learning-workbench:material:abc -->"), true);
  assert.equal(isExcludedCollectionMarkdown("资料/项目/01/正文.md", "资料/项目", "# 正文"), false);
  const documents = planMarkdownDocuments([
    { path: "资料/项目/10/正文.md", relativePath: "10/正文.md", content: "# 第十章" },
    { path: "资料/项目/2/正文.md", relativePath: "2/正文.md", content: "# 第二章" },
  ]);
  assert.deepEqual(documents.map((item) => item.relativePath), ["2/正文.md", "10/正文.md"]);
});

test("chapter title prefers first H1, then parent directory, then filename", () => {
  assert.equal(deriveMarkdownTitle("# 智能体基础\n正文", "01/正文.md"), "智能体基础");
  assert.equal(deriveMarkdownTitle("没有标题", "01 前言/正文.md"), "01 前言");
  assert.equal(deriveMarkdownTitle("没有标题", "附录.md"), "附录");
});

test("duplicate source ownership is classified without automatic transfer", () => {
  assert.equal(markdownRegistrationStatus(undefined, "current"), "new");
  assert.equal(markdownRegistrationStatus("current", "current"), "existing");
  assert.equal(markdownRegistrationStatus("other", "current"), "conflict");
  assert.equal(markdownRegistrationStatus("standalone", undefined), "conflict");
});

test("file and collection root renames update exact paths and descendants only", () => {
  assert.equal(remapVaultPath("项目/01/正文.md", "项目", "项目-新"), "项目-新/01/正文.md");
  assert.equal(remapVaultPath("项目/01/正文.md", "项目/01/正文.md", "项目/01/第一章.md"), "项目/01/第一章.md");
  assert.equal(remapVaultPath("项目备份/01.md", "项目", "项目-新"), "项目备份/01.md");
});

test("each file becomes a level-one chapter and internal headings remain nested", () => {
  const sections = outlineForCollectionMarkdown("# 第一章\n\n## 第一节\n正文\n\n# 附加标题", "source_1", "第一章");
  assert.deepEqual(sections.map((section) => [section.title, section.level]), [["第一章", 1], ["第一节", 2], ["附加标题", 2]]);
  assert.equal(sections[0].id, "source_1:file");
});

test("duplicate file chapter titles are disambiguated by relative directory", () => {
  const documents = planMarkdownDocuments([
    { path: "项目/01/正文.md", relativePath: "01/正文.md", content: "# 概述" },
    { path: "项目/02/正文.md", relativePath: "02/正文.md", content: "# 概述" },
  ]);
  assert.deepEqual(documents.map((item) => item.chapterTitle), ["概述 · 01", "概述 · 02"]);
});

test("sync ordering keeps existing source ids, manual sections and missing files", () => {
  const sources: MaterialSource[] = [
    { id: "old-10", kind: "markdown", title: "第十章", path: "项目/10/正文.md" },
    { id: "missing", kind: "markdown", title: "缺失章", path: "项目/03/正文.md" },
    { id: "new-2", kind: "markdown", title: "第二章", path: "项目/02/正文.md" },
  ];
  const sections: MaterialSection[] = [
    { id: "manual", sourceId: "old-10", title: "人工调整标题", level: 1, order: 0, start: { kind: "markdown", offset: 0, heading: "第十章" } },
    { id: "missing:file", sourceId: "missing", title: "缺失章", level: 1, order: 1, start: { kind: "markdown", offset: 0, heading: "" } },
    { id: "new-2:file", sourceId: "new-2", title: "第二章", level: 1, order: 2, start: { kind: "markdown", offset: 0, heading: "第二章" } },
  ];
  const result = reorderCollectionState(sources, sections, "项目");
  assert.deepEqual(result.sources.map((source) => source.id), ["new-2", "missing", "old-10"]);
  assert.equal(result.sources.find((source) => source.path.includes("10/"))?.id, "old-10");
  assert.equal(result.sections.find((section) => section.id === "manual")?.title, "人工调整标题");
  assert.ok(result.sources.some((source) => source.id === "missing"));
});

test("collection learning scope resolves every internal locator to its file chapter", () => {
  const material = collectionMaterial();
  const section = resolveLearningSection(material, { kind: "markdown", sourceId: "s2", path: "项目/02.md", heading: "细节", startOffset: 80, endOffset: 90, quote: { exact: "内容" } });
  assert.equal(section?.id, "s2:file");
});

test("collection metadata remains schema v2 and old v2 notes still parse", () => {
  const collection = collectionMaterial();
  const note = materialNote(collection);
  assert.deepEqual(parseMaterialNote(note)?.collection, collection.collection);
  const legacy = { ...collection };
  delete legacy.collection;
  assert.equal(parseMaterialNote(materialNote(legacy))?.schemaVersion, 2);
  assert.match(note, /Markdown 文件夹 `项目`（2 个文件）/);
  assert.doesNotMatch(note, /\[\[项目\/01\.md\|/);
});

function collectionMaterial(): Material {
  return {
    schemaVersion: 2,
    id: "m",
    title: "项目",
    notePath: "项目/资料.md",
    literaturePath: "项目/Literature.md",
    topicPaths: [],
    collection: { kind: "markdown-folder", rootPath: "项目", recursive: true },
    sources: [
      { id: "s1", kind: "markdown", title: "第一章", path: "项目/01.md" },
      { id: "s2", kind: "markdown", title: "第二章", path: "项目/02.md" },
    ],
    sections: [
      { id: "s1:file", sourceId: "s1", title: "第一章", level: 1, order: 0, start: { kind: "markdown", offset: 0, heading: "第一章" } },
      { id: "s1:h2", sourceId: "s1", title: "细节", level: 2, order: 1, start: { kind: "markdown", offset: 20, heading: "细节" } },
      { id: "s2:file", sourceId: "s2", title: "第二章", level: 1, order: 2, start: { kind: "markdown", offset: 0, heading: "第二章" } },
      { id: "s2:h2", sourceId: "s2", title: "细节", level: 2, order: 3, start: { kind: "markdown", offset: 20, heading: "细节" } },
    ],
    createdAt: "2026-10-20T00:00:00.000Z",
    updatedAt: "2026-10-20T00:00:00.000Z",
  };
}
