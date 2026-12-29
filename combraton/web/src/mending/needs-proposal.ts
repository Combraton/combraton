import { fixProblem, missingWords, type Problem, type Workflow } from "@combraton/drawing";

/** Whether only another drawing mends it: no safe way is known, and no words of its step do. */
export const needsProposal = (problem: Problem, workflow: Workflow): boolean =>
  problem.level === "mustFix" &&
  fixProblem(workflow, problem) === null &&
  (problem.stepId === null || missingWords([problem], problem.stepId).length === 0);
