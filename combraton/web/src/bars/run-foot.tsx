// The line at the bottom of a page where the bar of the run is not in sight: under a panel that lies
// over its drawing, and under the whole workflow on a page of its own.
import type { WorkView } from "@combraton/drawing/views";

import { pausedStep } from "../errors/paused-at.ts";
import type { WorkPlace } from "../host.ts";
import { breakButtons } from "../parts/button.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { useLost } from "../parts/lost.ts";
import { shownRun } from "../work/reading.ts";
import { OtherPath, otherAtWork } from "./other-path.tsx";
import { DecideButton, RunWords, StopButton, workKey } from "./run-bar.tsx";
import { firstLine } from "./run-words.ts";

/** How the line at the bottom of a page looks. */
export const footLook = `${breakButtons} flex max-h-[40dvh] shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5 overflow-auto border-t bg-card py-1.5 ps-4.5 pe-3.5 text-[0.8125rem] outline-none`;

/**
 * What works or waits in a run, with the way to each step, and Stop. It is there while this run or
 * the path beside it goes on.
 */
export function RunFoot({
  work,
  place: { runId, page, stepId },
  onPlace,
}: {
  readonly work: WorkView;
  readonly place: Pick<WorkPlace, "runId" | "page" | "stepId">;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const isLost = useLost() !== null;
  const run = shownRun(work, runId);
  if (run === null || (run.endedAt !== null && otherAtWork(work, run) === null)) return null;
  // The question itself stands right above this line.
  const isOpenHere = (pausedStep(run)?.id ?? null) === stepId;
  return (
    <section ref={keepKeyboard} tabIndex={-1} aria-label="This run" className={footLook}>
      {/* Many words scroll by themselves, so that Stop stays in sight. */}
      <p className="max-h-[20dvh] min-w-0 grow basis-40 overflow-auto font-semibold wrap-anywhere">
        {isLost && run.endedAt === null ? "Not connected. Last seen: " : null}
        <RunWords line={firstLine(run)} onOpen={(stepId) => onPlace({ runId, stepId })} />
      </p>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-2 empty:hidden">
        <OtherPath work={work} run={run} isBehind={page === "workflow"} />
        {run.endedAt === null ? <StopButton key={workKey(run)} run={run} /> : null}
        {isOpenHere ? null : <DecideButton run={run} onPlace={onPlace} />}
      </div>
    </section>
  );
}
