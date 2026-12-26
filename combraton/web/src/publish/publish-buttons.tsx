import type { Receipt, RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { type Typed, useWarnOfWords } from "../receipt/typed.ts";
import { isOver } from "../receipt/words.ts";
import { KeepDialog } from "./keep-dialog.tsx";
import { RequestDialog } from "./request-dialog.tsx";

const names = { request: "Open a pull request", keep: "Keep as a branch" };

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
  useWarnOfWords(names.request, Object.values(typed.request));
  useWarnOfWords(names.keep, Object.values(typed.keep));
  const off = !isOver(run) && run.state !== "paused";
  const fromChat = work.startedFromChat !== null;
  const about = { title: work.title, fromChat, run, receipt, onClose: () => setAsking(null) };
  return (
    <>
      <Button disabled={off} onClick={() => setAsking("request")}>
        {names.request}
      </Button>
      <Button disabled={off} onClick={() => setAsking("keep")}>
        {names.keep}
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
