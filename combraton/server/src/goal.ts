import { fillBlanks, type Workflow } from "@combraton/drawing";

import type { WorkRecord } from "./records.ts";

const LONGEST_TITLE = 80;

type Asked = Pick<WorkRecord, "goal" | "workflow" | "values">;

/** What the drawing of a work is called, with the person's answers in it. */
export const nameOf = ({ workflow, values }: Asked) =>
  workflow === null ? "" : fillBlanks(workflow, values).name;

/**
 * What the person typed as their goal. Who starts from a template types nothing, and the first
 * question of a template asks for just that. It is empty when they answered nothing either.
 */
export function typedGoalOf(work: Asked): string {
  const [first] = work.workflow?.blanks ?? [];
  const answer = first === undefined ? "" : (work.values[first.id] ?? "").trim();
  return work.goal || answer;
}

/** What the person wants, or what the drawing is called when they typed nothing. */
export const goalOf = (work: Asked): string => typedGoalOf(work) || nameOf(work);

/**
 * The name of a work in lists. All works of one template have the same drawing, so they take their
 * goal, and so does one that has no drawing yet.
 */
export function titleOf(work: Asked & Pick<WorkRecord, "origin">): string {
  if (work.origin.kind !== "template" && work.workflow !== null) return nameOf(work);
  const line = goalOf(work).split("\n", 1)[0]?.trim() ?? "";
  if (line.length <= LONGEST_TITLE) return line;
  const cut = line.slice(0, LONGEST_TITLE - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), LONGEST_TITLE / 2)).trimEnd()}…`;
}

/** The card that a chat can be: the first one that an agent does and that waits for nothing. */
export const cardOfChat = ({ steps }: Workflow): string | null =>
  steps.find(({ kind, after }) => kind === "agent" && after.length === 0)?.id ?? null;
