import { type CheckResult, checkWorkflow, readWorkflowText } from "@combraton/drawing";

/** What a file or a pasted answer holds as a template: the drawing and what is wrong with it. */
export function readTemplate(text: string): CheckResult {
  const read = readWorkflowText(text);
  if (!read.found) return { workflow: null, problems: [read.problem], canRun: false };
  return checkWorkflow(read.input, "person");
}
