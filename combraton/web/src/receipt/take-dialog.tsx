// The dialog before a merge. It shows what a merge would do when it was asked, and merges only that.
import type { RunView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useAllRuns } from "../again/all-runs.ts";
import { useCalls } from "../calls.ts";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useKeptResult, useResult } from "../result/kept-result.ts";
import { openPoints } from "../result/open-points.ts";
import { Reading } from "./reading.tsx";
import { ClashNote, type Merged } from "./take-notes.tsx";
import { TakeQuestion } from "./take-question.tsx";
import { type Asking, useAsking, useLook } from "./use-asking.ts";
import { thePath } from "./words.ts";

function Look({
  run,
  paths,
  asking,
  onMerge,
  onCancel,
}: {
  readonly run: RunView;
  readonly paths: number;
  readonly asking: Asking;
  readonly onMerge: (seen: string) => void;
  readonly onCancel: () => void;
}) {
  const { toMerge } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => toMerge({ runId }), [toMerge, runId]);
  const { value, problem, hasMoved } = useLook(run, ask);
  const { notice, isBusy, lookAgain } = asking;
  const again = { onAgain: lookAgain, onCancel };
  // Known already: nothing can be pressed before the page has it. Should it be missing all the same,
  // the question says so. Its files outside of the project are not in what the server lists here,
  // because a merge does not touch them.
  const { value: result, problem: noResult } = useResult(run);
  const { result: kept } = useKeptResult(runId);
  if (!value || !result) {
    const why = problem ?? (result ? null : noResult);
    const askAgain = () => {
      if (!result) kept.again();
      lookAgain();
    };
    const words = "Looking at what would change.";
    return <Reading {...{ words, onCancel }} problem={why} onAgain={askAgain} />;
  }
  return (
    <TakeQuestion
      state={run.state}
      files={value.files}
      notProved={openPoints(run, { ...result, open: value.notProved })}
      onReadAgain={noResult ? kept.again : null}
      paths={paths}
      lost={notice === "lost"}
      changed={notice === "notSeen" || hasMoved}
      isMerging={isBusy}
      onMerge={() => onMerge(value.state)}
      {...again}
    />
  );
}

/** Asks before a merge, says how it went, and cannot be closed while the files are written. */
export function TakeDialog({
  run,
  paths,
  onTaken,
  onClose,
}: {
  readonly run: RunView;
  readonly paths: number;
  readonly onTaken: (result: Merged) => void;
  readonly onClose: () => void;
}) {
  const { merge } = useCalls();
  const { refresh } = useAllRuns();
  const asking = useAsking();
  const [clash, setClash] = useState<readonly string[] | null>(null);
  const send = (seen: string) =>
    asking.send(async () => {
      const answer = await merge({ runId: run.runId, seen });
      if (answer.result === "notSeen") return "notSeen";
      if (answer.result === "clash") setClash(answer.files);
      else {
        onTaken(answer);
        // The server tells the page of the runs of now, and not of an old one.
        refresh();
        onClose();
      }
      return "done";
    });
  return (
    <Dialog
      title={paths > 1 ? `Take ${thePath[run.path]}?` : "Merge this into your folder?"}
      onClose={onClose}
      holds={asking.isBusy}
      focusTitle={asking.looks}
    >
      {clash ? (
        <ClashNote files={clash} onClose={onClose} />
      ) : (
        <Look key={asking.looks} {...{ run, paths, asking }} onMerge={send} onCancel={onClose} />
      )}
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}
