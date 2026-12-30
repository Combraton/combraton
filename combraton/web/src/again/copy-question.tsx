// "Copy with a new goal": asks for the goal, and makes the draft. So no copy ever stands there with the old
// goal. In the draft it can be changed once more (`copy-goal.tsx`).
import type { CallError, RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { useSavedWork } from "../work/work-without-keys.ts";
import { copyWords } from "./start-words.ts";

/** The question and what became of it. It outlives the dialog, so nothing that was typed is lost. */
export interface CopyAsked {
  readonly isOpen: boolean;
  readonly open: () => void;
  readonly close: () => void;
  readonly goal: string;
  readonly type: (goal: string) => void;
  /** Makes the copy and opens it. */
  readonly make: () => Promise<void>;
  readonly isMaking: boolean;
  /** Nothing can be sent now. */
  readonly off: boolean;
  readonly problem: CallError | null;
}

/** Asks for the goal of a copy of this work. */
export function useCopyAsked(work: WorkView): CopyAsked {
  const { copyWork } = useCalls();
  const { openWork } = useHost();
  const { workId, version, origin, goal: saved } = useSavedWork(work);
  const [isOpen, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [isMaking, setMaking] = useState(false);
  const { off, problem, send } = useSend();
  // All that was said in a chat is no goal to go on typing at.
  const goal = typed ?? (origin.kind === "chat" ? "" : saved);
  const close = () => setOpen(false);
  const make = async () => {
    setMaking(true);
    await send(async () => {
      const copy = await copyWork({ workId, seen: version, goal });
      close();
      openWork(copy.workId, { whole: "plan" });
    });
    setMaking(false);
  };
  const open = () => setOpen(true);
  return { isOpen, open, close, goal, type: setTyped, make, isMaking, off, problem };
}

/** The dialog with the question. */
export function CopyQuestion({
  work,
  run,
  asked: { isOpen, close, goal, type, make, isMaking, off, problem },
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly asked: CopyAsked;
}) {
  const isLost = useLost() !== null;
  if (!isOpen) return null;
  return (
    <Dialog title="Copy with a new goal" onClose={close} holds={isMaking}>
      <p className="text-sm text-soft">{copyWords(work, run)}</p>
      <Field label="The new goal">
        <textarea
          autoFocus
          rows={4}
          value={goal}
          placeholder="What do you want to have done?"
          onChange={(event) => type(event.target.value)}
          className={`${fieldLook} field-sizing-content max-h-60 min-h-24`}
        />
      </Field>
      {problem ? <ProblemNote problem={problem} /> : null}
      {isLost ? (
        <p role="status" className="text-[0.8125rem]">
          No copy can be made until this page is connected again.
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={isMaking} onClick={close}>
          Cancel
        </Button>
        <Button look="main" disabled={off || goal.trim() === ""} onClick={() => void make()}>
          {isMaking ? "Making the copy…" : "Make the copy"}
        </Button>
      </div>
    </Dialog>
  );
}
