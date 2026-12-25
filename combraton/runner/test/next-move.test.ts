import type { Loop, QuestionStep, Step } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { readHistory } from "../src/history.ts";
import type { RunEvent, RunInput } from "../src/index.ts";
import { nextMove } from "../src/next-move.ts";
import {
  agent,
  check,
  checked,
  did,
  numbered,
  question,
  reader,
  review,
  runOf,
  unhappy,
} from "./drawings.ts";

const after = (input: RunInput, ...events: readonly (readonly RunEvent[])[]) =>
  nextMove(input, readHistory(input, numbered(events.flat())));

const works = (...stepIds: readonly string[]) => ({ type: "work", stepIds });
const pausesAt = (stepId: string, why: string) => ({
  type: "pause",
  event: { type: "paused", stepId, why },
});
/** `by` holds what the person said of the note. */
const goesBack = (from: string, to: string, round: number, note: string, by: object = {}) => ({
  type: "sendBack",
  events: [{ type: "sentBack", from, to, round, note: expect.stringContaining(note), ...by }],
});
const sent = (from: string, to: string, round: number, by: object = {}): RunEvent => ({
  type: "sentBack",
  from,
  to,
  round,
  note: "Name the birds",
  ...by,
});
const paused = (stepId: string): RunEvent => ({
  type: "paused",
  stepId,
  why: "youStopped",
  text: "",
});
const continued = (stepId: string, redo: boolean, note = ""): RunEvent => ({
  type: "continued",
  stepId,
  redo,
  note,
});
const answered = (stepId: string, answer: Extract<RunEvent, { type: "answered" }>["answer"]) =>
  [
    { type: "stepStarted", stepId, round: 1, chatId: null, brief: null, filesBefore: null },
    { type: "asked", stepId, requestId: "r" },
    { type: "answered", stepId, requestId: "r", answer },
  ] as const;

describe("the order", () => {
  const input = runOf([agent("a"), agent("b", ["a"]), check("c", ["b"], "npm test")]);

  it("starts with the first step and goes on when it is done", () => {
    expect(after(input)).toEqual(works("a"));
    expect(after(input, did("a"))).toEqual(works("b"));
    expect(after(input, did("a"), did("b"))).toEqual({ type: "check", stepId: "c" });
    expect(after(input, did("a"), did("b"), checked("c", 0))).toEqual({ type: "finish" });
    expect(after(input, [{ type: "finished" }])).toEqual({ type: "over" });
  });

  it("goes on with a step that was cut off, and starts no other", () => {
    expect(after(input, did("a").slice(0, 1))).toEqual(works("a"));
  });

  it("lets everything that is ready and only reads work side by side", () => {
    const three = runOf([
      reader("a"),
      agent("w"),
      reader("b"),
      review("c"),
      agent("d", ["a", "b", "c"]),
    ]);
    expect(after(three)).toEqual(works("a", "b", "c"));
    // Two were cut off by a restart, and one had ended before.
    expect(after(three, did("a"), did("b").slice(0, 1))).toEqual(works("b", "c"));
    expect(after(three, did("a"), did("b"), did("c"))).toEqual(works("w"));
  });

  it("lets two steps that change files work one after the other", () => {
    const two = runOf([agent("a"), agent("b")]);
    expect(after(two)).toEqual(works("a"));
    expect(after(two, did("b").slice(0, 1))).toEqual(works("b"));
  });

  it("does not run a step that a second path took over", () => {
    const reused = [{ stepId: "a", result: "Done before", said: "", chatId: null }];
    expect(after({ ...input, reused })).toEqual(works("b"));
  });

  it("pauses when an agent ended without a result", () => {
    const end = { outcome: "failed", why: "noResult", reason: "No result." } as const;
    expect(after(input, did("a", 1, end))).toMatchObject(pausesAt("a", "noResult"));
  });
});

