// "Change the goal" in a copy: the goal becomes a field in its place in the Plan. The server writes only the
// goal. For what an agent drew, `bars/change-goal.tsx` leads to another drawing instead.
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useState } from "react";

import { useCalls } from "../calls.ts";
import type { DrawingStore, Edits } from "../edit/drawing-store.ts";
import { whyNotSent } from "../edit/saving-words.ts";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";
import { useSavedWork } from "../work/work-without-keys.ts";
import { canChangeGoal, keepTypedGoal, typedGoalOf } from "./typed-goals.ts";

/** Whether the goal is a field now, and the button that makes it one. */
export interface CopyGoal {
  readonly isOpen: boolean;
  readonly close: () => void;
  /** `null` where the goal cannot be changed like this. */
  readonly button: ReactNode;
}

/** The goal of a copy in the Plan. What was typed and not saved is still there after a look elsewhere. */
export function useCopyGoal(work: WorkView): CopyGoal {
  const [isAsked, setAsked] = useState(() => typedGoalOf(work.workId) !== undefined);
  // The keyboard goes back to the button after the field is gone.
  const [wasOpen, setWasOpen] = useState(false);
  const canChange = canChangeGoal(work);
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
  const [{ goal, from, sent }, setTyped] = useState(
    () => typedGoalOf(workId) ?? { goal: saved, from: saved, sent: undefined },
  );
  const { off, problem, send } = useSend(sent);
  const isOwn = saved === from || saved === sent;
  const type = (next: string) => {
    setTyped({ goal: next, from, sent });
    keepTypedGoal(workId, next === saved && isOwn ? null : { goal: next, from, sent });
  };
  const close = () => {
    keepTypedGoal(workId, null);
    onClose();
  };
  // What was typed while the save was on its way is not saved, so the field stays with it.
  const closeAfter = (written: string) => {
    const typed = typedGoalOf(workId);
    if (typed === undefined || typed.goal === written) return close();
    const next = { ...typed, sent: written.trim() };
    setTyped(next);
    keepTypedGoal(workId, next);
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
    if (goal.trim() === saved.trim()) close();
    else if (await send(change)) closeAfter(goal);
  };
  // Not for the moment after the person's own save.
  const hasMoved = !isOwn && goal.trim() !== saved.trim();
  return { goal, type, close, save, off, problem, hasMoved };
}

/** The field in the place of the goal, with "Save" and "Cancel". */
export function CopyGoalField(props: FieldProps) {
  const { goal, type, close, save, off, problem, hasMoved } = useTypedGoal(props);
  const isLost = useLost() !== null;
  // The new goal itself holds back everything but its own save.
  const held = isLost
    ? "It can be saved when this page is connected again."
    : whyNotSent({ ...props.edits, hasNewGoal: false });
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
