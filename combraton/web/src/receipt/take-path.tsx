// Choosing a path: the button, and the question that shows what will change before it does.
import type { MergeResult, Receipt, RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { ClashNote, type Merged, TakeQuestion } from "./take-notes.tsx";
import { thePath } from "./words.ts";

// One try to merge. It starts afresh when the server gives another list of what is not proved.
function Merge({
  run,
  files,
  notProved,
  paths,
  changed,
  onAnswer,
  onCancel,
}: {
  readonly run: RunView;
  readonly files: readonly string[];
  readonly notProved: readonly string[];
  readonly paths: number;
  readonly changed: boolean;
  readonly onAnswer: (result: MergeResult) => void;
  readonly onCancel: () => void;
}) {
  const { merge } = useCalls();
  const sending = useSend();
  const { runId } = run;
  return (
    <>
      <TakeQuestion
        files={files}
        notProved={notProved}
        paths={paths}
        changed={changed}
        off={sending.off}
        onCancel={onCancel}
        onMerge={() =>
          void sending.send(async () =>
            onAnswer(await merge({ runId, acceptNotProved: notProved.length > 0 })),
          )
        }
      />
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}

function TakeDialog({
  run,
  receipt,
  paths,
  onTaken,
  onClose,
}: {
  readonly run: RunView;
  readonly receipt: Receipt;
  readonly paths: number;
  readonly onTaken: (result: Merged) => void;
  readonly onClose: () => void;
}) {
  const [refused, setRefused] = useState<Exclude<MergeResult, Merged> | null>(null);
  const notProved = refused?.result === "notProved" ? refused.list : receipt.notProved;
  const answer = (result: MergeResult) => {
    if (result.result !== "merged") return setRefused(result);
    onTaken(result);
    onClose();
  };
  return (
    <Dialog
      title={paths > 1 ? `Take ${thePath[run.path]}?` : "Merge this into your folder?"}
      onClose={onClose}
    >
      {refused?.result === "clash" ? (
        <ClashNote files={refused.files} onClose={onClose} />
      ) : (
        <Merge
          key={notProved.join("\n")}
          run={run}
          files={receipt.files}
          notProved={notProved}
          paths={paths}
          changed={refused !== null}
          onAnswer={answer}
          onCancel={onClose}
        />
      )}
    </Dialog>
  );
}

const waitWords = (run: RunView, receipt: Receipt | null): string | null => {
  if (run.state === "running") return "It is still working.";
  if (run.state === "needsYou") return "It waits for your answer first.";
  return receipt === null ? "Reading what would change." : null;
};

/** The button that starts a merge. It never merges by itself: it asks, with the list of changes. */
export function TakePath({
  run,
  receipt,
  paths,
  onTaken,
}: {
  readonly run: RunView;
  /** `null` while it is being read. */
  readonly receipt: Receipt | null;
  readonly paths: number;
  readonly onTaken: (result: Merged) => void;
}) {
  const [asking, setAsking] = useState(false);
  const wait = waitWords(run, receipt);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        look="main"
        disabled={wait !== null}
        aria-label={paths > 1 ? `Take this path: ${thePath[run.path]}` : undefined}
        onClick={() => setAsking(true)}
      >
        {paths > 1 ? "Take this path" : "Merge into your folder"}
      </Button>
      {wait === null ? null : <p className="text-xs text-muted-foreground">{wait}</p>}
      {asking && receipt ? (
        <TakeDialog
          run={run}
          receipt={receipt}
          paths={paths}
          onTaken={onTaken}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </div>
  );
}
