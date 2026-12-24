// Where a run is, while its events are read one after the other.
import type { Loop, Step, Workflow } from "@combraton/drawing";
import type { OpenRequest, Pause, RunState, StepView } from "@combraton/drawing/views";
import type { ReusedStep } from "@combraton/runner";

/** A run after some of its events. Only `happen` changes it. */
export interface Progress {
  readonly workflow: Workflow;
  readonly steps: Map<string, StepView>;
  /** How often each loop went back since the person last decided where to go on. */
  readonly timesBack: Map<Loop, number>;
  requests: readonly OpenRequest[];
  pause: Omit<Pause, "actions"> | null;
  state: Extract<RunState, "running" | "done" | "ended">;
  /** The last way back, for the sentence at the top. `loop` is `null` when the person chose it. */
  sentBack: { readonly from: string; readonly to: string; readonly loop: Loop | null } | null;
  /** The step whose complaint the person wants mended, so its way back is theirs and no loop. */
  mending: string | null;
  /** The answer that ends the run, in the words of its button. */
  endingAnswer: string | null;
  /** What the last command of each check printed. */
  readonly outputs: Map<string, string>;
  /** How that command ended. */
  readonly exitCodes: Map<string, number | null>;
  /** The checks that failed and the reviews that did not approve, as long as they stand. */
  readonly complaints: Set<string>;
  /** The checks and reviews without a good end that the person went on without. */
  readonly letThrough: Set<string>;
  /** Reviews whose agent approved. What their card says depends on the checks too. */
  readonly approved: Map<string, string>;
  endedAt: string | null;
}

const newStep = (stepId: string, reused: ReusedStep | undefined): StepView => ({
  stepId,
  state: reused ? "done" : "waiting",
  line: reused?.result ?? "",
  round: 0,
  chatId: reused?.chatId ?? null,
  startedAt: null,
  endedAt: null,
  proved: false,
  warning: null,
  cost: null,
  reused: reused !== undefined,
});

/** A run in which nothing has happened yet. */
export const newProgress = (workflow: Workflow, reused: readonly ReusedStep[]): Progress => ({
  workflow,
  steps: new Map(
    workflow.steps.map(({ id }) => [
      id,
      newStep(
        id,
        reused.find(({ stepId }) => stepId === id),
      ),
    ]),
  ),
  timesBack: new Map(workflow.loops.map((loop) => [loop, 0])),
  requests: [],
  pause: null,
  state: "running",
  sentBack: null,
  mending: null,
  endingAnswer: null,
  outputs: new Map(),
  exitCodes: new Map(),
  complaints: new Set(),
  letThrough: new Set(),
  approved: new Map(),
  endedAt: null,
});

/** A step as it is drawn. */
export const stepOf = (progress: Progress, stepId: string): Step | undefined =>
  progress.workflow.steps.find(({ id }) => id === stepId);

/** Changes what the card of a step shows. */
export const change = (progress: Progress, stepId: string, changed: Partial<StepView>) => {
  const step = progress.steps.get(stepId);
  if (step) progress.steps.set(stepId, { ...step, ...changed });
};

/** Everything that comes after a step, however far away. */
export function stepsAfter(workflow: Workflow, stepId: string): ReadonlySet<string> {
  const after = new Set<string>();
  const add = (id: string) => {
    for (const step of workflow.steps) {
      if (!step.after.includes(id) || after.has(step.id)) continue;
      after.add(step.id);
      add(step.id);
    }
  };
  add(stepId);
  return after;
}

/** The step is done anew, so what it said about the work before counts no more. */
export function forgetVerdict(
  { approved, complaints, letThrough }: Progress,
  stepId: string,
): void {
  approved.delete(stepId);
  letThrough.delete(stepId);
  complaints.delete(stepId);
}

const waitsAgain = { state: "waiting", line: "", proved: false, warning: null } as const;

/**
 * The work goes back to a step. What came after it has to be done anew, so an old pass proves
 * nothing any more. The step that sent the work back goes on showing why.
 */
export function goBack(progress: Progress, to: string, from: string | null): void {
  for (const id of [to, ...stepsAfter(progress.workflow, to)]) {
    if (id === from) continue;
    change(progress, id, { ...waitsAgain, startedAt: null, endedAt: null, reused: false });
    forgetVerdict(progress, id);
  }
}

/** The person decided, so every loop may go back as often as at the start. */
export function countFromStart({ timesBack }: Progress): void {
  for (const loop of timesBack.keys()) timesBack.set(loop, 0);
}
