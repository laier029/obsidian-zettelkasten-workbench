import test from "node:test";
import assert from "node:assert/strict";
import { materialTopicLine, TOPIC_START, topicNote, topicPathForTitle, topicSummaries } from "../src/core/topic-note";
import { materialNote, parseMaterialNote } from "../src/core/material-note";
import type { Material } from "../src/core/types";

test("topic note adds one managed area without changing handwritten sections", () => {
  const existing = "# 投资\n\n## 当前问题\n\n我自己的问题\n\n## 已有永久观点\n\n暂未形成。\n";
  const first = topicNote("投资", [pdfMaterial], existing);
  assert.match(first, /我自己的问题/);
  assert.match(first, /暂未形成/);
  assert.match(first, /\[\[资料\/技术分析\/资料\.md\|技术分析\]\]/);
  const second = topicNote("投资", [markdownCollection], first);
  assert.equal((second.match(new RegExp(TOPIC_START, "g")) ?? []).length, 1);
  assert.doesNotMatch(second, /资料\/技术分析\/资料\.md/);
  assert.match(second, /资料\/智能体\/资料\.md/);
  assert.match(second, /我自己的问题/);
});

test("new topic note has learner-owned sections and a managed relation section", () => {
  const output = topicNote("行为金融", []);
  assert.match(output, /^# 行为金融/m);
  assert.match(output, /## 当前问题/);
  assert.match(output, /## 工作台关联/);
  assert.match(output, /尚未关联资料/);
  assert.match(output, /## 阶段性认识/);
  assert.match(output, /## 已有永久观点/);
});

test("an incomplete managed marker blocks changes instead of duplicating content", () => {
  assert.throws(() => topicNote("投资", [pdfMaterial], `# 投资\n\n${TOPIC_START}\n`), /标记不完整/);
});

test("topic summaries include empty notes and missing referenced notes", () => {
  const materials = [pdfMaterial, { ...markdownCollection, topicPaths: ["主题/缺失.md"] }];
  const summaries = topicSummaries(["主题/投资.md", "主题/行为金融.md"], materials, new Set(["主题/投资.md", "主题/行为金融.md"]));
  assert.equal(summaries.length, 3);
  assert.deepEqual(Object.fromEntries(summaries.map((topic) => [topic.title, [topic.materialIds.length, topic.exists]])), {
    "行为金融": [0, true],
    "投资": [1, true],
    "缺失": [1, false],
  });
});

test("topic paths are created inside the configured folder with safe filenames", () => {
  assert.equal(topicPathForTitle("主题", "技术/分析"), "主题/技术-分析.md");
});

test("topic relation lines show material, Literature, source type and progress", () => {
  assert.match(materialTopicLine(markdownCollection), /MARKDOWN · 2 个文件 · 2 个一级章节/);
  assert.match(materialTopicLine(pdfMaterial), /PDF · 1 个一级章节/);
});

test("schema v2 material metadata remains the source of truth for topic recovery", () => {
  const recovered = parseMaterialNote(materialNote({ ...pdfMaterial, topicPaths: ["主题/投资.md", "主题/交易心理.md"] }));
  assert.deepEqual(recovered?.topicPaths, ["主题/投资.md", "主题/交易心理.md"]);
  assert.equal(recovered?.schemaVersion, 2);
});

const pdfMaterial: Material = {
  schemaVersion: 2,
  id: "pdf",
  title: "技术分析",
  notePath: "资料/技术分析/资料.md",
  literaturePath: "资料/技术分析/Literature.md",
  topicPaths: ["主题/投资.md"],
  sources: [{ id: "pdf-source", kind: "pdf", title: "技术分析.pdf", path: "资料/技术分析/技术分析.pdf" }],
  sections: [{ id: "pdf-section", sourceId: "pdf-source", title: "第一章", level: 1, order: 0, start: { kind: "pdf", page: 1 } }],
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};

const markdownCollection: Material = {
  schemaVersion: 2,
  id: "markdown",
  title: "智能体",
  notePath: "资料/智能体/资料.md",
  literaturePath: "资料/智能体/Literature.md",
  topicPaths: ["主题/人工智能.md"],
  collection: { kind: "markdown-folder", rootPath: "资料/智能体", recursive: true },
  sources: [
    { id: "m1", kind: "markdown", title: "第一章", path: "资料/智能体/01.md" },
    { id: "m2", kind: "markdown", title: "第二章", path: "资料/智能体/02.md" },
  ],
  sections: [
    { id: "m1:file", sourceId: "m1", title: "第一章", level: 1, order: 0, start: { kind: "markdown", offset: 0, heading: "第一章" } },
    { id: "m2:file", sourceId: "m2", title: "第二章", level: 1, order: 1, start: { kind: "markdown", offset: 0, heading: "第二章" } },
  ],
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};
