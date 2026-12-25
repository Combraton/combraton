import { Redo2Icon, Undo2Icon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import type { DrawingStore, Edits } from "./drawing-store.ts";

/** Undo and redo of the edits. */
export function History({ edits }: { readonly edits: Edits & { readonly store: DrawingStore } }) {
  const { store, past, future } = edits;
  return (
    <div className="flex flex-wrap gap-1">
      <Button size="small" disabled={past.length === 0} onClick={store.undo}>
        <Undo2Icon aria-hidden />
        Undo
      </Button>
      <Button size="small" disabled={future.length === 0} onClick={store.redo}>
        <Redo2Icon aria-hidden />
        Redo
      </Button>
    </div>
  );
}
