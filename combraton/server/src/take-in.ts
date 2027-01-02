// What the server does with each event of a run: it saves what the run is after it, and tells the pages.
import type { NumberedRunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { countWhileAsking } from "./files-while-asking.ts";
import { followRun } from "./follow-run.ts";
import { Live } from "./live.ts";
import { isOfNewest } from "./new-run.ts";
import { isPlanEvent, takePlan } from "./plan-changes.ts";
import { closeProposal } from "./proposal-list.ts";
import type { RunRecord } from "./records.ts";
import { chatsIn } from "./run-past.ts";
import { keepNotes } from "./step-notes.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";

/** The events of the open runs that were read since the app started. */
export type Known = Map<string, readonly NumberedRunEvent[]>;

/** Changes a run, makes its view again and tells the pages. */
export const remake = Effect.fnUntraced(function* (
  known: Known,
  runId: string,
  change: (run: RunRecord) => RunRecord,
) {
  const store = yield* Store;
  const live = yield* Live;
  yield* store.changeRun(runId, (run) => {
    const changed = change(run);
    return { ...changed, view: runView(changed, known.get(runId) ?? []) };
  });
  const { workId } = yield* store.run(runId);
  yield* store.keepChats(workId, chatsIn(known.get(runId) ?? []));
  yield* live.refresh(workId);
});

/** What the server has to look up itself when something happened, because the event cannot tell it. */
const whatIsSeen = Effect.fnUntraced(function* (run: RunRecord, { event }: NumberedRunEvent) {
  const { seen, plan } = run;
  if (event.type !== "stepEnded" || seen.chatAsText.includes(event.stepId)) return seen;
  const chatId = run.view?.steps.find(({ stepId }) => stepId === event.stepId)?.chatId;
  const isCopy = plan.continueChats.some(({ stepId }) => stepId === event.stepId);
  if (!isCopy || chatId == null || !(yield* (yield* Chats).cameAsText(chatId))) return seen;
  return { ...seen, chatAsText: [...seen.chatAsText, event.stepId] };
});

// The person sees the question at once, and the number of files as soon as they are counted.
const tellWhileAsking = Effect.fnUntraced(
  function* (known: Known, runId: string, events: readonly NumberedRunEvent[]) {
    const counted = yield* countWhileAsking(runId, events);
    if (counted === null) return;
    const { stepId, ...changed } = counted;
    const store = yield* Store;
    yield* store.changeRun(runId, (run) => {
      // The run can have ended since. Without its events nothing can be made of it any more.
      const now = known.get(runId);
      const before = run.seen.changedWhenAsked ?? {};
      // A count of an earlier question can take longer than that of a later one.
      if (now === undefined || (before[stepId]?.event ?? 0) > changed.event) return run;
      const changedWhenAsked = { ...before, [stepId]: changed };
      const next = { ...run, seen: { ...run.seen, changedWhenAsked } };
      return { ...next, view: runView(next, now) };
    });
    yield* (yield* Live).refresh((yield* store.run(runId)).workId);
  },
  Effect.catch((error) => Effect.logWarning("A step that asks was not shown anew", error)),
);

/** Whether nothing more happens in a run after this, unless the person goes on. */
export const isLast = ({ event }: NumberedRunEvent) =>
  event.type === "finished" || event.type === "ended";

/**
 * Gives the work of a run the drawing that this event is about to give the run. Only the first time:
 * when the log is read again, the work may have another one by now, or another number for this one.
 */
export const drawAnew = Effect.fnUntraced(function* (
  runId: string,
  { event, at, number }: NumberedRunEvent,
) {
  if (!isPlanEvent(event)) return;
  const store = yield* Store;
  const tell = Effect.gen(function* () {
    const run = yield* store.run(runId);
    if (number <= (run.seen.followed ?? 0)) return;
    const closed = yield* closeProposal(run, event, at).pipe(Effect.provideService(Store, store));
    // The log of an older run can be read late. The person has begun another one from this drawing then.
    if (isOfNewest(run, yield* store.runsOf(run.workId))) {
      yield* store.changeWork(run.workId, (work) =>
        Effect.succeed(followRun(work, run, event, { at, ...closed })),
      );
    }
    yield* store.changeRun(runId, (saved) => ({
      ...saved,
      seen: { ...saved.seen, followed: number },
    }));
  });
  // Together, or a stop of the app in between would lose the event for the work, or count it twice.
  yield* store.inOneGo(tell);
});

/** Saves what a run is after the newest of its events, and tells the pages. */
const saveNewest = Effect.fnUntraced(function* (
  known: Known,
  runId: string,
  event: NumberedRunEvent,
) {
  // Before the pages hear of it, because the details of a step name its notes.
  if (event.event.type === "stepEnded") yield* keepNotes(runId, known.get(runId) ?? []);
  const endedAt = isLast(event) ? event.at : null;
  const run = yield* (yield* Store).run(runId);
  // Before the run is saved, or a stop of the app in between would leave the work behind for good.
  yield* drawAnew(runId, event);
  const seen = yield* whatIsSeen(run, event).pipe(
    Effect.catchTags({
      RunnerError: ({ message, cause }) =>
        Effect.logWarning("Something about a run could not be seen", { message, cause }).pipe(
          Effect.as(run.seen),
        ),
    }),
  );
  yield* remake(known, runId, (saved) => {
    const run = takePlan(saved, event.event);
    return {
      ...run,
      // What was merged is known for good. Of the rest, nobody has looked at the files since.
      seen: {
        ...run.seen,
        chatAsText: seen.chatAsText,
        now: run.mergedAt === null ? null : run.seen.now,
      },
      eventsSeen: event.number,
      endedAt: run.endedAt ?? endedAt,
    };
  });
});

/**
 * Takes in one event. After a start of the app all of them come once more, and those that the pages
 * have seen already are only read, so nothing is saved or shown twice.
 */
export const takeIn = (known: Known, runId: string, shown: number) =>
  Effect.fnUntraced(function* (event: NumberedRunEvent) {
    const before = known.get(runId) ?? [];
    if (event.number <= before.length) return;
    const events = [...before, event];
    known.set(runId, events);
    if (event.number <= shown) return;
    yield* saveNewest(known, runId, event).pipe(
      // What could not be saved is not known, or the next try would pass over it.
      Effect.onError(() => Effect.sync(() => known.set(runId, before))),
    );
    yield* Effect.forkChild(tellWhileAsking(known, runId, events));
  });
