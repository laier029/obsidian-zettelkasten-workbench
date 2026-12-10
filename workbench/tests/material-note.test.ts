import test from "node:test";
import assert from "node:assert/strict";
import { literatureSkeleton, materialNote, parseMaterialNote } from "../src/core/material-note";
import type { Material } from "../src/core/types";
import { outlineFromMarkdown } from "../src/core/markdown-outline";

const material: Material = {
  schemaVersion: 2, id: "material_demo", title: "示例书", notePath: "10 资料/示例书/资料.md", literaturePath: "10 资料/示例书/Literature.md", topicPaths: ["20 主题笔记/认识论.md"],
  sources: [{ id: "source_demo", kind: "pdf", title: "示例书.pdf", path: "10 资料/示例书/附件/示例书.pdf", status: "ready" }],
  sections: [
    { id: "s1", sourceId: "source_demo", title: "第一章", level: 1, order: 0, start: { kind: "pdf", page: 5 } },
    { id: "s2", sourceId: "source_demo", title: "第一节", level: 2, order: 1, start: { kind: "pdf", page: 8 } },
  ], createdAt: "2026-10-20T00:00:00.000Z", updatedAt: "2026-10-20T00:00:00.000Z",
};

test("material note is self-describing and keeps user content", () => {
  const first = materialNote(material);
  assert.deepEqual(parseMaterialNote(first), material);
  const updated = materialNote({ ...material, title: "新标题" }, `${first}\n我的旧记录`);
  assert.match(updated, /我的旧记录/);
  assert.equal((updated.match(/learning-workbench:outline:start/g) ?? []).length, 1);
  assert.equal((updated.match(/## 章节导航/g) ?? []).length, 1);
});

test("one literature note contains logical chapter headings", () => {
  const output = literatureSkeleton(material);
  assert.match(output, /## 第一章/);
  assert.doesNotMatch(output, /## 第一节/);
  assert.match(output, /material_id: "material_demo"/);
});

test("an unreviewed material does not create a permanent placeholder chapter", () => {
  const output = literatureSkeleton({ ...material, sections: [] });
  assert.doesNotMatch(output, /## 全文/);
});

test("a single Markdown document title is not treated as a chapter", () => {
  const sections = outlineFromMarkdown("# 文档标题\n\n## 第一章\n正文\n\n## 第二章\n正文", "md");
  assert.deepEqual(sections.map((section) => [section.title, section.level]), [["第一章", 1], ["第二章", 1]]);
});
