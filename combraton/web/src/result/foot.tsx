// What stays in sight under the result: what nobody checked, and beside it what can be done now.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { folderSentence, notInFolder } from "../drawing/run-end-words.ts";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { useRunFiles } from "../files/run-files.ts";
import { Button, breakButtons } from "../parts/button.tsx";
import { MergedNote, type Merged } from "../receipt/take-notes.tsx";
import { TakePath } from "../receipt/take-path.tsx";
import { CopyAnswer } from "./copy-answer.tsx";
import { useResult } from "./kept-result.ts";
import { NotChecked } from "./not-checked.tsx";
import { openPoints } from "./open-points.ts";

function Foot({
  work,
  run,
  onReceipt,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onReceipt: () => void;
}) {
  const { value: result, problem } = useResult(run);
  const files = useRunFiles(run).value?.files.map(({ path }) => path);
  const [merged, setMerged] = useState<Merged | null>(null);
  // Nothing is offered here before the page knows what nobody checked.
  if (result === null) return null;
  const paths = work.runs.length;
  const sentence = folderSentence(work.runs, run, files);
  const canMerge = sentence === notInFolder && merged === null;
  const hasOnlyAnswer = files?.length === 0 && result.answer !== null;
  return (
    <section
      aria-label="After the run"
      // Never more than half of the window: then the lines scroll, and the buttons stay in sight. Where
      // the whole panel scrolls, as with very large letters on a phone, it takes the room it needs.
      className={`flex max-h-[50dvh] shrink-0 [@container_panel_(max-height:24rem)]:max-h-none flex-col gap-2.5 border-t bg-card px-4.5 pt-2.75 pb-3.5 ${breakButtons}`}
    >
      {merged ? (
        <div className="min-h-16 overflow-auto">
          <MergedNote path={run.path} paths={paths} result={merged} takeFocus />
        </div>
      ) : null}
      <NotChecked runId={run.runId} points={openPoints(run, result)} {...{ problem, canMerge }} />
      <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
        {canMerge ? (
          <TakePath key={run.runId} run={run} paths={paths} onTaken={setMerged} />
        ) : hasOnlyAnswer && result.answer ? (
          <CopyAnswer answer={result.answer} isMain />
        ) : null}
        {/* THE PLACE FOR "ASK ABOUT IT". It gets `run`, and whether the chat of the workflow can be asked
            now. It stands after Merge or Copy, as on the board, and shows nothing without a chat. */}
        {/* THE PLACE FOR "START AGAIN". It gets `run`, and whether this run can be run again now. It
            stands here for a run that finished and for one that was ended, before the receipt. */}
        {run.state === "ended" && run.mergedAt === null ? (
          <Button onClick={onReceipt}>See the receipt</Button>
        ) : null}
      </div>
    </section>
  );
}

/** Stands below the tab "Result" and does not scroll with it. */
export function ResultFoot({ work, run, onPlace }: WholeTabProps) {
  if (run === null) return null;
  const { runId } = run;
  return (
    <Foot key={runId} {...{ work, run }} onReceipt={() => onPlace({ page: "receipt", runId })} />
  );
}
