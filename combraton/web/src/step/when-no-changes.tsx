import type { RunView, StepView } from "@combraton/drawing/views";
import { useEffect } from "react";

import { useStepDetails } from "./details.tsx";

/** Calls `onNone` when the step turns out to have changed no files, so that its chat can open. */
export function WhenNoChanges({
  run,
  view,
  onNone,
}: {
  readonly run: RunView;
  readonly view: StepView;
  readonly onNone: () => void;
}) {
  const news = `${view.round} ${view.state}`;
  const files = useStepDetails(run.runId, view.stepId, news, null).value?.changedFiles;
  const isNone = files?.length === 0;
  useEffect(() => {
    if (isNone) onNone();
  }, [isNone, onNone]);
  return null;
}
