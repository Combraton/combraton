// The end of a run, on the drawing itself: whether its changes are in the folder, and the way there.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { MergedNote, type Merged } from "../receipt/take-notes.tsx";
import { TakePath } from "../receipt/take-path.tsx";
import { useReceipt } from "../receipt/use-receipt.ts";
import { folderSentence, notInFolder, proofWords } from "./run-end-words.ts";

/** What a drawing that has reached its end says at the top, with the merge window in reach. */
export function RunEnd({ work, run }: { readonly work: WorkView; readonly run: RunView }) {
  const { openWork } = useHost();
  const { value: receipt, problem, again } = useReceipt(run);
  const [result, setResult] = useState<Merged | null>(null);
  const paths = work.runs.length;
  const sentence = folderSentence(work.runs, run, receipt?.files);
  // What the run says holds names that an agent wrote.
  const now = showSentence(run.now);
  const proof = sentence === null ? "" : proofWords(now);
  return (
    <>
      {result ? <MergedNote path={run.path} paths={paths} result={result} takeFocus /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-60 text-sm">
          {sentence === null && !result ? <p className="font-semibold">{now}</p> : null}
          {/* There before its words are, so that they are read aloud when they come. */}
          <p role="status" className="font-semibold">
            {result ? "" : sentence}
          </p>
          {proof === "" ? null : <p className="text-muted-foreground">{proof}</p>}
        </div>
        <Button
          size="small"
          onClick={() => openWork(work.workId, { page: "receipt", runId: run.runId })}
        >
          See the receipt
        </Button>
        {sentence === notInFolder && !result ? (
          <TakePath key={run.runId} run={run} paths={paths} onTaken={setResult} />
        ) : null}
      </div>
      {problem && sentence === null ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : null}
    </>
  );
}
