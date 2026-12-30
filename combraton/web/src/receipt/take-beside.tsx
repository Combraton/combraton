// The button that merges a path, with what nobody checked in sight above it.
import type { RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useKeptResult, useResult } from "../result/kept-result.ts";
import { NotChecked } from "../result/not-checked.tsx";
import { openPoints } from "../result/open-points.ts";
import type { Merged } from "./take-notes.tsx";
import { TakePath, waitWords } from "./take-path.tsx";
import { thePath } from "./words.ts";

/**
 * The way to merge outside of the Result. Nothing can be pressed before the page knows what nobody
 * checked. `children` are the other buttons of the row.
 */
export function TakeBeside({
  run,
  paths,
  look = "main",
  onTaken,
  children,
}: {
  readonly run: RunView;
  readonly paths: number;
  readonly look?: "main" | "normal";
  readonly onTaken: (result: Merged) => void;
  readonly children?: ReactNode;
}) {
  const { value: result, problem } = useResult(run);
  const { again } = useKeptResult(run.runId).result;
  // A button that is off cannot merge, and it says why itself.
  const canPress = waitWords(run) === null;
  return (
    <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-2">
      {!canPress ? null : result ? (
        <NotChecked
          runId={run.runId}
          points={openPoints(run, result)}
          problem={problem}
          canMerge
          isUnderPage
          path={paths > 1 ? thePath[run.path] : null}
        />
      ) : problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={again}>
            Try again
          </Button>
        </ProblemNote>
      ) : (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          Reading what was not checked…
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {canPress && result === null ? null : <TakePath {...{ run, paths, look, onTaken }} />}
        {children}
      </div>
    </div>
  );
}
