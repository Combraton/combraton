import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { NumberedRunEvent } from "../run-events.ts";
import { RunLog } from "../run-log.ts";

const isLast = ({ event }: NumberedRunEvent) => event.type === "finished" || event.type === "ended";

/**
 * Keeps the events of all runs in the map of the test, so they are still there when the layer is
 * built again. That is a restart of the app.
 */
export const layerRunLogInMemory = (saved: Map<string, readonly NumberedRunEvent[]>) =>
  Layer.effect(
    RunLog,
    Effect.gen(function* () {
      const changes = yield* SubscriptionRef.make(0);
      const eventsOf = (runId: string) => saved.get(runId) ?? [];
      return RunLog.of({
        read: (runId) => Effect.sync(() => eventsOf(runId)),
        append: Effect.fnUntraced(function* (runId, events) {
          const at = DateTime.formatIso(yield* DateTime.now);
          const before = eventsOf(runId);
          if (before.some(isLast)) return false;
          const added = events.map((event, index) => ({
            number: before.length + index + 1,
            at,
            event,
          }));
          saved.set(runId, [...before, ...added]);
          yield* SubscriptionRef.update(changes, (count) => count + 1);
          return true;
        }),
        follow: (runId) =>
          SubscriptionRef.changes(changes).pipe(
            Stream.map(() => eventsOf(runId)),
            Stream.mapAccum(
              () => 0,
              (sent, events) => [events.length, events.slice(sent)] as const,
            ),
            Stream.takeUntil(isLast),
          ),
      });
    }),
  );
