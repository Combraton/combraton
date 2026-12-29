// Where a run is, while its events are read one after the other.
import { type Loop, type Step, stepsAfter, type Workflow } from "@combraton/drawing";
import type {
  AnsweredRequest,
  OpenRequest,
  Pause,
  RunState,
  StepView,
} from "@combraton/drawing/views";

/** A run after some of its events. Only `happen` changes it. */
export interface Progress {
  readonly workflow: Workflow;
  readonly steps: Map<string, StepView>;
  /** The step that is the chat the work began in. It was done before any path of this work ran. */
  readonly fromChat: Set<string>;
  /** How often each loop went back since the person last decided where to go on. */
  readonly timesBack: Map<Loop, number>;
  requests: readonly OpenRequest[];
  /** What agents asked and the person answered, the oldest first. */
  answered: readonly AnsweredRequest[];
  /** Each yes that the app gave in the place of the person, the oldest first. */
  allowedByItself: readonly {
    readonly requestId: string;
    readonly stepId: string;
    readonly command: string;
    /** Its whole path, as in the event. */
    readonly folder: string;
    readonly at: string;
  }[];
  pause: Omit<Pause, "actions"> | null;
  state: Extract<RunState, "running" | "done" | "ended">;
  /** The last way back, for the sentence at the top. `loop` is `null` when the person chose it. */
  sentBack: { readonly from: string; readonly to: string; readonly loop: Loop | null } | null;
  /** The answer that ends the run, in the words of its button. */
  endingAnswer: string | null;
  /** What the last command of each check printed. */
  readonly outputs: Map<string, string>;
  /** The last words of each agent, and of a review that wants changes what must change. */
  readonly lastWords: Map<string, string>;
  /** How many files each step changed in its last round, where it changed any. */
  readonly changedFiles: Map<string, number>;
  /** The event since which each step has had a question open without a break. */
  readonly askingSince: Map<string, number>;
  /** How that command ended. */
  readonly exitCodes: Map<string, number | null>;
  /** The checks that failed and the reviews that did not approve, as long as they stand. */
  readonly complaints: Set<string>;
  /** The checks and reviews without a good end that the person went on without. */
  readonly letThrough: Set<string>;
  /** The commands that a stop of the app cut off and that did not start again by themselves. */
  readonly cutOff: Set<string>;
  /** Reviews whose agent approved. What their card says depends on the checks too. */
  readonly approved: Map<string, string>;
  endedAt: string | null;
}

const newStep = (stepId: string): StepView => ({
  stepId,
  state: "waiting",
  line: "",
  round: 0,
  chatId: null,
  startedAt: null,
  endedAt: null,
  proved: false,
  warning: null,
  cost: null,
  reused: false,
});

/** A run in which nothing has happened yet. */
export const newProgress = (workflow: Workflow): Progress => ({
  workflow,
  steps: new Map(workflow.steps.map(({ id }) => [id, newStep(id)])),
  fromChat: new Set(),
  timesBack: new Map(workflow.loops.map((loop) => [loop, 0])),
  requests: [],
  answered: [],
  allowedByItself: [],
  pause: null,
  state: "running",
  sentBack: null,
  endingAnswer: null,
  outputs: new Map(),
  lastWords: new Map(),
  changedFiles: new Map(),
  askingSince: new Map(),
  exitCodes: new Map(),
  complaints: new Set(),
  letThrough: new Set(),
  cutOff: new Set(),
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

/** Keeps what the agent of a step was started with. When nobody knows it, what was before is forgotten. */
export function noteWorksWith(progress: Progress, stepId: string, now?: StepView["worksWith"]) {
  const step = progress.steps.get(stepId);
  if (!step) return;
  const { worksWith: _before, ...same } = step;
  progress.steps.set(stepId, now === undefined ? same : { ...same, worksWith: now });
}

/** The step is done anew, so what it said and did before counts no more. */
export function forgetVerdict(
  { approved, complaints, letThrough, changedFiles }: Progress,
  stepId: string,
): void {
  changedFiles.delete(stepId);
  approved.delete(stepId);
  letThrough.delete(stepId);
  complaints.delete(stepId);
}

const waitsAgain = { state: "waiting", line: "", proved: false, warning: null } as const;

/**
 * The work goes back to a step. What came after it has to be done anew, so an old pass proves
 * nothing any more. The card of the step that sent the work back goes on showing why.
 */
export function goBack(progress: Progress, to: string, from: string | null): void {
  for (const id of [to, ...stepsAfter(progress.workflow, to)]) {
    forgetVerdict(progress, id);
    if (id === from) continue;
    change(progress, id, { ...waitsAgain, startedAt: null, endedAt: null, reused: false });
  }
}

/** Has to be told of each event after it was taken in, to know since when a step asks. */
export function noteAsking({ requests, askingSince }: Progress, event: number): void {
  const asking = new Set(requests.map(({ stepId }) => stepId));
  for (const stepId of askingSince.keys()) if (!asking.has(stepId)) askingSince.delete(stepId);
  for (const stepId of asking) if (!askingSince.has(stepId)) askingSince.set(stepId, event);
}

/**
 * Has to be told of each event after it was taken in: adds up how long each agent worked, over all its
 * rounds. While a step waits for the person its time stands still, as that of a schedule does. When a
 * helper of its agent works on meanwhile, the time is a little too small.
 */
export function noteWorked(progress: Progress, at: string): void {
  for (const { id, kind } of progress.workflow.steps) {
    const step = progress.steps.get(id);
    if (!step || step.reused || (kind !== "agent" && kind !== "review")) continue;
    const { milliseconds, since } = step.worked ?? { milliseconds: 0, since: null };
    const isAtWork = step.state === "working";
    if (isAtWork === (since !== null)) continue;
    const passed = since === null ? 0 : Date.parse(at) - Date.parse(since);
    // A time that cannot be read adds nothing: what is not a number could not be saved.
    const more = passed > 0 ? passed : 0;
    const worked = { milliseconds: milliseconds + more, since: isAtWork ? at : null };
    change(progress, id, { worked });
  }
}

/** The person decided, so every loop may go back as often as at the start. */
export function countFromStart({ timesBack }: Progress): void {
  for (const loop of timesBack.keys()) timesBack.set(loop, 0);
}
