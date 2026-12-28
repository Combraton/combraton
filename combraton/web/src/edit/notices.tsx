import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useModelName } from "../parts/model-name.ts";
import { clashWords } from "./clash-words.ts";
import type { DrawingStore, Edits } from "./drawing-store.ts";

type Shown = Edits & { readonly store: DrawingStore };

// What both changed, one thing under the other, each with the other side's text and two answers.
function ToDecide({ edits }: { readonly edits: Shown }) {
  const { store, mine, theirs, both } = edits;
  const nameOf = useModelName();
  if (!mine || !theirs) return null;
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-warning p-3 text-sm">
      {both.map((clash) => {
        const words = clashWords(clash, mine, theirs, nameOf);
        return (
          <div key={JSON.stringify(clash)} className="flex flex-col gap-1.5">
            <p className="font-semibold wrap-anywhere">{words.what}</p>
            {words.theirs === null ? null : (
              <p className="max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere">
                Theirs: {words.theirs}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="small" look="main" onClick={() => store.keepMine(clash)}>
                {words.keep}
              </Button>
              <Button size="small" onClick={() => store.takeTheirs(clash)}>
                {words.take}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** What the person must know about saving: what to decide, why it failed, or who else was here. */
export function Notices({ edits }: { readonly edits: Shown }) {
  const { store, both, failed, news, loopGone } = edits;
  if (both.length > 0) return <ToDecide edits={edits} />;
  if (failed) {
    return (
      <ProblemNote problem={{ message: "Not saved yet.", nextAction: failed.message }}>
        <Button size="small" onClick={() => void store.retry()}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  const elsewhere =
    news === "together"
      ? "Somebody else changed this drawing too. Both changes are in it."
      : news && "This drawing was changed somewhere else. You see it as it is now.";
  const line = loopGone ?? elsewhere;
  if (!line) return null;
  return (
    <p role="status" className="rounded-lg border border-warning px-3 py-2 text-sm">
      {line}
    </p>
  );
}
