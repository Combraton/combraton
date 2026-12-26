// A command that is allowed for the run, when the person stops a step or an answer never arrives.
import { describe, expect, it } from "@effect/vitest";
import type * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import { DrawingRuns, type RunEvent, RunLog } from "../src/index.ts";
import { allowByItself } from "../src/permissions.ts";
import {
  type FakeAgent,
  type FakeRequest,
  layerFakeStepRunner,
  layerRunLogInMemory,
  makeShared,
} from "../src/testing/index.ts";
import { agent, numbered, reader } from "./drawings.ts";
import { live, makeRun, provided, type Runner } from "./run-kit.ts";

const wholeCommand = { command: "npm run db:migrate", folder: "/runs/run-1", hasReason: false };
const wants: FakeRequest = {
  kind: "permission",
  title: "May I run this command?",
  detail: wholeCommand.command,
  wholeCommand,
};
const asks: FakeAgent = (_, chat) =>
  Effect.map(Effect.flatMap(chat.ask(wants), chat.allowed), (may) => ({ result: `May: ${may}` }));
const twice: FakeAgent = (step, chat) => Effect.andThen(asks(step, chat), asks(step, chat));

const idOf = (event: RunEvent) => ("requestId" in event ? event.requestId : "");
const kinds = (events: readonly RunEvent[]) =>
  events.map(({ type }) => type).filter((type) => /permission|allowed/i.test(type));
const forRun = { kind: "allowForRun" } as const;

/** A runner that takes the first answer, and never says whether a later one arrived. */
const answersOnce = () => {
  let answers = 0;
  return (runner: Runner): Runner => ({
    ...runner,
    answerRequest: (to) => ((answers += 1) === 1 ? runner.answerRequest(to) : Effect.never),
  });
};

/** A run in which the command is allowed, and the next yes by itself hangs. */
const makeHanging = Effect.fnUntraced(function* () {
  const run = yield* makeRun([agent("a")], { a: twice }, [], answersOnce());
  const begin = Effect.gen(function* () {
    const runs = yield* DrawingRuns;
    yield* runs.start(run.input);
    const requestId = idOf(yield* run.until("permissionAsked"));
    yield* runs.answer({ runId: "run-1", requestId, answer: forRun });
    yield* run.until("allowedByItself");
    return { runs, requestId };
  });
  return { run, begin };
});

