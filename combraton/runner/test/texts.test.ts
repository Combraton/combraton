// What goes to an agent and what comes back from it.
import { describe, expect, it } from "vite-plus/test";

import { endOfAnswer } from "../src/answer.ts";
import { writeBrief } from "../src/brief.ts";
import { readHistory } from "../src/history.ts";
import type { RunEvent, RunInput } from "../src/index.ts";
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
} from "./drawings.ts";

const steps = [
  agent("first"),
  check("test", ["first"], "npm test"),
  question("ask", ["test"]),
  reader("side"),
  review("look", ["ask"]),
];

const briefOf = (input: RunInput, events: readonly RunEvent[], stepId: string, memory = "") => {
  const step = input.workflow.steps.find(({ id }) => id === stepId);
  if (step === undefined || step.kind === "check" || step.kind === "question") throw new Error();
  return writeBrief({ input, step, history: readHistory(input, numbered(events)), memory });
};

describe("a brief", () => {
  const events: readonly RunEvent[] = [
    ...did("first", 1, { result: "Sorted the birds", said: "I sorted all three." }),
    ...did("side", 1, { result: "Not before the review" }),
    ...checked("test", 0),
    { type: "answered", stepId: "ask", requestId: "r", answer: { kind: "choose", index: 0 } },
  ];

  it("holds the goal, every result before the step, the task, memory and the person's note", () => {
    const note = { stepIds: ["look"], text: "Mind the owl." };
    const brief = briefOf(runOf(steps, [], { note }), events, "look", "Owls sleep by day.");
    for (const part of [
      "Tidy the list",
      "Sorted the birds\nI sorted all three.",
      'The command "npm test" passed.',
      "The answer: Yes",
      "do look",
      "Owls sleep by day.",
      "The person says: Mind the owl.",
      "You only read.",
      '"verdict"',
    ]) {
      expect(brief).toContain(part);
    }
    expect(brief).not.toContain("Not before the review");
  });

  it("asks only a review for a verdict, and gives the note only to the steps it is for", () => {
    const note = { stepIds: ["look"], text: "Mind the owl." };
    const brief = briefOf(runOf(steps, [], { note }), [], "first");
    expect(brief).not.toMatch(/verdict|Mind the owl|You only read/);
    expect(brief).toContain('"result"');
  });

  it("says what is different the next time", () => {
    const back: RunEvent = {
      type: "sentBack",
      from: "look",
      to: "first",
      round: 2,
      note: "Add it",
    };
    expect(briefOf(runOf(steps), [...events, back], "first")).toContain(
      "Your work was sent back. The files are as you left them. Change this:\n\nAdd it",
    );
  });

  it("cuts a very long answer of an earlier step", () => {
    const long = did("first", 1, { said: "bird ".repeat(5000) });
    const brief = briefOf(runOf([agent("first"), agent("second", ["first"])]), long, "second");
    expect(brief).toContain("[cut here]");
    expect(brief.length).toBeLessThan(8000);
  });
});

describe("an answer", () => {
  const notes = [{ kind: "finding", by: "agent", text: "Owls are late.", files: ["birds.txt"] }];

  it("is done with a result", () => {
    const end = endOfAnswer("agent", { result: " Sorted ", notes }, "All sorted.");
    expect(end).toMatchObject({ outcome: "done", result: "Sorted", said: "All sorted.", notes });
    expect([end.why, end.reason, end.verdict]).toEqual([null, null, null]);
  });

  it.each([undefined, null, {}, { result: "", notes: [] }, { result: "  ", notes: [] }])(
    "is failed with %j",
    (handedBack) => {
      expect(endOfAnswer("agent", handedBack, "Bye")).toMatchObject({
        outcome: "failed",
        why: "noResult",
        reason: "The agent ended without a result.",
        said: "Bye",
      });
    },
  );

  it("of a review needs a verdict, and words for what must change", () => {
    const answer = { result: "Looked", notes: [], mustChange: "" };
    expect(endOfAnswer("review", answer, "")).toMatchObject({ outcome: "failed", why: "noResult" });
    expect(endOfAnswer("review", { ...answer, verdict: "sendBack" }, "")).toMatchObject({
      outcome: "failed",
      reason: "The review does not say what must change.",
    });
    expect(endOfAnswer("review", { ...answer, verdict: "approved" }, "")).toMatchObject({
      outcome: "done",
      verdict: "approved",
      mustChange: null,
    });
  });
});
