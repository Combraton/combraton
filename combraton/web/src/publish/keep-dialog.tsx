// "Keep as a branch": what a run changed becomes a branch in the person's repository, after a question.
import type { Receipt, RunView, ToBranch } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { Reading } from "../receipt/reading.tsx";
import { type Asking, useAsking, useLook } from "../receipt/use-asking.ts";
import { titleFrom } from "./description.ts";
import { type BranchWords, KeepQuestion, KeptNote } from "./keep-question.tsx";

/** What the dialogs of a branch and of a pull request are about. */
export interface PublishProps {
  /** What the work is called. */
  readonly title: string;
  /** Whether it grew from a chat. */
  readonly fromChat: boolean;
  readonly run: RunView;
  readonly receipt: Receipt;
  readonly onClose: () => void;
}

interface KeepProps extends PublishProps {
  /** What the person typed. It stays when the question is read or opened again. */
  readonly typed: Partial<BranchWords>;
  readonly onTyped: (typed: Partial<BranchWords>) => void;
}

function Done({
  branch,
  files,
  onClose,
}: {
  readonly branch: string;
  readonly files: number;
  readonly onClose: () => void;
}) {
  return (
    <>
      <KeptNote branch={branch} files={files} />
      <div className="flex justify-end">
        <Button autoFocus onClick={onClose}>
          Close
        </Button>
      </div>
    </>
  );
}

function Look({
  title,
  fromChat,
  run,
  receipt,
  asking,
  taken,
  typed,
  onTyped,
  onKeep,
  onClose,
}: KeepProps & {
  readonly asking: Asking;
  /** The name that was turned down last. */
  readonly taken: string | null;
  readonly onKeep: (found: ToBranch, words: BranchWords) => void;
}) {
  const { toBranch } = useCalls();
  const home = useHost().homeFolder;
  const { runId } = run;
  const ask = useCallback(() => toBranch({ runId }), [toBranch, runId]);
  const { value: found, problem, hasMoved } = useLook(run, ask);
  if (!found) {
    const again = { onAgain: asking.lookAgain, onCancel: onClose };
    return <Reading words="Looking at what it would hold." problem={problem} {...again} />;
  }
  const { branch, files, isKept, hide, notProved } = found;
  if (isKept) return <Done branch={branch} files={files.length} onClose={onClose} />;
  const told = { title, fromChat, receipt, run, files: files.length, notProved, hide, home };
  const words = { branch, message: titleFrom(told), ...typed };
  return (
    <KeepQuestion
      {...{ found, fromChat, words, taken, asking, hasMoved }}
      onWords={(change) => onTyped({ ...typed, ...change })}
      onKeep={() => onKeep(found, words)}
      onCancel={onClose}
    />
  );
}

/** Asks before a branch is made, and says when it is there. */
export function KeepDialog(props: KeepProps) {
  const { run, onTyped, onClose } = props;
  const { keepBranch } = useCalls();
  const asking = useAsking();
  const [taken, setTaken] = useState<string | null>(null);
  const [kept, setKept] = useState<{ readonly branch: string; readonly files: number }>();
  const keep = (found: ToBranch, { branch, message }: BranchWords) => {
    const words = { branch: branch.trim(), message };
    onTyped(words);
    setTaken(null);
    asking.send(async () => {
      const answer = await keepBranch({ runId: run.runId, seen: found.state, ...words });
      if (answer.result === "notSeen") return "notSeen";
      if (answer.result === "taken") setTaken(words.branch);
      if (answer.result === "kept") {
        setKept({ branch: answer.branch, files: found.files.length });
        onTyped({});
      }
      return "done";
    });
  };
  return (
    <Dialog
      title="Keep as a branch"
      cross
      onClose={onClose}
      holds={asking.isBusy}
      focusTitle={asking.looks}
    >
      {kept ? (
        <Done {...kept} onClose={onClose} />
      ) : (
        <Look key={asking.looks} {...{ ...props, asking, taken }} onKeep={keep} />
      )}
      {asking.problem ? <ProblemNote problem={asking.problem} /> : null}
    </Dialog>
  );
}
