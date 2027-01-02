import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  NumberedRunEvent,
  type RunEvent,
  RunInput,
  RunnerError,
  type StepEnd,
} from "../src/index.ts";
import { runOf } from "./drawings.ts";

const inStep = { stepId: "build", round: 1 };
const asked = { requestId: "request-1", stepId: "build" };
const end: StepEnd = {
  outcome: "done",
  result: "Found two problems",
  said: "I found two problems.",
  notes: [{ kind: "finding", by: "agent", text: "It is the date.", files: ["a.ts"] }],
  changedFiles: ["a.ts"],
  why: null,
  reason: null,
  verdict: "sendBack",
  mustChange: "Name the time zone.",
  cost: 0.42,
};
const files = { folder: "/runs/run-1", ref: "point-1" };
const savePoint = { chatId: "chat-1", turn: "turn-2" };
const events: readonly RunEvent[] = [
  { type: "stepStarting", ...inStep, again: false, filesBefore: files, chatId: "chat-1" },
  { type: "stepStarting", ...inStep, again: true, filesBefore: files, chatId: null },
  {
    type: "stepStarted",
    ...inStep,
    chatId: "chat-1",
    brief: "Build it.\nKeep it small.",
    filesBefore: files,
  },
  { type: "stepStarted", stepId: "check", round: 1, chatId: null, brief: null, filesBefore: null },
  { type: "stepEnded", ...inStep, end, savePoint },
  {
    type: "stepEnded",
    ...inStep,
    end: { ...end, outcome: "failed", why: "crashed" },
    savePoint: null,
  },
  { type: "checkEnded", ...inStep, command: "npm test", exitCode: 1, output: "1 failed" },
  { type: "asked", ...asked },
  { type: "answered", ...asked, answer: { kind: "choose", index: 0 } },
  { type: "planChanged", workflow: runOf([]).workflow, words: "Skip it", proposedBy: "person" },
  { type: "wentOn", workflow: runOf([]).workflow, words: "", proposedBy: "claude" },
  { type: "permissionAsked", ...asked, chatId: "chat-1", title: "Run a command", detail: "ls" },
  {
    type: "permissionAsked",
    ...asked,
    chatId: "chat-1",
    title: "Run a command",
    detail: "ls\ncwd /a",
    wholeCommand: { command: "ls", folder: "/a", hasReason: false },
  },
  { type: "permissionAnswered", requestId: "request-1", allowed: false },
  { type: "permissionAnswered", requestId: "request-1", allowed: true, forRun: true },
  {
    type: "allowedByItself",
    ...asked,
    wholeCommand: { command: "ls", folder: "/a", hasReason: false },
    because: "request-0",
  },
  { type: "permissionTakenBack", requestId: "request-0" },
  { type: "permissionAnswered", requestId: "request-1", allowed: null },
  { type: "agentAsked", ...asked, chatId: "chat-1", title: "Which time zone?" },
  { type: "agentAnswered", requestId: "request-1" },
  { type: "sentBack", from: "review", to: "build", round: 2, note: "Name the time zone." },
  { type: "sentBack", from: "a", to: "b", round: 2, note: "Owls\n\nNo", personSays: "Owls" },
  { type: "agentRestarted", ...inStep, chatId: "chat-1" },
  { type: "changesUndone", stepId: "build", files: ["a.ts"] },
  { type: "paused", stepId: null, why: "restarted", text: "The app was started again." },
  { type: "paused", stepId: "build", why: "agentFailed", text: "Too long.", isTooLong: true },
  { type: "continued", stepId: "build", redo: true, note: "Without a cache." },
  { type: "finished" },
  { type: "ended" },
];

const encode = Schema.encodeSync(Schema.fromJsonString(NumberedRunEvent));
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(NumberedRunEvent));
const isEvent = Schema.is(NumberedRunEvent);
const isInput = Schema.is(RunInput);

describe("a saved event", () => {
  it.each(events)("comes back from the database as it was: $type", (event) => {
    const saved = { number: 1, at: "2026-12-24T10:00:00.000Z", event };
    expect(decode(encode(saved))).toEqual(saved);
    expect(isEvent({ ...saved, event: { ...event, type: "unknown" } })).toBe(false);
  });
});

// What an app from before "isTooLong" knows of a pause.
const OldPause = Schema.Struct({
  type: Schema.Literal("paused"),
  stepId: Schema.NullOr(Schema.String),
  why: Schema.Literals(["restarted", "agentFailed"]),
  text: Schema.String,
});

describe("a pause of a step that would be told too much", () => {
  const paused = {
    type: "paused",
    stepId: "build",
    why: "agentFailed",
    text: "Too long.",
  } as const;
  const save = Schema.encodeSync(Schema.fromJsonString(NumberedRunEvent));

  it("is read by an older app as the pause that it knows", () => {
    const event: RunEvent = { ...paused, isTooLong: true };
    const saved: unknown = JSON.parse(save({ number: 1, at: "2026-12-24T10:00:00.000Z", event }));
    expect(saved).toHaveProperty("event.isTooLong", true);
    const readBefore = Schema.decodeUnknownSync(Schema.Struct({ event: OldPause }));
    expect(readBefore(saved)).toEqual({ event: paused });
  });

  it("says it only when it is so", () => {
    const at = "2026-12-24T10:00:00.000Z";
    expect(isEvent({ number: 1, at, event: paused })).toBe(true);
    expect(isEvent({ number: 1, at, event: { ...paused, isTooLong: false } })).toBe(false);
  });
});

describe("a saved event that leaves something out", () => {
  const saved = { number: 1, at: "2026-12-24T10:00:00.000Z" };
  const { cost: _, ...withoutCost } = end;

  it("is refused when a step ended without a word about its cost", () => {
    expect(isEvent({ ...saved, event: { type: "stepEnded", ...inStep, savePoint, end } })).toBe(
      true,
    );
    expect(
      isEvent({ ...saved, event: { type: "stepEnded", ...inStep, savePoint, end: withoutCost } }),
    ).toBe(false);
    const unknown = { ...withoutCost, cost: null };
    expect(
      isEvent({ ...saved, event: { type: "stepEnded", ...inStep, savePoint, end: unknown } }),
    ).toBe(true);
  });

  it("is refused when a step started without a word about its brief", () => {
    const started = { type: "stepStarted", ...inStep, chatId: "chat-1", filesBefore: null };
    expect(isEvent({ ...saved, event: started })).toBe(false);
    expect(isEvent({ ...saved, event: { ...started, brief: null } })).toBe(true);
  });
});

describe("RunInput", () => {
  it("is refused without a workflow", () => {
    expect(isInput({ runId: "run-1", goal: "Mend it" })).toBe(false);
  });
});

describe("RunnerError", () => {
  it("says also that something is not there or comes too late, and carries a command's output", () => {
    const whys = ["notFound", "notNow", "failed", "crashed"] as const;
    expect(whys.map((why) => new RunnerError({ why, message: "No." }).why)).toEqual(whys);
    expect(new RunnerError({ why: "failed", message: "No." }).output).toBeNull();
    const error = new RunnerError({ why: "prepareFailed", message: "No.", output: "1 error" });
    expect(error.output).toBe("1 error");
  });
});
