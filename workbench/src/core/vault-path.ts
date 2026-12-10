export function remapVaultPath(value: string, oldPath: string, newPath: string): string {
  return value === oldPath ? newPath : value.startsWith(`${oldPath}/`) ? `${newPath}${value.slice(oldPath.length)}` : value;
}
