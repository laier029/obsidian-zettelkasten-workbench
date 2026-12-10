import { Buffer } from "node:buffer";
import type { Material } from "./types";

const START = "<!-- learning-workbench:material:";
const END = "<!-- /learning-workbench:material -->";
const OUTLINE_START = "<!-- learning-workbench:outline:start -->";
const OUTLINE_END = "<!-- learning-workbench:outline:end -->";

export function materialNote(material: Material, existing = ""): string {
  const body = stripManaged(existing).trim();
  const metadata = Buffer.from(JSON.stringify(material), "utf8").toString("base64url");
  const header = [
    "---",
    "type: learning-material",
    `learning_workbench_id: ${yamlScalar(material.id)}`,
    `title: ${yamlScalar(material.title)}`,
    "---",
    "",
    `${START}${metadata} -->`,
    END,
    "",
    `# ${material.title}`,
    "",
    "## 学习前整理",
    "",
    `- 资料：${sourceSummary(material)}`,
    `- 主题：${material.topicPaths.map((path) => `[[${path}]]`).join("、") || "（尚未关联）"}`,
    "- 提示：这里仅整理资料、章节与主题。学习问题在阅读过程中形成。",
    "",
    OUTLINE_START,
    "## 章节导航",
    "",
    ...outlineLines(material),
    OUTLINE_END,
  ].join("\n");
  return `${header}${body ? `\n\n## 其他记录\n\n${body}` : ""}\n`;
}

export function literatureSkeleton(material: Material): string {
  return [
    "---",
    "type: literature-note",
    `material_id: ${yamlScalar(material.id)}`,
    `material: "[[${material.notePath}]]"`,
    "---",
    "",
    `# ${material.title} · Literature`,
    "",
    "> 这里集中记录每章真正学到的内容。每条批注默认展示自己的理解；来源、原文与 AI 解释合并折叠。",
    "",
    ...literatureHeadings(material),
    "",
  ].join("\n");
}

export function parseMaterialNote(content: string): Material | null {
  const match = content.match(/<!-- learning-workbench:material:([A-Za-z0-9_-]+) -->/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")) as Material;
    return parsed?.schemaVersion === 2 && Array.isArray(parsed.sources) && Array.isArray(parsed.sections) ? parsed : null;
  } catch {
    return null;
  }
}

function outlineLines(material: Material): string[] {
  if (!material.sections.length) return ["- （尚未识别章节；可以先阅读，稍后补充导航。）"];
  return material.sections.map((section) => {
    const source = material.sources.find((item) => item.id === section.sourceId);
    const indent = "  ".repeat(Math.max(0, section.level - 1));
    if (!source) return `${indent}- ${section.title}`;
    if (section.start.kind === "pdf") return `${indent}- [[${source.readingPath || source.path}#page=${section.start.page}|${section.title}]]`;
    if (section.start.kind === "markdown") return `${indent}- [[${source.path}${section.start.heading ? `#${section.start.heading}` : ""}|${section.title}]]`;
    return `${indent}- [${section.title}](obsidian://learning-workbench/open?kind=epub&sourceId=${encodeURIComponent(source.id)}&cfi=${encodeURIComponent(section.start.cfi || "")})`;
  });
}

function literatureHeadings(material: Material): string[] {
  const sections = material.sections.filter((section) => section.level === 1);
  return sections.flatMap((section) => [`## ${section.title}`, ""]);
}

function sourceSummary(material: Material): string {
  if (material.collection?.kind === "markdown-folder") return `Markdown 文件夹 \`${material.collection.rootPath}\`（${material.sources.length} 个文件）`;
  return material.sources.map((source) => `[[${source.readingPath || source.path}|${source.title}]]`).join("、") || "（尚未添加）";
}

function stripManaged(content: string): string {
  const outlineEnd = content.indexOf(OUTLINE_END);
  if (outlineEnd >= 0) return content.slice(outlineEnd + OUTLINE_END.length).replace(/^\s*## 其他记录\s*/u, "").trim();
  let output = content.replace(/^---\n[\s\S]*?\n---\n?/u, "");
  output = output.replace(/<!-- learning-workbench:material:[A-Za-z0-9_-]+ -->[\s\S]*?<!-- \/learning-workbench:material -->\n?/u, "");
  output = output.replace(/# .+\n[\s\S]*?<!-- learning-workbench:outline:start -->/u, "");
  output = output.replace(/<!-- learning-workbench:outline:end -->\n?/u, "");
  output = output.replace(/^## 其他记录\n+/u, "");
  return output;
}

function yamlScalar(value: string): string { return JSON.stringify(value); }
