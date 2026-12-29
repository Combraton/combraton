// The beginning of a patch that is too long to show, as a patch that can still be read.

/** A page cannot show more lines of one file, and nobody reads them there. */
const MOST_LINES = 5000;
/** What is shown of a longer one. */
const FIRST_LINES = 200;

const isPart = (line: string) => line.startsWith("@@ -");

/** Says in the head of a part how many lines are left in it. */
const recount = (head: string, body: readonly string[]) => {
  const count = (sign: string) =>
    body.filter((line) => line.startsWith(" ") || line.startsWith(sign)).length;
  return head.replace(
    /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/,
    (_all, before: string, now: string) => `@@ -${before},${count("-")} +${now},${count("+")} @@`,
  );
};

/**
 * The patch of one file as it is, or its first lines when it is very long or was cut off already.
 * `null` when it has no line, or not even one that is whole.
 */
export function firstLines(patch: {
  readonly text: string;
  readonly isWhole: boolean;
}): { readonly patch: string; readonly isCut: boolean } | null {
  const { text, isWhole } = patch;
  const all = text.split("\n");
  // What stands after the last line break is nothing, or a part of a line.
  const lines = isWhole && !text.endsWith("\n") ? all : all.slice(0, -1);
  const begin = lines.findIndex(isPart);
  if (begin === -1) return null;
  if (isWhole && lines.length - begin <= MOST_LINES) return { patch: text, isCut: false };
  const kept = lines.slice(0, begin);
  let count = 0;
  for (const line of lines.slice(begin)) {
    if (count === FIRST_LINES) break;
    kept.push(line);
    if (!isPart(line)) count += 1;
  }
  if (count === 0) return null;
  const last = kept.findLastIndex(isPart);
  const body = kept.slice(last + 1);
  const start = [...kept.slice(0, last), recount(kept[last] ?? "", body), ...body];
  return { patch: `${start.join("\n")}\n`, isCut: true };
}
