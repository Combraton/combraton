import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import type { DrawingStore, Edits } from "./drawing-store.ts";

/** What the person must know about saving: a change that was refused or could not be sent. */
export function Notices({ edits }: { readonly edits: Edits & { readonly store: DrawingStore } }) {
  const { store, refused, failed, elsewhere } = edits;
  if (refused) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-2 rounded-lg border border-warning p-3 text-sm"
      >
        <p>
          <span className="font-semibold">Your change was not saved.</span>{" "}
          {refused.problem.message} This is the drawing as it is now.
        </p>
        {refused.typed ? (
          <p className="whitespace-pre-wrap wrap-anywhere">You typed: {refused.typed}</p>
        ) : null}
        <div className="flex gap-2">
          <Button size="small" look="main" onClick={store.again}>
            Make my change again
          </Button>
          <Button size="small" onClick={store.dismiss}>
            Leave it
          </Button>
        </div>
      </div>
    );
  }
  if (failed) {
    return (
      <ProblemNote problem={{ message: "Not saved yet.", nextAction: failed.message }}>
        <Button size="small" onClick={() => void store.flush()}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  if (!elsewhere) return null;
  return (
    <p role="status" className="rounded-lg border border-warning px-3 py-2 text-sm">
      This drawing was changed somewhere else. You see it as it is now.
    </p>
  );
}
