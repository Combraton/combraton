import type { CallError } from "@combraton/drawing/views";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { Field, fieldLook } from "../parts/field.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { anotherWay } from "./grow-chat.ts";
import type { PlainChat } from "./plain-chat.ts";
import type { useGrow } from "./use-grow.ts";

/** Asks what should be different, and makes the drawing in which an agent does it that way. */
export function AnotherWay({
  chat,
  grow,
  off,
  problem,
  onClose,
}: Pick<ReturnType<typeof useGrow>, "grow" | "off"> & {
  readonly chat: PlainChat;
  readonly problem: CallError | null;
  readonly onClose: () => void;
}) {
  const { agents } = useHost();
  const [note, setNote] = useState("");
  const ready = agents.map(({ agent }) => agent);
  return (
    <Dialog title="Try another way from here" onClose={onClose}>
      <form
        className="flex min-h-0 flex-col gap-4 overflow-auto text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void grow(chat, anotherWay(chat, note, ready));
        }}
      >
        <Field label="What should be different?">
          <textarea
            autoFocus
            required
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={fieldLook}
          />
        </Field>
        <p className="text-muted-foreground">
          It starts from your files as they are now, with what this chat changed. An agent works in
          a copy of them, and a review follows. This chat stays as it is, and nothing runs until you
          press Run.
        </p>
        {problem ? <ProblemNote problem={problem} /> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="main" disabled={off || note.trim() === ""}>
            Make the drawing
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
