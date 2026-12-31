import type { AgentStep, ReviewStep } from "@combraton/drawing";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Random from "effect/Random";

import { stoppedEnd } from "./answer.ts";
import { appClosedSaid } from "./app-closed.ts";
import { keyOf, type Shared, type StoppedBy } from "./at-work.ts";
import { writeBrief } from "./brief.ts";
import type { RunnerError } from "./errors.ts";
import { type FilePoint, RunFolders } from "./folders.ts";
import { readHistory, type StepHistory } from "./history.ts";
import { newTexts, notesLeftOut } from "./new-texts.ts";
import { RunLog } from "./run-log.ts";
import { withWords } from "./said.ts";
import { type Found, NotAnyMore, saveDecided } from "./save-move.ts";
import { type PersonSaid, type StepEnd, StepRunner } from "./slot.ts";
import { StepMemory } from "./step-memory.ts";
import { refuseAfterCrash, refuseTooLong } from "./too-long.ts";
import { troubleOf, waitForAgent } from "./wait-for-agent.ts";

/** What a failed call of the runner means for the run: it pauses there and says why. */
export const pauseFor = (stepId: string, error: RunnerError) =>
  ({
    ...({ type: "paused", stepId, why: troubleOf(error), text: error.message } as const),
    ...(error.isTooLong && { isTooLong: error.isTooLong }),
  }) as const;

/** An agent's step in the run it belongs to. */
interface Place extends Found {
  readonly step: AgentStep | ReviewStep;
  /** The files before the step. */
  readonly filesBefore: FilePoint;
  /** Done when the step was stopped. */
  readonly stopped: Deferred.Deferred<StoppedBy>;
  readonly shared: Shared;
}

interface Start {
  readonly round: number;
  readonly brief: string;
  /** The second agent after a crash. */
  readonly again: boolean;
  /** The chat to go on in, or `null` for a new one. */
  readonly chatId: string | null;
}

const historyOf = ({ history, step }: Place): StepHistory => history.steps.get(step.id)!;

/** Whether this start was announced before a restart of the app. Then its agent may be at work. */
const isAnnounced = (place: Place, { round, again, chatId }: Start) => {
  const { starting } = historyOf(place);
  return starting?.round === round && starting.again === again && starting.chatId === chatId;
};

/** Announces an agent, starts it and saves that it did. One that is not wanted any more is stopped. */
const start = Effect.fnUntraced(function* (place: Place, how: Start) {
  const { input, step, filesBefore } = place;
  const { round, brief, again, chatId } = how;
  const { runId, projectId, folder } = input;
  const runner = yield* StepRunner;
  const log = yield* RunLog;
  const about = { stepId: step.id, round };
  // When was the app closed since the agents at work began? With `again` the first one here is gone.
  const { openedAt } = place.shared;
  const wasClosed = Effect.map(log.read(runId), (events) =>
    appClosedSaid(events, step.id, { openedAt, isGone: again }),
  );
  const starting = {
    ...({ type: "stepStarting", ...about, again, filesBefore, chatId } as const),
    ...(yield* wasClosed),
  };
  // The second agent goes on with a round that has begun, so a changed drawing is nothing to it.
  const announced =
    isAnnounced(place, how) ||
    (yield* again ? log.append(runId, [starting]) : saveDecided(place, starting));
  if (!announced) return yield* new NotAnyMore();
  const handle = yield* runner.startStep({
    key: keyOf(runId, step.id, round, again),
    projectId,
    kind: step.kind,
    folder,
    title: step.name,
    agent: step.agent,
    ...(step.model === undefined ? {} : { model: step.model }),
    ...(step.effort === undefined ? {} : { effort: step.effort }),
    brief,
    files: step.files,
    ...(chatId === null ? {} : { chatId }),
  });
  const { worksWith } = handle;
  const started = { ...about, chatId: handle.chatId, brief, ...(worksWith && { worksWith }) };
  const isSaved = yield* log.append(runId, [
    again
      ? { type: "agentRestarted", ...started, ...(yield* wasClosed) }
      : { type: "stepStarted", ...started, filesBefore },
  ]);
  if (!isSaved || (yield* Deferred.isDone(place.stopped))) yield* runner.stopStep(handle);
  return handle;
});

