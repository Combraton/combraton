// The small actions of an agent, such as reading a file: from three in a row on they stand on one line.
import { toolGroupAction } from "@combraton-base/client-runtime/work-log/presentation";

import type { TimelineEntry } from "../session-logic";
import { commandFailed } from "./chatProblems";
import { isKeptAlone } from "./openWork";

const together = 3;
const small = ["read", "code-search", "file-search", "search"];

function isSmall(entry: TimelineEntry): boolean {
  if (entry.kind !== "work") return false;
  const item = entry.entry.projectedItem?.item;
  // The server holds back a whole turn behind such a line.
  if (item?.deferredWork) return false;
  if (item?.type === "command_execution" && commandFailed(item)) return false;
  return small.includes(toolGroupAction(entry.entry));
}

/**
 * The lines as they stand: small actions that follow each other together, and all else alone. `kept`
 * knows which lines the person opened, and those stay where they are.
 */
export function grouped(
  entries: readonly TimelineEntry[],
  kept?: ReadonlySet<string>,
): readonly TimelineEntry[][] {
  const groups: { readonly isSmall: boolean; readonly entries: TimelineEntry[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    const isOne = isSmall(entry) && !isKeptAlone(kept, entry.id);
    if (isOne && last?.isSmall) last.entries.push(entry);
    else groups.push({ isSmall: isOne, entries: [entry] });
  }
  return groups.flatMap((group) =>
    group.entries.length < together ? group.entries.map((entry) => [entry]) : [group.entries],
  );
}

/** The ids of the lines that stand alone. */
export const idsAlone = (
  entries: readonly TimelineEntry[],
  kept?: ReadonlySet<string>,
): readonly string[] =>
  grouped(entries, kept).flatMap((group) => (group.length === 1 ? group.map(({ id }) => id) : []));
