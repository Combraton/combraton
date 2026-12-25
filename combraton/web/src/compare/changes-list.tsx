// What the person changed for a step and has not sent: what goes along with a new path, what does not,
// and what was too late.
import { listed, showSentence } from "@combraton/drawing";
import type { GivenChange, RunView } from "@combraton/drawing/views";
import { useId } from "react";

import { fieldName } from "../parts/field.tsx";
import { capital, changedParts } from "../receipt/words.ts";
import { changesFrom, useUnsent } from "../step/kept-changes.ts";

interface ChangesProps {
  readonly run: RunView;
  readonly changes: readonly GivenChange[];
}

// How far a change reaches, where the person could think that it is more.
function limitsOf({ run, changes }: ChangesProps): readonly string[] {
  const goal = changes.some(({ part }) => part === "goal")
    ? ["The other steps still have the goal as it was."]
    : [];
  const from = changes.flatMap((change) => {
    if (change.part !== "handOff") return [];
    const step = run.workflow.steps.find(({ id }) => id === change.stepId);
    return step ? [`“${showSentence(step.name)}”`] : [];
  });
  if (from.length === 0) return goal;
  const again = `If ${from.join(" or ")} runs again on the new path`;
  return [...goal, `${again}, this step gets its new result.`];
}

/** Each change by its name, and how far it reaches. The texts themselves stand in the tab "Given". */
export function Changes({ run, changes }: ChangesProps) {
  const id = useId();
  const { rewritten, leftOut } = changedParts(changes, run.workflow);
  const lines = [
    ...rewritten.map((part) => ({ part, did: "you changed it" })),
    ...leftOut.map((part) => ({ part, did: "left out" })),
  ];
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1 text-sm">
      <h3 id={id} className={fieldName}>
        What this step is given otherwise
      </h3>
      {lines.length === 0 ? (
        <p>Nothing. You have not changed or removed anything.</p>
      ) : (
        <ul className="flex list-disc flex-col gap-0.5 ps-4.5">
          {lines.map(({ part, did }) => (
            <li key={`${part} ${did}`} className="wrap-anywhere">
              {capital(showSentence(part))}: {did}
            </li>
          ))}
        </ul>
      )}
      {limitsOf({ run, changes }).map((words) => (
        <p key={words}>{words}</p>
      ))}
    </section>
  );
}

/** Says before the click which changes stay behind, because this way to a new path does not send them. */
export function NotAlong({
  run,
  except = null,
}: {
  readonly run: RunView;
  /** The step whose changes do go along. */
  readonly except?: string | null;
}) {
  const names = useUnsent(run.runId)
    .filter(({ about }) => about.stepId !== except)
    .map(({ about, now }) => {
      const { rewritten, leftOut } = changedParts(changesFrom(now.drafts), run.workflow);
      const note = now.note.trim() === "" ? [] : ["your note"];
      return `“${about.name}” (${listed([...rewritten, ...leftOut, ...note])})`;
    });
  if (names.length === 0) return null;
  return (
    <p className="text-sm wrap-anywhere text-warning-foreground">
      {`Your changes for ${listed(names)} do not go along: there is room for only one new path.`}
    </p>
  );
}

/** Says that no path can start any more, and what of the person's was not sent. */
export function TooLate({
  isBegun,
  hasChanges,
  hasNote,
}: {
  /** The work has its second path. Else its first one was merged, or its folder is gone. */
  readonly isBegun: boolean;
  readonly hasChanges: boolean;
  readonly hasNote: boolean;
}) {
  const why = isBegun
    ? "This work has its new path already."
    : "No new path can start from this run any more.";
  const what = hasChanges ? "Your changes were" : hasNote ? "Your note was" : null;
  return (
    <p role="alert" className="text-sm font-medium">
      {what === null ? why : `${why} ${what} not sent.`}
    </p>
  );
}
