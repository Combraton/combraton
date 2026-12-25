import type { RunView } from "@combraton/drawing/views";
import { GitBranchIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { BranchDialog } from "./branch-dialog.tsx";

/** Whether a second path could leave this run at the end of some step. */
export const canBranch = ({ workflow, steps, mergedAt, folderRemoved }: RunView): boolean =>
  mergedAt === null &&
  !folderRemoved &&
  workflow.steps.some(
    ({ id }) =>
      steps.some((view) => view.stepId === id && view.state === "done") &&
      workflow.steps.some(({ after }) => after.includes(id)),
  );

/** Opens the question from which step a new path goes on. */
export function BranchButton({
  run,
  onStarted,
}: {
  readonly run: RunView;
  readonly onStarted: (runId: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button onClick={() => setAsking(true)}>
        <GitBranchIcon aria-hidden />
        Branch from a step
      </Button>
      {asking ? <BranchDialog {...{ run, onStarted }} onClose={() => setAsking(false)} /> : null}
    </>
  );
}
