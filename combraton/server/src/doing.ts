// What the agents of the open runs do at this moment. It is only shown: nothing of it is saved, and
// what Telegram and the notices say is made without it.
import type { RunView, StepView, WorkView } from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import type * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Stream from "effect/Stream";

/** The time between two changes of one run, however much its agents do. */
const BETWEEN = 1000;

/** When a chat could not be listened to, it is tried again after this, then less and less often. */
const AGAIN = 5000;
const SELDOM = 60_000;

/** One round of a step that is not over. Its agent works in this chat. */
interface OpenRound {
  readonly key: string;
  readonly runId: string;
  readonly chatId: string;
  /** Not while it waits for the person. */
  readonly isAtWork: boolean;
}

const keyOf = ({ runId }: RunView, { stepId, round, chatId }: StepView) =>
  JSON.stringify([runId, stepId, round, chatId]);

const openRounds = (run: RunView): readonly OpenRound[] =>
  run.endedAt !== null
    ? []
    : run.steps.flatMap((step) => {
        const { chatId, state } = step;
        // One that waits for the person goes on in the same chat after the answer.
        const isAtWork = state === "working";
        if (chatId === null || !(isAtWork || state === "needsYou")) return [];
        return [{ key: keyOf(run, step), runId: run.runId, chatId, isAtWork }];
      });

/** Lays the words over the steps that work. A run without any stays the same object. */
const withWords = (run: RunView, words: ReadonlyMap<string, string>): RunView => {
  const wordsOf = (step: StepView) =>
    step.state === "working" ? words.get(keyOf(run, step)) : undefined;
  if (run.endedAt !== null || !run.steps.some(wordsOf)) return run;
  const steps = run.steps.map((step) => {
    const doing = wordsOf(step);
    return doing === undefined ? step : { ...step, doing };
  });
  return { ...run, steps };
};

/** What this needs: the chats, and a way to have the pages look again. */
interface Around {
  /** What the agent of a chat does, from now on. `null` when there are no words for it. */
  readonly doing: (chatId: string) => Stream.Stream<string | null, RunnerError>;
  readonly tell: Effect.Effect<unknown>;
  /** Hears each time that an agent of a run begins or finishes something, and if any is at it. */
  readonly acts?: (runId: string, isAtIt: boolean) => Effect.Effect<unknown>;
}

const makeWords = () => ({
  /** The open rounds of each work, so that one that is over is found without its events. */
  rounds: new Map<string, readonly OpenRound[]>(),
  newest: new Map<string, string>(),
  /** What the pages were told last. */
  told: new Map<string, string>(),
});

/** Hands the newest words of a run to the pages, at once and then at most once a second. */
const makeTelling = Effect.fnUntraced(function* (
  { rounds, newest, told }: ReturnType<typeof makeWords>,
  tell: Around["tell"],
) {
  const waiting = yield* FiberMap.make<string>();
  const toldAt = new Map<string, number>();
  const tellRun = Effect.fnUntraced(function* (runId: string) {
    const now = yield* Clock.currentTimeMillis;
    yield* Effect.sleep(Math.max(0, (toldAt.get(runId) ?? -BETWEEN) + BETWEEN - now));
    toldAt.set(runId, yield* Clock.currentTimeMillis);
    for (const { key } of [...rounds.values()].flat().filter((one) => one.runId === runId)) {
      const words = newest.get(key);
      if (words === undefined) told.delete(key);
      else told.set(key, words);
    }
    yield* tell;
  });
  return {
    // One that waits already takes the newest words with it.
    soon: (runId: string) => FiberMap.run(waiting, runId, tellRun(runId), { onlyIfMissing: true }),
    forget: (runId: string) => toldAt.delete(runId),
  };
});

