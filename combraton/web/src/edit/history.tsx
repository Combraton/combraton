import { Redo2Icon, Undo2Icon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import type { Edits } from "./drawing-store.ts";
import type { Changes } from "./store-state.ts";

/** Undo and redo of the edits, as two small squares with their names for a screen reader. */
export function History({
  edits,
}: {
  readonly edits: Pick<Edits, "past" | "future"> & { readonly store: Changes };
}) {
  const { store, past, future } = edits;
  return (
    <div className="flex gap-1">
      <Button
        size="icon"
        aria-label="Undo"
        title="Undo"
        disabled={past.length === 0}
        onClick={store.undo}
      >
        <Undo2Icon aria-hidden />
      </Button>
      <Button
        size="icon"
        aria-label="Redo"
        title="Redo"
        disabled={future.length === 0}
        onClick={store.redo}
      >
        <Redo2Icon aria-hidden />
      </Button>
    </div>
  );
}
