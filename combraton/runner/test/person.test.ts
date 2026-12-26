// What the person can do with a run.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { DrawingRuns } from "../src/index.ts";
import { agent, check, question } from "./drawings.ts";
import { live, makeRun, provided, put, types } from "./run-kit.ts";

describe("the person", () => {
  live("stops a step, goes on in the same chat, then wants a redo from the files before", () =>
    provided(
      Effect.gen(function* () {
        let tries = 0;
        const wrote = [1, 2, 3].map(() => Deferred.makeUnsafe<void>());
        const run = yield* makeRun([agent("build")], {
          build: Effect.fnUntraced(function* ({ folder }) {
            tries += 1;
            yield* put(folder, `try ${tries}.txt`, "x");
            yield* Deferred.succeed(wrote[tries - 1]!, undefined);
            return tries < 3 ? yield* Effect.never : { result: "Done" };
          }),
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          const stop = Effect.fnUntraced(function* (count: number) {
            yield* run.until("stepStarted", count);
            yield* Deferred.await(wrote[count - 1]!);
            yield* runs.stopStep({ runId: "run-1", stepId: "build" });
            yield* run.until("paused", count);
          });
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          expect(
            yield* Effect.flip(runs.continueRun({ runId: "run-1", redo: false, note: "" })),
          ).toMatchObject({ why: "notNow" });
          yield* stop(1);
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "Go on, please" });
          yield* stop(2);
          expect((yield* run.files).size).toBe(3);
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "From the start" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect([...(yield* run.files).keys()]).toEqual(["birds.txt", "try 3.txt"]);
        const chats = run
          .events()
          .flatMap((event) => (event.type === "stepStarted" ? [event.chatId] : []));
        expect(chats[1]).toBe(chats[0]);
        expect(chats[2]).not.toBe(chats[0]);
        expect(run.told[1]?.brief).toContain("The person said to your step: Go on, please");
        expect(run.told[2]?.brief).toContain("The person said to your step: From the start");
      }),
    ),
  );

  live("is heard by the agent after a crash and by the later steps when they write in a chat", () =>
    provided(
      Effect.gen(function* () {
        let tries = 0;
        const run = yield* makeRun([agent("build"), agent("after", ["build"])], {
          build: Effect.fnUntraced(function* (_step, chat) {
            tries += 1;
            yield* chat.personSays(`Wish ${tries}`);
            return tries === 1 ? yield* Effect.die("crash") : { result: "Done" };
          }),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const [first, second] = run.told.map(({ brief }) => brief.replaceAll(/words-\w+/g, "mark"));
        const words = `# What the person said later\n`;
        expect(first).not.toContain(words);
        expect(second).toContain(
          "\n\nThe person said to your step: Wish 1\n\nWhat this work changed",
        );
        // Nothing else is different.
        const [start, rest] = second!.split(words);
        expect(start + rest!.slice(rest!.indexOf("What this work changed"))).toBe(first);
        const restarted = run.events().find(({ type }) => type === "agentRestarted");
        expect(restarted).toMatchObject({ brief: run.told[1]?.brief });
        const lines = [1, 2].map((wish) => `The person said to the step "build": Wish ${wish}`);
        expect(run.told.at(-1)?.brief).toContain(lines.join("\n\n"));
      }),
    ),
  );

  live("stops a check, and ends a run whose agent works", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([check("wait", [], "sleep 30"), agent("build", ["wait"])], {
          build: () => Effect.never,
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          yield* runs.stopStep({ runId: "run-1", stepId: "wait" });
          expect(yield* run.until("paused")).toMatchObject({ why: "youStopped" });
          expect(yield* run.until("checkEnded")).toMatchObject({ exitCode: null });
          // To go on is to go on without this check.
          yield* runs.continueRun({ runId: "run-1", redo: false, note: "" });
          expect(yield* run.until("stepStarted", 2)).toMatchObject({ stepId: "build" });
          yield* runs.endRun("run-1");
          expect(yield* Effect.flip(runs.endRun("run-1"))).toMatchObject({ why: "notNow" });
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events()).at(-1)).toBe("ended");
        expect(run.events()).toContainEqual(
          expect.objectContaining({ end: expect.objectContaining({ why: "youStopped" }) }),
        );
      }),
    ),
  );

  live("answers a question once, and may send the work back with it", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("build"), question("ask", ["build"])]);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const ask = Effect.fnUntraced(function* (count: number) {
            const asked = yield* run.until("asked", count);
            return { runId: "run-1", requestId: asked.type === "asked" ? asked.requestId : "" };
          });
          const back = { kind: "sendBack", note: "With an owl" } as const;
          const first = yield* ask(1);
          expect(
            yield* Effect.flip(runs.answer({ ...first, answer: { kind: "allow" } })),
          ).toMatchObject({ why: "notFound" });
          yield* runs.answer({ ...first, answer: back });
          expect(yield* Effect.flip(runs.answer({ ...first, answer: back }))).toMatchObject({
            why: "notNow",
          });
          yield* runs.answer({ ...(yield* ask(2)), answer: { kind: "choose", index: 1 } });
          yield* run.until("ended");
        }).pipe(Effect.provide(run.layer));
        expect(run.told[1]?.brief).toContain("With an owl");
      }),
    ),
  );

  live("answers a permission, and one that nobody answered is closed with the step", () =>
    provided(
      Effect.gen(function* () {
        const seen = Deferred.makeUnsafe<void>();
        const wants = { kind: "permission", title: "May I?", detail: "rm x" } as const;
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {
          a: Effect.fnUntraced(function* (_, chat) {
            const id = yield* chat.ask(wants);
            return { result: (yield* chat.allowed(id)) ? "Was allowed" : "Was refused" };
          }),
          b: (_, chat) =>
            chat
              .ask(wants)
              .pipe(Effect.andThen(Deferred.await(seen)), Effect.as({ result: "Did without" })),
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const asked = yield* run.until("permissionAsked");
          expect(asked).toMatchObject({ stepId: "a", title: "May I?", detail: "rm x" });
          const requestId = asked.type === "permissionAsked" ? asked.requestId : "";
          yield* runs.answer({ runId: "run-1", requestId, answer: { kind: "allow" } });
          yield* run.until("permissionAsked", 2);
          yield* Deferred.succeed(seen, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const answers = run.events().filter(({ type }) => type === "permissionAnswered");
        expect(answers).toMatchObject([{ allowed: true }, { allowed: null }]);
        expect(run.events()).toContainEqual(
          expect.objectContaining({ end: expect.objectContaining({ result: "Was allowed" }) }),
        );
      }),
    ),
  );

  live("runs a check that was stopped again with a redo", () =>
    provided(
      Effect.gen(function* () {
        const command = "test -f again.txt || sleep 30";
        const run = yield* makeRun([check("wait", [], command)]);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          yield* runs.stopStep({ runId: "run-1", stepId: "wait" });
          yield* run.until("paused");
          yield* put(run.folder, "again.txt", "");
          yield* runs.continueRun({ runId: "run-1", redo: true, note: "" });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        expect(run.events().filter(({ type }) => type === "checkEnded")).toMatchObject([
          { exitCode: null },
          { exitCode: 0 },
        ]);
      }),
    ),
  );
});

