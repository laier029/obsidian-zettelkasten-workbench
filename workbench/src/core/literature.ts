import { Buffer } from "node:buffer";
import type { App, TFile } from "obsidian";
import { sourceLabel, sourceLink } from "./anchors";
import type { LearningAnnotation } from "./types";
import { remapVaultPath } from "./vault-path";

const START_PREFIX = "<!-- learning-workbench:annotation:";
const END_PREFIX = "<!-- /learning-workbench:annotation:";

export function annotationBlock(annotation: LearningAnnotation): string {
  const encoded = Buffer.from(JSON.stringify(annotationMetadata(annotation)), "utf8").toString("base64url");
  const excerpt = annotation.excerpt.trim() || "（未能提取原文，请按来源定位回看。）";
  const supportingLabel = `${annotation.ai ? "来源、原文与 AI 解释" : "来源与原文"} · ${sourceLabel(annotation.locator)}`;
  const lines = [
    `- **我的理解 / 问题**：${annotation.understanding.trim()}`,
    "",
    "<details>",
    `<summary>${supportingLabel}</summary>`,
    "",
    "**来源**",
    "",
    sourceLink(annotation.locator),
    "",
    "**原文摘录**",
    "",
    excerpt,
  ];
  if (annotation.ai) {
    lines.push(
      "",
      "**AI 交互与解释**",
      "",
      `**我的问题**：${annotation.ai.question.trim()}`,
      "",
      "**AI 解释**",
      "",
      annotation.ai.answer.trim(),
    );
    if (annotation.ai.localSources.length) {
      lines.push("", "**资料内依据**", "", ...annotation.ai.localSources.map((source) => `- [${source.id}] ${sourceLink(source.locator)}：${oneLine(source.text)}`));
    }
    if (annotation.ai.webSources.length) {
      lines.push("", "**外部来源**", "", ...annotation.ai.webSources.map((source) => `- [${source.id}] [${escapeMarkdownLabel(source.title)}](${source.url})`));
    }
  }
  lines.push(
    "",
    `${START_PREFIX}${encoded} -->`,
    `${END_PREFIX}${annotation.id} -->`,
    "</details>",
  );
  return lines.join("\n");
}

export function appendAnnotation(content: string, annotation: LearningAnnotation): string {
  if (!annotation.understanding.trim()) throw new Error("请先填写自己的理解或问题。");
  if (content.includes(`${END_PREFIX}${annotation.id} -->`)) throw new Error("这条批注已经存在，未重复写入。");
  const heading = `## ${annotation.sectionTitle.trim() || "全文"}`;
  const normalized = content.replace(/\s+$/u, "");
  const block = annotationBlock(annotation);
  const headingIndex = findExactHeading(normalized, heading);
  if (headingIndex < 0) return `${normalized}\n\n${heading}\n\n${block}\n`;

  const afterHeading = normalized.indexOf("\n", headingIndex) + 1;
  const nextHeading = findNextChapterHeading(normalized, Math.max(afterHeading, headingIndex + heading.length));
  const insertAt = nextHeading < 0 ? normalized.length : nextHeading;
  const before = normalized.slice(0, insertAt).replace(/\s+$/u, "");
  const after = normalized.slice(insertAt).replace(/^\s+/u, "");
  return `${before}\n\n${block}\n${after ? `\n${after}\n` : ""}`;
}

export function parseAnnotationMetadata(content: string): Array<ReturnType<typeof decodeMetadata>> {
  const pattern = /<!-- learning-workbench:annotation:([A-Za-z0-9_-]+) -->/g;
  const results: Array<ReturnType<typeof decodeMetadata>> = [];
  for (const match of content.matchAll(pattern)) results.push(decodeMetadata(match[1]));
  return results;
}

export function remapLiteratureSourcePaths(content: string, oldPath: string, newPath: string): string {
  let output = content.replace(/<!-- learning-workbench:annotation:([A-Za-z0-9_-]+) -->/g, (whole, encoded: string) => {
    try {
      const metadata = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as { locator?: LearningAnnotation["locator"] };
      if (!metadata.locator) return whole;
      if ("path" in metadata.locator) metadata.locator.path = remapVaultPath(metadata.locator.path, oldPath, newPath);
      if ("pathOrUrl" in metadata.locator) metadata.locator.pathOrUrl = remapVaultPath(metadata.locator.pathOrUrl, oldPath, newPath);
      return `${START_PREFIX}${Buffer.from(JSON.stringify(metadata), "utf8").toString("base64url")} -->`;
    } catch { return whole; }
  });
  const wikiPath = new RegExp(`\\[\\[${escapeRegExp(oldPath)}(?=[/#|\\]])`, "g");
  output = output.replace(wikiPath, `[[${newPath}`);
  return output;
}

export class LiteratureService {
  constructor(private readonly app: App) {}

  async append(path: string, annotation: LearningAnnotation): Promise<void> {
    const abstract = this.app.vault.getAbstractFileByPath(path);
    if (!abstract || !isTFile(abstract)) throw new Error(`找不到 Literature：${path}`);
    await this.app.vault.process(abstract, (content) => appendAnnotation(content, annotation));
    const verified = await this.app.vault.cachedRead(abstract);
    if (!verified.includes(`${END_PREFIX}${annotation.id} -->`)) throw new Error("批注写入后回读验证失败。");
  }
}

function annotationMetadata(annotation: LearningAnnotation) {
  return {
    schemaVersion: annotation.schemaVersion,
    id: annotation.id,
    materialId: annotation.materialId,
    sourceId: annotation.sourceId,
    sectionId: annotation.sectionId,
    sectionTitle: annotation.sectionTitle,
    locator: annotation.locator,
    createdAt: annotation.createdAt,
  };
}

function decodeMetadata(value: string): {
  schemaVersion: number;
  id: string;
  materialId: string;
  sourceId: string;
  sectionId?: string;
  sectionTitle: string;
  locator: LearningAnnotation["locator"];
  createdAt: string;
} {
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")); }
  catch { throw new Error("Literature 中存在损坏的批注定位元数据。"); }
  if (!parsed || typeof parsed !== "object" || !("id" in parsed) || !("locator" in parsed)) throw new Error("Literature 批注定位元数据不完整。");
  return parsed as ReturnType<typeof decodeMetadata>;
}

function findExactHeading(content: string, heading: string): number {
  const pattern = new RegExp(`^${escapeRegExp(heading)}\\s*$`, "m");
  return content.search(pattern);
}

function findNextChapterHeading(content: string, offset: number): number {
  const relative = content.slice(offset).search(/^##\s+\S.*$/m);
  return relative < 0 ? -1 : offset + relative;
}

function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function oneLine(value: string): string { return value.replace(/\s+/g, " ").trim().slice(0, 220); }
function escapeMarkdownLabel(value: string): string { return value.replace(/[\[\]]/g, ""); }
function isTFile(value: unknown): value is TFile { return Boolean(value && typeof value === "object" && "extension" in value && "path" in value); }
