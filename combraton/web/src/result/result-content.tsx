// What came out of a run: who said what, and the files. The tab "Result" and the receipt show the same.
import type { CallError, RunResult, RunView } from "@combraton/drawing/views";
import { type ReactNode } from "react";

import { useOpen } from "../files/kept-open.ts";
import { useKeptFiles, useRunFiles } from "../files/run-files.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Answer } from "./answer.tsx";
import { useKeptResult, useResult } from "./kept-result.ts";
import { ProjectFiles, ToldFiles } from "./result-files.tsx";
import { endedWords, lastChatOf, nothingToMerge, shown } from "./result-words.ts";

/** A run, and the ways from its result to the rest of it. */
export interface ResultProps {
  readonly run: RunView;
  readonly onStep: (stepId: string) => void;
  /** Leads to all changed files. */
  readonly onChanges: () => void;
}

// What stands there while something is asked, or in the place of what did not come.
function Waiting({
  words,
  problem,
  onAgain,
}: {
  readonly words: string;
  readonly problem: CallError | null;
  readonly onAgain: () => void;
}) {
  if (problem === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {words}
      </p>
    );
  }
  return (
    <ProblemNote problem={problem}>
      <Button size="small" onClick={onAgain}>
        Try again
      </Button>
    </ProblemNote>
  );
}

// Where the words of the agent are when they do not stand here.
function LastChat({ run, onStep }: Pick<ResultProps, "run" | "onStep">) {
  const chat = lastChatOf(run);
  if (chat === null) return null;
  return (
    <button
      type="button"
      className="cursor-pointer rounded-sm font-semibold text-foreground underline decoration-input underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => onStep(chat.stepId)}
    >
      “{shown(chat.name)}” has its chat.
    </button>
  );
}

function Files({
  run,
  result,
  onChanges,
}: Omit<ResultProps, "onStep"> & { readonly result: RunResult }) {
  const { value, problem } = useRunFiles(run);
  const { again } = useKeptFiles(run.runId).list;
  const words = "Looking at the changed files…";
  if (value === null) return <Waiting {...{ words, problem }} onAgain={again} />;
  if (value.count > 0) return <ProjectFiles files={value} onAll={onChanges} />;
  return (
    <section className="flex flex-col gap-1 text-[0.8125rem]">
      <h3 className="font-semibold">In your project folder</h3>
      <p>{nothingToMerge(result)}</p>
    </section>
  );
}

/** The answer of the agent that spoke last, and all files that the run gave. */
export function ResultContent({
  run,
  result,
  onStep,
  onChanges,
  onLong,
}: ResultProps & {
  readonly result: RunResult;
  /** Hears whether the answer is long enough to be folded. */
  readonly onLong?: (isLong: boolean) => void;
}) {
  const { open } = useKeptResult(run.runId);
  const isOpen = useOpen(open).has("answer");
  const changed = useRunFiles(run).value?.count ?? 0;
  const { answer } = result;
  const ended = endedWords(run);
  return (
    <div className="flex flex-col gap-3">
      {ended === null ? null : <p className="text-sm font-semibold wrap-anywhere">{ended}</p>}
      {answer ? (
        <Answer {...{ run, answer, isOpen, onStep, onLong }} onTurn={() => open.turn("answer")} />
      ) : (
        // Nobody said a word, or nobody finished. The server does not tell them apart.
        <p className="text-sm text-muted-foreground">
          No last answer of an agent is kept for this run. <LastChat {...{ run, onStep }} />
        </p>
      )}
      <div data-result="files" className="flex scroll-mt-12 flex-col gap-3 outline-none">
        {/* The board has them the other way round where nothing in the project changed. */}
        {changed > 0 ? <Files {...{ run, result, onChanges }} /> : null}
        <ToldFiles result={result} />
        {changed > 0 ? null : <Files {...{ run, result, onChanges }} />}
      </div>
    </div>
  );
}

/** What stands above a result: that it is being read, or why it did not come, with another try. */
export function ResultWaiting({ run, onStep }: Pick<ResultProps, "run" | "onStep">): ReactNode {
  const { value, problem } = useResult(run);
  const { again } = useKeptResult(run.runId).result;
  if (value !== null && problem === null) return null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <Waiting words="Reading what came out…" problem={problem} onAgain={again} />
      {problem !== null && value === null ? (
        <p>
          <LastChat run={run} onStep={onStep} />
        </p>
      ) : null}
    </div>
  );
}
