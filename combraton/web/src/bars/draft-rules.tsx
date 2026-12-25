import type { Problem } from "@combraton/drawing";
import type { WorkView } from "@combraton/drawing/views";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Drawing, Edits } from "../edit/drawing-store.ts";
import { problemKey } from "../edit/checks.ts";
import { SaveLine } from "../edit/save-line.tsx";
import { isReading, sortProblems, toFixWords, type Until } from "./rule-list.ts";
import { RulesLine } from "./rules-line.tsx";
import { drawnBy } from "./run-words.ts";

// A hint about what will run is more than a hint about words, so it stands in the strip itself.
/** The hints about what will run, each whole. */
export const HintsInFull = ({ problems }: { readonly problems: readonly Problem[] }) =>
  problems
    .filter((problem) => problem.level === "look" && !isReading(problem))
    .map((problem) => (
      <p key={problemKey(problem)} className="ps-7 wrap-anywhere text-muted-foreground">
        Worth a look: {problem.text}
      </p>
    ));

/** What the last change did, and what the rules say. What is broken comes before everything else. */
export function RulesRow({
  broken,
  looks,
  toFix,
  until,
  said,
}: {
  readonly broken: readonly Problem[];
  readonly looks: readonly Problem[];
  /** How much there is to mend. */
  readonly toFix: number;
  readonly until: Until;
  readonly said: ReactNode;
}) {
  const isBroken = broken.length > 0;
  const Icon = isBroken ? TriangleAlertIcon : CheckIcon;
  return (
    <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-2">
      {/* The tick is not green: green is only for a command that passed. */}
      <Icon
        aria-hidden
        className={`mx-0.5 size-4 shrink-0 ${isBroken ? "text-error" : "text-soft"}`}
      />
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-1 wrap-anywhere">
        <div className={`contents ${isBroken ? "*:order-last *:basis-full" : ""}`}>{said}</div>
        <RulesLine
          problems={[...broken, ...looks]}
          looks={looks.length}
          only={broken.length === 1 ? (broken[0]?.text ?? null) : null}
        />
        {isBroken ? (
          <span className={toFix === 1 ? "sr-only" : ""}>{toFixWords(toFix, until)}</span>
        ) : null}
      </div>
    </div>
  );
}

/** The first words of the strip over a draft: who drew it or what the last change did, and the rules. */
export function DraftRules({
  work,
  edits,
  drawing,
  problems,
  alone,
}: {
  readonly work: WorkView;
  readonly edits: Edits;
  readonly drawing: Drawing;
  readonly problems: readonly Problem[];
  /** No step is open. An open one says itself what was changed and saved. */
  readonly alone: boolean;
}) {
  const { broken, missing, looks } = sortProblems(problems, drawing);
  const isBroken = broken.length > 0;
  const said = (
    <>
      {alone ? <SaveLine edits={edits} className="empty:hidden" /> : null}
      {isBroken || (alone && edits.said) ? null : (
        <span className="font-semibold">{drawnBy(work)}</span>
      )}
    </>
  );
  return (
    <RulesRow {...{ broken, looks, said }} toFix={broken.length + missing.length} until="run" />
  );
}
