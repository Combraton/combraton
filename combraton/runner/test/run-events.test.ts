import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { NumberedRunEvent, type RunEvent, RunInput, type StepEnd } from "../src/index.ts";

const inStep = { stepId: "build", round: 1 };
const asked = { requestId: "request-1", stepId: "build" };
const end: StepEnd = {
  outcome: "done",
  result: "Found two problems",
  said: "I found two problems.",
  notes: [{ kind: "finding", by: "agent", text: "It is the date.", files: ["a.ts"] }],
  changedFiles: ["a.ts"],
  reason: null,
  verdict: "sendBack",
  mustChange: "Name the time zone.",
  cost: 0.42,
};
const events: readonly RunEvent[] = [
  { type: "stepStarted", ...inStep, chatId: "chat-1", brief: "Build it.\nKeep it small." },
  { type: "stepStarted", stepId: "check", round: 1, chatId: null, brief: null },
  {
    type: "stepEnded",
    ...inStep,
    end,
  },
  { type: "checkEnded", ...inStep, command: "npm test", exitCode: 1, output: "1 failed" },
  { type: "asked", ...asked },
  { type: "answered", ...asked, answer: { kind: "choose", index: 0 } },
  { type: "permissionAsked", ...asked, chatId: "chat-1", title: "Run a command", detail: "ls" },
  { type: "permissionAnswered", requestId: "request-1", allowed: false },
  { type: "sentBack", from: "review", to: "build", round: 2, note: "Name the time zone." },
  { type: "agentRestarted", ...inStep, chatId: "chat-1" },
  { type: "changesUndone", stepId: "build", files: ["a.ts"] },
  { type: "paused", stepId: null, why: "restarted", text: "The app was started again." },
  { type: "continued", stepId: "build", redo: true },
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

describe("a saved event that leaves something out", () => {
  const saved = { number: 1, at: "2026-12-24T10:00:00.000Z" };
  const { cost: _, ...withoutCost } = end;

  it("is refused when a step ended without a word about its cost", () => {
    expect(isEvent({ ...saved, event: { type: "stepEnded", ...inStep, end } })).toBe(true);
    expect(isEvent({ ...saved, event: { type: "stepEnded", ...inStep, end: withoutCost } })).toBe(
      false,
    );
    const unknown = { ...withoutCost, cost: null };
    expect(isEvent({ ...saved, event: { type: "stepEnded", ...inStep, end: unknown } })).toBe(true);
  });

  it("is refused when a step started without a word about its brief", () => {
    const started = { type: "stepStarted", ...inStep, chatId: "chat-1" };
    expect(isEvent({ ...saved, event: started })).toBe(false);
  });
});

describe("RunInput", () => {
  it("is refused without a workflow", () => {
    expect(isInput({ runId: "run-1", goal: "Mend it" })).toBe(false);
  });
});
