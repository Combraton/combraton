import type { Problem } from "./check.ts";
import type { Workflow } from "./workflow.ts";

/** Puts the person's answers in place of `{{blank}}`. Nothing is filled in yet. */
export function fillBlanks(
  workflow: Workflow,
  _values: Readonly<Record<string, string>>,
): Workflow {
  return workflow;
}

/** The drawing with one problem mended, or `null` when only the person can mend it: always, so far. */
export function fixProblem(_workflow: Workflow, _problem: Problem): Workflow | null {
  return null;
}

/**
 * What an edit by hand changes, in one plain sentence such as "Codex now checks before Claude
 * builds." `null` means that there is nothing to say, which is always so for now.
 */
export function describeChange(_before: Workflow, _after: Workflow): string | null {
  return null;
}
