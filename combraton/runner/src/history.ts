import { type Loop, stepsAfter } from "@combraton/drawing";
import type { RequestAnswer } from "@combraton/drawing/views";

import type { FilePoint } from "./folders.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import type { RunInput, SaidBefore } from "./runs.ts";
import { chosenAt, withWords } from "./said.ts";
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
export interface Reason {
  /**
   * "again": something before it was done again. "goOn": the person lets it go on where it stopped.
   * "redo": the person wants it done again.
   */
  readonly how: "first" | "again" | "sentBack" | "goOn" | "redo";
}

/** A round that started and has not ended. A question has no brief and no files. */
export interface Working {
  readonly brief: string | null;
  readonly filesBefore: FilePoint | null;
  readonly chatId: string | null;
  /** Its agent crashed once and a second one works on it. */
  readonly restarted: boolean;
  readonly requestId: string | null;
}

/** What a review or a check wants changed. */
export interface Complaint {
  /** The id of that review or check. */
  readonly from: string;
  readonly text: string;
}

/** What happened to one step so far. */
export interface StepHistory {
  readonly rounds: number;
  readonly working: Working | null;
  /** An agent that was about to start. Nothing followed, so the app was stopped at that moment. */
  readonly starting: Extract<RunEvent, { type: "stepStarting" }> | null;
  readonly finished: Finished | null;
  /** The person goes on although a check failed or a review wants changes. */
  readonly letThrough: boolean;
  /** The person wants this mended by an earlier step, with these words. */
  readonly mend: string | null;
  /** The newest chat of this step in this run. */
  readonly chatId: string | null;
  /** The files before its round, also when it was stopped and went on since. */
  readonly filesBefore: FilePoint | null;
  readonly reason: Reason;
  /**
   * Why a review or a check sent its work back. It stays until a round that was told so is done. What
   * the person said of it is in `said`.
   */
  readonly mustChange: readonly Complaint[];
}

/** Where a run is, read from its events alone, so that it is the same after a restart. */
export interface RunHistory {
  readonly steps: ReadonlyMap<string, StepHistory>;
  /** How often each loop was used since the person last decided. The key is from `loopKey`. */
  readonly loopsUsed: ReadonlyMap<string, number>;
  /** All that the person said, the newest last. Nothing that others say in their name is here. */
  readonly said: readonly SaidBefore[];
  /** The number of the event that told each of them, or 0 for what was said before the run. */
  readonly saidAt: readonly number[];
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
  starting: null,
  finished: null,
  letThrough: false,
  mend: null,
  chatId: null,
  filesBefore: null,
  reason: { how: "first" },
  mustChange: [],
};

interface Draft {
  readonly input: RunInput;
  readonly steps: Map<string, StepHistory>;
  readonly loopsUsed: Map<string, number>;
  readonly openRequests: Map<string, { readonly stepId: string; readonly kind: string }>;
  said: readonly SaidBefore[];
  saidAt: readonly number[];
  number: number;
  paused: boolean;
  over: boolean;
}

const change = (draft: Draft, stepId: string, by: Partial<StepHistory>) =>
  draft.steps.set(stepId, { ...(draft.steps.get(stepId) ?? untouched), ...by });

const say = (draft: Draft, words: Omit<SaidBefore, "to">, to: readonly string[]) => {
  draft.said = withWords(draft.said, words, to);
  draft.saidAt = draft.said.map((_, place) => draft.saidAt[place] ?? draft.number);
};

const stepOf = ({ input }: Draft, stepId: string) =>
  input.workflow.steps.find(({ id }) => id === stepId);

/** The files that a redo goes back to. A step that goes on keeps those from before its first part. */
const filesToKeep = ({ reason, filesBefore }: StepHistory, now: FilePoint | null) =>
  reason.how === "goOn" && filesBefore !== null ? filesBefore : now;

const announce = (draft: Draft, event: Extract<RunEvent, { type: "stepStarting" }>) => {
  const before = draft.steps.get(event.stepId) ?? untouched;
  // The second agent after a crash belongs to the same round. Its files are known already.
  const filesBefore = event.again ? before.filesBefore : filesToKeep(before, event.filesBefore);
  change(draft, event.stepId, { starting: event, filesBefore });
};

const start = (draft: Draft, event: Extract<RunEvent, { type: "stepStarted" }>) => {
  const { stepId, round, brief, filesBefore, chatId } = event;
  const before = draft.steps.get(stepId) ?? untouched;
  change(draft, stepId, {
    rounds: round,
    working: { brief, filesBefore, chatId, restarted: false, requestId: null },
    starting: null,
    finished: null,
    letThrough: false,
    mend: null,
    chatId: chatId ?? before.chatId,
    filesBefore: filesToKeep(before, filesBefore),
    reason: { how: "again" },
  });
};

const finish = (draft: Draft, stepId: string, finished: Finished) =>
  change(draft, stepId, { working: null, starting: null, finished });

const endRound = (draft: Draft, { stepId, end }: Extract<RunEvent, { type: "stepEnded" }>) => {
  for (const words of end.personSaid ?? []) say(draft, words, [stepId]);
  if (end.outcome === "done") change(draft, stepId, { mustChange: [] });
  finish(draft, stepId, { kind: "agent", end });
};

