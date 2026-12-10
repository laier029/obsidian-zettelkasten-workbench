import { Buffer } from "node:buffer";
import type { ViewRecord } from "./learning-agent";

export interface Idea {
  id: string;
  path: string;
  text: string;
  basis: string;
}

// The marker is already written by the original Workbench. Keep its block ID across revisions.
function blocks(content: string) {
  return Array.from(content.matchAll(/^([^\r\n]+) \^([a-zA-Z0-9-]+)\r?\n\r?\n依据：([^\r\n]*)\r?\n<!-- learning-draft:\2 -->$/gm));
}

export function readIdeas(content: string, path: string): Idea[] {
  return blocks(content).map(match => ({id: match[2], path, text: match[1], basis: match[3]}));
}

export function basisLink(ref: ViewRecord): string {
  const label = ref.text.slice(0, 38).replace(/[\[\]|\r\n]/g, " ");
  return "[[" + ref.path.replace(/\.md$/i, "") + "#^" + ref.id + "|" + label + "]]";
}

export function reviseIdea(content: string, previous: Idea, proposal: string, ref?: ViewRecord): string {
  const text = proposal.trim().replace(/\s*\r?\n\s*/g, " ");
  if (!text) throw Error("请写下现在的判断。");
  const matches = blocks(content).filter(match => match[2] === previous.id);
  if (matches.length !== 1) throw Error("观点的位置已变化，请重新打开。");
  const match = matches[0];
  const extra = ref && !match[3].includes("#^" + ref.id + "|") ? basisLink(ref) : "";
  if (match[1] === text && !extra) return content;
  if (match[1] !== previous.text || match[3] !== previous.basis) throw Error("这条观点已被编辑，请重新打开并核对。");
  const eol = match[0].includes("\r\n") ? "\r\n" : "\n";
  const basis = [match[3], extra].filter(Boolean).join(" · ");
  const replacement = [
    text + " ^" + previous.id, "", "依据：" + basis, "<!-- learning-draft:" + previous.id + " -->", "",
    "> [!info]- 修订前的判断", "> " + previous.text, "> ", "> 当时的依据：" + previous.basis,
  ].join(eol);
  return content.slice(0, match.index) + replacement + content.slice(match.index! + match[0].length);
}

export function usageCitation(idea: Idea): string {
  const label = idea.text.replace(/[\[\]|\r\n]/g, " ");
  const snapshot = Buffer.from(idea.text, "utf8").toString("base64url");
  return "[[" + idea.path.replace(/\.md$/i, "") + "#^" + idea.id + "|" + label + "]]" +
    "<!-- lw-use:" + idea.id + ":" + snapshot + " -->";
}

export function usageSnapshot(afterLink: string, id: string): string | undefined {
  const match = /^<!-- lw-use:([\w-]+):([\w-]+) -->/.exec(afterLink);
  if (!match || match[1] !== id) return;
  return Buffer.from(match[2], "base64url").toString("utf8");
}
