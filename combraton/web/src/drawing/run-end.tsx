// The end of a run, in the bar under the drawing: whether its changes are in the folder, and the way there.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { OtherPath } from "../bars/other-path.tsx";
import { Spent } from "../bars/run-bar.tsx";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { MergedNote, type Merged } from "../receipt/take-notes.tsx";
import { TakePath } from "../receipt/take-path.tsx";
import { useReceipt } from "../receipt/use-receipt.ts";
import { folderSentence, notInFolder, proofWords } from "./run-end-words.ts";

// What the end says: about the folder, about the proof, and what the agents took.
function Words({
  run,
  sentence,
  isSaid,
}: {
  readonly run: RunView;
  readonly sentence: string | null;
  /** The note over the bar says it already. */
  readonly isSaid: boolean;
}) {
  // What the run says holds names that an agent wrote.
  const now = showSentence(run.now);
  const proof = sentence ? proofWords(now) : "";
  return (
    <>
      {sentence === null ? <p className={barTitle}>{now}</p> : null}
      {/* There before its words are, so that they are read aloud when they come. */}
      <p role="status" className={barTitle}>
        {isSaid ? null : sentence}
      </p>
      {proof === "" ? null : <p className={barLine}>{proof}</p>}
      <Spent run={run} />
    </>
  );
}

interface RunEndProps {
  readonly work: WorkView;
  readonly run: RunView;
  /** The name of the path, where the drawing shows two. */
  readonly path?: string | undefined;
  /** What was said about the last thing done to the drawing. */
  readonly said: ReactNode;
}

/** What a drawing that has reached its end says below, with the receipt and the merge in reach. */
export function RunEnd({ work, run, path, said }: RunEndProps) {
  const { openWork } = useHost();
  const { value: receipt, problem, again } = useReceipt(run);
  const [result, setResult] = useState<Merged | null>(null);
  const paths = work.runs.length;
  const { runId } = run;
  const sentence = folderSentence(work.runs, run, receipt?.files);
  const goTo = (page: "receipt" | "compare") => () => openWork(work.workId, { page, runId });
  const above = result ? (
    <div className="max-h-[max(6rem,(100dvh-5.5rem)*0.35)] max-w-full overflow-auto rounded-xl shadow-raised">
      <MergedNote path={run.path} paths={paths} result={result} takeFocus />
    </div>
  ) : problem && sentence === null ? (
    <ProblemNote problem={problem}>
      <Button size="small" onClick={again}>
        Try again
      </Button>
    </ProblemNote>
  ) : null;
  return (
    // The note says itself what the merge did.
    <Bar
      above={
        <>
          {above}
          {said}
        </>
      }
      path={path}
      words={<Words run={run} sentence={sentence} isSaid={result !== null} />}
    >
      {path === undefined ? <OtherPath work={work} run={run} /> : null}
      {sentence === notInFolder && !result ? (
        <TakePath key={runId} run={run} paths={paths} look="normal" onTaken={setResult} />
      ) : null}
      {paths > 1 ? <Button onClick={goTo("compare")}>Compare paths</Button> : null}
      <Button look="main" size="big" onClick={goTo("receipt")}>
        See the receipt
      </Button>
    </Bar>
  );
}
