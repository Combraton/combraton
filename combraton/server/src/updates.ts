import type {
  RunView,
  WorkListUpdate,
  WorkRow,
  WorkUpdate,
  WorkView,
} from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

const sameRuns = (before: WorkView, after: WorkView) =>
  before.runs.length === after.runs.length &&
  after.runs.every((run, index) => {
    const old = before.runs[index];
    return old?.runId === run.runId && Equal.equals(old.workflow, run.workflow);
  });

function runUpdates(before: RunView, after: RunView): readonly WorkUpdate[] {
  if (before === after) return [];
  const { workflow: _oldDrawing, steps: oldSteps, ...oldRun } = before;
  const { workflow: _drawing, steps, ...run } = after;
  const changed = steps.filter((step, index) => !Equal.equals(step, oldSteps[index]));
  return [
    ...changed.map((step): WorkUpdate => ({ type: "step", runId: after.runId, step })),
    ...(Equal.equals(oldRun, run) ? [] : [{ type: "run", run } as const]),
  ];
}

/**
 * What a page that shows `before` needs, to show `after`. `null` stands for a page that has nothing
 * yet. A new run is always a new whole, because only that carries a drawing.
 */
export function workUpdates(before: WorkView | null, after: WorkView): readonly WorkUpdate[] {
  if (before === after) return [];
  if (before === null || !sameRuns(before, after)) return [{ type: "whole", work: after }];
  const { runs: oldRuns, ...oldWork } = before;
  const { runs, ...work } = after;
  return [
    ...runs.flatMap((run, index) => runUpdates(oldRuns[index] ?? run, run)),
    // Last, so that a page that shows the work as finished has all of its run already.
    ...(Equal.equals(oldWork, work) ? [] : [{ type: "draft", work } as const]),
  ];
}

/** The rows, by the id of their work. */
export type Rows = ReadonlyMap<string, WorkRow>;

/** The same for the list in the sidebar. Work is archived and never deleted, so no row goes away. */
export function rowUpdates(before: Rows | null, after: Rows): readonly WorkListUpdate[] {
  if (before === null) return [{ type: "whole", rows: [...after.values()] }];
  return [...after.values()]
    .filter((row) => !Equal.equals(row, before.get(row.workId)))
    .map((row) => ({ type: "row", row }));
}
