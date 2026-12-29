// What the rules say about the drawing, and at the top of the Plan what keeps it from running.
import type { Problem } from "@combraton/drawing";
import { type ComponentProps, useState } from "react";

import { HintsInFull } from "../bars/draft-rules.tsx";
import { passedWords, rulesWords } from "../bars/rule-list.ts";
import { RulesDialog } from "../bars/rules-dialog.tsx";
import { BrokenRules } from "./broken-rules.tsx";
import { PlanPart } from "./plan-part.tsx";

/** What is broken, each with the way to mend it. It stands first, because nothing runs before. */
export function PlanBroken(props: ComponentProps<typeof BrokenRules>) {
  const { broken } = props;
  if (broken.length === 0) return null;
  return (
    <PlanPart
      name="rules"
      title={rulesWords(broken)}
      action={<p className="text-[0.8125rem] text-muted-foreground">You can run when all pass</p>}
    >
      <BrokenRules {...props} />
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
      title={isBroken ? passedWords(problems) : rulesWords(problems)}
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
