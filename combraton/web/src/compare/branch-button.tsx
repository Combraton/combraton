import type { RunView } from "@combraton/drawing/views";
import { GitBranchIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { type BranchChoice, BranchDialog } from "./branch-dialog.tsx";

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
  chosen,
  onChosen,
  onStarted,
}: {
  readonly run: RunView;
  /** What the person picked and wrote in the question before. */
  readonly chosen: BranchChoice;
  readonly onChosen: (chosen: BranchChoice) => void;
  readonly onStarted: (runId: string, stepId: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button onClick={() => setAsking(true)}>
        <GitBranchIcon aria-hidden />
        Branch from a step
      </Button>
      {asking ? (
        <BranchDialog {...{ run, chosen, onChosen, onStarted }} onClose={() => setAsking(false)} />
      ) : null}
    </>
  );
}
