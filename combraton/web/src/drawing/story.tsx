import type { Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Bar, barTitle } from "../bars/bar.tsx";
import { DraftRun } from "../bars/draft-run.tsx";
import { RunBar } from "../bars/run-bar.tsx";
import type { WorkPlace } from "../host.ts";
import { RunEnd } from "./run-end.tsx";

/** What stands under a drawing: what happens now in plain words, and what can be done about it. */
export function Story({
  work,
  run,
  workflow,
  place,
  plain,
  starting,
  onRun,
  onPlace,
  tools,
  said,
  path,
}: {
  readonly work: WorkView;
  readonly run: RunView | null;
  readonly workflow: Workflow;
  readonly place: WorkPlace;
  /** A normal chat shown as a drawing: nothing of a run can be done with it. */
  readonly plain: boolean;
  readonly starting: boolean;
  readonly onRun: () => void;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
  /** What adds to a draft, and what was said about the last change of it. */
  readonly tools: ReactNode;
  readonly said: ReactNode;
  /** The name of the path that it speaks of, where the drawing shows two. */
  readonly path?: string;
}) {
  if (plain) return <Bar words={<p className={barTitle}>{run?.now}</p>} />;
  if (run === null) {
    const isStepOpen = place.stepId !== null;
    return <DraftRun {...{ work, workflow, isStepOpen, starting, onRun, tools, said }} />;
  }
  if (run.pause === null && (run.state === "done" || run.mergedAt !== null)) {
    return <RunEnd key={run.runId} work={work} run={run} path={path} />;
  }
  return <RunBar work={work} run={run} path={path} onPlace={onPlace} />;
}
