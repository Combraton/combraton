import type { RunView, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { useIsOld } from "../again/all-runs.ts";
import { showNewPath } from "../drawing/new-path.tsx";
import type { WorkPlace } from "../host.ts";
import { cardOf, usePageKeys } from "../keys/page-keys.tsx";
import { noChoice, useWarnOfWords } from "../receipt/typed.ts";
import { branchName, canBranch } from "./branch-button.tsx";
import { type BranchChoice, BranchDialog } from "./branch-dialog.tsx";

/**
 * The key that asks for a second path right on the drawing of a run, from the card with the keyboard
 * or the open one. The receipt has a button for the same question. It stays with its words when
 * another window starts that path meanwhile and the drawing shows both.
 */
export function BranchByKey({
  work,
  run,
  openId,
  onPlace,
}: {
  readonly work: WorkView;
  /** `null` before the first run. */
  readonly run: RunView | null;
  readonly openId: string | null;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const [chosen, setChosen] = useState<BranchChoice>(noChoice);
  const [askedId, setAskedId] = useState<string | null>(null);
  const isOld = useIsOld(run?.runId);
  const can = run !== null && work.runs.length === 1 && canBranch(run) && !isOld;
  useWarnOfWords(branchName, can ? [chosen.note] : null);
  usePageKeys("drawingOpen", {
    "drawing.branch": can
      ? (event) => {
          const stepId = cardOf(event) ?? openId;
          if (stepId !== null) setChosen((now) => ({ ...now, stepId }));
          setAskedId(run.runId);
        }
      : undefined,
  });
  const asked = work.runs.find(({ runId }) => runId === askedId);
  if (asked === undefined) return null;
  return (
    <BranchDialog
      {...{ run: asked, chosen }}
      isTooLate={work.runs.length > 1}
      onChosen={setChosen}
      onStarted={(runId, stepId) => {
        setAskedId(null);
        showNewPath(onPlace)(runId, stepId);
      }}
      onClose={() => setAskedId(null)}
    />
  );
}
