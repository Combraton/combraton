// What the timeline shows only when a line is opened, for the places that show it beside the line.
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { editInWords, endInWords, HowItEnded, LinesChanged, NeverEnded } from "@combraton/web";
import * as DateTime from "effect/DateTime";

const lasted = ({ startedAt, completedAt }: OrchestrationV2TurnItem): number | null =>
  startedAt && completedAt
    ? DateTime.toEpochMillis(completedAt) - DateTime.toEpochMillis(startedAt)
    : null;

/** What there is to say beside a line: that it was cut short, how it ended, or what it changed. */
function factsOf(item: OrchestrationV2TurnItem) {
  // The word that a run was stopped has that status too, and is itself no work that was cut short.
  if (item.type === "run_interrupt_request" || item.type === "run_interrupt_result") return null;
  if (item.status === "interrupted") return { is: "cut" } as const;
  if (item.type === "command_execution") {
    const end = { exitCode: item.exitCode ?? null, milliseconds: lasted(item) };
    return { is: "end", end } as const;
  }
  if (item.type !== "file_change") return null;
  const { fileName, additions, deletions } = item;
  return { is: "edit", edit: { file: fileName, added: additions, removed: deletions } } as const;
}

/** How a command ended, or how much an edit changed. An open edit, whose line is a `group/line`, says it itself. */
export function ItemFacts({ item }: { readonly item: OrchestrationV2TurnItem }) {
  const facts = factsOf(item);
  if (facts === null) return null;
  if (facts.is === "cut") return <NeverEnded />;
  if (facts.is === "end") return <HowItEnded {...facts.end} />;
  return (
    <span className="contents group-has-[[aria-expanded=true]]/line:hidden">
      <LinesChanged {...facts.edit} />
    </span>
  );
}

/** The same in words, for a label that is read out in place of the line. */
export function factsInWords(item: OrchestrationV2TurnItem): string {
  const facts = factsOf(item);
  if (facts === null) return "";
  if (facts.is === "cut") return "it did not end";
  return facts.is === "end" ? endInWords(facts.end) : editInWords(facts.edit);
}