describe("a loop", () => {
  const steps: readonly Step[] = [
    agent("build"),
    check("test", ["build"], "x"),
    review("look", ["test"]),
  ];
  const loop: Loop = { from: "look", backTo: "build", max: 1 };
  const input = runOf(steps, [loop]);
  const round = (number: number) => [
    ...did("build", number),
    ...checked("test", 0, number),
    ...did("look", number, unhappy),
  ];

  it("goes back with the note, and everything after it runs again", () => {
    expect(after(input, round(1))).toEqual(goesBack("look", "build", 2, "Name the birds"));
    const back = [...round(1), sent("look", "build", 2)];
    expect(after(input, back)).toEqual(works("build"));
    expect(after(input, back, did("build", 2))).toEqual({ type: "check", stepId: "test" });
  });

  it("pauses at its limit", () => {
    const twice = [...round(1), sent("look", "build", 2), ...round(2)];
    expect(after(input, twice)).toMatchObject(pausesAt("look", "loopLimit"));
    // max: 0 never goes back.
    expect(after(runOf(steps, [{ ...loop, max: 0 }]), round(1))).toMatchObject(
      pausesAt("look", "loopLimit"),
    );
  });

  it("says at its limit how often it went back, also with a second loop to the same step", () => {
    const both = runOf(steps, [
      { from: "test", backTo: "build", max: 1 },
      { from: "look", backTo: "build", max: 2 },
    ]);
    const tested = (number: number, exitCode: number) => [
      ...did("build", number),
      ...checked("test", exitCode, number),
    ];
    const third = [
      ...tested(1, 1),
      sent("test", "build", 2),
      ...tested(2, 0),
      ...did("look", 1, unhappy),
      sent("look", "build", 3),
      ...tested(3, 1),
    ];
    expect(after(both, third)).toMatchObject({
      event: { why: "loopLimit", text: '"test" still fails after going back once.' },
    });
    const looked = [
      ...round(1),
      sent("look", "build", 2),
      ...round(2),
      sent("look", "build", 3),
      ...round(3),
    ];
    expect(after(both, looked)).toMatchObject({
      event: { why: "loopLimit", text: '"look" still wants changes after going back 2 times.' },
    });
  });

  it("starts the count again when the person wants a redo, and does not count that one", () => {
    const limit = [...round(1), sent("look", "build", 2), ...round(2), paused("look")];
    const redo = [...limit, continued("look", true, "With the Latin names")];
    const by = { personSays: "With the Latin names" };
    expect(after(input, redo)).toEqual(goesBack("look", "build", 3, "Name the birds", by));
    const third = [...redo, sent("look", "build", 3, by), ...round(3)];
    expect(after(input, third)).toEqual(goesBack("look", "build", 4, "Name the birds"));
  });

  it("finishes when the person goes on at the limit", () => {
    const limit = [...round(1), sent("look", "build", 2), ...round(2), paused("look")];
    expect(after(input, limit)).toEqual({ type: "wait" });
    expect(after(input, limit, [continued("look", false)])).toEqual({ type: "finish" });
  });

  it("goes back from a check that fails", () => {
    const mends = runOf(steps, [{ from: "test", backTo: "build", max: 2 }]);
    expect(after(mends, did("build"), checked("test", 1))).toEqual(
      goesBack("test", "build", 2, "1 failed"),
    );
  });
});

it("pauses at a command that never ran, also with a loop, because no agent can mend that", () => {
  const steps = [agent("build"), check("test", ["build"], "npm test")];
  const input = runOf(steps, [{ from: "test", backTo: "build", max: 2 }]);
  const [started, ended] = checked("test", 1);
  const end = (output: string) =>
    after(input, did("build"), [started!, { ...ended!, exitCode: null, output } as RunEvent]);
  expect(end("The command could not run. No shell.")).toMatchObject(
    pausesAt("test", "checkFailed"),
  );
  const killed = "The command was ended by the signal SIGSEGV.";
  expect(end(killed)).toEqual(goesBack("test", "build", 2, killed));
});

