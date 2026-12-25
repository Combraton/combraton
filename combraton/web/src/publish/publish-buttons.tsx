import type { Receipt, RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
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
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly receipt: Receipt;
}) {
  const [asking, setAsking] = useState<"request" | "keep" | null>(null);
  const off = !isOver(run) && run.state !== "paused";
  const about = { title: work.title, run, receipt, onClose: () => setAsking(null) };
  return (
    <>
      <Button disabled={off} onClick={() => setAsking("request")}>
        Open a pull request
      </Button>
      <Button disabled={off} onClick={() => setAsking("keep")}>
        Keep as a branch
      </Button>
      {asking === "request" ? <RequestDialog {...about} /> : null}
      {asking === "keep" ? <KeepDialog {...about} /> : null}
    </>
  );
}
