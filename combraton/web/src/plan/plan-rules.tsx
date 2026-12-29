// What the rules say about the drawing, and at the top of the Plan what keeps it from running.
import type { Problem } from "@combraton/drawing";
import { useState } from "react";

import { HintsInFull } from "../bars/draft-rules.tsx";
import { rulesWords } from "../bars/rule-list.ts";
import { RulesDialog } from "../bars/rules-dialog.tsx";
import type { Drawing, DrawingStore } from "../edit/drawing-store.ts";
import { ProblemList } from "../edit/problem-list.tsx";
import { PlanPart } from "./plan-part.tsx";

/** What is broken, each with the way to mend it. It stands first, because nothing runs before. */
export function PlanBroken({
  drawing,
  broken,
  store,
  onOpen,
}: {
  readonly drawing: Drawing;
  readonly broken: readonly Problem[];
  readonly store: DrawingStore;
  readonly onOpen: (stepId: string) => void;
}) {
  if (broken.length === 0) return null;
  return (
    <PlanPart name="rules" title={rulesWords(broken)}>
      <p className="text-[0.8125rem] text-muted-foreground">You can run when all of them pass.</p>
      <div className="text-[0.8125rem]">
        <ProblemList {...{ drawing, store, onOpen }} problems={broken} isNamed />
      </div>
    </PlanPart>
  );
}

/** How many rules there are and what they found, with the way to the whole list. */
export function PlanRules({
  problems,
  isBroken,
}: {
  readonly problems: readonly Problem[];
  /** What is broken stands at the top already, under the name of this part. */
  readonly isBroken: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <PlanPart
      {...(isBroken ? {} : { name: "rules" as const })}
      title={isBroken ? "Every rule" : rulesWords(problems)}
      action={
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="cursor-pointer rounded-sm text-[0.8125rem] font-semibold text-soft underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Show the rules
        </button>
      }
    >
      <div className="flex flex-col gap-1 text-[0.8125rem] empty:hidden">
        <HintsInFull problems={problems} />
      </div>
      {open ? <RulesDialog problems={problems} onClose={() => setOpen(false)} /> : null}
    </PlanPart>
  );
}
