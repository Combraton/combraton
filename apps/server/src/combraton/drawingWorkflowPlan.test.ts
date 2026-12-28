// A run whose drawing changes, on the app's real engine and over restarts. No agent may work twice.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { Step } from "@combraton/drawing";
import {
  DrawingRuns,
  NumberedRunEvent,
  RunEngine,
  type RunEvent,
  RunWork,
} from "@combraton/runner";
import { makeShared } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { makeApp } from "./drawingWorkflowTestkit.ts";

type App = Effect.Success<typeof makeApp>;

const reads = (id: string, after: readonly string[], brief = `do ${id}`): Step => ({
  id,
  name: id,
  after,
  kind: "agent",
  agent: "claude",
  brief,
  gives: "A word",
  files: "reads",
});

/** The run of the text that 0.1.0 saved, with these steps after its first one. */
const drawing = ({ input: { workflow } }: App, ...steps: readonly Step[]) => ({
  ...workflow,
  steps: [workflow.steps[0]!, ...steps],
});

const change = (app: App, basedOn: number, ...steps: readonly Step[]) =>
  Effect.flatMap(DrawingRuns, (runs) =>
    runs.changePlan({
      input: app.input,
      workflow: drawing(app, ...steps),
      words: "",
      proposedBy: "person",
      basedOn,
    }),
  );

/** What was saved right before the app stopped, so that nobody was told of it. */
const saveBeforeStop = ({ saved, input: { runId } }: App, event: RunEvent) => {
  const before = saved.get(runId) ?? [];
  const at = "2026-12-28T10:00:00.000Z";
  saved.set(runId, [...before, { number: before.length + 1, at, event }]);
};

