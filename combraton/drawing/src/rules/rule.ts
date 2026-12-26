import type { RuleId } from "../check.ts";
import type { Step, Workflow } from "../workflow.ts";

/** A small edit that may mend a finding, or `null` when it does not fit this drawing. */
export type Mend = () => Workflow | null;

/** One place that breaks a rule. `mends` are safe edits that may help, the best one first. */
export interface Finding {
  readonly stepId: string | null;
  readonly text: string;
  readonly mends?: readonly Mend[];
  /** Only tells a person, and never stops them. An agent has to mend it. */
  readonly isHint?: boolean;
}

/** One rule: its number, the sentence an agent is told, and the places where a drawing breaks it. */
export interface Rule {
  readonly number: RuleId;
  readonly sentence: string;
  readonly check: (workflow: Workflow) => readonly Finding[];
}

/** A finding at one step. */
export const at = (step: Step, text: string, ...mends: readonly Mend[]): Finding => ({
  stepId: step.id,
  text,
  mends,
});
