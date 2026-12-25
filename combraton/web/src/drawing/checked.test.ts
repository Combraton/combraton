import type { CheckStep, Workflow } from "@combraton/drawing";
import type { RunView, StepView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { type CardModel, cardsOf, spokenLabel } from "./cards.ts";

/** The cards of an example, with what a test wants different in its last run. */
function cards(name: string, change = (run: RunView): RunView => run): readonly CardModel[] {
  const work = works.get(name);
  const run = work?.runs.at(-1);
  if (!work || !run) throw new Error(`There is no example "${name}" with a run.`);
  return cardsOf({ ...work, workflow: run.workflow, run: change(run), plainChat: null });
}

const card = (all: readonly CardModel[], stepId: string): CardModel => {
  const found = all.find((one) => one.step.id === stepId);
  if (!found) throw new Error(`There is no step "${stepId}".`);
  return found;
};

const says = (all: readonly CardModel[]) =>
  Object.fromEntries(all.map(({ step, says: said }) => [step.id, said]));

const withStep =
  (stepId: string, more: Partial<StepView>) =>
  (run: RunView): RunView => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === stepId ? { ...one, ...more } : one)),
  });

const withWorkflow =
  (change: (workflow: Workflow) => Workflow) =>
  (run: RunView): RunView => ({ ...run, workflow: change(run.workflow) });

describe("the card of an agent whose work a check tested", () => {
  it("says that its check failed, in the look of a failure, as long as it stands failed", () => {
    const failed = cards("failed");
    expect(card(failed, "build")).toMatchObject({
      says: "Its check failed",
      during: null,
      state: { word: "Its check failed", tone: "failed" },
      loud: "failed",
    });
    const again = cards("failed", withStep("tests", { state: "working", line: "Working" }));
    expect(card(again, "build").says).not.toContain("check");
  });

  it("says its result while the work of a new round waits for its check again", () => {
    // The check of the first round failed, and with that the second round of the work began.
    const sentBack = (run: RunView): RunView => {
      const began = run.steps.find(({ stepId }) => stepId === "build")?.startedAt ?? null;
      const failed = withStep("tests", { endedAt: began })(withStep("build", { round: 2 })(run));
      return withStep("review", { state: "working", round: 2, endedAt: null })(failed);
    };
    const build = card(cards("failed", sentBack), "build");
    expect(build.state).toEqual({ word: "Finished", tone: "quiet" });
    expect(build.says).toBe(build.line);
    expect(build.loud).toBeNull();
  });

  it("says that its check passed, and is never green", () => {
    expect(card(cards("done"), "build")).toMatchObject({
      says: "Its check passed",
      during: null,
      state: { word: "Its check passed", tone: "quiet" },
    });
  });

  it("keeps the result for a screen reader", () => {
    const result = works
      .get("done")
      ?.runs.at(-1)
      ?.steps.find((one) => one.stepId === "build");
    expect(result?.line).toBeTruthy();
    const label = spokenLabel(card(cards("done"), "build"), []);
    expect(label).toContain("Its check passed");
    expect(label).toContain(result?.line.replace(/\.$/, ""));
  });

  it("is none that only read, and in a loop not the one that reviews", () => {
    for (const all of [cards("failed"), cards("done")]) {
      for (const [stepId, said] of Object.entries(says(all))) {
        if (stepId !== "build") expect(said).not.toContain("Its check");
      }
    }
  });

  it("is none after the check, and none without a check that can prove something", () => {
    const publishes = withWorkflow((workflow) => ({
      ...workflow,
      steps: workflow.steps.map((step) =>
        step.kind === "check" ? ({ ...step, command: "npm publish" } satisfies CheckStep) : step,
      ),
    }));
    expect(card(cards("done", publishes), "build").says).not.toContain("check");
    const before = withWorkflow((workflow) => ({
      ...workflow,
      loops: [],
      steps: workflow.steps.map((step) => (step.kind === "check" ? { ...step, after: [] } : step)),
    }));
    expect(card(cards("done", before), "build").says).not.toContain("check");
  });

  it("does not claim what was taken over or ended without a pass", () => {
    const taken = cards("done", withStep("tests", { reused: true }));
    expect(card(taken, "build").says).not.toContain("check");
    const unproved = cards("done", withStep("tests", { proved: false }));
    expect(card(unproved, "build").says).not.toContain("check");
    const fromFirst = cards("done", withStep("build", { reused: true }));
    expect(card(fromFirst, "build").state?.word).toBe("From the first path");
  });
});

describe("a check that waits", () => {
  it("says what it waits for, as every other card, and is heard with its command", () => {
    const tests = card(cards("running"), "tests");
    expect(tests).toMatchObject({ says: 'Waits for "Review the change"', showsCommand: false });
    expect(spokenLabel(tests, ["Review the change"])).toContain("Passes only if npm test");
  });

  it("shows its command while it works", () => {
    const works = cards("done", withStep("tests", { state: "working", line: "Working" }));
    expect(card(works, "tests")).toMatchObject({ says: "Working", showsCommand: true });
  });
});

describe("how many files a step changed", () => {
  it("stands on its card, and is heard", () => {
    const build = card(cards("done", withStep("build", { changedFiles: 2 })), "build");
    expect(build.files).toBe("2 files");
    expect(spokenLabel(build, [])).toContain("It changed 2 files");
    expect(card(cards("done", withStep("build", { changedFiles: 1 })), "build").files).toBe(
      "1 file",
    );
  });

  it("is nothing where the server does not say it", () => {
    expect(card(cards("done"), "read").files).toBeNull();
  });
});