describe("a step that the person has stopped", () => {
  live("gets no yes when the same command is allowed in a step beside it", () =>
    provided(
      Effect.gen(function* () {
        const stopping = Deferred.makeUnsafe<void>();
        const allowed = Deferred.makeUnsafe<void>();
        const given: string[] = [];
        const run = yield* makeRun(
          [reader("a"), reader("b")],
          { a: asks, b: asks },
          [],
          (runner) => ({
            ...runner,
            answerRequest: (to) =>
              Effect.andThen(
                Effect.sync(() => given.push(to.step.key)),
                runner.answerRequest(to),
              ),
            // An agent that is slow to stop.
            stopStep: (step) =>
              Deferred.succeed(stopping, undefined).pipe(
                Effect.andThen(Deferred.await(allowed)),
                Effect.andThen(runner.stopStep(step)),
              ),
          }),
        );
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("permissionAsked", 2);
          const requestId = idOf(
            run.events().find((event) => event.type === "permissionAsked" && event.stepId === "a")!,
          );
          const allow = Deferred.await(stopping).pipe(
            Effect.andThen(runs.answer({ runId: "run-1", requestId, answer: forRun })),
            Effect.andThen(Deferred.succeed(allowed, undefined)),
          );
          yield* Effect.all([runs.stopStep({ runId: "run-1", stepId: "b" }), allow], {
            concurrency: 2,
          });
          yield* run.until("paused");
          expect(given).toEqual(["run-1/a/1"]);
          expect(kinds(run.events())).not.toContain("allowedByItself");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});

describe("while a yes by itself does not arrive", () => {
  live("the person can take the command back and stop the step", () =>
    provided(
      Effect.gen(function* () {
        const { run, begin } = yield* makeHanging();
        yield* Effect.gen(function* () {
          const { runs, requestId } = yield* begin;
          yield* runs.takeBackPermission({ runId: "run-1", requestId });
          yield* runs.stopStep({ runId: "run-1", stepId: "a" });
          yield* run.until("paused");
          expect(run.events().map(({ type }) => type)).toContain("stepEnded");
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "" });
          yield* runs.endRun("run-1");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("the person can end the run, and answer in another run", () =>
    provided(
      Effect.gen(function* () {
        const { run, begin } = yield* makeHanging();
        yield* Effect.gen(function* () {
          const { runs } = yield* begin;
          const other = runs.answer({ runId: "run-2", requestId: "none", answer: forRun });
          expect(yield* Effect.flip(other)).toMatchObject({ why: "notFound" });
          yield* runs.endRun("run-1");
          expect(run.events().at(-1)).toEqual({ type: "ended" });
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  it.effect("the person is asked after a while", () =>
    provided(
      Effect.gen(function* () {
        const { run, begin } = yield* makeHanging();
        yield* Effect.gen(function* () {
          yield* begin;
          yield* TestClock.adjust("10 seconds");
          const again = idOf(yield* run.until("permissionAsked", 2));
          expect(kinds(run.events()).slice(1)).toEqual([
            "permissionAnswered",
            "allowedByItself",
            "permissionAsked",
          ]);
          expect(idOf(run.events().find(({ type }) => type === "allowedByItself")!)).toBe(again);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});

describe("a yes by itself that never arrived", () => {
  live("asks nobody when the person has answered in the chat meanwhile", () =>
    provided(
      Effect.gen(function* () {
        const onItsWay = Deferred.makeUnsafe<void>();
        const withdrawn = Deferred.makeUnsafe<void>();
        const answersInChat: FakeAgent = Effect.fnUntraced(function* (step, chat) {
          yield* asks(step, chat);
          const requestId = yield* chat.ask(wants);
          yield* Deferred.await(onItsWay);
          yield* chat.withdraw(requestId);
          yield* Deferred.succeed(withdrawn, undefined);
          return yield* Effect.never;
        });
        const run = yield* makeRun([agent("a")], { a: answersInChat }, [], (runner) => {
          let answers = 0;
          return {
            ...runner,
            answerRequest: (to) =>
              (answers += 1) === 1
                ? runner.answerRequest(to)
                : Deferred.succeed(onItsWay, undefined).pipe(
                    Effect.andThen(Deferred.await(withdrawn)),
                    Effect.andThen(runner.answerRequest(to)),
                  ),
          };
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked"));
          yield* runs.answer({ runId: "run-1", requestId, answer: forRun });
          const yes = yield* run.until("allowedByItself");
          // It says that this yes was not the answer, and opens no question.
          const last = yield* run.until("permissionAnswered", 2);
          expect(last).toMatchObject({ requestId: idOf(yes), allowed: null });
          expect(kinds(run.events()).filter((type) => type === "permissionAsked")).toHaveLength(1);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  it.effect("is not asked for any more when its step has ended meanwhile", () =>
    provided(
      Effect.gen(function* () {
        const { run, begin } = yield* makeHanging();
        yield* Effect.gen(function* () {
          const { runs } = yield* begin;
          yield* runs.stopStep({ runId: "run-1", stepId: "a" });
          yield* run.until("paused");
          yield* TestClock.adjust("10 seconds");
          expect(run.events().at(-1)).toMatchObject({ type: "paused" });
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});

describe("a command that is taken back at the moment of a yes", () => {
  it.effect("is allowed before that, and never after it", () =>
    provided(
      Effect.gen(function* () {
        const asked = { type: "permissionAsked", stepId: "a", chatId: "chat-1", ...wants } as const;
        const allowed: readonly RunEvent[] = [
          { ...asked, requestId: "1" },
          { type: "permissionAnswered", requestId: "1", allowed: true, forRun: true },
        ];
        const saved = new Map([["run-1", numbered(allowed)]]);
        const reading = Deferred.makeUnsafe<void>();
        const goOn = Deferred.makeUnsafe<void>();
        const slowly = (log: Context.Service.Shape<typeof RunLog>) => ({
          ...log,
          read: (runId: string) =>
            log.read(runId).pipe(
              Effect.tap(() => Deferred.succeed(reading, undefined)),
              Effect.tap(() => Deferred.await(goOn)),
            ),
        });
        const layer = Layer.merge(
          Layer.effect(RunLog, Effect.map(RunLog, slowly)).pipe(
            Layer.provide(layerRunLogInMemory(saved)),
          ),
          layerFakeStepRunner(() => Effect.succeed({})),
        );
        yield* Effect.gen(function* () {
          const shared = yield* makeShared;
          shared.stops.set("run-1/a", Deferred.makeUnsafe());
          const step = { key: "run-1/a/1", chatId: "chat-1" };
          const again = { ...asked, requestId: "2" };
          const yes = yield* Effect.forkChild(allowByItself(shared, "run-1", step, again));
          yield* Deferred.await(reading);
          const back = { type: "permissionTakenBack", requestId: "1" } as const;
          const takeBack = shared.decisions("run-1")((yield* RunLog).append("run-1", [back]));
          const takenBack = yield* Effect.forkChild(takeBack);
          yield* Effect.yieldNow;
          yield* Deferred.succeed(goOn, undefined);
          expect(yield* Fiber.join(yes)).toBe(true);
          yield* Fiber.join(takenBack);
          const events = saved.get("run-1")?.map(({ event }) => event) ?? [];
          expect(kinds(events).slice(2)).toEqual(["allowedByItself", "permissionTakenBack"]);
        }).pipe(Effect.provide(layer));
      }),
    ),
  );
});

describe("while an answer of the person does not arrive", () => {
  it.effect("it fails after a while, and the request can be answered again", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: asks }, [], (runner) => {
          let answers = 0;
          return {
            ...runner,
            answerRequest: (to) => ((answers += 1) === 1 ? Effect.never : runner.answerRequest(to)),
          };
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked"));
          const answer = (kind: "allow" | "refuse") =>
            runs.answer({ runId: "run-1", requestId, answer: { kind } });
          const first = yield* Effect.forkChild(Effect.flip(answer("allow")));
          yield* TestClock.adjust("10 seconds");
          expect(yield* Fiber.join(first)).toMatchObject({ why: "failed" });
          expect(kinds(run.events())).toEqual(["permissionAsked"]);
          yield* answer("refuse");
          yield* run.until("finished");
          expect(run.events().at(-2)).toMatchObject({ end: { result: "May: false" } });
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});
