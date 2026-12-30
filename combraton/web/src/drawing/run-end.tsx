// The end of a run, in the bar under the drawing: whether its changes are in the folder, and the way
// to its result. Merging is not here, because what nobody checked has to stand beside it.
import { showSentence } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { RunsBeside } from "../again/old-run.tsx";
import { Bar, barLine, barTitle } from "../bars/bar.tsx";
import { OtherPath } from "../bars/other-path.tsx";
import { Spent } from "../bars/run-bar.tsx";
import { useKeptFiles, useRunFiles } from "../files/run-files.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useResult } from "../result/kept-result.ts";
import { endWords, folderSentence } from "./run-end-words.ts";

// What the end says: about the folder or the answer, about the proof, and what the agents took.
function Words({ run, sentence }: { readonly run: RunView; readonly sentence: string | null }) {
  const { value: result, problem } = useResult(run);
  // What the run says holds names that an agent wrote.
  const now = showSentence(run.now);
  const isRead = result !== null || problem !== null;
  const { title, line } = endWords(sentence, now, isRead ? Boolean(result?.answer) : null);
  return (
    <>
      {title === null ? <p className={barTitle}>{now}</p> : null}
      {/* There before its words are, so that they are read aloud when they come. */}
      <p role="status" className={barTitle}>
        {title}
      </p>
      {line === "" ? null : <p className={barLine}>{line}</p>}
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
  /** The whole workflow stands beside the drawing, with the result of this run. */
  readonly isBeside: boolean;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}

/** What a drawing that has reached its end says below, with the result and the receipt in reach. */
export function RunEnd({ work, run, path, said, isBeside, onPlace }: RunEndProps) {
  const { openWork } = useHost();
  const { runId } = run;
  // The same list as in the result beside it, so that both say the same about the files.
  const { value: files, problem } = useRunFiles(run);
  const { again } = useKeptFiles(runId).list;
  const paths = files?.files.map(({ path: file }) => file);
  const sentence = folderSentence(work.runs, run, paths);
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
      {path === undefined ? <RunsBeside {...{ run, onPlace }} /> : null}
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
