// What the timeline shows only when a line is opened, for the places that show it beside the line.
import type { OrchestrationV2TurnItem } from "@combraton-base/contracts";
import { fileChangeOperation } from "@combraton-base/shared/toolActivity";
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
    return { is: "end", end, called: item.description } as const;
  }
  if (item.type !== "file_change") return null;
  const { fileName, additions, deletions } = item;
  // The words of the line name a file that was made or edited. All else is named here.
  const action = fileChangeOperation(item);
  const isNamed = action === "create" || action === "edit";
  const edit = { ...(isNamed ? {} : { file: fileName }), added: additions, removed: deletions };
  return { is: "edit", edit } as const;
}

// The line of a step's chat is one row. Of a long path only the start shows there, the rest stays whole.
const alone = "flex min-w-0 shrink-[999]";

// Without `isOpen` the line is a `group/line`, and its button says whether it is open.
const looks = (isOpen: boolean | undefined) => {
  if (isOpen !== undefined) {
    return { whenOpen: isOpen ? "inline" : "hidden", whenClosed: isOpen ? "hidden" : alone };
  }
  return {
    whenOpen: "hidden group-has-[[aria-expanded=true]]/line:inline",
    whenClosed: "contents group-has-[[aria-expanded=true]]/line:hidden",
  };
};

/** How a command ended, or how much an edit changed. An open edit says it itself. */
export function ItemFacts({
  item,
  isOpen,
}: {
  readonly item: OrchestrationV2TurnItem;
  readonly isOpen?: boolean;
}) {
  const facts = factsOf(item);
  const { whenOpen, whenClosed } = looks(isOpen);
  if (facts === null) return null;
  if (facts.is === "cut") return <NeverEnded />;
  if (facts.is === "edit") {
    return (
      <span className={whenClosed}>
        <LinesChanged {...facts.edit} inOneRow={isOpen !== undefined} />
      </span>
    );
  }
  return (
    <>
      <HowItEnded {...facts.end} />
      {/* What the agent called it. The line has the command itself, so this waits until it is open. */}
      {facts.called === undefined ? null : (
        <span className={`text-xs text-muted-foreground ${whenOpen}`}>{facts.called}</span>
      )}
    </>
  );
}

/** The same in words, for a label that is read out in place of the line. */
export function factsInWords(item: OrchestrationV2TurnItem, isOpen: boolean): string {
  const facts = factsOf(item);
  if (facts === null) return "";
  if (facts.is === "cut") return "it did not end";
  if (facts.is === "edit") return editInWords(facts.edit);
  const called = isOpen ? (facts.called ?? "") : "";
  return [endInWords(facts.end), called].filter(Boolean).join(", ");
}
