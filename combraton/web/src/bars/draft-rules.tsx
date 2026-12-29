// What the rules say in the strip over a template, and the hints that stand whole wherever rules do.
import type { Problem } from "@combraton/drawing";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { problemKey } from "../edit/checks.ts";
import { isReading, toFixWords, type Until } from "./rule-list.ts";
import { RulesLine } from "./rules-line.tsx";

// A hint about what will run is more than a hint about words, so it is not only in the list.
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
