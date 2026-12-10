import type { Material, TopicSummary } from "./types";

export const TOPIC_START = "<!-- learning-workbench:topic:start -->";
export const TOPIC_END = "<!-- learning-workbench:topic:end -->";

export function topicTitleFromPath(path: string): string {
  const name = normalizePath(path).split("/").filter(Boolean).at(-1) || "未命名主题";
  return name.replace(/\.md$/iu, "");
}

export function topicPathForTitle(folder: string, title: string): string {
  return normalizePath(`${folder}/${safeName(title)}.md`);
}

export function topicNote(title: string, materials: Material[], existing = ""): string {
  const managed = topicManagedBlock(materials);
  if (!existing.trim()) {
    return [
      `# ${title}`,
      "",
      "## 当前问题",
      "",
      managed,
      "",
      "## 阶段性认识",
      "",
      "## 已有永久观点",
      "",
    ].join("\n");
  }
  const start = existing.indexOf(TOPIC_START);
  const end = existing.indexOf(TOPIC_END);
  if ((start >= 0) !== (end >= 0)) throw new Error("主题页的工作台受控区标记不完整，请先修复后再更新关联。");
  if (start >= 0 && end >= start) {
    const before = existing.slice(0, start).replace(/\s+$/u, "");
    const after = existing.slice(end + TOPIC_END.length).replace(/^\s+/u, "").replace(/\s+$/u, "");
    return `${before}\n\n${managed}${after ? `\n\n${after}` : ""}\n`;
  }
  return `${existing.replace(/\s+$/u, "")}\n\n${managed}\n`;
}

export function topicSummaries(topicPaths: string[], materials: Material[], existingPaths: Set<string>): TopicSummary[] {
  const paths = new Set([...topicPaths.map(normalizePath), ...materials.flatMap((material) => material.topicPaths.map(normalizePath))]);
  return [...paths]
    .map((path) => ({
      path,
      title: topicTitleFromPath(path),
      materialIds: materials.filter((material) => material.topicPaths.map(normalizePath).includes(path)).map((material) => material.id),
      exists: existingPaths.has(path),
    }))
    .sort((left, right) => left.title.localeCompare(right.title, "zh-Hans-CN", { numeric: true, sensitivity: "base" }));
}

export function materialTopicLine(material: Material): string {
  const chapters = material.sections.filter((section) => section.level === 1).length;
  const kind = material.collection?.kind === "markdown-folder"
    ? `MARKDOWN · ${material.sources.length} 个文件`
    : [...new Set(material.sources.map((source) => source.kind.toUpperCase()))].join(" + ");
  const progress = chapters ? `${chapters} 个一级章节` : "章节尚未整理";
  return `- [[${material.notePath}|${material.title}]] · [[${material.literaturePath}|Literature]] · ${kind || "资料"} · ${progress}`;
}

function topicManagedBlock(materials: Material[]): string {
  const lines = materials.length
    ? [...materials].sort((left, right) => left.title.localeCompare(right.title, "zh-Hans-CN", { numeric: true, sensitivity: "base" })).map(materialTopicLine)
    : ["- （尚未关联资料）"];
  return [TOPIC_START, "## 工作台关联", "", ...lines, TOPIC_END].join("\n");
}

function safeName(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 120);
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\.\//u, "").replace(/\/$/u, "");
}
