import type { RunView } from "@combraton/drawing/views";
import { GitBranchIcon } from "lucide-react";
import { type ComponentProps, useState } from "react";

import { Button } from "../parts/button.tsx";
import { useWarnOfWords } from "../receipt/typed.ts";
import { BranchDialog } from "./branch-dialog.tsx";

/** What the question is called, on its button and at its top. */
export const branchName = "Branch from a step";

/** Whether a second path could leave this run at the end of some step. */
export const canBranch = ({ workflow, steps, mergedAt, folderRemoved }: RunView): boolean =>
  mergedAt === null &&
  !folderRemoved &&
  workflow.steps.some(
    ({ id }) =>
      steps.some((view) => view.stepId === id && view.state === "done") &&
      workflow.steps.some(({ after }) => after.includes(id)),
  );

/**
 * Opens the question from which step a new path goes on. When another window starts that path
 * meanwhile, the question stays with its words, and the button compares the two.
 */
export function BranchButton({
  run,
  canStart,
  onCompare,
  ...question
}: Pick<ComponentProps<typeof BranchDialog>, "run" | "chosen" | "onChosen" | "onStarted"> & {
  readonly canStart: boolean;
  /** `null` while there is one path. */
  readonly onCompare: (() => void) | null;
}) {
  const [asking, setAsking] = useState(false);
  useWarnOfWords(branchName, canStart ? [question.chosen.note] : null);
  if (!canStart && onCompare === null) return null;
  return (
    <>
      {/* One button for both, so that the keyboard comes back to it. */}
      <Button onClick={onCompare ?? (() => setAsking(true))}>
        {onCompare ? null : <GitBranchIcon aria-hidden />}
        {onCompare ? "Compare the two paths" : branchName}
      </Button>
      {asking ? (
        <BranchDialog
          {...{ run, ...question }}
          isTooLate={onCompare !== null}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}
