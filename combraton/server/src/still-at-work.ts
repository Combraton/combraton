// Whether anybody still works in the folder of a run, also after its end: nobody would see that there.
import { agentsLeftAtWork, StepRunner } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { fromRunner, notNow } from "./errors.ts";
import type { RunRecord } from "./records.ts";
import { chatsIn, eventsOf } from "./run-past.ts";
import { Store } from "./store.ts";
import { shownRuns } from "./work-view.ts";

/** A path that may still change its files by itself has nothing to take yet. */
export const refuseOpen = Effect.fnUntraced(function* ({ view }: RunRecord) {
  if (view?.state === "needsYou") {
    return yield* notNow("This path waits for your answer.", "Answer it, or end the run first.");
  }
  // What a paused path has done so far can be taken. That ends it.
  const isResting = !view?.steps.some(({ state }) => state === "working");
  if (view?.state === "paused" && isResting) return;
  return yield* notNow("This path is still at work.", "Wait for its end, or end the run first.");
});

/** Stops the agents of a run that is over and that got their stop too late, as after a restart. */
const stopLeft = Effect.fnUntraced(function* (run: RunRecord) {
  const events = yield* eventsOf(run);
  const runner = yield* StepRunner;
  for (const agent of run.endedAt === null ? [] : agentsLeftAtWork(run.runId, events)) {
    yield* runner.stopStep(agent).pipe(
      Effect.catchIf(
        ({ why }) => why === "notFound",
        () => Effect.void,
      ),
      Effect.catch(fromRunner),
    );
  }
  return events;
});

const refuseAtWorkIn = Effect.fnUntraced(function* (chatIds: readonly string[], message: string) {
  const chats = yield* Chats;
  for (const chatId of new Set(chatIds)) {
    if (!(yield* chats.isAtWork(chatId))) continue;
    return yield* notNow(message, "Wait until it is done, or stop it in its chat.");
  }
});

/**
 * An agent can still write into the folder of a run that is over: one that got its stop too late,
 * or one that the person asked for more in its chat.
 */
export const refuseAtWork = Effect.fnUntraced(function* (run: RunRecord) {
  const events = yield* stopLeft(run);
  yield* refuseAtWorkIn(chatsIn(events), "An agent is still at work in the folder of this path.");
});

/**
 * The same for every run of a work before a new one takes their place on its page. The chats are saved
 * beside the runs, so this holds too where a log cannot be read. Such a log keeps nobody waiting.
 */
export const refuseUnseen = Effect.fnUntraced(function* (workId: string) {
  const store = yield* Store;
  yield* Effect.forEach(
    shownRuns(yield* store.runsOf(workId)).filter(({ endedAt }) => endedAt !== null),
    (run) =>
      stopLeft(run).pipe(
        Effect.timeout("5 seconds"),
        Effect.catch((error) =>
          Effect.logWarning("Nobody can tell whether agents of an old run are left", { error }),
        ),
      ),
    { concurrency: 2, discard: true },
  );
  const { byAgent } = yield* store.work(workId);
  const chatIds = (yield* store.chatsOf(workId)).filter((chatId) => chatId !== byAgent?.chatId);
  yield* refuseAtWorkIn(chatIds, "An agent is still at work in an older run of this work.");
});
