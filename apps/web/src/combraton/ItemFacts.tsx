// What the timeline shows only when a line is opened, for the places that show it beside the line.
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { HowItEnded, LinesChanged, NeverEnded } from "@combraton/web";
import * as DateTime from "effect/DateTime";

const lasted = ({ startedAt, completedAt }: OrchestrationV2TurnItem): number | null =>
  startedAt && completedAt
    ? DateTime.toEpochMillis(completedAt) - DateTime.toEpochMillis(startedAt)
    : null;

/** How a command ended, or how much an edit changed. An open edit, whose line is a `group/line`, says it itself. */
export function ItemFacts({ item }: { readonly item: OrchestrationV2TurnItem }) {
  // The word that a run was stopped has that status too, and is itself no work that was cut short.
  if (item.type === "run_interrupt_request" || item.type === "run_interrupt_result") return null;
  if (item.status === "interrupted") return <NeverEnded />;
  if (item.type === "command_execution") {
    return <HowItEnded exitCode={item.exitCode ?? null} milliseconds={lasted(item)} />;
  }
  if (item.type !== "file_change") return null;
  const { fileName, additions, deletions } = item;
  return (
    <span className="contents group-has-[[aria-expanded=true]]/line:hidden">
      <LinesChanged file={fileName} added={additions} removed={deletions} />
    </span>
  );
}
