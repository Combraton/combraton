import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { layerChecksAtWork } from "../checks-at-work.ts";
import type { NumberedRunEvent, RunEvent } from "../run-events.ts";
import { isAtEnd, RunLog } from "../run-log.ts";
import { DrawingRuns } from "../runs.ts";

type Runs = Context.Service.Shape<typeof DrawingRuns>;
type Order = Exclude<keyof Runs, "events">;

/** One order that the code under test gave, with what it sent. */
export type RecordedOrder = {
  readonly [Name in Order]: { readonly order: Name; readonly input: Parameters<Runs[Name]>[0] };
}[Order];

/** The test's side of the fake: it makes things happen in a run and sees every order. */
export class FakeDrawingRuns extends Context.Service<
  FakeDrawingRuns,
  {
    readonly push: (runId: string, event: RunEvent) => Effect.Effect<void>;
    readonly orders: Effect.Effect<readonly RecordedOrder[]>;
  }
>()("@combraton/runner/testing/fake-drawing-runs/FakeDrawingRuns") {}

const make = Effect.gen(function* () {
  const orders: RecordedOrder[] = [];
  const saved = yield* SubscriptionRef.make<Readonly<Record<string, readonly NumberedRunEvent[]>>>(
    {},
  );
  const record = (order: RecordedOrder) => Effect.sync(() => void orders.push(order));

  const runs = DrawingRuns.of({
    start: (input) => record({ order: "start", input }),
    answer: (input) => record({ order: "answer", input }),
    takeBackPermission: (input) => record({ order: "takeBackPermission", input }),
    stopStep: (input) => record({ order: "stopStep", input }),
    continueRun: (input) => record({ order: "continueRun", input }),
    changePlan: (input) => record({ order: "changePlan", input }),
    endRun: (input) => record({ order: "endRun", input }),
    events: (runId) =>
      SubscriptionRef.changes(saved).pipe(
        Stream.map((all) => all[runId] ?? []),
        Stream.takeUntil(isAtEnd),
        // Each change holds all events of the run, so send on only the ones not sent yet.
        Stream.mapAccum(
          () => 0,
          (sent, events) => [Math.max(sent, events.length), events.slice(sent)] as const,
        ),
      ),
  });
  const control = FakeDrawingRuns.of({
    orders: Effect.sync(() => [...orders]),
    push: Effect.fnUntraced(function* (runId, event) {
      const at = DateTime.formatIso(yield* DateTime.now);
      yield* SubscriptionRef.update(saved, (all) => {
        const before = all[runId] ?? [];
        return { ...all, [runId]: [...before, { number: before.length + 1, at, event }] };
      });
    }),
  });
  const log = RunLog.of({
    read: (runId) => Effect.map(SubscriptionRef.get(saved), (all) => all[runId] ?? []),
    append: () => Effect.die("Only the test makes things happen here."),
    decide: () => Effect.die("Only the test makes things happen here."),
    follow: runs.events,
  });
  return Context.make(DrawingRuns, runs).pipe(
    Context.add(FakeDrawingRuns, control),
    Context.add(RunLog, log),
  );
});

/** Runs of drawings in which only that happens what the test pushes. It starts no agent. */
export const layerFakeDrawingRuns = Layer.merge(Layer.effectContext(make), layerChecksAtWork);
