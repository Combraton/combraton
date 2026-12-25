import type { RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { showNewPath } from "../drawing/new-path.tsx";
import type { WorkPlace } from "../host.ts";
import { cardOf, usePageKeys } from "../keys/page-keys.tsx";
import { noChoice } from "../receipt/typed.ts";
import { canBranch } from "./branch-button.tsx";
import { type BranchChoice, BranchDialog } from "./branch-dialog.tsx";

/**
 * The key that asks for a second path right on the drawing of a run, from the card with the keyboard
 * or the open one. The receipt has a button for the same question.
 */
export function BranchByKey({
  work,
  run,
  openId,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly openId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const [chosen, setChosen] = useState<BranchChoice>(noChoice);
  const [asking, setAsking] = useState(false);
  const can = work.runs.length === 1 && canBranch(run);
  usePageKeys("drawingOpen", {
    "drawing.branch": can
      ? (event) => {
          const stepId = cardOf(event) ?? openId;
          if (stepId !== null) setChosen((now) => ({ ...now, stepId }));
          setAsking(true);
        }
      : undefined,
  });
  if (!asking) return null;
  return (
    <BranchDialog
      {...{ run, chosen }}
      onChosen={setChosen}
      onStarted={showNewPath(onPlace)}
      onClose={() => setAsking(false)}
    />
  );
}
