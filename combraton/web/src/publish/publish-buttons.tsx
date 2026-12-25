import type { Receipt, RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import type { Typed } from "../receipt/typed.ts";
import { isOver } from "../receipt/words.ts";
import { KeepDialog } from "./keep-dialog.tsx";
import { RequestDialog } from "./request-dialog.tsx";

/**
 * "Open a pull request" and "Keep as a branch". Each only opens its question. They are off as long as
 * the run is at work.
 */
export function PublishButtons({
  work,
  run,
  receipt,
  typed,
  onTyped,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly receipt: Receipt;
  readonly typed: Typed;
  readonly onTyped: (change: Partial<Typed>) => void;
}) {
  const [asking, setAsking] = useState<"request" | "keep" | null>(null);
  const off = !isOver(run) && run.state !== "paused";
  const fromChat = work.startedFromChat !== null;
  const about = { title: work.title, fromChat, run, receipt, onClose: () => setAsking(null) };
  return (
    <>
      <Button disabled={off} onClick={() => setAsking("request")}>
        Open a pull request
      </Button>
      <Button disabled={off} onClick={() => setAsking("keep")}>
        Keep as a branch
      </Button>
      {asking === "request" ? (
        <RequestDialog
          {...about}
          typed={typed.request}
          onTyped={(request) => onTyped({ request })}
        />
      ) : null}
      {asking === "keep" ? (
        <KeepDialog {...about} typed={typed.keep} onTyped={(keep) => onTyped({ keep })} />
      ) : null}
    </>
  );
}
