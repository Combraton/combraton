// What the bar says of a run that did not come to a good end: which run it is, and at which step.
import type { RunView } from "@combraton/drawing/views";

import { listedRun, useAllRuns } from "../again/all-runs.ts";
import { stepOrder } from "../drawing/places.ts";
import { endedNow, failedStep } from "../result/result-words.ts";
import { barLine, barTitle } from "./bar.tsx";

/** "Run 3 failed at step 7", and how it came to its end. The only run of a work needs no number. */
export function EndedRun({ run }: { readonly run: RunView }) {
  const { list } = useAllRuns();
  const number = (list?.length ?? 0) > 1 ? listedRun(list, run.runId)?.number : undefined;
  const step = failedStep(run);
  if (number === undefined || step === undefined)
    return <p className={barTitle}>{endedNow(run)}</p>;
  return (
    <>
      <p className={barTitle}>
        Run {number} failed at step {stepOrder(run.workflow).indexOf(step.id) + 1}
      </p>
      <p className={barLine}>{endedNow(run)}</p>
    </>
  );
}
