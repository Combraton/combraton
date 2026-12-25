// A command that is allowed for the run, at bad moments: two answers at once, a stop, a restart.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import {
  DrawingRuns,
  type RunEvent,
  RunLog,
  RunnerError,
  RunWork,
  StepRunner,
  type WholeCommand,
} from "../src/index.ts";
import type { FakeAgent, FakeRequest } from "../src/testing/index.ts";
import { agent, reader } from "./drawings.ts";
import { live, makeMoves, makeRun, provided } from "./run-kit.ts";

const wholeCommand: WholeCommand = {
  command: "npm run db:migrate",
  folder: "/runs/run-1",
  hasReason: false,
};
const title = "May I run this command?";
const wants: FakeRequest = {
  kind: "permission",
  title,
  detail: wholeCommand.command,
  wholeCommand,
};

const asks: FakeAgent = (_, chat) =>
  Effect.map(Effect.flatMap(chat.ask(wants), chat.allowed), (may) => ({ result: `May: ${may}` }));

const idOf = (event: RunEvent) => ("requestId" in event ? event.requestId : "");
const kinds = (events: readonly RunEvent[]) =>
  events.map(({ type }) => type).filter((type) => /permission|allowed/i.test(type));
const forRun = { kind: "allowForRun" } as const;

describe("a command that is allowed for the run", () => {
  live("has one result when two answers come at the same time", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: asks });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked"));
          const answer = (how: typeof forRun | { readonly kind: "refuse" }) =>
            Effect.result(runs.answer({ runId: "run-1", requestId, answer: how }));
          const both = yield* Effect.all([answer({ kind: "refuse" }), answer(forRun)], {
            concurrency: 2,
          });
          expect(both.map(({ _tag }) => _tag)).toEqual(["Success", "Failure"]);
          yield* run.until("finished");
          expect(kinds(run.events())).toEqual(["permissionAsked", "permissionAnswered"]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("is also allowed to an agent beside it that waits for the same", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([reader("a"), reader("b")], { a: asks, b: asks });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked", 2));
          yield* runs.answer({ runId: "run-1", requestId, answer: forRun });
          yield* run.until("finished");
          expect(kinds(run.events())).toEqual([
            "permissionAsked",
            "permissionAsked",
            "permissionAnswered",
            "allowedByItself",
          ]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("is asked in another run, also in the new path of the same work", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], { a: asks, b: asks });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked"));
          yield* runs.answer({ runId: "run-1", requestId, answer: forRun });
          yield* run.until("finished");
          const over = runs.takeBackPermission({ runId: "run-1", requestId });
          expect(yield* Effect.flip(over)).toMatchObject({ why: "notNow" });

          const reused = [{ stepId: "a", result: "Done", said: "", chatId: null }];
          yield* runs.start({ ...run.input, runId: "run-2", reused });
          const [asked] = yield* runs.events("run-2").pipe(
            Stream.filter(({ event }) => /permission|allowed/i.test(event.type)),
            Stream.take(1),
            Stream.runCollect,
          );
          expect(asked?.event).toMatchObject({ type: "permissionAsked", stepId: "b" });
          yield* runs.endRun("run-2");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  const lost = Effect.fail(new RunnerError({ why: "failed", message: "Lost." }));
  const broken = Effect.die("a mistake in our code");
  for (const [how, answer] of [
    ["does not reach the agent", lost],
    ["breaks off", broken],
  ] as const)
    live(`is asked when the yes ${how}, and can be answered then`, () =>
      provided(
        Effect.gen(function* () {
          let answers = 0;
          const twice: FakeAgent = (step, chat) =>
            Effect.andThen(asks(step, chat), asks(step, chat));
          const run = yield* makeRun([agent("a")], { a: twice }, [], (runner) => ({
            ...runner,
            answerRequest: (to) => ((answers += 1) === 2 ? answer : runner.answerRequest(to)),
          }));
          yield* Effect.gen(function* () {
            const runs = yield* DrawingRuns;
            yield* runs.start(run.input);
            const first = idOf(yield* run.until("permissionAsked"));
            yield* runs.answer({ runId: "run-1", requestId: first, answer: forRun });
            const second = idOf(yield* run.until("permissionAsked", 2));
            yield* runs.answer({ runId: "run-1", requestId: second, answer: { kind: "refuse" } });
            yield* run.until("finished");
            expect(kinds(run.events()).slice(2)).toEqual([
              "allowedByItself",
              "permissionAsked",
              "permissionAnswered",
            ]);
          }).pipe(Effect.provide(run.layer));
        }),
      ),
    );

  live("is not allowed by itself in a step that the person has stopped", () =>
    provided(
      Effect.gen(function* () {
        const stopping = Deferred.makeUnsafe<void>();
        const asked = Deferred.makeUnsafe<void>();
        const run = yield* makeRun(
          [agent("a")],
          {
            a: (step, chat) =>
              asks(step, chat).pipe(
                Effect.andThen(Deferred.await(stopping)),
                Effect.andThen(chat.ask(wants)),
                Effect.andThen(Effect.never),
              ),
          },
          [],
          (runner) => ({
            ...runner,
            // An agent that goes on for a moment after the stop.
            stopStep: (step) =>
              Deferred.succeed(stopping, undefined).pipe(
                Effect.andThen(Deferred.await(asked)),
                Effect.andThen(runner.stopStep(step)),
              ),
          }),
        );
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("permissionAsked"));
          yield* runs.answer({ runId: "run-1", requestId, answer: forRun });
          const until = Effect.andThen(
            run.until("permissionAsked", 2),
            Deferred.succeed(asked, undefined),
          );
          yield* Effect.all([runs.stopStep({ runId: "run-1", stepId: "a" }), until], {
            concurrency: 2,
          });
          yield* run.until("paused");
          expect(kinds(run.events())).not.toContain("allowedByItself");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});

/** Events of a step at work in which the person allowed the command for the run, or not. */
const before = (chatId: string, allowed: boolean): readonly RunEvent[] => {
  const files = { folder: "/runs/run-1", ref: "point" };
  const requestId = "from before";
  return [
    { type: "stepStarted", stepId: "a", round: 1, chatId, brief: "b", filesBefore: files },
    {
      type: "permissionAsked",
      requestId,
      stepId: "a",
      chatId,
      title,
      detail: wholeCommand.command,
      wholeCommand,
    },
    { type: "permissionAnswered", requestId, allowed: true, ...(allowed ? { forRun: true } : {}) },
  ];
};

describe("after a restart of the app", () => {
  const known = [
    ["is allowed when the person had allowed it for the run", true, wants, "allowedByItself"],
    ["is asked when it had been allowed once", false, wants, "permissionAsked"],
    [
      "is asked when nobody knows any more whether it is whole",
      true,
      { kind: "permission", title, detail: wholeCommand.command },
      "permissionAsked",
    ],
  ] as const;
  for (const [name, allowed, request, expected] of known) {
    live(`a command that was asked meanwhile ${name}`, () =>
      provided(
        Effect.gen(function* () {
          const seen = Deferred.makeUnsafe<void>();
          const moves = yield* makeMoves([agent("a")], {
            a: (_, chat) =>
              chat
                .ask(request)
                .pipe(Effect.andThen(Deferred.await(seen)), Effect.as({ result: "Did it" })),
          });
          yield* Effect.gen(function* () {
            const { chatId } = yield* (yield* StepRunner).startStep({
              key: "run-1/a/1",
              kind: "agent",
              title: "a",
              agent: "claude",
              brief: "b",
              projectId: "p",
              files: "changes",
              folder: moves.folder,
            });
            moves.save(...before(chatId, allowed));
            const third = (yield* RunLog).follow("run-1").pipe(
              Stream.filter(({ event }) => kinds([event]).length > 0),
              Stream.drop(2),
              Stream.take(1),
              Stream.runCollect,
              Effect.tap(() => Deferred.succeed(seen, undefined)),
            );
            const work = (yield* RunWork).move(moves.input);
            const [found] = yield* Effect.all([third, work], { concurrency: 2 });
            expect(found[0]?.event.type).toBe(expected);
          }).pipe(Effect.provide(moves.layer));
        }),
      ),
    );
  }
});
