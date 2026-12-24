import { fillBlanks } from "@combraton/drawing";

import type { WorkRecord } from "./records.ts";

const LONGEST_TITLE = 80;

type Asked = Pick<WorkRecord, "goal" | "workflow" | "values">;

const nameOf = ({ workflow, values }: Asked) =>
  workflow === null ? "" : fillBlanks(workflow, values).name;

/**
 * What the person wants: the words they typed. Who starts from a template types nothing, and the
 * first question of a template asks for just that. Agents and the receipt are told this.
 */
export function goalOf(work: Asked): string {
  const [first] = work.workflow?.blanks ?? [];
  const answer = first === undefined ? "" : (work.values[first.id] ?? "").trim();
  return work.goal || answer || nameOf(work);
}

/** The name of a work in lists. All works of one template have the same drawing, so they take their goal. */
export function titleOf(work: Asked & Pick<WorkRecord, "origin">): string {
  if (work.origin.kind !== "template") return nameOf(work);
  const line = goalOf(work).split("\n", 1)[0]?.trim() ?? "";
  if (line.length <= LONGEST_TITLE) return line;
  const cut = line.slice(0, LONGEST_TITLE - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), LONGEST_TITLE / 2)).trimEnd()}…`;
}