const start = ({ input }: App) => Effect.flatMap(DrawingRuns, (runs) => runs.start(input));
const untilStarted = Effect.fnUntraced(function* ({ input }: App, stepId: string) {
  yield* (yield* DrawingRuns).events(input.runId).pipe(
    Stream.takeUntil(({ event }) => event.type === "stepStarted" && event.stepId === stepId),
    Stream.runDrain,
  );
});
/** Until the newest event is an end. */
const untilOver = Effect.fnUntraced(function* ({ input }: App) {
  yield* (yield* DrawingRuns).events(input.runId).pipe(Stream.runDrain);
});
const titles = ({ started }: App) => started.map(({ title }) => title);
const inApp = <E>(
  test: (app: App) => Effect.Effect<void, E, NodeServices.NodeServices | Scope.Scope>,
) => Effect.flatMap(makeApp, test).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe("a changed drawing in the engine", () => {
  it.live("holds after a restart, and goes on after the end over two more", () =>
    inApp(
      Effect.fnUntraced(function* (app) {
        yield* Effect.gen(function* () {
          yield* start(app);
          yield* app.until("stepStarted");
          yield* change(app, 0, reads("new", ["build"]), reads("more", ["new"]));
        }).pipe(Effect.provide(app.layer));
        yield* Effect.gen(function* () {
          yield* start(app);
          yield* Deferred.succeed(app.release, undefined);
          yield* untilOver(app);
        }).pipe(Effect.provide(app.layer));
        expect(titles(app)).toEqual(["Build", "new", "more"]);

        // The app stops between the saved event and the wake, and once more while an agent works.
        const before = app.events();
        const late = Deferred.makeUnsafe<void>();
        app.gates.set("late", late);
        const steps = [reads("new", ["build"]), reads("more", ["new"]), reads("late", ["more"])];
        const workflow = drawing(app, ...steps, reads("last", ["late"]));
        saveBeforeStop(app, { type: "wentOn", workflow, words: "Go on", proposedBy: "person" });
        yield* Effect.andThen(start(app), untilStarted(app, "late")).pipe(
          Effect.provide(app.layer),
        );
        yield* Effect.gen(function* () {
          yield* start(app);
          yield* Deferred.succeed(late, undefined);
          yield* untilOver(app);
        }).pipe(Effect.provide(app.layer));
        expect(app.events().slice(0, before.length)).toEqual(before);
        expect(titles(app)).toEqual(["Build", "new", "more", "late", "last"]);
        expect(app.events().filter(({ type }) => type === "finished")).toHaveLength(2);
      }),
    ),
  );

  it.live("does not start a changed step twice when the app stops while it starts", () =>
    inApp(
      Effect.fnUntraced(function* (app) {
        const isStarted = Deferred.makeUnsafe<void>();
        // The agent of the changed step is at work, and nobody saved that it started.
        const cutOff = app.layerWith((runner) => ({
          ...runner,
          startStep: (step) =>
            step.title === "ask"
              ? runner
                  .startStep(step)
                  .pipe(
                    Effect.andThen(Deferred.succeed(isStarted, undefined)),
                    Effect.andThen(Effect.never),
                  )
              : runner.startStep(step),
        }));
        yield* Effect.gen(function* () {
          yield* start(app);
          yield* app.until("stepStarted");
          // The question becomes an agent with the same id.
          yield* change(app, 0, reads("ask", ["build"], "Ask nobody"));
          yield* Deferred.succeed(app.release, undefined);
          yield* Deferred.await(isStarted);
        }).pipe(Effect.provide(cutOff));
        expect(app.events().at(-1)?.type).toBe("stepStarting");
        yield* Effect.andThen(start(app), untilOver(app)).pipe(Effect.provide(app.layer));
        expect(titles(app)).toEqual(["Build", "ask"]);
        expect(app.started[1]?.brief).toContain("Ask nobody");
      }),
    ),
  );

  it.live("goes on twice after the end of a run that 0.1.0 saved", () =>
    inApp(
      Effect.fnUntraced(function* (app) {
        const read = Schema.decodeUnknownEffect(
          Schema.fromJsonString(Schema.Array(NumberedRunEvent)),
        );
        const old = yield* read(savedEvents);
        app.saved.set(app.input.runId, old);
        yield* Deferred.succeed(app.release, undefined);
        const ask = app.input.workflow.steps[1]!;
        const b = reads("b", ["ask"]);
        yield* Effect.gen(function* () {
          yield* change(app, 0, ask, b);
          yield* untilOver(app);
          yield* change(app, old.length + 1, ask, b, reads("c", ["b"]));
          yield* untilOver(app);
        }).pipe(Effect.provide(app.layer));
        expect(titles(app)).toEqual(["b", "c"]);
        expect(app.saved.get(app.input.runId)?.slice(0, old.length)).toEqual(old);
        // What was said and done before the end reaches the agents after it.
        expect(app.started[0]?.brief).toContain("Mind the owl");
        expect(app.started[0]?.brief).toContain("The list is tidy");
      }),
    ),
  );

  it.live("wakes the newest part when an older one was put to sleep at its very end", () =>
    inApp(
      Effect.fnUntraced(function* (app) {
        const seen: number[] = [];
        const bothAsleep = Deferred.makeUnsafe<void>();
        const isAwake = Deferred.makeUnsafe<void>();
        let isClosed = false;
        const work = Layer.succeed(
          RunWork,
          RunWork.of({
            move: Effect.fnUntraced(function* ({ part = 1 }) {
              seen.push(part);
              if (seen.includes(1) && seen.includes(2)) {
                yield* Deferred.succeed(bothAsleep, undefined);
              }
              if (!isClosed) return "wait" as const;
              if (part === 2) yield* Deferred.succeed(isAwake, undefined);
              return "over" as const;
            }),
            stop: () => Effect.void,
            shared: yield* makeShared,
          }),
        );
        const layer = app.layerWith((runner) => runner, work);
        saveBeforeStop(app, { type: "finished" });
        const { workflow } = app.input;
        saveBeforeStop(app, { type: "wentOn", workflow, words: "", proposedBy: "person" });
        yield* Effect.gen(function* () {
          const engine = yield* RunEngine;
          yield* engine.start(app.input);
          yield* engine.start({ ...app.input, part: 2 });
          yield* Deferred.await(bothAsleep);
        }).pipe(Effect.provide(layer));
        isClosed = true;
        yield* Effect.andThen(start(app), Deferred.await(isAwake)).pipe(Effect.provide(layer));
        expect(seen.slice(2)).toContain(2);
      }),
    ),
  );
});

/** The events of a whole run as 0.1.0 saved them. They must always be readable: never change this. */
const savedEvents = `[{"number":1,"at":"2026-12-27T09:00:00.000Z","event":{"type":"stepStarting","stepId":"build","round":1,"again":false,"filesBefore":{"folder":"/runs/run-1","ref":"point-1"},"chatId":null}},{"number":2,"at":"2026-12-27T09:00:01.000Z","event":{"type":"stepStarted","stepId":"build","round":1,"chatId":"chat-1","brief":"Build it","filesBefore":{"folder":"/runs/run-1","ref":"point-1"}}},{"number":3,"at":"2026-12-27T09:02:00.000Z","event":{"type":"stepEnded","stepId":"build","round":1,"end":{"outcome":"done","result":"The list is tidy","said":"The list is tidy now.","notes":[],"changedFiles":["birds.txt"],"why":null,"reason":null,"verdict":null,"mustChange":null,"cost":null},"savePoint":null}},{"number":4,"at":"2026-12-27T09:02:01.000Z","event":{"type":"stepStarted","stepId":"ask","round":1,"chatId":null,"brief":null,"filesBefore":null}},{"number":5,"at":"2026-12-27T09:02:01.000Z","event":{"type":"asked","requestId":"run-1/ask/1","stepId":"ask"}},{"number":6,"at":"2026-12-27T09:03:00.000Z","event":{"type":"answered","requestId":"run-1/ask/1","stepId":"ask","answer":{"kind":"choose","index":0}}},{"number":7,"at":"2026-12-27T09:03:00.000Z","event":{"type":"finished"}}]`;
