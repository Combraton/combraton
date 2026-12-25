// The words of a command in the log of all steps. A check of the drawing has the same.
import { commandDisplayText } from "@combraton-base/client-runtime/work-log/command-label";
import { toolGroupAction } from "@combraton-base/client-runtime/work-log/presentation";
import { ranWords } from "@combraton/web";

import type { MessagesTimelineRow } from "../../components/chat/MessagesTimeline.logic";

/** The same row, which says "Ran" and the command where an agent ran one. */
export function withRan(row: MessagesTimelineRow): MessagesTimelineRow {
  const [entry, ...more] = row.kind === "work" ? row.groupedEntries : [];
  const item = entry?.projectedItem?.item;
  if (row.kind !== "work" || !entry || more.length > 0) return row;
  if (item?.type !== "command_execution" || toolGroupAction(entry) !== "command") return row;
  // One that the person refused, or that could not start, did not run.
  if (item.toolNonExecutionKind !== undefined) return row;
  return { ...row, displayLabel: ranWords(commandDisplayText(item.input)) };
}