const newChatIfGone = <A, R>(
  goOn: Effect.Effect<A, RunnerError | NotAnyMore, R>,
  inNew: typeof goOn,
) =>
  Effect.catchIf(
    goOn,
    (error) => error._tag === "RunnerError" && error.why === "notFound",
    () => inNew,
  );

/** The chat to go on in: the one of the round before, or a copy of one of the first path. */
const chatToGoOnIn = Effect.fnUntraced(function* (place: Place, key: string) {
  const { input, step } = place;
  const { reason, chatId } = historyOf(place);
  if (reason.how === "redo") return null;
  if (chatId !== null) return chatId;
  const from = input.continueChats.find(({ stepId }) => stepId === step.id)?.from;
  if (from === undefined) return null;
  const copy = (yield* StepRunner).branchFrom(from, input.folder, key);
  return yield* newChatIfGone<string | null, never>(
    Effect.map(copy, ({ chatId }) => chatId),
    Effect.succeed(null),
  );
});

const makeBrief = Effect.fnUntraced(function* (place: Place, round: number, key: string) {
  const { input, history, step, filesBefore } = place;
  const now = newTexts(input, step.id);
  const memory = yield* (yield* StepMemory).textFor({
    runId: input.runId,
    projectId: input.projectId,
    folder: input.folder,
    stepId: step.id,
    round,
    // Memory is searched with the words that the step gets.
    goal: now.goal ?? input.goal,
    brief: now.brief ?? step.brief,
    agent: step.agent,
    leftOut: notesLeftOut(input, step.id),
  });
  const { personsFiles, submodules } = yield* RunFolders;
  // To name them only helps the agent, so the step runs without it too.
  const files = yield* personsFiles(input.folder).pipe(
    Effect.catch((error) =>
      Effect.logWarning("The open work of the person is not known", error).pipe(Effect.as([])),
    ),
  );
  const copies = yield* (submodules?.(input.folder) ?? Effect.succeed([])).pipe(
    Effect.catch((error) =>
      Effect.logWarning("The submodules of a run are not known", error).pipe(Effect.as([])),
    ),
  );
  // The earlier agents ended before these files were saved, so they cannot know the word. After a
  // restart it is the same again.
  const seed = `${key} ${filesBefore.ref}`;
  const number = yield* Random.nextIntBetween(36 ** 7, 36 ** 8).pipe(Random.withSeed(seed));
  const mark = `words-${number.toString(36)}`;
  const about = { input, step, history, memory, mark };
  return writeBrief({ ...about, personsFiles: files, submodules: copies });
});

const begin = Effect.fn("runStep.begin")(function* (place: Place) {
  const { rounds, starting, begun } = historyOf(place);
  const round = rounds + 1;
  const key = keyOf(place.input.runId, place.step.id, round, false);
  const brief = yield* makeBrief(place, round, key);
  // The agent of an announced start may be at work already, with the message of then.
  if (starting === null) yield* refuseTooLong({ ...place, begun }, brief);
  const chatId = starting === null ? yield* chatToGoOnIn(place, key) : starting.chatId;
  const inNew = start(place, { round, brief, again: false, chatId: null });
  const handle = yield* chatId === null
    ? inNew
    : newChatIfGone(start(place, { round, brief, again: false, chatId }), inNew);
  return { round, chatId: handle.chatId, brief, restarted: false };
});

