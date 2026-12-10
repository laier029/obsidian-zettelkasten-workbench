const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]/g;

export function safeName(value: string, maxLength = 120): string {
  return value.replace(INVALID_FILENAME_CHARS, "-").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function safeBinaryName(value: string, maxLength = 120): string {
  const trimmed = value.trim();
  const match = trimmed.match(/\.(pdf|epub)$/i);
  if (!match) return safeName(trimmed, maxLength);

  const extension = match[0];
  const baseLimit = Math.max(1, maxLength - extension.length);
  const base = safeName(trimmed.slice(0, -extension.length), baseLimit).replace(/[. ]+$/u, "") || "附件";
  return `${base}${extension}`;
}
