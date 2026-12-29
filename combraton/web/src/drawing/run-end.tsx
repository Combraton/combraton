// The end of a run, in the bar under the drawing: whether its changes are in the folder, and the way
// to its result. Merging is not here, because what nobody checked has to stand beside it.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { OtherPath } from "../bars/other-path.tsx";
import { Spent } from "../bars/run-bar.tsx";
import type { Frame } from "../frame/use-frame.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useReceipt } from "../receipt/use-receipt.ts";
import { shownRun } from "../work/reading.ts";
import { folderSentence, proofWords } from "./run-end-words.ts";

// What the end says: about the folder, about the proof, and what the agents took.
function Words({ run, sentence }: { readonly run: RunView; readonly sentence: string | null }) {
  // What the run says holds names that an agent wrote.
  const now = showSentence(run.now);
  const proof = sentence ? proofWords(now) : "";
  return (
    <>
      {sentence === null ? <p className={barTitle}>{now}</p> : null}
      {/* There before its words are, so that they are read aloud when they come. */}
      <p role="status" className={barTitle}>
        {sentence}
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
  readonly place: WorkPlace;
  /** What stands beside the drawing. */
  readonly level: Frame["level"];
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

/** What a drawing that has reached its end says below, with the result and the receipt in reach. */
export function RunEnd({ work, run, place, path, said, level, onPlace }: RunEndProps) {
  const { openWork } = useHost();
  // Where the drawing shows two paths, only one of them is in the panel.
  const isBeside = level === "workflow" && shownRun(work, place.runId)?.runId === run.runId;
  const { value: receipt, problem, again } = useReceipt(run);
  const { runId } = run;
  const sentence = folderSentence(work.runs, run, receipt?.files);
  const goTo = (page: "receipt" | "compare") => () => openWork(work.workId, { page, runId });
  return (
    <Bar
      above={
        <>
          {problem && sentence === null ? (
            <ProblemNote problem={problem}>
              <Button size="small" onClick={again}>
                Try again
              </Button>
            </ProblemNote>
          ) : null}
          {said}
        </>
      }
      path={path}
      words={<Words run={run} sentence={sentence} />}
    >
      {path === undefined ? <OtherPath work={work} run={run} /> : null}
      {work.runs.length > 1 ? <Button onClick={goTo("compare")}>Compare paths</Button> : null}
      <Button onClick={goTo("receipt")}>See the receipt</Button>
      {isBeside ? null : (
        <Button look="main" onClick={() => onPlace({ runId, whole: "result" })}>
          See the result
        </Button>
      )}
    </Bar>
  );
}