describe("a judgement without a loop", () => {
  it("pauses at a check that fails, and goes on, runs it again or mends it", () => {
    const input = runOf([agent("a"), check("c", ["a"], "npm test"), agent("b", ["c"])]);
    const failed = [...did("a"), ...checked("c", 1)];
    expect(after(input, failed)).toMatchObject(pausesAt("c", "checkFailed"));
    const stands = [...failed, paused("c")];
    expect(after(input, stands, [continued("c", false)])).toEqual(works("b"));
    expect(after(input, stands, [continued("c", true)])).toEqual({ type: "check", stepId: "c" });
    expect(after(input, stands, [continued("c", true, "Mend it")])).toEqual(
      goesBack("c", "a", 2, "1 failed", { personSays: "Mend it" }),
    );
  });

  it("goes back from a check to the agent that can mend it, and not to one that only reads", () => {
    const steps = [agent("a"), reader("r", ["a"]), check("c", ["r"], "npm test")];
    const failed = [...did("a"), ...did("r"), ...checked("c", 1), paused("c")];
    expect(after(runOf(steps), failed, [continued("c", true, "Mend it")])).toEqual(
      goesBack("c", "a", 2, "1 failed", { personSays: "Mend it" }),
    );
  });

  it("goes on after a review that wants changes, because it is only an opinion", () => {
    const input = runOf([agent("a"), review("r", ["a"]), agent("b", ["r"])]);
    expect(after(input, did("a"), did("r", 1, unhappy))).toEqual(works("b"));
  });
});

describe("a question", () => {
  const input = runOf([agent("a"), question("ask", ["a"]), agent("b", ["ask"])]);

  it("is asked once and then waits", () => {
    expect(after(input, did("a"))).toEqual({ type: "ask", stepId: "ask" });
    const open = answered("ask", { kind: "choose", index: 0 }).slice(0, 2);
    expect(after(input, did("a"), open)).toEqual({ type: "wait" });
  });

  it("goes on, ends the run or sends the work back", () => {
    const with_ = (answer: Parameters<typeof answered>[1]) =>
      after(input, did("a"), answered("ask", answer));
    expect(with_({ kind: "choose", index: 0 })).toEqual(works("b"));
    expect(with_({ kind: "choose", index: 1 })).toEqual({ type: "end" });
    // Words of their own never end it, also when they are those of the button that does.
    expect(with_({ kind: "say", text: "No" })).toEqual(works("b"));
    expect(with_({ kind: "sendBack", note: "Not yet" })).toEqual(
      goesBack("ask", "a", 2, "Not yet", { personSays: "Not yet" }),
    );
  });
});

describe("the last question", () => {
  const chose = (input: RunInput, index: number) =>
    after(input, did("a"), answered("ask", { kind: "choose", index }));
  const asked = question("ask", ["a"]);
  const lastOf = (ask: QuestionStep) => runOf([agent("a"), ask]);

  it("takes each answer as a plain decision when none goes on", () => {
    const answers = [
      { say: "Keep it", then: "end" },
      { say: "Stop here", then: "end" },
    ] as const;
    const input = lastOf({ ...asked, answers });
    expect([chose(input, 0), chose(input, 1)]).toEqual([{ type: "finish" }, { type: "finish" }]);
  });

  it("finishes with the answer that goes on, and gives up with the one that ends", () => {
    const input = lastOf(asked);
    expect([chose(input, 0), chose(input, 1)]).toEqual([{ type: "finish" }, { type: "end" }]);
  });
});

describe("after a stop", () => {
  const input = runOf([agent("a"), agent("b", ["a"])]);
  const stopped = [...did("a", 1, { outcome: "stopped", why: "youStopped" }), paused("a")];

  it("waits for the person, and then does the same step", () => {
    expect(after(input, stopped)).toEqual({ type: "wait" });
    const goOn = [...stopped, continued("a", false, "Faster")];
    expect(after(input, goOn)).toEqual(works("a"));
    const { steps, said } = readHistory(input, numbered(goOn));
    const { reason, chatId } = steps.get("a")!;
    expect([reason, chatId]).toEqual([{ how: "goOn" }, "chat of a"]);
    expect(said).toEqual([{ text: "Faster", to: ["a"] }]);
  });

  it("keeps the files from before the first of its rounds, for a redo later", () => {
    const [start, end] = did("a", 2);
    const later = { ...start!, filesBefore: { folder: "/runs/run-1", ref: "halfway" } } as RunEvent;
    const events = [...stopped, continued("a", false), later, end!];
    expect(readHistory(input, numbered(events)).steps.get("a")?.filesBefore?.ref).toBe("point");
  });
});
