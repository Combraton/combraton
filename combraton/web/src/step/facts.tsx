import { showCommand, type Step } from "@combraton/drawing";
import type { StepView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import { Fragment } from "react";

import { saysOnlyTheState } from "../drawing/cards.ts";
import { StateWord, type StateLook } from "../parts/state-word.tsx";
import { duration } from "./times.ts";

const kinds: Readonly<Record<Step["kind"], string>> = {
  agent: "Agent step",
  review: "Review step, only reads",
  check: "Check",
  question: "Question to you",
};

/** What kind of step it is, before it has started. */
export const notStartedWords = (step: Step): string => `${kinds[step.kind]}, not started`;

/** One grey line with the state of a step, how long it took, what it cost and who did it. */
export function Facts({
  view,
  who,
  state,
}: {
  readonly view: StepView;
  /** The agent's name, or `null` for a command and a question. */
  readonly who: string | null;
  readonly state: StateLook;
}) {
  const { startedAt, endedAt, cost, round } = view;
  const took = startedAt && endedAt ? duration(Date.parse(endedAt) - Date.parse(startedAt)) : null;
  const more = [
    took,
    cost === null ? null : `$${cost.toFixed(2)}`,
    round > 1 ? `round ${round}` : null,
    who,
  ].filter((word) => word !== null);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5">
      <StateWord {...state} />
      {more.map((word) => (
        <Fragment key={word}>
          <span aria-hidden>·</span>
          <span>{word}</span>
        </Fragment>
      ))}
    </p>
  );
}

/** What its agent does now, or its result, where the state does not say it already. */
export function Result({ view }: { readonly view: StepView }) {
  if (view.state === "working" && view.doing !== undefined) {
    return <p className="line-clamp-2 wrap-anywhere text-soft">{view.doing}</p>;
  }
  if (view.line === "" || saysOnlyTheState(view)) return null;
  // The line can be the question of an agent, in its own words.
  return (
    <p className="whitespace-pre-line wrap-anywhere text-foreground">{showCommand(view.line)}</p>
  );
}

/** Where a result came from that did not come from this run, and what went against the rules. */
export function Remarks({
  warning,
  takenFrom,
}: {
  readonly warning: string | null;
  readonly takenFrom: string | null;
}) {
  return (
    <>
      {takenFrom === null ? null : (
        <p className="text-xs text-muted-foreground">
          Taken over from {takenFrom}. It did not run here.
        </p>
      )}
      {warning === null ? null : (
        <p className="flex gap-2 rounded-lg border border-warning/48 bg-warning/8 px-2 py-1.5 text-sm">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {warning}
        </p>
      )}
    </>
  );
}