describe("the end by the person", () => {
  live("works before the first event, and stops an agent that was just starting", () =>
    provided(
      Effect.gen(function* () {
        const starting = Deferred.makeUnsafe<void>();
        const goOn = Deferred.makeUnsafe<void>();
        const stopped = Deferred.makeUnsafe<void>();
        const slow = yield* makeRun([agent("a")], { a: () => Effect.never }, [], (runner) => ({
          ...runner,
          startStep: (step) =>
            Deferred.succeed(starting, undefined).pipe(
              Effect.andThen(Deferred.await(goOn)),
              Effect.andThen(runner.startStep(step)),
            ),
          stopStep: (step) =>
            Effect.tap(runner.stopStep(step), () => Deferred.succeed(stopped, undefined)),
        }));
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(slow.input);
          yield* Deferred.await(starting);
          yield* runs.endRun("run-1");
          expect(types(slow.events())).toEqual(["ended"]);
          yield* Deferred.succeed(goOn, undefined);
          yield* Deferred.await(stopped);
        }).pipe(Effect.provide(slow.layer));
        expect(types(slow.events())).toEqual(["ended"]);
      }),
    ),
  );

  live("also counts when it comes before the start", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")]);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.endRun("run-1");
          yield* runs.start(run.input);
          expect(yield* Effect.flip(runs.endRun("run-1"))).toMatchObject({ why: "notNow" });
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events())).toEqual(["ended"]);
        expect(run.told).toEqual([]);
      }),
    ),
  );

  live("does not wait long for an agent that does not stop", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: () => Effect.never }, [], (runner) => ({
          ...runner,
          stopStep: () => Effect.never,
        }));
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          yield* runs.endRun("run-1").pipe(Effect.timeout("6 seconds"));
        }).pipe(Effect.provide(run.layer));
        expect(types(run.events())).toEqual(["stepStarted a", "ended"]);
      }),
    ),
  );
});
