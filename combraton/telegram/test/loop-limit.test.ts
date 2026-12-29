// A loop that has used its rounds: the phone gets how both sides stand, and never all that they said.
import type { Pause } from "@combraton/drawing/views";
import { expect, it } from "vite-plus/test";

import { waitingOf } from "../src/wanted.ts";
import { paused, run, workWith } from "./examples.ts";

const pause: Pause = {
  stepId: "tests",
  why: "loopLimit",
  text: "It still wants changes.",
  output: null,
  exitCode: null,
  actions: ["continue", "redo", "end"],
  sides: [
    { title: "“Run the tests” asks for this", text: "Add a third bird. The plan is private." },
    { title: "“Build it” said last", text: "The goal says two. I read your letters." },
  ],
};

/** The message, when the cards of the steps have these lines. */
const messageWith = (lines: Readonly<Record<string, string>>) => {
  const steps = run.steps.map((step) => ({ ...step, line: lines[step.stepId] ?? "" }));
  const loops = [{ from: "tests", backTo: "build", max: 2 }];
  const workflow = { ...run.workflow, loops };
  return waitingOf(workWith({ state: "paused", pause, steps, workflow }))[0]?.shown.text ?? "";
};

it("shows the short line of both sides and where to read the rest", () => {
  const text = messageWith({
    build: `Two birds ${"and more ".repeat(900)}`,
    tests: "Not approved: one\nis missing",
    ask: "Not of this loop",
  });
  expect(text).toContain("It still wants changes.\n\nBoth sides:\n- Build it: Two birds and more");
  expect(text).toContain("…\n- Run the tests: Not approved: one is missing\n\n");
  expect(text.endsWith("\n\nOpen Combraton to read the rest.")).toBe(true);
  expect(text.length).toBeLessThan(600);
  expect(text).not.toMatch(/third bird|private|The goal says|letters|Not of this loop/);
});

it("does not send what they said when their cards have no line", () => {
  expect(messageWith({})).toBe(
    "Mend the login\nPaused at “Run the tests”. It still wants changes.",
  );
});

it("shows no sides when a check failed without a loop", () => {
  expect(waitingOf(paused())[0]?.shown.text).toBe(
    "Mend the login\nPaused at “Run the tests”. The tests did not pass.",
  );
});
