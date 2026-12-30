// "Change the goal" in a copy: the goal becomes a field in its place in the Plan. The server writes only the
// goal. For what an agent drew, `bars/change-goal.tsx` leads to another drawing instead.
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { useCalls } from "../calls.ts";
import type { DrawingStore, Edits } from "../edit/drawing-store.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { useSavedWork } from "../work/work-without-keys.ts";

// What the person typed, and the goal that stood there when they began, by the work it is for.
const typedGoals = new KeptUnsaved<{ readonly goal: string; readonly from: string }>();

/** Whether this work was copied from other work. */
export const isCopy = ({ origin }: WorkView) =>
  origin.kind === "person" && origin.copyOf !== undefined;

/** Whether the goal is a field now, and the button that makes it one. */
export interface CopyGoal {
  readonly isOpen: boolean;
  readonly close: () => void;
  /** `null` where the goal cannot be changed like this. */
  readonly button: ReactNode;
}

/** The goal of a copy in the Plan. What was typed and not saved is still there after a look elsewhere. */
export function useCopyGoal(work: WorkView): CopyGoal {
  const [isAsked, setAsked] = useState(() => typedGoals.has(work.workId));
  // The keyboard goes back to the button after the field is gone.
  const [wasOpen, setWasOpen] = useState(false);
  const canChange = isCopy(work) && work.state === "draft" && work.runs.length === 0;
  const isOpen = canChange && isAsked;
  const open = () => {
    setAsked(true);
    setWasOpen(true);
  };
  const button =
    canChange && !isOpen ? (
      <Button size="small" autoFocus={wasOpen} onClick={open}>
        Change the goal
      </Button>
    ) : null;
  return { isOpen, close: () => setAsked(false), button };
}

interface FieldProps {
  readonly work: WorkView;
  readonly edits: Edits & { readonly store: DrawingStore };
  readonly onClose: () => void;
}

// What is typed, and its way to the server.
function useTypedGoal({ work, edits, onClose }: FieldProps) {
  const { changeCopyGoal } = useCalls();
  const { workId, goal: saved } = useSavedWork(work);
  const { version, store } = edits;
  const [{ goal, from }, setTyped] = useState(
    () => typedGoals.get(workId) ?? { goal: saved, from: saved },
  );
  const { off, problem, send } = useSend();
  const type = (next: string) => {
    setTyped({ goal: next, from });
    if (next === from) typedGoals.delete(workId);
    else typedGoals.set(workId, { goal: next, from }, "The goal in the Plan");
  };
  const close = () => {
    typedGoals.delete(workId);
    onClose();
  };
  const change = async () => {
    // Where the goal is an answer in the drawing, the change is the person's own and Undo takes it back.
    store.pressed(true);
    try {
      await changeCopyGoal({ workId, seen: version, goal });
    } catch (error) {
      store.pressed(false);
      throw error;
    }
  };
  const save = async () => {
    if (goal.trim() === saved.trim() || (await send(change))) close();
  };
  // Not for the moment after the person's own save.
  const hasMoved = from !== saved && goal.trim() !== saved.trim();
  return { goal, type, close, save, off, problem, hasMoved };
}

/** The field in the place of the goal, with "Save" and "Cancel". */
export function CopyGoalField(props: FieldProps) {
  const { goal, type, close, save, off, problem, hasMoved } = useTypedGoal(props);
  const isLost = useLost() !== null;
  const held = isLost
    ? "It can be saved when this page is connected again."
    : whyNotSent(props.edits);
  return (
    <div className="flex flex-col gap-1.5">
      <textarea
        autoFocus
        aria-label="The goal"
        rows={3}
        value={goal}
        placeholder="What do you want to have done?"
        onChange={(event) => type(event.target.value)}
        className={`${fieldLook} field-sizing-content max-h-60 min-h-20`}
      />
      {hasMoved ? (
        <p role="status" className="text-[0.8125rem] wrap-anywhere">
          It was changed somewhere else to “{props.work.goal}”.
        </p>
      ) : null}
      <p className="text-[0.8125rem] text-muted-foreground">
        The steps stay as they are drawn. No agent draws anew.
      </p>
      {problem ? <ProblemNote problem={problem} /> : null}
      {held === null ? null : <p className="text-[0.8125rem]">{held}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="small" onClick={close}>
          Cancel
        </Button>
        <Button
          size="small"
          look="main"
          disabled={off || held !== null || goal.trim() === ""}
          onClick={() => void save()}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
