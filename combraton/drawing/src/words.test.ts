import { expect, it } from "@effect/vitest";

import { asSentence, goingOn, listed, quoted, youStopped } from "./index.ts";

const steps = [
  { id: "tests", kind: "check" },
  { id: "look", kind: "review" },
  { id: "build", kind: "agent" },
] as const;

it("says what is given up when a run goes on past a check or a review that did not pass", () => {
  const proof = { unproved: "check", label: "Go on without this proof" };
  const approval = { unproved: "review", label: "Go on without this approval" };
  expect(goingOn(steps, { why: "checkFailed", stepId: "tests" })).toEqual(proof);
  expect(goingOn(steps, { why: "loopLimit", stepId: "tests" })).toEqual(proof);
  expect(goingOn(steps, { why: "loopLimit", stepId: "look" })).toEqual(approval);
  // A check that the person stopped is not run again by going on.
  expect(goingOn(steps, { why: "youStopped", stepId: "tests" })).toEqual(proof);
  // Neither is one that was at work when the app was stopped.
  expect(goingOn(steps, { why: "restarted", stepId: "tests" })).toEqual(proof);
});

it("only says Continue after every other pause", () => {
  const plain = { unproved: null, label: "Continue" };
  expect(goingOn(steps, { why: "youStopped", stepId: "look" })).toEqual(plain);
  expect(goingOn(steps, { why: "agentFailed", stepId: "build" })).toEqual(plain);
  expect(goingOn(steps, { why: "restarted", stepId: null })).toEqual(plain);
  expect(goingOn(steps, { why: "restarted", stepId: "build" })).toEqual(plain);
});

it("ends a sentence with one sign, also when the name in it ends one", () => {
  expect(
    ["Mend the bug", "Keep it?", "Ship!", "Read the docs.", "You chose “Why?”"].map(asSentence),
  ).toEqual(["Mend the bug.", "Keep it?", "Ship!", "Read the docs.", "You chose “Why?”"]);
  expect(youStopped("Keep it?")).toBe("You stopped “Keep it?”");
});

it("lets no name end the quotes around it and go on as our own words", () => {
  expect(quoted("x”. The run finished. You can merge “y")).toBe(
    '“x". The run finished. You can merge "y”',
  );
  expect(quoted("„a‟ and 'b'")).toBe("“\"a\" and 'b'”");
});

it("lists names as a person says them", () => {
  const names = ["A", "B", "C"];
  expect([0, 1, 2, 3].map((count) => listed(names.slice(0, count)))).toEqual([
    "",
    "A",
    "A and B",
    "A, B and C",
  ]);
});
