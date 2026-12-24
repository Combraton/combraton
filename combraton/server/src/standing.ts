// Whether a command that passed says something about the files that are there now.
import type { CommandFiles, NumberedRunEvent } from "@combraton/runner";

/**
 * "counts": it passed on exactly these files, apart from new ones that a command added. The others say
 * why not: it changed files itself, they changed since ("older"), or nobody can tell ("unknown").
 */
export type Standing = "counts" | "changedFiles" | "older" | "unknown";

/**
 * Judges a command that passed by the names of its files. `later` is what happened after it, and `now`
 * the name of the files that are there, or `null` when nobody has looked since.
 */
export function standingOf(
  files: CommandFiles | undefined,
  later: readonly NumberedRunEvent[],
  now: string | null,
): Standing {
  if (files === undefined) return "unknown";
  if (files.changed.count > 0) return "changedFiles";
  const commands = later.flatMap(({ event }) =>
    event.type === "checkEnded" && event.files !== undefined ? [event.files] : [],
  );
  // All that can come from its files when commands only add some. Else two commands that each write a
  // report could never both count.
  const reached = new Set([files.after]);
  for (const { before, after, changed } of commands) {
    if (changed.count === 0 && reached.has(before)) reached.add(after);
  }
  const last = now ?? commands.at(-1)?.after ?? files.after;
  return reached.has(last) ? "counts" : "older";
}