const sendBack = (draft: Draft, event: Extract<RunEvent, { type: "sentBack" }>) => {
  const { from, to, note, personSays } = event;
  const key = loopKey({ from, backTo: to });
  if (personSays !== undefined) draft.loopsUsed.clear();
  else draft.loopsUsed.set(key, (draft.loopsUsed.get(key) ?? 0) + 1);
  const words = personSays ?? "";
  const byOthers = note.slice(words.length).trim();
  say(draft, { text: words }, [to]);
  for (const id of [to, ...stepsAfter(draft.input.workflow, to)]) {
    const { rounds, reason } = draft.steps.get(id) ?? untouched;
    const keeps = reason.how === "sentBack" || (rounds === 0 && reason.how === "first");
    change(draft, id, {
      finished: null,
      working: null,
      starting: null,
      letThrough: false,
      mend: null,
      // Those of the round before. A new round has none until it starts.
      filesBefore: null,
      reason: keeps ? reason : { how: "again" },
    });
  }
  // Two reviews side by side can both send the work back to the same step.
  const before = draft.steps.get(to)?.mustChange ?? [];
  const mustChange = byOthers === "" ? before : [...before, { from, text: byOthers }];
  change(draft, to, { reason: { how: "sentBack" }, mustChange });
};

const goOn = (draft: Draft, event: Extract<RunEvent, { type: "continued" }>) => {
  const { stepId, redo, note } = event;
  draft.paused = false;
  if (redo) draft.loopsUsed.clear();
  if (stepId === null) return say(draft, { text: note }, []);
  const known = draft.steps.get(stepId) ?? untouched;
  const { finished, working, reason } = known;
  const judged =
    finished?.kind === "check" || (finished?.kind === "agent" && finished.end.outcome === "done");
  // It goes to the step that has to mend it, and counts as said from then on.
  if (judged && redo && note !== "") return change(draft, stepId, { mend: note });
  say(draft, { text: note }, judged && !redo ? [] : [stepId]);
  if (judged && !redo) return change(draft, stepId, { letThrough: true });
  // Its end is not known. So the runner decides whether it may start again, as after a stop of the app.
  if (working !== null && stepOf(draft, stepId)?.kind === "check") return;
  // A round that could not even start has nothing to go on with.
  const neverStarted = working === null && finished === null;
  const goesOn = neverStarted ? reason.how : "goOn";
  change(draft, stepId, {
    finished: null,
    working: null,
    starting: null,
    // To go on after a redo that put the files back must not put them back once more.
    filesBefore: known.starting !== null && goesOn === "redo" && !redo ? null : known.filesBefore,
    reason: { how: redo ? "redo" : goesOn },
  });
};

const apply = (draft: Draft, event: RunEvent) => {
  switch (event.type) {
    case "stepStarting":
      return announce(draft, event);
    case "stepStarted":
      return start(draft, event);
    case "stepEnded":
      return endRound(draft, event);
    case "checkEnded": {
      const { command, exitCode, output } = event;
      return finish(draft, event.stepId, { kind: "check", command, exitCode, output });
    }
    case "agentRestarted": {
      const working = draft.steps.get(event.stepId)?.working ?? null;
      return change(draft, event.stepId, {
        chatId: event.chatId,
        starting: null,
        working: working && { ...working, chatId: event.chatId, restarted: true },
      });
    }
    case "asked": {
      const working = draft.steps.get(event.stepId)?.working ?? null;
      return change(draft, event.stepId, {
        working: working && { ...working, requestId: event.requestId },
      });
    }
    case "answered":
      say(draft, chosenAt(stepOf(draft, event.stepId), event.answer), []);
      return finish(draft, event.stepId, { kind: "question", answer: event.answer });
    case "permissionAsked":
    case "agentAsked":
      return draft.openRequests.set(event.requestId, { stepId: event.stepId, kind: event.type });
    case "permissionAnswered":
    case "allowedByItself":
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
    case "permissionTakenBack":
    case "changesUndone":
      return;
  }
};

/** Reads the events of a run. Everything the runner decides, it decides from this. */
export function readHistory(input: RunInput, events: readonly NumberedRunEvent[]): RunHistory {
  const { saidBefore = [], note } = input;
  const draft: Draft = {
    input,
    steps: new Map(input.workflow.steps.map(({ id }) => [id, untouched])),
    loopsUsed: new Map(),
    openRequests: new Map(),
    said: saidBefore,
    saidAt: saidBefore.map(() => 0),
    number: 0,
    paused: false,
    over: false,
  };
  if (note !== null) say(draft, note, note.stepIds);
  for (const { stepId, result, said } of input.reused) {
    finish(draft, stepId, { kind: "reused", result, said });
  }
  for (const { number, event } of events) {
    draft.number = number;
    apply(draft, event);
  }
  return draft;
}

/** All that the person said until now, the newest last, for a second path that begins here. */
export const saidIn = (
  input: RunInput,
  events: readonly NumberedRunEvent[],
): readonly SaidBefore[] => readHistory(input, events).said;
