import { XIcon } from "lucide-react";

import { Button, DrawingIcon } from "../parts/index.ts";

/** Stands in the place of the message box when the folder a chat worked in was removed. */
export const ClosedChatNote = () => (
  <p className="px-3 py-4 text-center text-sm text-muted-foreground">
    You removed the folder that this chat worked in, so it cannot go on.
  </p>
);

/** At a message box that the person was still using when their workflow started. */
export function StartedNote({
  onOpen,
  onClose,
}: {
  readonly onOpen: () => void;
  readonly onClose: () => void;
}) {
  return (
    <div
      role="status"
      className="mb-2 flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm text-card-foreground"
    >
      <DrawingIcon className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1">Your workflow has started.</p>
      <Button size="small" onClick={onOpen}>
        Open it
      </Button>
      <Button look="quiet" size="icon" aria-label="Close" onClick={onClose}>
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
