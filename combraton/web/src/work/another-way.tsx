import type { CallError } from "@combraton/drawing/views";

import { breakButtons, Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";

const whatHappens =
  "It starts from your files as they are now, with what this chat changed. An agent works in a copy of them, and a review follows. If you merge it, it takes the place of what this chat made. This chat stays as it is, and nothing runs until you press Run.";

/** Asks what should be different, before a drawing is made in which an agent does it that way. */
export function AnotherWay({
  note,
  onNote,
  onMake,
  off,
  problem,
  onClose,
}: {
  /** Kept by the page, so that closing the dialog loses nothing that was typed. */
  readonly note: string;
  readonly onNote: (note: string) => void;
  readonly onMake: () => void;
  readonly off: boolean;
  readonly problem: CallError | null;
  readonly onClose: () => void;
}) {
  return (
    <Dialog title="Try another way from here" onClose={onClose}>
      <form
        className="flex min-h-0 flex-col gap-4 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          onMake();
        }}
      >
        {/* The room at the edges is for the ring around the field. */}
        <div className="-m-1 flex min-h-0 flex-col gap-4 overflow-auto p-1">
          <Field label="What should be different?">
            <textarea
              autoFocus
              rows={3}
              value={note}
              onChange={(event) => onNote(event.target.value)}
              className={fieldLook}
            />
          </Field>
          <p className="text-muted-foreground">{whatHappens}</p>
          {problem ? <ProblemNote problem={problem} /> : null}
        </div>
        <div className={`flex flex-wrap justify-end gap-2 ${breakButtons}`}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="main" disabled={off || note.trim() === ""}>
            Make the drawing
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
