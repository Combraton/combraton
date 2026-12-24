import type { AgentStep, ReviewStep } from "@combraton/drawing";
import { Trouble } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { emptyEnd } from "./answer.ts";
import { writeBrief } from "./brief.ts";
import type { RunnerError } from "./errors.ts";
import { type FilePoint, RunFolders } from "./folders.ts";
import { readHistory, type RunHistory } from "./history.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import type { RunInput } from "./runs.ts";
import {
  type AgentRequest,
  type StartStep,
  type StepEnd,
  type StepHandle,
  StepRunner,
} from "./slot.ts";
import { StepMemory } from "./step-memory.ts";

const isTrouble = Schema.is(Trouble);

/** Names the work of one round. The second agent after a crash does new work, so it gets its own. */
export const keyOf = (runId: string, stepId: string, round: number, restarted: boolean) =>
  `${runId}/${stepId}/${round}${restarted ? "/again" : ""}`;

/** The agent that is at work in a step now, or `null`. It is read from the events of the run. */
export function agentAtWork(
  runId: string,
  stepId: string,
  events: readonly NumberedRunEvent[],
): StepHandle | null {
  let handle: StepHandle | null = null;
  for (const { event } of events) {
    if (!("stepId" in event) || event.stepId !== stepId) continue;
    if (event.type === "stepEnded") handle = null;
    if (event.type !== "stepStarted" && event.type !== "agentRestarted") continue;
    const { chatId, round } = event;
    const key = keyOf(runId, stepId, round, event.type === "agentRestarted");
    handle = chatId === null ? null : { key, chatId };
  }
  return handle;
}

/** The steps in which an agent or a command is at work now. */
export function stepsAtWork(events: readonly NumberedRunEvent[]): readonly string[] {
  const working = new Set<string>();
  for (const { event } of events) {
    // A question waits for the person and has no files.
    if (event.type === "stepStarted" && event.filesBefore !== null) working.add(event.stepId);
    if (event.type === "stepEnded" || event.type === "checkEnded") working.delete(event.stepId);
  }
  return [...working];
}

/** What a failed call of the runner means for the run: it pauses there and says why. */
export const pauseFor = (
  stepId: string,
  { why, message }: RunnerError,
): Extract<RunEvent, { type: "paused" }> => ({
  type: "paused",
  stepId,
  why: isTrouble(why) ? why : "agentFailed",
  text: message,
});

/** An agent's step in the run it belongs to. */
interface Place {
  readonly input: RunInput;
  readonly history: RunHistory;
  readonly step: AgentStep | ReviewStep;
}

const historyOf = ({ history, step }: Place) => history.steps.get(step.id);

const startOf = (place: Place, key: string, brief: string): StartStep => {
  const { step, input } = place;
  return {
    key,
    kind: step.kind,
    folder: input.folder,
    title: step.name,
    agent: step.agent,
    ...(step.model === undefined ? {} : { model: step.model }),
    brief,
    files: step.files,
  };
};

/** The chat to go on in: the one of the round before, or a copy of one of the first path. */
const chatToGoOnIn = Effect.fnUntraced(function* (place: Place) {
  const before = historyOf(place);
  if (before?.reason.how === "redo") return undefined;
  if (before?.chatId != null) return before.chatId;
  const from = place.input.continueChats.find(({ stepId }) => stepId === place.step.id)?.from;
  if (from === undefined) return undefined;
  return (yield* (yield* StepRunner).branchFrom(from, place.input.folder)).chatId;
});

/** Starts an agent and saves that it did. One that starts when the run just ended is stopped. */
const start = Effect.fnUntraced(function* (
  step: StartStep,
  runId: string,
  event: (chatId: string) => RunEvent,
) {
  const runner = yield* StepRunner;
  const handle = yield* runner.startStep(step);
  const saved = yield* (yield* RunLog).append(runId, [event(handle.chatId)]);
  if (!saved) yield* runner.stopStep(handle);
  return handle;
});

