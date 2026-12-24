import type { Comparison, PathName, Receipt, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { MergedNote, type Merged } from "../receipt/take-notes.tsx";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { ComparisonTable } from "./comparison-table.tsx";
import type { Paths } from "./facts.ts";
import { Files } from "./files.tsx";
import { sentence } from "./sentence.ts";
import { PathSteps } from "./steps.tsx";

type Runs = readonly [RunView, RunView];

const bothRuns = (work: WorkView): Runs | null => {
  const first = work.runs.find((run) => run.path === "first");
  const second = work.runs.find((run) => run.path === "second");
  return first && second ? [first, second] : null;
};

interface Read {
  readonly comparison: Comparison;
  readonly receipts: readonly [Receipt, Receipt];
}

// The comparison and both receipts, asked again when either run has news. The receipts have the
// commands' proofs, what is not proved, and which agent did not report its cost.
function useComparison(workId: string, runs: Runs) {
  const { compare, receipt } = useCalls();
  const [first, second] = runs;
  const [firstId, secondId] = [first.runId, second.runId];
  const ask = useCallback(async (): Promise<Read> => {
    const [comparison, one, two] = await Promise.all([
      compare({ workId }),
      receipt({ runId: firstId }),
      receipt({ runId: secondId }),
    ]);
    return { comparison, receipts: [one, two] };
  }, [compare, receipt, workId, firstId, secondId]);
  const [tries, setTries] = useState(0);
  const answered = useAnswer(ask, `${newsOf(first)} ${newsOf(second)} ${tries}`);
  return { ...answered, again: () => setTries(tries + 1) };
}

const pathsOf = (runs: Runs, { comparison, receipts }: Read): Paths | null => {
  const path = (run: RunView, receipt: Receipt) => {
    const summary = comparison.paths.find((one) => one.runId === run.runId);
    return summary ? { run, summary, receipt } : null;
  };
  const first = path(runs[0], receipts[0]);
  const second = path(runs[1], receipts[1]);
  return first && second ? [first, second] : null;
};

interface Taken {
  readonly path: PathName;
  readonly result: Merged;
}

function Both({
  runs,
  read,
  merged,
  onTaken,
  onPlace,
}: {
  readonly runs: Runs;
  readonly read: Read;
  readonly merged: PathName | null;
  readonly onTaken: (taken: Taken) => void;
  readonly onPlace: WorkScreenProps["onPlace"];
}) {
  const paths = pathsOf(runs, read);
  if (paths === null) return <p className="text-sm">Reading the two paths.</p>;
  const { files } = read.comparison;
  return (
    <>
      <p className="text-lg font-medium text-balance">{sentence(paths, files)}</p>
      <ComparisonTable
        paths={paths}
        files={files}
        merged={merged}
        onPlace={onPlace}
        onTaken={(result, path) => onTaken({ path, result })}
      />
      <PathSteps runs={runs} onPlace={onPlace} />
      <Files files={files} />
    </>
  );
}

function Compared({
  work,
  runs,
  onPlace,
}: {
  readonly work: WorkView;
  readonly runs: Runs;
  readonly onPlace: WorkScreenProps["onPlace"];
}) {
  const { value, problem, again } = useComparison(work.workId, runs);
  // Kept here, so that what a merge answered stays when the comparison is read anew.
  const [taken, setTaken] = useState<Taken | null>(null);
  const [wasMerged] = useState(() => runs.some((run) => run.mergedAt !== null));
  const merged = taken?.path ?? runs.find((run) => run.mergedAt !== null)?.path ?? null;
  return (
    <div className="scrollbar-gutter-both @container min-h-0 flex-1 overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-5">
        <h2 className="sr-only">The two paths compared</h2>
        {merged === null ? null : (
          <MergedNote
            path={merged}
            paths={2}
            result={taken?.result ?? null}
            takeFocus={!wasMerged}
          />
        )}
        {problem ? (
          <ProblemNote problem={problem}>
            <Button size="small" onClick={again}>
              Try again
            </Button>
          </ProblemNote>
        ) : value === null ? (
          <p role="status" className="text-sm text-muted-foreground">
            Comparing the two paths.
          </p>
        ) : (
          <Both runs={runs} read={value} merged={merged} onTaken={setTaken} onPlace={onPlace} />
        )}
      </div>
    </div>
  );
}

/** The two paths of a piece of work beside each other, and the choice of the one to keep. */
export function ComparePage({ work, onPlace }: WorkScreenProps) {
  const runs = bothRuns(work);
  if (runs === null) {
    return (
      <EmptyPlace>
        There is only one path. To try another way, open a finished step and choose “Branch from
        here” or “Redo this step”.
      </EmptyPlace>
    );
  }
  return <Compared key={work.workId} work={work} runs={runs} onPlace={onPlace} />;
}
