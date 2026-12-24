import type { Loop, Step } from "@combraton/drawing";
import type { RequestAnswer } from "@combraton/drawing/views";

import type { FilePoint } from "./folders.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import type { RunInput } from "./runs.ts";
import type { StepEnd } from "./slot.ts";

/** How the last round of a step came out. "reused" was taken over from a first path. */
export type Finished =
  | { readonly kind: "agent"; readonly end: StepEnd }
  | {
      readonly kind: "check";
      readonly command: string;
      readonly exitCode: number | null;
      readonly output: string;
    }
  | { readonly kind: "question"; readonly answer: RequestAnswer }
  | { readonly kind: "reused"; readonly result: string; readonly said: string };

/** Why a step starts, for its brief: what is different from the last time. */
export type Reason =
  | { readonly how: "first" }
  /** Something before it was done again. */
  | { readonly how: "again" }
  | { readonly how: "sentBack"; readonly notes: readonly string[] }
  /** The person lets it go on where it stopped. */
  | { readonly how: "goOn"; readonly note: string }
  /** The person wants it done again, from the files before it. */
  | { readonly how: "redo"; readonly note: string };

/** A round that started and has not ended. A question has no brief and no files. */
export interface Working {
  readonly brief: string | null;
  readonly filesBefore: FilePoint | null;
  readonly chatId: string | null;
  /** Its agent crashed once and a second one works on it. */
  readonly restarted: boolean;
  readonly requestId: string | null;
}

/** What happened to one step so far. */
export interface StepHistory {
  readonly rounds: number;
  readonly working: Working | null;
  readonly finished: Finished | null;
  /** The person goes on although a check failed or a review wants changes. */
  readonly letThrough: boolean;
  /** The person wants this mended by an earlier step, with these words. */
  readonly mend: string | null;
  /** The newest chat of this step in this run. */
  readonly chatId: string | null;
  /** The files before its work, also when it was stopped and went on since. */
  readonly filesBefore: FilePoint | null;
  readonly reason: Reason;
}

/** Where a run is, read from its events alone, so that it is the same after a restart. */
export interface RunHistory {
  readonly steps: ReadonlyMap<string, StepHistory>;
  /** How often each loop was used since the person last decided. The key is from `loopKey`. */
  readonly loopsUsed: ReadonlyMap<string, number>;
  readonly paused: boolean;
  readonly over: boolean;
  /** Open permissions and questions of agents, by request, with the step that asks. */
  readonly openRequests: ReadonlyMap<string, { readonly stepId: string; readonly kind: string }>;
}

/** Names a loop, because a drawing gives them no id. */
export const loopKey = ({ from, backTo }: Pick<Loop, "from" | "backTo">) => `${from} > ${backTo}`;

const untouched: StepHistory = {
  rounds: 0,
  working: null,
  finished: null,
  letThrough: false,
  mend: null,
  chatId: null,
  filesBefore: null,
  reason: { how: "first" },
};

/** A step and all that come after it, over any number of arrows. */
export function fromHereOn(steps: readonly Step[], stepId: string): ReadonlySet<string> {
  const found = new Set([stepId]);
  for (let size = 0; size !== found.size;) {
    size = found.size;
    for (const { id, after } of steps) if (after.some((one) => found.has(one))) found.add(id);
  }
  return found;
}

interface Draft {
  readonly input: RunInput;
  readonly steps: Map<string, StepHistory>;
  readonly loopsUsed: Map<string, number>;
  readonly openRequests: Map<string, { readonly stepId: string; readonly kind: string }>;
  paused: boolean;
  over: boolean;
}

const change = (draft: Draft, stepId: string, by: Partial<StepHistory>) =>
  draft.steps.set(stepId, { ...(draft.steps.get(stepId) ?? untouched), ...by });

const start = (draft: Draft, event: Extract<RunEvent, { type: "stepStarted" }>) => {
  const { stepId, round, brief, filesBefore, chatId } = event;
  const before = draft.steps.get(stepId) ?? untouched;
  const goesOn = before.reason.how === "goOn" && before.filesBefore !== null;
  change(draft, stepId, {
    rounds: round,
    working: { brief, filesBefore, chatId, restarted: false, requestId: null },
    finished: null,
    letThrough: false,
    mend: null,
    chatId: chatId ?? before.chatId,
    filesBefore: goesOn ? before.filesBefore : filesBefore,
    reason: { how: "again" },
  });
};