const begin = Effect.fn("runStep.begin")(function* (place: Place, filesBefore: FilePoint) {
  const { input, history, step } = place;
  const round = (historyOf(place)?.rounds ?? 0) + 1;
  const memory = yield* (yield* StepMemory).textFor({
    runId: input.runId,
    stepId: step.id,
    round,
    goal: input.goal,
    brief: step.brief,
    agent: step.agent,
  });
  const brief = writeBrief({ input, step, history, memory });
  const goOnIn = yield* chatToGoOnIn(place);
  const { chatId } = yield* start(
    {
      ...startOf(place, keyOf(input.runId, step.id, round, false), brief),
      ...(goOnIn === undefined ? {} : { chatId: goOnIn }),
    },
    input.runId,
    (chatId) => ({ type: "stepStarted", stepId: step.id, round, chatId, brief, filesBefore }),
  );
  return { round, chatId, brief, restarted: false };
});

/** A command of a crashed agent may still write for a moment, so look until nothing changes. */
const restoreAfterCrash = Effect.fn("runStep.restoreAfterCrash")(function* (
  folder: string,
  to: FilePoint,
) {
  const folders = yield* RunFolders;
  yield* folders.restore({ folder, to });
  for (let look = 0; look < 5; look += 1) {
    yield* Effect.sleep("2 seconds");
    if ((yield* folders.restore({ folder, to })).length === 0) return;
  }
});

const saveRequest = (place: Place, chatId: string) =>
  Effect.fnUntraced(function* (request: AgentRequest) {
    const { requestId } = request;
    const { runId } = place.input;
    const log = yield* RunLog;
    // After a restart the runner names the open ones again.
    const known = readHistory(place.input, yield* log.read(runId)).openRequests.get(requestId);
    const about = { requestId, stepId: place.step.id, chatId };
    if (request.kind === "gone") {
      return known === undefined ? undefined : yield* log.append(runId, [closed(requestId, known)]);
    }
    if (known !== undefined) return;
    const { title } = request;
    yield* log.append(runId, [
      request.kind === "permission"
        ? { type: "permissionAsked", ...about, title, detail: request.detail }
        : { type: "agentAsked", ...about, title },
    ]);
  });

const closed = (requestId: string, { kind }: { readonly kind: string }): RunEvent =>
  kind === "permissionAsked"
    ? { type: "permissionAnswered", requestId, allowed: null }
    : { type: "agentAnswered", requestId };

/** Waits for an agent and shows meanwhile what it asks. An error of the runner is an end too. */
const waitFor = Effect.fn("runStep.waitFor")(function* (place: Place, handle: StepHandle) {
  const { runId } = place.input;
  const runner = yield* StepRunner;
  const log = yield* RunLog;
  const asking = yield* runner.requests(handle).pipe(
    Stream.runForEach(saveRequest(place, handle.chatId)),
    Effect.catch((error) => Effect.logWarning("What an agent asks could not be read", error)),
    Effect.forkChild,
  );
  const end = yield* runner.waitForStep(handle).pipe(
    Effect.catch((error) =>
      Effect.succeed<StepEnd>({
        ...emptyEnd,
        outcome: "failed",
        why: isTrouble(error.why) ? error.why : "agentFailed",
        reason: error.message,
      }),
    ),
    Effect.ensuring(Fiber.interrupt(asking)),
  );
  const { openRequests } = readHistory(place.input, yield* log.read(runId));
  const left = [...openRequests].filter(([, { stepId }]) => stepId === place.step.id);
  yield* log.append(
    runId,
    left.map(([requestId, request]) => closed(requestId, request)),
  );
  return end;
});

/**
 * Brings one agent step to its end, also when it began before a restart of the app. An agent that
 * crashed gets one successor, who starts from the files before the step.
 */
export const workOn = Effect.fn("runStep.workOn")(function* (place: Place, filesBefore: FilePoint) {
  const { input, step } = place;
  const { runId, folder } = input;
  const before = historyOf(place);
  const known = before?.working;
  const work =
    known?.chatId != null && known.brief !== null
      ? {
          round: before!.rounds,
          chatId: known.chatId,
          brief: known.brief,
          restarted: known.restarted,
        }
      : yield* begin(place, filesBefore);
  const about = { stepId: step.id, round: work.round };
  const key = keyOf(runId, step.id, work.round, work.restarted);
  const end = yield* waitFor(place, { key, chatId: work.chatId });
  if (end.why !== "crashed" || work.restarted) return { ...about, chatId: work.chatId, end };

  yield* restoreAfterCrash(folder, filesBefore);
  const second = yield* start(
    startOf(place, keyOf(runId, step.id, work.round, true), work.brief),
    runId,
    (chatId) => ({ type: "agentRestarted", ...about, chatId }),
  );
  return { ...about, chatId: second.chatId, end: yield* waitFor(place, second) };
});
