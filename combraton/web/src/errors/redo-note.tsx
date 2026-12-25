import { useId, useState } from "react";

import { Button } from "../parts/button.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";

/** The note for another try, with what that try does to the files, said before the click. */
export function RedoNote({
  effect,
  off,
  onRedo,
  onCancel,
}: {
  readonly effect: string | null;
  readonly off: boolean;
  readonly onRedo: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const effectId = useId();
  useWarnBeforeClose(note.trim() !== "" && !off, "Your note for the new try");
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onRedo(note.trim());
      }}
    >
      <textarea
        autoFocus
        aria-label="A note for the new try"
        aria-describedby={effect === null ? undefined : effectId}
        placeholder="What should be different this time? You can leave this empty."
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
