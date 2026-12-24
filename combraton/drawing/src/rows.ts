import type { Workflow } from "./workflow.ts";

/**
 * Rows from top to bottom, each with the ids of the steps that stand side by side. It also answers
 * for a drawing with mistakes, because the person must see it to mend it: an arrow from a step that
 * does not exist is ignored, and steps in a circle share the last row.
 */
export function rowsOf(workflow: Workflow): readonly (readonly string[])[] {
  const ids = new Set(workflow.steps.map((step) => step.id));
  const placed = new Set<string>();
  const rows: string[][] = [];
  let left = workflow.steps;
  while (left.length > 0) {
    const ready = left.filter((step) => step.after.every((id) => placed.has(id) || !ids.has(id)));
    const row = (ready.length > 0 ? ready : left).map((step) => step.id);
    rows.push(row);
    for (const id of row) placed.add(id);
    left = left.filter((step) => !placed.has(step.id));
  }
  return rows;
}
