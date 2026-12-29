// What the head of the whole workflow says in a few words, and which colour each of its steps has.
import { rowsOf, showSentence, type Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { type Tone, stepLook } from "../parts/state-word.tsx";
import { counted } from "../receipt/words.ts";
import { duration } from "../step/times.ts";
import { shownWorkflow, stepsOfNow } from "../work/reading.ts";

/** From so many steps on, one line shows how far it is. A dot for each would be a row to count. */
export const manySteps = 11;

/** How many steps of a run are done, and how many it has. */
export const stepsDone = ({ steps }: Pick<RunView, "steps">) => ({
  done: steps.filter(({ state }) => state === "done").length,
  all: steps.length,
});

// What a run does that goes on. One at work is named, and several are counted.
function atWork(run: RunView): string {
  const { works } = stepsOfNow(run);
  const { done, all } = stepsDone(run);
  if (all >= manySteps) return `${done} of ${all} steps done`;
  const steps = works.flatMap(
    ({ stepId }) => run.workflow.steps.find(({ id }) => id === stepId) ?? [],
  );
  const [first] = steps;
  if (!first) return "Working";
  if (steps.length === 1 && all > 1) return `“${showSentence(first.name)}” is working`;
  const agents = steps.filter(({ kind }) => kind === "agent" || kind === "review").length;
  const working = `${agents === steps.length ? counted(agents, "agent") : counted(steps.length, "step")} working`;
  // The name of the only step stands right beside it, on its card.
  return all === 1 ? `${working}, 1 step` : working;
}

/** Where the whole workflow is. What waits for the person comes before everything else. */
export function headWords(work: WorkView, run: RunView | null, now: number): string {
  if (run === null) {
    if (work.state === "couldNotDraw") return "Could not be drawn";
    if (work.state === "drawing") {
      const since = Date.parse(work.drawnBy?.startedAt ?? "");
      return Number.isNaN(since)
        ? "Being drawn"
        : `Being drawn, ${duration(Math.max(0, now - since))}`;
    }
    return `Draft, ${counted(shownWorkflow(work, null)?.steps.length ?? 0, "step")}`;
  }
  const { done, all } = stepsDone(run);
  if (run.endedAt !== null) {
    return `${run.state === "done" ? "Finished" : "Ended"}, ${done} of ${counted(all, "step")}`;
  }
  if (run.requests.length > 0) return "Waits for your answer";
  return run.pause === null ? atWork(run) : "Paused";
}

/** Which step of how many this is, row by row as the drawing is read. `null` for one it does not have. */
export function stepPlace(workflow: Workflow, stepId: string): string | null {
  const ids = rowsOf(workflow).flat();
  const at = ids.indexOf(stepId);
  if (at === -1) return null;
  return ids.length === 1 ? "The only step" : `Step ${at + 1} of ${ids.length}`;
}

/** The colour of each step, in the order of the drawing. A question that will come stands out. */
export function dotTones(work: WorkView, run: RunView | null): readonly Tone[] {
  const steps = shownWorkflow(work, run)?.steps ?? [];
  return steps.map(({ id, kind }) => {
    const view = run?.steps.find(({ stepId }) => stepId === id);
    if (view && view.state !== "waiting") return stepLook(view).tone;
    return kind === "question" && !run?.endedAt ? "needsYou" : "quiet";
  });
}
