// What the log of a run is told besides the lines of its chats.
import { MOST_OUTPUT, type RunEvent } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { chatsOf, linesOf } from "../src/run-log.ts";
import {
  allowedAgain,
  allowsForRun,
  answers,
  asks,
  asksForCommand,
  checked,
  ended,
  failedOnce,
  numbered,
  paused,
  permission,
  proved,
  runRecord,
  sentBack,
  started,
} from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

const told = (...events: readonly RunEvent[]) =>
  linesOf(runRecord(), numbered(events)).map(({ event }) => event);
const at = (minute: number) => `2026-12-24T10:0${minute}:00.000Z`;

describe("the log of a run", () => {
  it("tells how a check ended, how long it took and the end of what it printed", () => {
    const [check] = linesOf(runRecord(), numbered([started("tests"), checked(1, "38\nfailed\n")]));
    expect(check).toEqual({
      number: 2,
      at: at(2),
      event: {
        type: "check",
        stepId: "tests",
        round: 1,
        command: "npm test",
        exitCode: 1,
        line: "Failed with exit code 1.",
        milliseconds: 60_000,
        output: "38\nfailed",
        missing: 0,
        cutOff: false,
      },
    });
    const long = Array.from({ length: 90 }, (_, line) => `line ${line}`).join("\n");
    const [after] = told(started("tests"), checked(0, long));
    expect(after?.type === "check" && after.output.split("\n")).toHaveLength(40);
    expect(after?.type === "check" && after.output.endsWith("line 89")).toBe(true);
    // The numbers may stand in what is left out here, so the sentence is made of the whole output.
    const [counted] = told(started("tests"), checked(1, `Tests  2 failed | 36 passed\n${long}`));
    expect(counted).toMatchObject({ line: "2 of 38 tests failed.", missing: 51 });
    // Who shows or searches it has to say how much is not there.
    expect(after).toMatchObject({ missing: 50, cutOff: false });
    const [most] = told(started("tests"), checked(0, "x".repeat(MOST_OUTPUT)));
    expect(most).toMatchObject({ missing: 0, cutOff: true });
  });

  it("hides a key before it cuts the output, so that no half of one is left", () => {
    const begins = "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG\n";
    const rest = Array.from({ length: 45 }, () => "qLmNoPq==").join("\n");
    const key = `${begins}${rest}\n-----END PRIVATE KEY-----`;
    const [after] = told(started("tests"), checked(1, `${key}\nfailed`));
    expect(after).toMatchObject({ type: "check", output: "[hidden]\nfailed" });
  });

  it("sends the whole output of a check that ran again in the same round", () => {
    // `stepDetails` could bring only the output of the last one.
    const long = Array.from({ length: 90 }, (_, line) => `line ${line}`).join("\n");
    const [first, last] = told(started("tests"), checked(1, long), checked(0, long));
    expect(first).toMatchObject({ output: long, missing: 0 });
    expect(last).toMatchObject({ missing: 50 });
  });

  it("tells why a later round of an agent began, and that a check runs again after it", () => {
    const again = [...failedOnce, sentBack("tests", 2), started("build", 2), ended("build", {}, 2)];
    const reason = { by: "check", name: "Login tests", why: "npm test" };
    expect(told(...again, started("tests", 2)).filter(({ type }) => type === "round")).toEqual([
      { type: "round", stepId: "build", round: 2, reasons: [reason] },
      { type: "round", stepId: "tests", round: 2, reasons: [] },
    ]);
  });

  it("does not say that something was sent back when the person let a step begin anew", () => {
    const redo: RunEvent = { type: "continued", stepId: "tests", redo: true, note: "Try again" };
    expect(told(started("tests"), checked(1), paused("checkFailed", "tests"), redo)).toMatchObject([
      { type: "check" },
      { type: "paused", stepId: "tests", text: "This is why.", byYou: false },
      { type: "continued", stepId: "tests", redo: true, note: "Try again" },
    ]);
    expect(told(started("tests"), checked(1), redo, started("tests", 2))).toHaveLength(2);
    expect(told(paused("youStopped", "build"))).toMatchObject([{ type: "paused", byYou: true }]);
  });

  it("tells the end of a run once, and not also as a pause of the step it stopped", () => {
    const cut = [started("build"), paused("runEnded", "build")];
    expect(told(...cut, { type: "ended" })).toEqual([{ type: "ended" }]);
  });

  it("tells what the drawing asked and what the person answered", () => {
    expect(told(asks, answers(0))).toEqual([
      { type: "asked", stepId: "decide", text: "Keep this work?" },
      { type: "answered", stepId: "decide", text: "Keep it" },
    ]);
    const back = { kind: "sendBack", note: "Shorter." } as const;
    expect(
      told({ type: "answered", requestId: "request-2", stepId: "decide", answer: back }),
    ).toEqual([{ type: "answered", stepId: "decide", text: "Sent it back: Shorter." }]);
  });

  it("tells what the person said to a permission, and nothing when nobody answered it", () => {
    const say = (allowed: boolean | null): RunEvent => ({
      type: "permissionAnswered",
      requestId: "request-1",
      allowed,
    });
    const answered = { type: "answered", stepId: "build" };
    expect(told(permission, say(true))).toEqual([{ ...answered, text: "Allowed: npm install" }]);
    expect(told(permission, say(false))).toEqual([
      { ...answered, text: "Did not allow: npm install" },
    ]);
    expect(told(permission, say(null))).toEqual([]);
  });

  it("tells what more was allowed with a yes", () => {
    const more = { ...permission, mayAlso: ["read /etc\n", "use the network"] };
    const say = (allowed: boolean): RunEvent => ({
      type: "permissionAnswered",
      requestId: "request-1",
      allowed,
    });
    const text = "Allowed: npm install. The agent may also: read /etc<U+000A>, use the network";
    expect(told(more, say(true))).toEqual([{ type: "answered", stepId: "build", text }]);
    expect(told(more, say(false))).toMatchObject([{ text: "Did not allow: npm install" }]);
  });

  it("tells what was allowed for the run, each yes by the app itself, and that it was taken back", () => {
    const back: RunEvent = { type: "permissionTakenBack", requestId: "request-1" };
    const events = [asksForCommand("request-1"), allowsForRun("request-1")];
    const what = "npm install in the folder of the run";
    const byYou = { type: "answered", stepId: "build" };
    expect(told(...events, allowedAgain("request-2", "review"), back)).toEqual([
      { ...byYou, text: `Allowed for this run: ${what}` },
      { type: "allowedByItself", stepId: "review", command: "npm install", folder: "." },
      { ...byYou, text: `Took back for this run: ${what}` },
    ]);
    // This yes did not arrive, so the person was asked.
    const lost = [allowedAgain("request-2"), asksForCommand("request-2")];
    expect(told(...events, ...lost)).toHaveLength(1);
    // Here the person had answered in the full chat before it came.
    const late: RunEvent = { type: "permissionAnswered", requestId: "request-2", allowed: null };
    expect(told(...events, allowedAgain("request-2"), late)).toHaveLength(1);
  });

  it("names each chat with the time in which its step worked in it", () => {
    const crash: RunEvent = {
      type: "agentRestarted",
      stepId: "build",
      round: 2,
      chatId: "another chat",
    };
    expect(chatsOf(numbered([...proved, started("build", 2), crash]))).toEqual([
      { stepId: "build", chatId: "chat-build", from: at(1), to: at(8) },
      { stepId: "review", chatId: "chat-review", from: at(3), to: at(4) },
      { stepId: "build", chatId: "another chat", from: at(8), to: null },
    ]);
  });
});

it.live("the page gets the log of its run, with the notes that the agents wrote down", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const note = { kind: "decision", by: "agent", text: "Keep the queue", files: [] } as const;
        yield* pushAll(place, runId, [started("build"), ended("build", { notes: [note] })]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.state === "done");
        const { chats, lines } = yield* server.runLog({ runId });
        expect(chats).toMatchObject([{ stepId: "build", chatId: "chat-build" }]);
        expect(lines).toMatchObject([
          { number: 2, event: { type: "note", stepId: "build", text: "Keep the queue" } },
        ]);
        expect((yield* Effect.flip(server.runLog({ runId: "no run" }))).reason).toBe("notFound");
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
