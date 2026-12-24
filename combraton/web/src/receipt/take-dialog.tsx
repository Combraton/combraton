// The dialog before a merge. It shows what a merge would do when it was asked, and merges only that.
import type { CallError, MergeResult, RunView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { asCallError, outcomeUnknown } from "../problems.ts";
import { useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";
import { ClashNote, type Merged } from "./take-notes.tsx";
import { TakeQuestion } from "./take-question.tsx";
import { newsOf, thePath } from "./words.ts";

/** Why the list has been read again, or has to be: the answer was lost, or it is another one. */
export type Notice = "lost" | "notSeen" | null;

// One reading of what a merge would do. It is frozen: news of the run does not change the list
// under the person's hand, it turns the merge off until they look again.
function Look({
  run,
  paths,
  notice,
  isMerging,
  onMerge,
  onAgain,
  onCancel,
}: {
  readonly run: RunView;
  readonly paths: number;
  readonly notice: Notice;
  readonly isMerging: boolean;
  readonly onMerge: (seen: string) => void;
  readonly onAgain: () => void;
  readonly onCancel: () => void;
}) {
  const { toMerge } = useCalls();
  const { runId } = run;
  const ask = useCallback(() => toMerge({ runId }), [toMerge, runId]);
  const { value, problem } = useAnswer(ask);
  const [newsAtOpen] = useState(() => newsOf(run));
  // Once there was news, it stays so until the person looks again, whatever the run does later.
  const [hasMoved, setMoved] = useState(false);
  if (!hasMoved && newsOf(run) !== newsAtOpen) setMoved(true);
  if (value) {
    return (
      <TakeQuestion
        state={run.state}
        files={value.files}
        notProved={value.notProved}
        paths={paths}
        lost={notice === "lost"}
        changed={notice === "notSeen" || hasMoved || newsOf(run) !== newsAtOpen}
        isMerging={isMerging}
        onMerge={() => onMerge(value.state)}
        onAgain={onAgain}
        onCancel={onCancel}
      />
    );
  }
  return <Reading problem={problem} onAgain={onAgain} onCancel={onCancel} />;
}

// While it is being read, or when it cannot be.
function Reading({
  problem,
  onAgain,
  onCancel,
}: {
  readonly problem: CallError | null;
  readonly onAgain: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={onAgain}>
            Try again
          </Button>
        </ProblemNote>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Looking at what would change.
        </p>
      )}
      <div className="flex justify-end">
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}

// Sends the merge of what was seen. While it is under way, nothing may look as if it were stopped.
function useMerge(runId: string, onMerged: (result: Merged) => void) {
  const { merge } = useCalls();
  const sending = useSend();
  const [looks, setLooks] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const [clash, setClash] = useState<readonly string[] | null>(null);
  // A refusal belongs to the list it was sent from, not to one that was read later.
  const [sentFrom, setSentFrom] = useState(0);
  const isMerging = sending.off && !sending.sent;
  const lookAgain = (why: Notice = null) => {
    setNotice(why);
    setLooks((before) => before + 1);
  };
  const send = (seen: string) => {
    setSentFrom(looks);
    void sending.send(async () => {
      let answer: MergeResult;
      try {
        answer = await merge({ runId, seen });
      } catch (error) {
        // Not a refusal: the server may have merged. So say so, and read again what is there now.
        if (asCallError(error).message !== outcomeUnknown().message) throw error;
        return lookAgain("lost");
      }
      if (answer.result === "merged") onMerged(answer);
      else if (answer.result === "clash") setClash(answer.files);
      else setNotice("notSeen");
    });
  };
  const problem = sentFrom === looks ? sending.problem : null;
  return { looks, notice, clash, isMerging, problem, send, lookAgain };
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
  const merging = useMerge(run.runId, (result) => {
    onTaken(result);
    onClose();
  });
  return (
    <Dialog
      title={paths > 1 ? `Take ${thePath[run.path]}?` : "Merge this into your folder?"}
      onClose={onClose}
      holds={merging.isMerging}
      focusTitle={merging.looks}
    >
      {merging.clash ? (
        <ClashNote files={merging.clash} onClose={onClose} />
      ) : (
        <Look
          key={merging.looks}
          run={run}
          paths={paths}
          notice={merging.notice}
          isMerging={merging.isMerging}
          onMerge={merging.send}
          onAgain={() => merging.lookAgain()}
          onCancel={onClose}
        />
      )}
      {merging.problem ? <ProblemNote problem={merging.problem} /> : null}
    </Dialog>
  );
}