/** Hands on the words of one chat for ever. When it breaks off they go, and it is tried again. */
const listenTo = (
  words: ReturnType<Around["doing"]>,
  hands: {
    readonly take: (now: string | null) => Effect.Effect<unknown>;
    readonly warn: (cause: Cause.Cause<unknown>) => Effect.Effect<void>;
  },
  wait = AGAIN,
): Effect.Effect<never> => {
  let pause = wait;
  return words.pipe(
    Stream.runForEach((now) => {
      pause = AGAIN;
      return hands.take(now);
    }),
    // Also a fault that nobody expected. Else its words would stay until the step is over.
    Effect.catchCause(hands.warn),
    // Old words would not be true for long. The card says "Working", as before the first action.
    Effect.andThen(Effect.suspend(() => hands.take(null))),
    Effect.andThen(Effect.suspend(() => Effect.sleep(pause))),
    Effect.andThen(Effect.suspend(() => listenTo(words, hands, Math.min(pause * 2, SELDOM)))),
  );
};

/** Writes one warning for each chat, however often it cannot be read. */
const makeWarnings = () => {
  const unreadable = new Set<string>();
  return (chatId: string) => (cause: Cause.Cause<unknown>) => {
    if (unreadable.has(chatId)) return Effect.void;
    unreadable.add(chatId);
    return Effect.logWarning("What the agent of a chat does now could not be read", chatId, cause);
  };
};

/** Hands on whether any agent of a run is at it. */
const makeHearing = ({ rounds, newest }: ReturnType<typeof makeWords>, acts: Around["acts"]) => {
  const atIt = new Set<string>();
  // Two that read can work at the same time.
  const isAnyAtIt = (runId: string) =>
    [...rounds.values()]
      .flat()
      .some((one) => one.runId === runId && one.isAtWork && newest.has(one.key));
  const hear = (runId: string) => {
    const isAtIt = isAnyAtIt(runId);
    if (isAtIt) atIt.add(runId);
    else atIt.delete(runId);
    return acts?.(runId, isAtIt) ?? Effect.void;
  };
  return {
    hear,
    hearIfOther: (runId: string) =>
      isAnyAtIt(runId) === atIt.has(runId) ? Effect.void : hear(runId),
  };
};

/** Listens to the chats of open steps for as long as its scope is open. */
export const makeDoing = Effect.fnUntraced(function* ({ doing, tell, acts }: Around) {
  const words = makeWords();
  const { rounds, newest, told } = words;
  const telling = yield* makeTelling(words, tell);
  const listening = yield* FiberMap.make<string>();
  const warnOf = makeWarnings();

  const { hear, hearIfOther } = makeHearing(words, acts);

  const listen = ({ key, runId, chatId }: OpenRound) => {
    const take = (now: string | null) => {
      if (now === null) newest.delete(key);
      else newest.set(key, now);
      return Effect.andThen(telling.soon(runId), hear(runId));
    };
    return listenTo(doing(chatId), { take, warn: warnOf(chatId) });
  };
  const stop = (key: string) => {
    newest.delete(key);
    told.delete(key);
    return FiberMap.remove(listening, key);
  };

  return {
    /** Listens to the steps that are open now, and to no others of this work any more. */
    follow: Effect.fnUntraced(function* ({ workId, runs }: WorkView) {
      const open = runs.flatMap(openRounds);
      const over = (rounds.get(workId) ?? []).filter(
        ({ key }) => !open.some((one) => one.key === key),
      );
      if (open.length === 0) rounds.delete(workId);
      else rounds.set(workId, open);
      for (const { key } of over) yield* stop(key);
      for (const { runId, endedAt } of runs) if (endedAt !== null) telling.forget(runId);
      for (const round of open) {
        yield* FiberMap.run(listening, round.key, listen(round), { onlyIfMissing: true });
      }
      // The step of an agent that was at it can be over by now, or wait for the person.
      for (const { runId } of runs) yield* hearIfOther(runId);
    }),
    /** The work with what its agents do now. */
    over: (work: WorkView): WorkView => {
      if (!rounds.has(work.workId)) return work;
      const runs = work.runs.map((run) => withWords(run, told));
      return runs.every((run, index) => run === work.runs[index]) ? work : { ...work, runs };
    },
  };
});
