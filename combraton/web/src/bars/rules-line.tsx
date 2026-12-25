import type { Problem } from "@combraton/drawing";
import { useState } from "react";

import { checkedSentence } from "./rule-list.ts";
import { RulesDialog } from "./rules-dialog.tsx";

/** What the rules said about the drawing, in one sentence. A click opens the whole list. */
export function RulesLine({
  problems,
  looks,
  only,
}: {
  readonly problems: readonly Problem[];
  /** How many hints there are. */
  readonly looks: number;
  /** The one thing that is broken, in words. Several stand in a list of their own. */
  readonly only: string | null;
}) {
  const [open, setOpen] = useState(false);
  const isBroken = problems.some(({ level }) => level === "mustFix");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="cursor-pointer rounded-sm text-start outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={isBroken ? "font-semibold" : ""}>{checkedSentence(problems)}</span>
        {only === null ? null : ` ${only}`}
        {looks > 0 ? <span className="text-warning-foreground"> {looks} worth a look.</span> : null}
        <span className="sr-only"> See every rule.</span>
      </button>
      {open ? <RulesDialog problems={problems} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
