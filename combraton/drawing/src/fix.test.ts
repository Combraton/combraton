import { describe, expect, it } from "vite-plus/test";

import { moreDamages } from "../test/more-damages.ts";
import { firstDamages } from "../test/damages.ts";
import {
  addSteps,
  changeStep,
  command,
  fixture,
  fixtures,
  reader,
  writer,
} from "../test/fixtures.ts";
import { checkWorkflow, type Problem } from "./check.ts";
import { fixProblem } from "./fix.ts";
import type { Workflow } from "./workflow.ts";

const good = fixture("sonnet-twoparts");
const problemsOf = (workflow: Workflow) => checkWorkflow(workflow, "agent").problems;
const place = ({ rule, stepId }: Problem) => `${rule} ${stepId}`;

// Mends the first problem and gives the new drawing.
function mended(workflow: Workflow): Workflow {
  const [problem] = problemsOf(workflow);
  const result = problem ? fixProblem(workflow, problem) : null;
  if (result === null) throw new Error("not mended");
  return result;
}

describe("fixProblem", () => {
  const damages = [...firstDamages, ...moreDamages];

  it.each(damages)("mends $what, or leaves it to the person", (damage) => {
    const { workflow, problems } = checkWorkflow(damage.input, "agent");
    if (workflow === null) return expect(damage.canMend).toBeUndefined();
    const before = problems.map(place);
    let fixed = 0;
    for (const problem of problems) {
      const result = fixProblem(workflow, problem);
      if (result === null) continue;
      if (problem.rule === damage.rule) fixed += 1;
      const after = problemsOf(result);
      expect(after).toHaveLength(problems.length - 1);
      expect(before).toEqual(expect.arrayContaining(after.map(place)));
    }
    return expect(fixed > 0).toBe(damage.canMend === true);
  });

  it("never makes any damage of a real drawing worse", () => {
    const damage: ReadonlyArray<(workflow: Workflow, id: string) => Workflow> = [
      (workflow, id) => ({ ...workflow, steps: workflow.steps.filter((step) => step.id !== id) }),
      (workflow, id) => changeStep(workflow, id, { after: [] }),
      (workflow, id) => changeStep(workflow, id, { name: workflow.steps[0]?.name ?? "" }),
      (workflow, id) => addSteps(workflow, writer("new", { after: [id] })),
      (workflow, id) => addSteps(workflow, command("new", "npm publish", [id])),
      (workflow, id) => ({ ...workflow, loops: [{ from: id, backTo: "ghost", max: 9 }] }),
    ];
    for (const [name] of fixtures) {
      const whole = fixture(name);
      for (const spoil of damage) {
        for (const { id } of whole.steps) {
          const broken = spoil(whole, id);
          const problems = problemsOf(broken);
          for (const problem of problems) {
            const result = fixProblem(broken, problem);
            if (result === null) continue;
            const before = problems.map(place);
            const after = problemsOf(result).map(place);
            expect(after.length).toBeLessThan(before.length);
            expect(after.filter((one) => !before.includes(one))).toEqual([]);
          }
        }
      }
    }
  });

  it("sets a missing limit to 3", () => {
    const loops = [{ from: "review", backTo: "build", max: 0 }];
    expect(mended({ ...good, loops }).loops).toEqual([{ from: "review", backTo: "build", max: 3 }]);
  });

  it("lets the second of two writers wait for the first", () => {
    const first = changeStep(good, "read_admin", { files: "changes" });
    const both = changeStep(first, "read_backend", { files: "changes" });
    expect(mended(both).steps[1]?.after).toEqual(["read_backend"]);
  });

  it("runs the drawing's own command after a change, before the person decides", () => {
    const { steps, blanks } = good;
    const late = writer("late", { after: ["decide"] });
    const result = mended({ ...good, blanks, steps: [...steps, late] });
    expect(result.steps.at(-1)).toMatchObject({
      kind: "check",
      name: "Prove retries work 2",
      command: "{{test_command}}",
      after: ["late"],
    });
  });

  it("adds one review by another agent when there is no command", () => {
    const steps = [writer("one"), writer("two", { after: ["one"] }), reader("end", ["two"])];
    const result = mended({ ...good, blanks: [], loops: [], steps });
    expect(result.steps.map(({ id }) => id)).toEqual(["one", "two", "review", "end"]);
    expect(result.steps[2]).toMatchObject({ kind: "review", agent: "claude", after: ["two"] });
    expect(result.steps[3]?.after).toEqual(["review"]);
    expect(problemsOf(result)).toEqual([]);
  });

  it("asks the person right before a risky command", () => {
    const result = mended(addSteps(good, command("publish", "npm publish", ["tests"])));
    expect(result.steps.at(-2)).toMatchObject({
      kind: "question",
      question: "May “Run the publish” start now? It runs: npm publish",
      after: ["tests"],
    });
    expect(result.steps.at(-1)?.after).toEqual(["ask"]);
  });

  it("leaves a step to the person whose only arrow leads nowhere", () => {
    const lost = changeStep(good, "decide", { after: ["ghost"] });
    const problem = problemsOf(lost).find(({ rule }) => rule === 3);
    expect(problem && fixProblem(lost, problem)).toBeNull();
  });

  it("takes out an effort that the model does not offer, and an effort goes with a wrong model", () => {
    const chosen = changeStep(good, "review", { model: "gpt-6-luna", effort: "max" });
    const wrong = { level: "look", stepId: "review", text: "Not offered." } as const;
    expect(fixProblem(chosen, { ...wrong, rule: 20 })).toEqual(
      changeStep(good, "review", { model: "gpt-6-luna" }),
    );
    expect(fixProblem(chosen, { ...wrong, rule: 19 })).toEqual(good);
    expect(fixProblem(good, { ...wrong, rule: 20 })).toBeNull();
  });

  it("does nothing for a problem that the drawing does not have", () => {
    const problem: Problem = { rule: 7, level: "mustFix", stepId: "review", text: "No limit." };
    expect(fixProblem(good, problem)).toBeNull();
  });

  it("adds no step when there are 20 already", () => {
    const mended = (more: number) => {
      const chain = Array.from({ length: more }, (_, index) =>
        reader(`r${index}`, [index === 0 ? "decide" : `r${index - 1}`]),
      );
      const last = `r${more - 1}`;
      const drawn = changeStep(addSteps(good, ...chain), last, { files: "changes" });
      const [problem] = problemsOf(drawn);
      expect(problem?.rule).toBe(9);
      return problem && fixProblem(drawn, problem)?.steps.length;
    };
    expect(good.steps).toHaveLength(6);
    expect(mended(13)).toBe(20);
    expect(mended(14)).toBeUndefined();
  });
});
