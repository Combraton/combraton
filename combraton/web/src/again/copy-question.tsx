// "Copy with a new goal": asks for the goal, and makes the draft. So no copy ever stands there with the old
// goal. In the draft it can be changed once more (`copy-goal.tsx`).
import type { WorkView } from "@combraton/drawing/views";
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
import { closeCopyWindow, forgetNewCopy, keepGoalOfNewCopy, useCopyWindow } from "./typed-goals.ts";

/**
 * The window with the question, once `openCopyWindow` was called for this work. It stands beside the page
 * and not in it, because a run that begins meanwhile changes the page.
 */
export function CopyQuestion({ work }: { readonly work: WorkView }) {
  const { isOpen, typed } = useCopyWindow(work.workId);
  return isOpen ? <CopyWindow key={work.workId} work={work} typed={typed} /> : null;
}

interface WindowProps {
  readonly work: WorkView;
  readonly typed: string | undefined;
}

// The goal in the field, and the way of the copy to the server.
function useNewCopy({ work, typed }: WindowProps) {
  const { copyWork } = useCalls();
  const { openWork } = useHost();
  const { workId, version, origin, goal: saved } = useSavedWork(work);
  const [isMaking, setMaking] = useState(false);
  const { off, problem, send } = useSend();
  // All that was said in a chat is no goal to go on typing at.
  const goal = typed ?? (origin.kind === "chat" ? "" : saved);
  const make = async () => {
    setMaking(true);
    await send(async () => {
      const copy = await copyWork({ workId, seen: version, goal });
      forgetNewCopy(workId);
      openWork(copy.workId, { whole: "plan" });
    });
    setMaking(false);
  };
  return { goal, make, isMaking, off, problem };
}

function CopyWindow(props: WindowProps) {
  const { work } = props;
  const { workId } = work;
  const { goal, make, isMaking, off, problem } = useNewCopy(props);
  const isLost = useLost() !== null;
  return (
    // Escape and a click beside it can be a slip, so they keep what was typed.
    <Dialog title="Copy with a new goal" onClose={() => closeCopyWindow(workId)} holds={isMaking}>
      <p className="text-sm text-soft">{copyWords(work, null)}</p>
      <Field label="The new goal">
        <textarea
          autoFocus
          rows={4}
          value={goal}
          // What is typed now would not be in the copy.
          readOnly={isMaking}
          placeholder="What do you want to have done?"
          onChange={(event) => keepGoalOfNewCopy(workId, event.target.value)}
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
        <Button disabled={isMaking} onClick={() => forgetNewCopy(workId)}>
          Cancel
        </Button>
        <Button look="main" disabled={off || goal.trim() === ""} onClick={() => void make()}>
          {isMaking ? "Making the copy…" : "Make the copy"}
        </Button>
      </div>
    </Dialog>
  );
}
