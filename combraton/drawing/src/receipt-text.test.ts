import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { changeStep, command, fixture } from "../test/fixtures.ts";
import { fillBlanks } from "./blanks.ts";
import { notProvedOf, receiptText } from "./receipt-text.ts";
import type { StepState } from "./views/run-view.ts";
import type { Workflow } from "./workflow.ts";

const { receipt } = example;

describe("receiptText", () => {
  it("tells the whole receipt in plain text", () => {
    expect(receiptText(receipt)).toBe(`Asked
The login fails on Sundays.

Done
- Mend the bug: Mended the date
- Changed files: src/login.ts

Proved
- Run the tests: 12 passed (npm test)

Not proved
- Nobody tried it in a browser.

Decisions
- Turned down: A cache hides the bug. (by Codex, not confirmed by you)

Cost
$0.40, without Gemini, which did not report it. It took 1 minute.`);
  });

  it("says it when nothing is proved, decided or known", () => {
    const text = receiptText({
      ...receipt,
      done: [],
      files: [],
      proved: [],
      notProved: [],
      decisions: [],
      cost: null,
      milliseconds: 5_000,
    });
    expect(text).toContain("Done\nNothing.\n");
    expect(text).toContain("Proved\nNothing. No command checked the result.\n");
    expect(text).toContain("Not proved\nNothing that we know of.\n");
    expect(text).toContain("Decisions\nNone.\n");
    expect(text).toMatch(/No agent reported its cost\. It took less than a minute\.$/);
  });

  it("keeps small costs, long times and many files readable", () => {
    const files = Array.from({ length: 12 }, (_, index) => `f${index}`);
    const text = receiptText({
      ...receipt,
      files,
      cost: 0.001,
      costMissingFor: [],
      milliseconds: 5_400_000,
    });
    expect(text).toContain("f8, f9 and 2 more\n");
    expect(text).toMatch(/Less than \$0\.01\. It took 1 h 30 min\.$/);
  });
});

describe("notProvedOf", () => {
  const workflow = fillBlanks(fixture("haiku-feature"), { test_command: "npm test" });
  // Every step finished, and each check passed, apart from what a test says.
  const views = (drawing: Workflow, states: Readonly<Record<string, StepState>> = {}) =>
    drawing.steps.map(({ id, kind }) => {
      const state = states[id] ?? "done";
      return { stepId: id, state, proved: kind === "check" && state === "done" };
    });
  const without = (drawing: Workflow, id: string): Workflow => ({
    ...drawing,
    steps: drawing.steps.filter((step) => step.id !== id),
  });

  it("has nothing to say when a command passed at the end", () => {
    expect(notProvedOf(workflow, views(workflow))).toEqual([]);
    const beside = fillBlanks(fixture("sonnet-twoparts"), { test_command: "npm test" });
    expect(notProvedOf(beside, views(beside))).toEqual([]);
  });

  it("names every finished step when there was no command", () => {
    const drawing = without(workflow, "tests");
    expect(notProvedOf(drawing, views(drawing))).toEqual([
      'What Claude says in "Read how the API works" is not proved. No command checked it.',
      'Codex changed files in "Add the health route". No command checked it after that.',
      "The review by Claude is an opinion. No command checked it.",
    ]);
  });

  it("says that a command did not pass, and leaves out what did not finish", () => {
    const states = { read: "stopped", review: "waiting", tests: "failed" } as const;
    expect(notProvedOf(workflow, views(workflow, states))).toEqual([
      'Codex changed files in "Add the health route". No command checked it after that.',
      '"Run the tests" did not pass.',
    ]);
  });

  it("does not take publishing for a proof", () => {
    const drawing = changeStep(workflow, "tests", command("tests", "npm publish", ["review"]));
    expect(notProvedOf(drawing, views(drawing))).toHaveLength(3);
  });
});
