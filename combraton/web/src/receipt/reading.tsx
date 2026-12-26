import type { CallError } from "@combraton/drawing/views";

import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";

/** A question that is still being read, or that cannot be. */
export function Reading({
  words,
  problem,
  onAgain,
  onCancel,
}: {
  readonly words: string;
  readonly problem: CallError | null;
  readonly onAgain: () => void;
  readonly onCancel: () => void;
}) {
  return (
    <>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={onAgain}>
            Try again
          </Button>
        </ProblemNote>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {words}
        </p>
      )}
      <div className="flex justify-end">
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}
