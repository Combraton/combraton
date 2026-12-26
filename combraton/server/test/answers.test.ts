// Questions and their answers: what the person may answer, and what the page shows of it.
import type { RequestAnswer } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { reusedSteps } from "../src/from-first-path.ts";
import { linesOf } from "../src/run-log.ts";
import { progressOf, runView } from "../src/view.ts";
import {
  allowsForRun,
  asks,
  asksForCommand,
  ended,
  numbered,
  permission,
  proved,
  runRecord,
  started,
  workflow,
} from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

const says = (text: string): RunEvent => ({
  type: "answered",
  requestId: "request-2",
  stepId: "decide",
  answer: { kind: "say", text },
});
const about = { stepId: "build", chatId: "chat-build" };
const question = {
  ...about,
  requestId: "words",
  title: "Which time zone?",
  answers: [{ say: "UTC (Recommended)", about: "It never jumps." }, { say: "The shop's" }],
  canSay: true,
};
const wonders: RunEvent = { type: "agentAsked", ...question };

// The question in the middle: Codex works on after it.
const [build, , , decide] = workflow.steps;
if (build?.kind !== "agent" || decide?.kind !== "question") throw new Error("Other steps.");
const asksFirst = {
  ...workflow,
  steps: [
    { ...decide, after: [] },
    { ...build, after: ["decide"] },
  ],
  loops: [],
};
const { plan } = runRecord();
const early = runRecord({ plan: { ...plan, workflow: asksFirst } });
const inTheMiddle = [started("decide"), asks];

describe("a question of the drawing", () => {
  it("takes other words only where a step comes after it", () => {
    const last = runView(runRecord(), numbered([...proved, started("decide"), asks]));
    expect(last.requests[0]).not.toHaveProperty("canSay");
    expect(runView(early, numbered(inTheMiddle)).requests).toMatchObject([
      { kind: "question", canSay: true },
    ]);
  });

  it("goes on with these words, also when they are those of the answer that ends", () => {
    const events = numbered([...inTheMiddle, says("Stop here"), started("build")]);
    const view = runView(early, events);
    expect(view.steps[0]).toMatchObject({ state: "done", line: "You said “Stop here”." });
    expect([view.state, view.now]).toEqual(["running", "Codex is working on “Mend the login”."]);
    expect(linesOf(early, events).map(({ event }) => event)).toContainEqual({
      type: "answered",
      stepId: "decide",
      text: "Stop here",
    });
    const kept = reusedSteps(early, progressOf(early, events).progress, events, ["decide"]);
    expect(kept).toMatchObject([{ stepId: "decide", result: "Stop here" }]);
  });
});

describe("what the person answered to agents", () => {
  const answeredIn = (...events: readonly RunEvent[]) =>
    runView(runRecord(), numbered([started("build"), ...events])).answered;

  it("stays with the run, the oldest first", () => {
    const no: RunEvent = { type: "permissionAnswered", requestId: "request-1", allowed: false };
    const title = "Codex wants to run a command";
    const one = { stepId: "build", title, detail: "npm install" };
    expect(
      answeredIn(
        permission,
        no,
        wonders,
        { type: "agentAnswered", requestId: "words", answer: "The shop's" },
        asksForCommand("request-3"),
        allowsForRun("request-3"),
        ended("build"),
      ),
    ).toEqual([
      { ...one, requestId: "request-1", answer: "Not allowed" },
      { requestId: "words", stepId: "build", title: "Which time zone?", answer: "The shop's" },
      { ...one, requestId: "request-3", answer: "Allowed for this run" },
    ]);
  });

  it("is nothing when nobody knows an answer", () => {
    expect(
      answeredIn(
        permission,
        { type: "permissionAnswered", requestId: "request-1", allowed: null },
        wonders,
        { type: "agentAnswered", requestId: "words" },
      ),
    ).toBeUndefined();
  });
});

describe("answers from the page", () => {
  it.live("to an agent are handed on only when it offers them", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const { canSay: _canSay, ...strict } = { ...question, requestId: "strict" };
          const both = [started("build"), wonders, { type: "agentAsked", ...strict } as const];
          yield* pushAll(place, runId, both);
          const work = yield* watchUntil(
            server,
            workId,
            ({ runs }) => runs[0]?.requests.length === 2,
          );
          expect(work.runs[0]?.requests[0]).toEqual({ kind: "agentQuestion", ...question });
          const to = (requestId: string, answer: RequestAnswer) => ({ runId, requestId, answer });
          const wrong = [
            to("words", { kind: "choose", index: 2 }),
            to("words", { kind: "say", text: " " }),
            to("words", { kind: "sendBack", note: "No" }),
            to("words", { kind: "allow" }),
            to("strict", { kind: "say", text: "Mars" }),
          ];
          for (const answer of wrong) {
            const { reason } = yield* Effect.flip(server.answer(answer));
            expect([answer.answer, reason]).toEqual([answer.answer, "wrongInput"]);
          }
          const right = [
            to("words", { kind: "say", text: "Mars" }),
            to("strict", { kind: "choose", index: 0 }),
            // The words of a ready answer are that answer, also where no others are taken.
            to("strict", { kind: "choose", index: 1 }),
          ];
          const given = [...right.slice(0, 2), to("strict", { kind: "say", text: "the SHOP'S. " })];
          for (const answer of given) yield* server.answer(answer);
          const orders = (yield* place.runner.orders).slice(1);
          expect(orders).toEqual(right.map((input) => ({ order: "answer", input })));

          yield* pushAll(place, runId, [
            { type: "agentAnswered", requestId: "words", answer: "Mars" },
          ]);
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.requests.length === 1);
          const late = yield* Effect.flip(server.answer(right[0]!));
          expect([late.reason, late.message]).toEqual([
            "notNow",
            "This was answered already, or nobody asks it any more.",
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
