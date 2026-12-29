import { riskyCommand } from "./risky-command.ts";
import type { AgentStep, CheckStep, Step, Workflow } from "./workflow.ts";

/** What must be finished before each step can start, by id. In a circle, a step is before itself. */
export type StepsBefore = ReadonlyMap<string, ReadonlySet<string>>;

/** Follows the arrows back from every step. Arrows from steps that do not exist lead nowhere. */
export function stepsBefore({ steps }: Pick<Workflow, "steps">): StepsBefore {
  const after = new Map<string, readonly string[]>();
  for (const step of steps) after.set(step.id, [...(after.get(step.id) ?? []), ...step.after]);
  const before = new Map<string, ReadonlySet<string>>();
  for (const id of after.keys()) {
    const found = new Set<string>();
    const open = [...(after.get(id) ?? [])];
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      const further = after.get(next);
      if (further === undefined || found.has(next)) continue;
      found.add(next);
      for (const earlier of further) open.push(earlier);
    }
    before.set(id, found);
  }
  return before;
}

/** Everything that comes after a step, however far away. In a circle, a step is after itself. */
export function stepsAfter(
  { steps }: Pick<Workflow, "steps">,
  stepId: string,
): ReadonlySet<string> {
  const found = new Set<string>();
  const open = [stepId];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    for (const { id, after } of steps) {
      if (!after.includes(next) || found.has(id)) continue;
      found.add(id);
      open.push(id);
    }
  }
  return found;
}

/** Whether a step may edit files. Two of these must never run at the same time. */
export const isWriter = (step: Step): step is AgentStep =>
  step.kind === "agent" && step.files === "changes";

/** Whether a step looks at the work of others, or lets the person decide about it. */
export const isGuard = (step: Step): step is Exclude<Step, AgentStep> => step.kind !== "agent";

/** Whether a step runs a command. */
export const isCheck = (step: Step): step is CheckStep => step.kind === "check";

/** Whether a step can prove something: a command that looks at the work, not one that publishes it. */
export const canProve = (step: Step): step is CheckStep =>
  isCheck(step) && !riskyCommand(step.command);
