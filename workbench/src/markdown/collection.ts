import type { MaterialSection, MaterialSource } from "../core/types";
import { markdownHeadings } from "../core/markdown-outline";

export interface MarkdownDocumentInput {
  path: string;
  relativePath: string;
  content: string;
}

export interface PlannedMarkdownDocument extends MarkdownDocumentInput {
  baseTitle: string;
  chapterTitle: string;
}

export type MarkdownRegistrationStatus = "new" | "existing" | "conflict";

export function markdownRegistrationStatus(ownerMaterialId?: string, currentMaterialId?: string): MarkdownRegistrationStatus {
  if (!ownerMaterialId) return "new";
  return ownerMaterialId === currentMaterialId ? "existing" : "conflict";
}

export function isExcludedCollectionMarkdown(path: string, rootPath: string, content: string): boolean {
  const relative = relativeToRoot(rootPath, path);
  if (!relative.includes("/") && ["资料.md", "Literature.md"].includes(relative)) return true;
  return content.includes("<!-- learning-workbench:material:");
}

export function planMarkdownDocuments(inputs: MarkdownDocumentInput[]): PlannedMarkdownDocument[] {
  const ordered = [...inputs].sort((left, right) => naturalPathCompare(left.relativePath, right.relativePath));
  const planned = ordered.map((input) => ({ ...input, baseTitle: deriveMarkdownTitle(input.content, input.relativePath), chapterTitle: "" }));
  const counts = new Map<string, number>();
  for (const item of planned) counts.set(normalizeTitle(item.baseTitle), (counts.get(normalizeTitle(item.baseTitle)) ?? 0) + 1);
  const used = new Set<string>();
  for (const item of planned) {
    const duplicate = (counts.get(normalizeTitle(item.baseTitle)) ?? 0) > 1;
    item.chapterTitle = uniqueChapterTitle(item.baseTitle, item.relativePath, used, duplicate);
    used.add(normalizeTitle(item.chapterTitle));
  }
  return planned;
}

export function deriveMarkdownTitle(content: string, relativePath: string): string {
  const firstH1 = markdownHeadings(content).find(h=>h.level===1)?.heading;
  if (firstH1?.trim()) return cleanHeading(firstH1);
  const parts = normalizeSlashes(relativePath).split("/").filter(Boolean);
  if (parts.length > 1) return parts.at(-2)!;
  return stripMarkdownExtension(parts.at(-1) || "未命名章节");
}

export function uniqueChapterTitle(baseTitle: string, relativePath: string, reserved: Set<string>, forceSuffix = false): string {
  const cleanBase = cleanHeading(baseTitle) || "未命名章节";
  const normalizedBase = normalizeTitle(cleanBase);
  if (!forceSuffix && !reserved.has(normalizedBase)) return cleanBase;
  const parts = normalizeSlashes(relativePath).split("/").filter(Boolean);
  const parent = parts.length > 1 ? parts.slice(0, -1).join(" / ") : "";
  const stem = stripMarkdownExtension(parts.at(-1) || "文件");
  const suffixes = [parent, stripMarkdownExtension(relativePath).replaceAll("/", " / "), stem].filter(Boolean);
  for (const suffix of suffixes) {
    const candidate = `${cleanBase} · ${suffix}`;
    if (!reserved.has(normalizeTitle(candidate))) return candidate;
  }
  let counter = 2;
  while (reserved.has(normalizeTitle(`${cleanBase}（${counter}）`))) counter += 1;
  return `${cleanBase}（${counter}）`;
}

export function chapterTitleKey(value: string): string { return normalizeTitle(value); }

export function outlineForCollectionMarkdown(content: string, sourceId: string, chapterTitle: string): MaterialSection[] {
  const headings = markdownHeadings(content).map(({heading,level,key,position}) => ({
    key,title:cleanHeading(heading),level,offset:position.start.offset
  }));
  const titleHeading = headings.find((heading) => heading.level === 1);
  const internal = headings.filter((heading) => heading !== titleHeading);
  if (internal[0] && normalizeTitle(internal[0].title) === normalizeTitle(chapterTitle)) internal.shift();
  return [
    {
      id: `${sourceId}:file`,
      sourceId,
      title: chapterTitle,
      level: 1,
      order: 0,
      start: { kind: "markdown", offset: 0, heading: titleHeading?.title ?? "" },
    },
    ...internal.map((heading, order) => ({
      id: sourceId+':'+heading.key,
      sourceId,
      title: heading.title,
      level: Math.max(2, heading.level),
      order: order + 1,
      start: { kind: "markdown" as const, offset: heading.offset, heading: heading.title },
    })),
  ];
}

export function reorderCollectionState(
  sources: MaterialSource[],
  sections: MaterialSection[],
  rootPath: string,
): { sources: MaterialSource[]; sections: MaterialSection[] } {
  const orderedSources = [...sources].sort((left, right) => naturalPathCompare(relativeToRoot(rootPath, left.path), relativeToRoot(rootPath, right.path)));
  const bySource = new Map<string, MaterialSection[]>();
  for (const section of sections) {
    const group = bySource.get(section.sourceId) ?? [];
    group.push(section);
    bySource.set(section.sourceId, group);
  }
  const orderedSections = orderedSources.flatMap((source) => (bySource.get(source.id) ?? []).sort((left, right) => left.order - right.order));
  return { sources: orderedSources, sections: orderedSections.map((section, order) => ({ ...section, order })) };
}

export function naturalPathCompare(left: string, right: string): number {
  return normalizeSlashes(left).localeCompare(normalizeSlashes(right), "zh-Hans-CN", { numeric: true, sensitivity: "base" });
}

export function relativeToRoot(rootPath: string, path: string): string {
  const root = normalizeSlashes(rootPath).replace(/\/$/u, "");
  const target = normalizeSlashes(path);
  return target.startsWith(`${root}/`) ? target.slice(root.length + 1) : target;
}

function stripMarkdownExtension(value: string): string { return value.replace(/\.md$/i, ""); }
function cleanHeading(value: string): string { return value.replace(/\s+#+\s*$/u, "").trim(); }
function normalizeTitle(value: string): string { return value.normalize("NFKC").trim().toLocaleLowerCase("zh-Hans-CN"); }
function normalizeSlashes(value: string): string { return value.replaceAll("\\", "/").replace(/^\.\//u, ""); }
