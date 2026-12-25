// The person answers what an agent asks in words, through the run and not in its chat.
import { describe, expect } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { type AgentRequest, DrawingRuns, type RunEvent, RunnerError } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const title = "How long should it keep trying?";
const answers = [{ say: "6 hours (Recommended)", about: "Most shops are back" }, { say: "1 hour" }];
const question = { kind: "question", title, answers, canSay: true } as const;
const choose = (index: number) => ({ kind: "choose", index }) as const;

const wonders =
  (asks: typeof question | Omit<typeof question, "canSay"> | { kind: "question"; title: string }) =>
  (...[, chat]: Parameters<FakeAgent>) =>
    chat.ask(asks).pipe(
      Effect.flatMap(chat.answered),
      Effect.map((words) => ({ result: `Takes ${words}` })),
    );

const idOf = (event: RunEvent) => (event.type === "agentAsked" ? event.requestId : "");
const why = <A, R>(work: Effect.Effect<A, RunnerError, R>) =>
  Effect.map(Effect.flip(work), (error) => error.why);

describe("a question of an agent", () => {
  live("gets the first answer word for word, and every later one hears that it is too late", () =>
    provided(
      Effect.gen(function* () {
        const steps = [agent("plan"), agent("build", ["plan"])];
        const run = yield* makeRun(steps, { plan: wonders(question) });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const asked = yield* run.until("agentAsked");
          expect(asked).toMatchObject({ stepId: "plan", title, answers, canSay: true });
          const to = { runId: "run-1", requestId: idOf(asked) };
          for (const answer of [
            { kind: "allow" },
            choose(2),
            { kind: "say", text: " " },
          ] as const) {
            expect(yield* why(runs.answer({ ...to, answer }))).toBe("notFound");
          }
          // Two windows at the same moment.
          const both = [choose(0), choose(1)].map((answer) =>
            Effect.result(runs.answer({ ...to, answer })),
          );
          const [first, second] = yield* Effect.all(both, { concurrency: "unbounded" });
          expect([first?._tag, second?._tag]).toEqual(["Success", "Failure"]);
          expect(second).toMatchObject({
            failure: { why: "notNow", message: "This was answered already." },
          });
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
        const answered = run.events().filter(({ type }) => type === "agentAnswered");
        expect(answered).toMatchObject([{ answer: "6 hours (Recommended)" }]);
        // The agent after it is told once.
        const brief = run.told[1]?.brief ?? "";
        const said = `The person said to the step "plan", which had asked "${title}": 6 hours (Recommended)`;
        expect(brief.split(said)).toHaveLength(2);
        expect(brief.split("The person said")).toHaveLength(2);
      }),
    ),
  );

  live("takes other words only where the agent does, and nothing where it offers no answers", () =>
    provided(
      Effect.gen(function* () {
        const { canSay: _canSay, ...strict } = question;
        const run = yield* makeRun([agent("a"), agent("b", ["a"]), agent("c", ["b"])], {
          a: wonders(question),
          b: wonders(strict),
          c: wonders({ kind: "question", title }),
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const say = { kind: "say", text: " Two days\n" } as const;
          const ask = Effect.fnUntraced(function* (count: number) {
            return { runId: "run-1", requestId: idOf(yield* run.until("agentAsked", count)) };
          });
          yield* runs.answer({ ...(yield* ask(1)), answer: say });
          const second = yield* ask(2);
          expect(yield* why(runs.answer({ ...second, answer: say }))).toBe("notFound");
          yield* runs.answer({ ...second, answer: choose(1) });
          const third = yield* ask(3);
          expect(yield* why(runs.answer({ ...third, answer: say }))).toBe("notFound");
          expect(yield* why(runs.answer({ ...third, answer: choose(0) }))).toBe("notFound");
        }).pipe(Effect.provide(run.layer));
        const ends = run.events().flatMap((one) => (one.type === "stepEnded" ? [one.end] : []));
        expect(ends).toMatchObject([{ result: "Takes Two days" }, { result: "Takes 1 hour" }]);
      }),
    ),
  );

  live("can be answered again when the answer did not arrive, and not once its step is over", () =>
    provided(
      Effect.gen(function* () {
        let tries = 0;
        const lost = new RunnerError({ why: "failed", message: "It was lost." });
        const run = yield* makeRun([agent("a")], { a: wonders(question) }, [], (runner) => ({
          ...runner,
          answerQuestion: (to) =>
            Effect.suspend(() =>
              (tries += 1) === 1 ? Effect.fail(lost) : runner.answerQuestion(to),
            ),
        }));
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = idOf(yield* run.until("agentAsked"));
          const answer = runs.answer({ runId: "run-1", requestId, answer: choose(0) });
          expect(yield* why(answer)).toBe("failed");
          yield* runs.stopStep({ runId: "run-1", stepId: "a" });
          yield* run.until("paused");
          expect(yield* why(answer)).toBe("notNow");
        }).pipe(Effect.provide(run.layer));
        expect(tries).toBe(1);
        expect(run.events()).toContainEqual({
          type: "agentAnswered",
          requestId: expect.any(String),
        });
      }),
    ),
  );

  live("is saved anew when an older version saved it without its answers", () =>
    provided(
      Effect.gen(function* () {
        const goOn = Deferred.makeUnsafe<void>();
        const run = yield* makeRun(
          [agent("a")],
          {
            a: (_, chat) => Effect.as(Effect.andThen(chat.ask(question), Deferred.await(goOn)), {}),
          },
          [],
          (runner) => ({
            ...runner,
            // The first time as that version named it, and then as a restart names it again, twice.
            requests: (step) =>
              Stream.flatMap(runner.requests(step), (request): Stream.Stream<AgentRequest> => {
                if (request.kind !== "question") return Stream.make(request);
                const { answers: _answers, canSay: _canSay, ...old } = request;
                return Stream.make<AgentRequest[]>(old, old, request, request);
              }),
          }),
        );
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          expect(yield* run.until("agentAsked", 2)).toMatchObject({ title, answers, canSay: true });
          yield* Deferred.succeed(goOn, undefined);
          yield* run.until("agentAnswered");
        }).pipe(Effect.provide(run.layer));
        const asked = run.events().filter(({ type }) => type === "agentAsked");
        expect(asked).toHaveLength(2);
        expect(asked[0]).not.toHaveProperty("answers");
      }),
    ),
  );

  live("that was answered in the chat is closed with those words", () =>
    provided(
      Effect.gen(function* () {
        const goOn = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a")], {
          a: Effect.fnUntraced(function* (_, chat) {
            yield* chat.withdraw(yield* chat.ask(question), "1 hour");
            yield* Deferred.await(goOn);
            return { result: "Done" };
          }),
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const answered = yield* run.until("agentAnswered");
          expect(answered).toMatchObject({ answer: "1 hour" });
          const requestId = answered.type === "agentAnswered" ? answered.requestId : "";
          const late = runs.answer({ runId: "run-1", requestId, answer: choose(0) });
          expect(yield* why(late)).toBe("notNow");
          yield* Deferred.succeed(goOn, undefined);
          yield* run.until("finished");
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});
