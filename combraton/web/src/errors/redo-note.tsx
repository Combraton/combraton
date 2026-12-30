import type { Pause, RunView } from "@combraton/drawing/views";
import { type ComponentProps, useId } from "react";

import { useKeptNote } from "../needs-you/kept-notes.ts";
import { Button } from "../parts/button.tsx";
import { fieldLook } from "../parts/field.tsx";
import { savedAsTyped } from "../work/keeps-words.ts";
import { pausedStep, pauseKey } from "./paused-at.ts";

/**
 * The note for another try, `null` while nobody writes one. It stays while the person looks at another
 * step, and belongs to this pause alone.
 */
export function useRedoNote(run: RunView, pause: Pause) {
  const about = {
    requestId: run.runId,
    title: pausedStep(run)?.name ?? "this run",
    key: `${run.runId} ${pauseKey(run, pause)}`,
  };
  const [note, setNote] = useKeptNote(about, "redo");
  return { note, setNote };
}

/** The field for the note of another try. */
export function NoteField({
  note,
  onNote,
  ...props
}: Pick<ComponentProps<"textarea">, "autoFocus" | "placeholder" | "aria-describedby"> & {
  readonly note: string;
  readonly onNote: (note: string) => void;
}) {
  return (
    <textarea
      {...props}
      aria-label="A note for the new try"
      rows={2}
      value={note}
      onChange={(event) => onNote(event.target.value)}
      className={fieldLook}
    />
  );
}

/** The note for another try, with what that try does to the files, said before the click. */
export function RedoNote({
  effect,
  off,
  note,
  onNote,
  onRedo,
  onCancel,
}: {
  readonly effect: string | null;
  readonly off: boolean;
  readonly note: string;
  readonly onNote: (note: string) => void;
  readonly onRedo: () => void;
  readonly onCancel: () => void;
}) {
  const effectId = useId();
  return (
    <form
      {...savedAsTyped}
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onRedo();
      }}
    >
      <NoteField
        {...{ note, onNote }}
        // Words that were there before must not take the keyboard from where the person is.
        autoFocus={note === ""}
        aria-describedby={effect === null ? undefined : effectId}
        placeholder="What should be different this time? You can leave this empty."
      />
      {effect === null ? null : (
        <p id={effectId} className="text-sm">
          {effect}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="small" disabled={off}>
          Redo the step
        </Button>
        <Button look="quiet" size="small" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
