import { checkWorkflow, type Problem } from "./check.ts";
import { replaceStep } from "./mend.ts";
import { rules } from "./rules.ts";
import type { Workflow } from "./workflow.ts";

// How often each rule is broken at each step. The words may change with a name, this does not.
function countProblems(workflow: Workflow): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const { rule, stepId } of checkWorkflow(workflow, "agent").problems) {
    const place = `${rule} ${stepId}`;
    counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  return counts;
}

// Without a model, the agent of a step takes the person's usual one.
const withoutModel = (workflow: Workflow, stepId: string | null): Workflow | null => {
  const wrong = workflow.steps.find((step) => step.id === stepId);
  if (wrong === undefined || !("agent" in wrong) || wrong.model === undefined) return null;
  const { model: _wrong, effort: _ofIt, ...step } = wrong;
  return replaceStep(workflow, wrong, step);
};

// Without an effort, the model of a step takes its usual one.
const withoutEffort = (workflow: Workflow, stepId: string | null): Workflow | null => {
  const wrong = workflow.steps.find((step) => step.id === stepId);
  if (wrong === undefined || !("agent" in wrong) || wrong.effort === undefined) return null;
  const { effort: _wrong, ...step } = wrong;
  return replaceStep(workflow, wrong, step);
};

/**
 * The drawing with one problem mended by one small safe edit, or `null` when only the person can
 * decide. The edit is only given when that problem is gone after it and no other one came.
 */
export function fixProblem(workflow: Workflow, problem: Problem): Workflow | null {
  if (problem.rule === 19) return withoutModel(workflow, problem.stepId);
  if (problem.rule === 20) return withoutEffort(workflow, problem.stepId);
  const place = `${problem.rule} ${problem.stepId}`;
  const now = countProblems(workflow);
  const mends = rules
    .filter(({ number }) => number === problem.rule)
    .flatMap(({ check }) => check(workflow))
    .filter(({ stepId, text }) => stepId === problem.stepId && text === problem.text)
    .flatMap((finding) => finding.mends ?? []);
  for (const mend of mends) {
    const mended = mend();
    if (mended === null) continue;
    const then = countProblems(mended);
    const isBetter = (then.get(place) ?? 0) < (now.get(place) ?? 0);
    if (isBetter && [...then].every(([other, count]) => count <= (now.get(other) ?? 0))) {
      return mended;
    }
  }
  return null;
}
