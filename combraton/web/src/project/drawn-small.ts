// What the small picture of a piece of work shows: its steps, its two paths as one, and its colours.
import type { ProjectWork, SmallDrawing, SmallRun } from "@combraton/drawing/views";

import { cardKey, sharedSteps } from "../drawing/two-paths.ts";
import type { Tone } from "../parts/state-word.tsx";

/** A step of the picture. `tone` is `null` for one on which nothing has happened. */
export type SmallStep = SmallDrawing["steps"][number] & {
  readonly tone: Exclude<Tone, "quiet" | "stopped"> | "done" | null;
};

/** A picture of a drawing. */
export interface DrawnSmall {
  readonly steps: readonly SmallStep[];
  readonly loops: SmallDrawing["loops"];
}

function toneOf({ steps }: SmallRun, stepId: string): SmallStep["tone"] {
  const view = steps.find((one) => one.stepId === stepId);
  if (view === undefined || view.state === "waiting") return null;
  if (view.state === "done") return view.proved ? "proved" : "done";
  return view.state === "stopped" ? "needsYou" : view.state;
}

const nothingShared: ReadonlySet<string> = new Set();

function pathOf(run: SmallRun, shared: ReadonlySet<string>): DrawnSmall {
  const keyOf = (id: string) => cardKey(shared.has(id) ? "both" : run.path, id);
  return {
    steps: run.workflow.steps.map(({ id, kind, after }) => ({
      id: keyOf(id),
      kind,
      after: after.map(keyOf),
      tone: toneOf(run, id),
    })),
    loops: run.workflow.loops.map(({ from, backTo }) => ({
      from: keyOf(from),
      backTo: keyOf(backTo),
    })),
  };
}

/** The picture of a piece of work, or `null` while it has no drawing. */
export function drawnSmall({
  workflow,
  runs,
}: Pick<ProjectWork, "workflow" | "runs">): DrawnSmall | null {
  const [first, second] = runs;
  if (first === undefined) {
    return (
      workflow && { ...workflow, steps: workflow.steps.map((one) => ({ ...one, tone: null })) }
    );
  }
  if (second === undefined) return pathOf(first, nothingShared);
  const shared = sharedSteps(first, second);
  const [one, other] = [pathOf(first, shared), pathOf(second, shared)];
  return {
    steps: [...one.steps, ...other.steps.filter(({ id }) => !shared.has(id))],
    loops: [...one.loops, ...other.loops.filter(({ from }) => !shared.has(from))],
  };
}
