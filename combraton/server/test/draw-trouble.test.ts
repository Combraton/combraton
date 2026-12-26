import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as TestClock from "effect/testing/TestClock";
import { workflow } from "./examples.ts";
import { goal, makeTestPlace, projectId, untilAtWork, watchUntil } from "./testkit.ts";
import { answers, ask, byClaude, drawnWith, good, isDrawn, rowOf, says } from "./drawing-agents.ts";

describe("a drawing that breaks off", () => {
  it.live("has a sentence of its own for each reason", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { startStep, waitForStep } = place.steps;
      const ends = [
        ["signedOut", "Claude Code is signed out. Sign in to it, then let it draw again."],
        [
          "limitReached",
          "Claude Code has reached its usage limit. Let another agent draw, or draw again when the limit is reset.",
        ],
        ["crashed", "Claude Code broke off in the middle of the drawing. Let it draw again."],
      ] as const;
      for (const [why, sentence] of ends) {
        Object.assign(place.steps, {
          waitForStep: (step: Parameters<typeof waitForStep>[0]) =>
            waitForStep(step).pipe(
              Effect.map((end) => ({ ...end, outcome: "failed", why, reason: "Error 4711" })),
            ),
        });
        const work = yield* drawnWith(place, says(good));
        expect(work.state).toBe("couldNotDraw");
        expect(work.problems).toEqual([
          { rule: 0, level: "mustFix", stepId: null, text: sentence },
        ]);
      }
      Object.assign(place.steps, { startStep, waitForStep });
    }).pipe(Effect.scoped),
  );

  it.live.each([
    ["minimax", "signedOut", "MiniMax says: “invalid key”", "Let it draw again after that."],
    [
      "minimax",
      "limitReached",
      "MiniMax says: “resets at 18:00”",
      "Let another agent draw, or draw again later.",
    ],
    ["gemini", "signedOut", "Gemini is signed out. Sign in.", "Let it draw again after that."],
    [
      "gemini",
      "limitReached",
      "Gemini has reached its limit.",
      "Let another agent draw, or draw again later.",
    ],
  ] as const)("gives the reason of %s as in a step: %s", ([agent, why, reason, next]) =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { waitForStep } = place.steps;
      Object.assign(place.steps, {
        waitForStep: (step: Parameters<typeof waitForStep>[0]) =>
          waitForStep(step).pipe(Effect.map((end) => ({ ...end, outcome: "failed", why, reason }))),
      });
      place.agents.answer = answers(place, says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server, { kind: "agent", agent, model: null });
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work.problems[0]?.text).toBe(`${reason} ${next}`);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("says it when the agent cannot start at all", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { RunnerError } = yield* Effect.promise(() => import("@combraton/runner"));
      Object.assign(place.steps, {
        startStep: () =>
          Effect.fail(
            new RunnerError({
              why: "agentFailed",
              message: "Claude Code is not installed on this computer.",
            }),
          ),
      });
      const work = yield* drawnWith(place);
      expect(work.problems).toMatchObject([
        {
          text: "Claude Code is not installed on this computer. Let it draw again, or let another agent draw.",
        },
      ]);
    }).pipe(Effect.scoped),
  );

  it.live("says it when something of ours broke", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      Object.assign(place.folders, { save: () => Effect.die(new Error("a bug")) });
      const work = yield* drawnWith(place, says(good));
      expect(work).toMatchObject({
        state: "couldNotDraw",
        problems: [{ text: "Combraton lost sight of this drawing. Let it draw again." }],
      });
    }).pipe(Effect.scoped),
  );

  it.live("refuses what the agent wants to do, and ends when it asks something in words", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const allowed: boolean[] = [];
      place.agents.answer = (_step, chat) =>
        Effect.gen(function* () {
          const id = yield* chat.ask({
            kind: "permission",
            title: "May I?",
            detail: "npm install",
          });
          allowed.push(yield* chat.allowed(id));
          yield* chat.ask({ kind: "question", title: "Which login?" });
          return yield* Effect.never;
        });
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work.problems[0]?.text).toBe(
            "Claude Code asked something instead of drawing: Which login? Write the answer into your goal, then let it draw again.",
          );
          expect(yield* rowOf(server)).toMatchObject({
            chats: [{ stepId: null, state: "failed", endedAt: expect.any(String) }],
          });
        }),
      );
      expect(allowed).toEqual([false]);
    }).pipe(Effect.scoped),
  );

  it.effect("ends when the agent never answers", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          const shown = yield* Effect.forkChild(watchUntil(server, workId, isDrawn));
          yield* untilAtWork(server);
          const time = yield* Effect.forkChild(
            Effect.forever(TestClock.adjust("1 minute").pipe(Effect.andThen(Effect.yieldNow))),
          );
          const work = yield* Fiber.join(shown);
          yield* Fiber.interrupt(time);
          expect(work.problems[0]?.text).toBe(
            "Claude Code gave no answer for 10 minutes. Let it draw again.",
          );
          const [step] = place.agents.asked;
          const end = yield* place.steps.waitForStep({ key: step!.key, chatId: "chat-1" });
          expect(end.outcome).toBe("stopped");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("says after a restart that it was cut off, and draws again when asked", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      const workId = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const made = yield* ask(server);
          yield* untilAtWork(server);
          return made.workId;
        }),
      );
      place.agents.answer = answers(place, says(good));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const cutOff = yield* watchUntil(server, workId, () => true);
          expect(cutOff).toMatchObject({
            state: "couldNotDraw",
            problems: [
              {
                text: "Combraton was started again while Claude Code was drawing. Let it draw again.",
              },
            ],
          });
          // The app can go on with the chat after its start, and nobody reads that answer.
          const [first] = place.agents.asked;
          const end = yield* place.steps.waitForStep({ key: first!.key, chatId: "chat-1" });
          expect(end.outcome).toBe("stopped");
          yield* server.askForChange({ workId, words: "" });
          const work = yield* watchUntil(server, workId, isDrawn);
          expect(work).toMatchObject({ state: "draft", workflow, problems: [] });
          expect(place.agents.asked[1]).toMatchObject({ model: "claude-haiku-5-5" });
          expect(place.agents.asked[1]?.key).not.toBe(first?.key);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("stops when the person puts the work away", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      place.agents.answer = () => Effect.never;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId } = yield* ask(server);
          yield* untilAtWork(server);
          yield* server.archiveWork({ workId, archived: true });
          const work = yield* watchUntil(server, workId, () => true);
          expect(work.problems[0]?.text).toBe(
            "You stopped Claude Code before the drawing was there. Let it draw again.",
          );
          const end = yield* place.steps.waitForStep({
            key: place.agents.asked[0]!.key,
            chatId: "chat-1",
          });
          expect(end.outcome).toBe("stopped");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is refused at once without a goal, with a huge one, and without git", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const make = (text: string) =>
            Effect.flip(server.createWork({ projectId, goal: text, from: byClaude, chatId: null }));
          expect((yield* make("  ")).message).toBe("There is no goal yet.");
          expect((yield* make("x".repeat(20_001))).message).toBe(
            "This text has 20,001 characters. At most 20,000 fit.",
          );
          yield* fs.remove(`${place.project}/.git`, { recursive: true });
          expect((yield* make(goal)).reason).toBe("notGit");
          expect(yield* rowOf(server)).toBeUndefined();
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
