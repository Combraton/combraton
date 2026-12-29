/**
 * The number of the first changed line in the file as it is after a patch, to go there in an editor.
 * Where lines only went, it is the one that follows them. `null` for a text without such a part.
 */
export function firstChangedLine(patch: string): number | null {
  const lines = patch.split("\n");
  const part = lines.findIndex((line) => line.startsWith("@@ -"));
  const start = /^@@ -\S+ \+(\d+)/.exec(lines[part] ?? "")?.[1];
  if (start === undefined) return null;
  const around = lines.slice(part + 1).findIndex((line) => !line.startsWith(" "));
  // A file that is empty now begins at line 0.
  return Math.max(1, Number(start) + Math.max(0, around));
}

/** The small text that git has in place of a file in Git LFS begins like this. */
export const largeFileText = "version https://git-lfs.github.com/spec/v1\n";

/** Whether a patch of one file shows only such texts, on each side that is there. */
export function isInLfs(patch: string): boolean {
  const at = patch.indexOf(largeFileText);
  // A new file has only this side, and one that is gone only the other. Else this line has stayed.
  const before = /(?:^|\n)@@ (?:-0,0 .*@@\n\+|-1\S* \+0,0 @@\n-|-1.*@@\n )$/;
  return at > 0 && before.test(patch.slice(0, at));
}

/** How many lines a patch puts in and takes out. `null` for a text that is no patch. */
export function linesChanged(
  patch: string,
): { readonly added: number; readonly removed: number } | null {
  const lines = patch.split("\n");
  if (!lines.some((line) => line.startsWith("@@"))) return null;
  const count = { added: 0, removed: 0 };
  // The head of a file has lines with the same signs, before its first part.
  let isInPart = false;
  for (const line of lines) {
    if (line.startsWith("@@")) isInPart = true;
    else if (line.startsWith("diff ")) isInPart = false;
    else if (isInPart && line.startsWith("+")) count.added += 1;
    else if (isInPart && line.startsWith("-")) count.removed += 1;
  }
  return count;
}
