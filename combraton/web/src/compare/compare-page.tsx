import type { Comparison, PathName, Receipt, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { EmptyPlace } from "../parts/empty-place.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { shownReceipt, shownRun, shownSummary } from "../receipt/shown.ts";
import { MergedNote, type Merged } from "../receipt/take-notes.tsx";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { ComparisonTable } from "./comparison-table.tsx";
import type { Paths } from "./facts.ts";
import { Files } from "./files.tsx";
import { sentence, unfinishedSentence } from "./sentence.ts";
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
  /** The news of the runs when this was asked for. */
  readonly news: string;
}

// The comparison and both receipts, asked again when either run has news. The receipts have the
// commands' proofs, what is not proved, and which agent did not report its cost. The last reading
// stays until a new one is here, also when that one fails.
function useComparison(workId: string, runs: Runs) {
  const { compare, receipt } = useCalls();
  const [first, second] = runs;
  const [firstId, secondId] = [first.runId, second.runId];
  const [tries, setTries] = useState(0);
  const news = `${newsOf(first)} ${newsOf(second)} ${tries}`;
  const ask = useCallback(async (): Promise<Read> => {
    const [comparison, one, two] = await Promise.all([
      compare({ workId }),
      receipt({ runId: firstId }),
      receipt({ runId: secondId }),
    ]);
    return { comparison, receipts: [one, two], news };
  }, [compare, receipt, workId, firstId, secondId, news]);
  const { value, problem } = useAnswer(ask);
  const [last, setLast] = useState<Read | null>(null);
  if (value !== null && value !== last) setLast(value);
  const read = value ?? last;
  return { read, isOld: read?.news !== news, problem, again: () => setTries(tries + 1) };
}

// Everything that is shown of a path goes through here, so that nothing in its words hides.
const pathsOf = (runs: Runs, { comparison, receipts }: Read): Paths | null => {
  const path = (run: RunView, receipt: Receipt) => {
    const summary = comparison.paths.find((one) => one.runId === run.runId);
    if (!summary) return null;
    return { run, summary: shownSummary(summary), receipt: shownReceipt(receipt) };
  };
  const first = path(runs[0], receipts[0]);
  const second = path(runs[1], receipts[1]);
  return first && second ? [first, second] : null;
};

interface Taken {
  readonly path: PathName;
  readonly result: Merged;
}

// The one sentence on top. What an old reading found is not said of runs that have moved on.
function Summary({
  paths,
  files,
  isOld,
  hasFailed,
}: {
  readonly paths: Paths;
  readonly files: Comparison["files"];
  readonly isOld: boolean;
  readonly hasFailed: boolean;
}) {
  const waiting = hasFailed
    ? "Below is the comparison as it was read last."
    : "Comparing the two paths.";
  const words = unfinishedSentence(paths) ?? (isOld ? waiting : sentence(paths, files));
  return <p className="text-lg font-medium text-balance">{words}</p>;
}

function Both({
  runs,
  read,
  isOld,
  hasFailed,
  merged,
  onTaken,
  onPlace,
}: {
  readonly runs: Runs;
  readonly read: Read;
  readonly isOld: boolean;
  readonly hasFailed: boolean;
  readonly merged: PathName | null;
  readonly onTaken: (taken: Taken) => void;
  readonly onPlace: WorkScreenProps["onPlace"];
}) {
  const shown: Runs = [shownRun(runs[0]), shownRun(runs[1])];
  const paths = pathsOf(shown, read);
  if (paths === null) return <p className="text-sm">Reading the two paths.</p>;
  const { files } = read.comparison;
  return (
    <>
      <Summary paths={paths} files={files} isOld={isOld} hasFailed={hasFailed} />
      <ComparisonTable
        paths={paths}
        files={files}
        merged={merged}
        onPlace={onPlace}
        onTaken={(result, path) => onTaken({ path, result })}
      />
      <PathSteps runs={shown} onPlace={onPlace} />
      <Files files={files} />
    </>
  );
}

// The comparison as far as it is read. A failure stands above it and takes nothing away.
function Reading({
  runs,
  answered: { read, isOld, problem, again },
  merged,
  onTaken,
  onPlace,
}: {
  readonly runs: Runs;
  readonly answered: ReturnType<typeof useComparison>;
  readonly merged: PathName | null;
  readonly onTaken: (taken: Taken) => void;
  readonly onPlace: WorkScreenProps["onPlace"];
}) {
  return (
    <>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : null}
      {read === null ? (
        problem ? null : (
          <p role="status" className="text-sm text-muted-foreground">
            Comparing the two paths.
          </p>
        )
      ) : (
        <Both
          runs={runs}
          read={read}
          isOld={isOld}
          hasFailed={problem !== null}
          merged={merged}
          onTaken={onTaken}
          onPlace={onPlace}
        />
      )}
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
  const answered = useComparison(work.workId, runs);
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
        <Reading
          runs={runs}
          answered={answered}
          merged={merged}
          onTaken={setTaken}
          onPlace={onPlace}
        />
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