const finish = (draft: Draft, stepId: string, finished: Finished) =>
  change(draft, stepId, { working: null, finished });

const sendBack = (draft: Draft, { from, to, note }: Extract<RunEvent, { type: "sentBack" }>) => {
  const { steps } = draft.input.workflow;
  const sender = draft.steps.get(from);
  const byPerson = sender?.mend != null || sender?.finished?.kind === "question";
  const key = loopKey({ from, backTo: to });
  if (byPerson) draft.loopsUsed.clear();
  else draft.loopsUsed.set(key, (draft.loopsUsed.get(key) ?? 0) + 1);
  const earlier = draft.steps.get(to)?.reason;
  // Two reviews side by side can both send the work back to the same step.
  const notes = [...(earlier?.how === "sentBack" ? earlier.notes : []), note];
  for (const id of fromHereOn(steps, to)) {
    const { rounds, reason } = draft.steps.get(id) ?? untouched;
    // A note that no agent has read yet must not get lost.
    const keeps = reason.how === "sentBack" || (rounds === 0 && reason.how === "first");
    change(draft, id, {
      finished: null,
      working: null,
      letThrough: false,
      mend: null,
      reason: keeps ? reason : { how: "again" },
    });
  }
  change(draft, to, { reason: { how: "sentBack", notes } });
};

const goOn = (draft: Draft, event: Extract<RunEvent, { type: "continued" }>) => {
  const { stepId, redo, note } = event;
  draft.paused = false;
  if (redo) draft.loopsUsed.clear();
  if (stepId === null) return;
  const { finished, rounds } = draft.steps.get(stepId) ?? untouched;
  const judged =
    finished?.kind === "check" || (finished?.kind === "agent" && finished.end.outcome === "done");
  if (judged && !redo) return change(draft, stepId, { letThrough: true });
  if (judged && note !== "") return change(draft, stepId, { mend: note });
  const reason: Reason = redo ? { how: "redo", note } : { how: "goOn", note };
  // A step that could not even start has nothing to go on with.
  const first = rounds === 0 && note === "";
  change(draft, stepId, {
    finished: null,
    working: null,
    reason: first ? { how: "first" } : reason,
  });
};

const apply = (draft: Draft, event: RunEvent) => {
  switch (event.type) {
    case "stepStarted":
      return start(draft, event);
    case "stepEnded":
      return finish(draft, event.stepId, { kind: "agent", end: event.end });
    case "checkEnded": {
      const { command, exitCode, output } = event;
      return finish(draft, event.stepId, { kind: "check", command, exitCode, output });
    }
    case "agentRestarted": {
      const working = draft.steps.get(event.stepId)?.working ?? null;
      const { chatId } = event;
      return change(draft, event.stepId, {
        chatId,
        working: working && { ...working, chatId, restarted: true },
      });
    }
    case "asked": {
      const working = draft.steps.get(event.stepId)?.working ?? null;
      return change(draft, event.stepId, {
        working: working && { ...working, requestId: event.requestId },
      });
    }
    case "answered":
      return finish(draft, event.stepId, { kind: "question", answer: event.answer });
    case "permissionAsked":
    case "agentAsked":
      return draft.openRequests.set(event.requestId, { stepId: event.stepId, kind: event.type });
    case "permissionAnswered":
    case "agentAnswered":
      return draft.openRequests.delete(event.requestId);
    case "sentBack":
      return sendBack(draft, event);
    case "paused":
      return void (draft.paused = true);
    case "continued":
      return goOn(draft, event);
    case "finished":
    case "ended":
      return void (draft.over = true);
    case "changesUndone":
      return;
  }
};

/** Reads the events of a run. Everything the runner decides, it decides from this. */
export function readHistory(input: RunInput, events: readonly NumberedRunEvent[]): RunHistory {
  const draft: Draft = {
    input,
    steps: new Map(input.workflow.steps.map(({ id }) => [id, untouched])),
    loopsUsed: new Map(),
    openRequests: new Map(),
    paused: false,
    over: false,
  };
  for (const { stepId, result, said } of input.reused) {
    finish(draft, stepId, { kind: "reused", result, said });
  }
  for (const { event } of events) apply(draft, event);
  return draft;
}
