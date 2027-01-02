// Which steps the box shows as new, changed or removed, and what it says of each.
import type { Step, Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { pickupWorkflow } from "../../examples/pickup.ts";
import { pressFor } from "../../examples/proposals.ts";
import { proposedSigns } from "./change-sign.tsx";
import { stepRowsOf } from "./proposal-rows.ts";

const rowsAfter = (after: Workflow, more: Parameters<typeof pressFor>[2] = {}) =>
  stepRowsOf(pressFor(pickupWorkflow, after, more), {});

/** The drawing of the story with one step changed. */
const changed = (stepId: string, change: (step: Step) => Step): Workflow => ({
  ...pickupWorkflow,
  steps: pickupWorkflow.steps.map((step) => (step.id === stepId ? change(step) : step)),
});

const says = (after: Workflow) =>
  rowsAfter(after).map(({ what, name, says }) => [proposedSigns[what].says, name, says]);

describe("the steps of a proposed change", () => {
  it("are none when the drawing stays as it is", () => {
    expect(rowsAfter(pickupWorkflow)).toEqual([]);
  });

  it("count one without a name where it stands in the drawing", () => {
    const [first] = pickupWorkflow.steps;
    const start: Step = { ...first!, id: "one", name: "", after: [] };
    const last: Step = { ...start, id: "two", after: ["one"] };
    const rows = rowsAfter({ ...pickupWorkflow, loops: [], steps: [last, start] });
    expect(rows.find(({ stepId }) => stepId === "one")?.name).toBe("Step 1");
    expect(rows.find(({ stepId }) => stepId === "two")?.name).toBe("Step 2");
  });

  it("say of a new one who does it, and after what", () => {
    const after = ["review"];
    const [first] = pickupWorkflow.steps;
    const news: readonly Step[] = [
      { ...first!, id: "one", name: "Write it up", after },
      { kind: "check", id: "two", name: "Style", after: [], command: "npm run lint" },
    ];
    expect(says({ ...pickupWorkflow, steps: [...pickupWorkflow.steps, ...news] })).toEqual([
      ["New", "Write it up", "Claude Code does it, after “Review the change”."],
      ["New", "Style", "A check, at the start."],
    ]);
  });

  it("say of a changed one each part that is different", () => {
    const other = changed("tests", (step) => ({ ...step, name: "All tests", after: ["build"] }));
    expect(says(other)).toEqual([
      ["Changed", "All tests", "Its name and what it waits for are different."],
    ]);
    const effort = changed("review", (step) => ({ ...step, effort: "high" }) as Step);
    expect(says(effort)).toEqual([["Changed", "Review the change", "Its effort is different."]]);
  });

  it("say “are” of the instructions and of the answers alone", () => {
    const brief = changed("review", (step) => ({ ...step, brief: "Look twice." }) as Step);
    expect(says(brief)).toEqual([
      ["Changed", "Review the change", "Its instructions are different."],
    ]);
    const answers = [{ say: "Yes", then: "continue" as const }];
    const other = changed("window", (step) => ({ ...step, answers }) as Step);
    expect(says(other)).toEqual([["Changed", "How long to try", "Its answers are different."]]);
  });

  it("also show one whose loop alone is different", () => {
    const loops = pickupWorkflow.loops.filter(({ from }) => from !== "review");
    expect(says({ ...pickupWorkflow, loops })).toEqual([
      ["Changed", "Review the change", "Where it sends the work back to is different."],
    ]);
  });

  it("show a command that another answer changes, though it is written the same way", () => {
    const commands = [{ stepId: "tests", name: "", command: "npm test 2", before: "npm test 1" }];
    expect(rowsAfter(pickupWorkflow, { commands })).toMatchObject([
      { stepId: "tests", what: "changed", says: "Its command is different." },
    ]);
  });

  it("say that a question or a review is gone", () => {
    const steps = pickupWorkflow.steps.filter(({ id }) => id !== "window" && id !== "review");
    const rows = says({ ...pickupWorkflow, steps, loops: [] });
    expect(rows).toContainEqual([
      "Removed",
      "How long to try",
      "This question is not asked any more.",
    ]);
    expect(rows).toContainEqual([
      "Removed",
      "Review the change",
      "This review does not run any more.",
    ]);
  });

  it("show a question that is new or asks something else, with its answers", () => {
    const answers = [{ say: "Yes", then: "continue" as const }];
    const after = changed("window", (step) =>
      step.kind === "question" ? { ...step, question: "For a day?", answers } : step,
    );
    expect(rowsAfter(after)).toMatchObject([{ asks: { question: "For a day?", answers } }]);
    const moved = changed("window", (step) => ({ ...step, after: ["read"] }));
    expect(rowsAfter(moved)).toMatchObject([{ asks: null }]);
  });
});
