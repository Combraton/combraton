// The words of a command in the log of all steps and in the chat of a step. A check of the drawing has the same.
import { commandDisplayText } from "@combraton-base/client-runtime/work-log/command-label";
import { toolGroupAction } from "@combraton-base/client-runtime/work-log/presentation";
import { ranWords } from "@combraton/web";

import type { WorkLogEntry } from "../../session-logic";
import type { MessagesTimelineRow } from "../../components/chat/MessagesTimeline.logic";

const atWork: ReadonlySet<string> = new Set(["idle", "pending", "running", "waiting"]);

/** "Ran" and the command, where an agent ran one and it is over. */
export function ranLabel(entry: WorkLogEntry): string | undefined {
  const item = entry.projectedItem?.item;
  if (item?.type !== "command_execution" || toolGroupAction(entry) !== "command") return undefined;
  // One that the person refused, or that could not start, did not run.
  if (item.toolNonExecutionKind !== undefined || atWork.has(item.status)) return undefined;
  return ranWords(commandDisplayText(item.input));
}

/** The same row, which says "Ran" and the command where an agent ran one. */
export function withRan(row: MessagesTimelineRow): MessagesTimelineRow {
  const [entry, ...more] = row.kind === "work" ? row.groupedEntries : [];
  if (row.kind !== "work" || !entry || more.length > 0) return row;
  const displayLabel = ranLabel(entry);
  return displayLabel === undefined ? row : { ...row, displayLabel };
}
