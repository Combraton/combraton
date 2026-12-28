import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { NumberedRunEvent, RunEvent } from "../run-events.ts";
import { isAtEnd, mayFollow, RunLog } from "../run-log.ts";

/**
 * Keeps the events of all runs in the map of the test, so they are still there when the layer is
 * built again. That is a restart of the app.
 */
export const layerRunLogInMemory = (saved: Map<string, readonly NumberedRunEvent[]>) =>
  Layer.effect(
    RunLog,
    Effect.gen(function* () {
      const changes = yield* SubscriptionRef.make(0);
      const oneByOne = Semaphore.makeUnsafe(1).withPermits(1);
      const eventsOf = (runId: string) => saved.get(runId) ?? [];
      const append = Effect.fnUntraced(function* (runId: string, events: readonly RunEvent[]) {
        const at = DateTime.formatIso(yield* DateTime.now);
        const before = eventsOf(runId);
        if (!mayFollow(before.at(-1), events)) return false;
        const added = events.map((event, index) => ({
          number: before.length + index + 1,
          at,
          event,
        }));
        saved.set(runId, [...before, ...added]);
        yield* SubscriptionRef.update(changes, (count) => count + 1);
        return true;
      });
      return RunLog.of({
        read: (runId) => Effect.sync(() => eventsOf(runId)),
        append: (runId, events) => oneByOne(append(runId, events)),
        decide: (runId, decide) =>
          Effect.suspend(() => decide(eventsOf(runId))).pipe(
            Effect.flatMap((events) =>
              events.length === 0 ? Effect.succeed(false) : append(runId, events),
            ),
            oneByOne,
          ),
        follow: (runId) =>
          SubscriptionRef.changes(changes).pipe(
            Stream.map(() => eventsOf(runId)),
            Stream.takeUntil(isAtEnd),
            Stream.mapAccum(
              () => 0,
              (sent, events) => [events.length, events.slice(sent)] as const,
            ),
          ),
      });
    }),
  );
