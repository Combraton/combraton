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

/** Git LFS takes nothing longer for a text of its own. */
export const LONGEST_LFS_TEXT = 1024;

const lfsText =
  /^version https?:\/\/(?:git-lfs\.github\.com\/spec\/v1|hawser\.github\.com\/spec\/v1|git-media\.io\/v\/2)\n(?:ext-\d-[\w.-]+ sha256:[\da-f]{64}\n)*oid sha256:([\da-f]{64})\nsize \d+\s*$/;

/**
 * The sum of the large file when this whole text is only what git has in its place, else `null`. With
 * one other line it is not: a file that only begins like this would hide the rest.
 */
export const lfsSumIn = (text: string): string | null =>
  text.length > LONGEST_LFS_TEXT ? null : (lfsText.exec(text)?.[1] ?? null);

/**
 * Whether a patch of one file has such a text on each side that is there, and nothing else is in the
 * file. So it begins at the first line (or at 0, where no file is), and shows the end of the file.
 */
export function isInLfs(patch: string): boolean {
  const lines = patch.split("\n").filter((line) => line !== "" && !line.startsWith("\\"));
  const begin = lines.findIndex((line) => line.startsWith("@@ "));
  const counts = /^@@ -[01](?:,(\d+))? \+[01](?:,(\d+))? @@/.exec(lines[begin] ?? "");
  if (counts === null) return false;
  const shown = lines.slice(begin + 1);
  // Git shows up to three lines after the last change. With three, the file may go on after them.
  if (shown.slice(-3).every((line) => line.startsWith(" "))) return false;
  const isWhole = (other: string, count = "1") => {
    const side = shown.filter((line) => !line.startsWith(other));
    const text = side.map((line) => line.slice(1)).join("\n");
    // A patch that was cut has fewer lines than its head says.
    return side.length === Number(count) && (side.length === 0 || lfsSumIn(text) !== null);
  };
  return isWhole("+", counts[1]) && isWhole("-", counts[2]);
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
