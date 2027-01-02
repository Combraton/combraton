import { keysHidden } from "@combraton/drawing";
import type { RunLogEvent } from "@combraton/drawing/views";
import { use, useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { LoggedRunContext } from "./who.tsx";

type Check = Extract<RunLogEvent, { readonly type: "check" }>;

function Missing({
  count,
  onAll,
}: {
  readonly count: number;
  readonly onAll: () => Promise<void>;
}) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const ask = () => {
    if (state === "busy") return;
    setState("busy");
    onAll().catch(() => setState("failed"));
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>
        {count === 1 ? "1 line before these is" : `${count} lines before these are`} not here.
      </span>
      <Button size="small" aria-disabled={state === "busy"} onClick={ask}>
        {state === "busy" ? "Loading…" : "Show all lines"}
      </Button>
      <span role="status">{state === "failed" ? "That did not work. Try again." : ""}</span>
    </div>
  );
}

/** What a check printed. Where only the end is there it says so, with a button that brings the rest. */
export function CheckOutput({ event }: { readonly event: Check }) {
  const { stepId, round, output, missing, cutOff } = event;
  const { stepDetails } = useCalls();
  const runId = use(LoggedRunContext)?.run.runId ?? "";
  const box = useRef<HTMLPreElement>(null);
  const [all, setAll] = useState<string | null>(null);
  const showAll = async () => {
    const { command } = await stepDetails({ runId, stepId, round });
    if (command === null) throw new Error("The server has no output of this check.");
    // The button goes away, and the keyboard with it.
    box.current?.focus({ preventScroll: true });
    setAll(command.output.trimEnd());
  };
  // The output is saved as it was printed, and no key of it stands on the page.
  const text = keysHidden(all ?? output);
  return (
    <div className="ms-7 mb-1.5 flex flex-col gap-1.5 text-xs text-muted-foreground">
      {cutOff ? <p>It printed so much that only the end was saved.</p> : null}
      {missing > 0 && all === null ? <Missing count={missing} onAll={showAll} /> : null}
      <pre
        ref={box}
        tabIndex={-1}
        className="rounded-sm font-mono leading-5 whitespace-pre-wrap wrap-anywhere text-soft outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {text === "" ? "Nothing was printed." : text}
      </pre>
    </div>
  );
}
