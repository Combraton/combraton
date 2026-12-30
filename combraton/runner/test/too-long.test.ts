// A step that would be told more than the app takes. It waits for the person before its agent starts.
import type { AgentStep } from "@combraton/drawing";
import { EnvironmentId, MessageId, ThreadId } from "@combraton-base/contracts";
import { serializeAssistantCitation } from "@combraton-base/shared/assistantCitations";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DrawingRuns, type RunEvent, type RunInput, RunWork } from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { whyTooLong } from "../src/too-long.ts";
import { agent, check, reader, runOf } from "./drawings.ts";
import { change } from "./plan-kit.ts";
import { live, makeMoves, makeRun, provided, types } from "./run-kit.ts";

const told = (brief: string, id = "a"): AgentStep => ({ ...agent(id), brief });
const isPause = (event: RunEvent) => event.type === "paused";
const pauseIn = (events: readonly RunEvent[]) => events.find(isPause);

describe("a step that would be told too much", () => {
  live("starts no agent, says why, and goes on once its text is shorter", () =>
    provided(
      Effect.gen(function* () {
        const {
          input,
          layer,
          told: starts,
          events,
          until,
        } = yield* makeRun([told("w".repeat(130_000))]);
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(input);
          yield* until("paused");
          expect(starts).toEqual([]);
          // Without "stepStarting" too: only a step that has not begun can get another text.
          expect(events().map(({ type }) => type)).toEqual(["paused"]);
          const what = { stepId: "a", why: "agentFailed", isTooLong: true };
          expect(pauseIn(events())).toMatchObject(what);
          expect(pauseIn(events())).toHaveProperty(
            "text",
            expect.stringMatching(
              /^“a” did not start\. What it would be told has 13\d,\d{3} letters, and at most 120,000 fit\. The longest part that you can shorten is its own text, with 130,000 letters\. Ask for a shorter one in the chat of this workflow, press Apply, and then Continue\.$/,
            ),
          );
          // Nothing is shorter yet, so it says the same once more.
          yield* runs.continueRun({ runId: input.runId, redo: false, note: "" });
          yield* until("paused", 2);
          expect(starts).toEqual([]);
          yield* change(input, [told("Tidy it")]);
          yield* runs.continueRun({ runId: input.runId, redo: false, note: "" });
          yield* until("finished");
          expect(starts.map(({ brief }) => brief.includes("Tidy it"))).toEqual([true]);
        }).pipe(Effect.provide(layer));
      }),
    ),
  );

  live("stops nothing beside it: the other one that reads comes to its end", () =>
    provided(
      Effect.gen(function* () {
        const long = { ...reader("a"), brief: "w".repeat(130_000) };
        const { input, layer, events, until } = yield* makeRun([long, reader("b")]);
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(input);
          yield* until("stepEnded");
          yield* until("paused");
          expect(types(events()).toSorted()).toEqual(["paused a", "stepEnded b", "stepStarted b"]);
        }).pipe(Effect.provide(layer));
      }),
    ),
  );

  live("is not asked anything when its agent was announced before a stop of the app", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([told("w".repeat(130_000))]);
        // The app takes the start with this name once. So the agent may be at work with a shorter message.
        const filesBefore = { folder: moves.folder, ref: "none" };
        const about = { stepId: "a", round: 1, again: false, chatId: null };
        moves.save({ type: "stepStarting", ...about, filesBefore });
        yield* Effect.flatMap(RunWork, ({ move }) => move(moves.input)).pipe(
          Effect.provide(moves.layer),
        );
        expect(types(moves.events())).toEqual(["stepStarted a", "stepEnded a"]);
      }),
    ),
  );

  live("waits too when only the second agent after a crash would be told too much", () =>
    provided(
      Effect.gen(function* () {
        const crashes: FakeAgent = (_, chat) =>
          Effect.andThen(chat.personSays("p".repeat(125_000)), Effect.die("crash"));
        const {
          input,
          layer,
          told: starts,
          events,
          until,
        } = yield* makeRun([agent("a")], {
          a: crashes,
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(input);
          yield* until("paused");
          expect(starts).toHaveLength(1);
          const what = { stepId: "a", why: "agentFailed", isTooLong: true };
          expect(pauseIn(events())).toMatchObject(what);
          expect(events().some(({ type }) => type === "agentRestarted")).toBe(false);
        }).pipe(Effect.provide(layer));
      }),
    ),
  );
});

describe("what a person is told about it", () => {
  const sentence = (
    message: string,
    how: { readonly input?: Partial<RunInput>; readonly text?: string; readonly begun?: boolean },
  ) => {
    const step = told(how.text ?? "do a");
    const input = runOf([step, check("t", ["a"], "npm test")], [], how.input);
    return whyTooLong({ input, step, begun: how.begun ?? false }, message);
  };

  it("nothing up to 120,000 letters, and one more is too long", () => {
    expect(sentence("w".repeat(120_000), {})).toBeNull();
    expect(sentence("w".repeat(120_001), {})).toContain("has 120,001 letters");
  });

  // The app writes a quote from a chat out before it counts, and that can be longer or shorter.
  it.each([
    ["a short one is longer then", "Yes", 119_990, false],
    ["one with many special letters is shorter then", "é".repeat(900), 122_000, true],
  ])("counts a quote as the app sends it: %s", (_, text, length, fits) => {
    const quote = serializeAssistantCitation({
      version: 1,
      environmentId: EnvironmentId.make("here"),
      threadId: ThreadId.make("chat"),
      messageId: MessageId.make("message"),
      text,
      start: 0,
      end: text.length,
      prefix: "",
      suffix: "",
    });
    const message = `${quote}${"w".repeat(length - quote.length)}`;
    expect(sentence(message, {}) === null).toBe(fits);
  });

  const tooLong = "w".repeat(125_000);
  it.each([
    [
      "the goal, which stays in this run",
      { input: { goal: "g".repeat(19_000) } },
      "The longest part that you can shorten is the goal, with 19,000 letters. It stays as it is in this run. End the run, choose “Copy with a new goal”, and shorten it there.",
    ],
    [
      "its own text when the step has begun, because nobody can change it any more",
      { text: "t".repeat(30_000), begun: true },
      "The longest part that you can shorten is its own text, with 30,000 letters. It stays as it is in this run. End the run, choose “Copy with a new goal”, and shorten it there.",
    ],
    [
      "its own text when that is enough, also beside a longer goal: only that can change here",
      { text: "t".repeat(6000), input: { goal: "g".repeat(19_000) } },
      "Its own text has 6,000 letters. Ask for a shorter one in the chat of this workflow, press Apply, and then Continue.",
    ],
    [
      "that neither is enough",
      { text: "t".repeat(2000), input: { goal: "g".repeat(2000) } },
      "A shorter text of the step and a shorter goal are not enough for that. End the run and start the work again.",
    ],
  ] as const)("names %s", (_, how, says) => {
    expect(sentence(tooLong, how)).toBe(
      `“a” did not start. What it would be told has 125,000 letters, and at most 120,000 fit. ${says}`,
    );
  });
});