/** The brief of a round for its second agent, with what the person wrote to the first one. */
const briefAfterCrash = Effect.fnUntraced(function* (
  place: Place,
  { round, brief }: { readonly round: number; readonly brief: string },
  earlier: readonly PersonSaid[],
) {
  if (earlier.length === 0) return brief;
  const { begin, input, step } = place;
  const events = yield* (yield* RunLog).read(input.runId);
  // Why the round began can be read only from what was before it.
  const start = events.findLastIndex(
    ({ event }) => event.type === "stepStarted" && event.stepId === step.id,
  );
  const history = readHistory(begin, events.slice(0, start));
  const said = earlier.reduce((all, words) => withWords(all, words, [step.id]), history.said);
  const key = keyOf(input.runId, step.id, round, true);
  return yield* makeBrief({ ...place, history: { ...history, said } }, round, key);
});

/** An end with what the person had written to the agent that crashed before this one. */
const withEarlierWords = (earlier: readonly PersonSaid[], end: StepEnd): StepEnd =>
  earlier.length === 0 ? end : { ...end, personSaid: [...earlier, ...(end.personSaid ?? [])] };

/**
 * What the person wrote to the first agent of a round, when the app stopped while the second one
 * worked. A step does not fail because nobody can read it any more.
 */
const saidToFirst = Effect.fnUntraced(function* ({ input, step }: Place, round: number) {
  const started = (yield* (yield* RunLog).read(input.runId)).findLast(
    ({ event }) => event.type === "stepStarted" && event.stepId === step.id,
  )?.event;
  if (started?.type !== "stepStarted" || started.chatId === null) return [];
  const first = { key: keyOf(input.runId, step.id, round, false), chatId: started.chatId };
  return yield* (yield* StepRunner).waitForStep(first).pipe(
    Effect.map(({ personSaid = [] }) => personSaid),
    Effect.catch((error) =>
      Effect.logWarning("What the person wrote to a crashed agent is not known", error).pipe(
        Effect.as([]),
      ),
    ),
  );
});

/** A command of a crashed agent may still write for a moment, so look until nothing changes. */
const restoreAfterCrash = Effect.fn("runStep.restoreAfterCrash")(function* (place: Place) {
  const folders = yield* RunFolders;
  const restore = folders.restore({ folder: place.input.folder, to: place.filesBefore });
  yield* restore;
  for (let look = 0; look < 5; look += 1) {
    const stopped = yield* Deferred.await(place.stopped).pipe(Effect.timeoutOption("2 seconds"));
    if (Option.isSome(stopped)) return;
    if ((yield* restore).length === 0) return;
  }
});

/**
 * Brings one agent step to its end, also when it began before a restart of the app. An agent that
 * crashed gets one successor, who starts from the files before the step.
 */
export const workOn = Effect.fn("runStep.workOn")(function* (place: Place) {
  const { input, step } = place;
  const { working, starting, rounds } = historyOf(place);
  const work =
    working?.chatId != null && working.brief !== null
      ? { ...working, chatId: working.chatId, brief: working.brief, round: rounds }
      : yield* begin(place);
  const { round, chatId, restarted } = work;
  const about = { stepId: step.id, round };
  const isAnnounced = starting?.again === true;
  const key = keyOf(input.runId, step.id, round, restarted);
  const first = yield* waitForAgent(place, { key, chatId });
  if (restarted) {
    return { ...about, chatId, end: withEarlierWords(yield* saidToFirst(place, round), first) };
  }
  if (!isAnnounced && first.why !== "crashed") return { ...about, chatId, end: first };
  const earlier = first.personSaid ?? [];
  // Not when the second agent was announced already: then the files are back, and it may be at work.
  if (!isAnnounced) {
    yield* restoreAfterCrash(place);
    if (yield* Deferred.isDone(place.stopped)) {
      return { ...about, chatId, end: withEarlierWords(earlier, stoppedEnd) };
    }
  }
  const briefAgain = yield* briefAfterCrash(place, work, earlier);
  if (!isAnnounced) yield* refuseAfterCrash(step, briefAgain, earlier.length > 0);
  const second = yield* start(place, { round, brief: briefAgain, again: true, chatId: null });
  const end = yield* waitForAgent(place, second);
  return { ...about, chatId: second.chatId, end: withEarlierWords(earlier, end) };
});
