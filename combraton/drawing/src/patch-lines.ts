/** How many lines a patch puts in and takes out. `null` for a text that is no patch. */
export function linesChanged(
  patch: string,
): { readonly added: number; readonly removed: number } | null {
  if (!/^@@/m.test(patch)) return null;
  const count = { added: 0, removed: 0 };
  // The head of a file has lines with the same signs, before its first part.
  let isInPart = false;
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) isInPart = true;
    else if (line.startsWith("diff ")) isInPart = false;
    else if (isInPart && line.startsWith("+")) count.added += 1;
    else if (isInPart && line.startsWith("-")) count.removed += 1;
  }
  return count;
}
