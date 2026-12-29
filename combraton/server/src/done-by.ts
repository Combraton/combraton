// Who does a step: the agent, its model and its effort, apart from what the step is about.
import { agentNames, effortName, type Step } from "@combraton/drawing";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { nameOfModel } from "./models.ts";

/** A step without who does it, and how hard they think. */
export const withoutWho = (step: Step) =>
  "agent" in step ? { ...step, agent: null, model: null, effort: null } : step;

type Worked = Extract<Step, { readonly agent: unknown }>;

// "Codex with its usual model". The model and the effort are only told when the other step differs in them.
const whoDoes = Effect.fnUntraced(function* (step: Worked, other: Worked) {
  const { agent, model, effort } = step;
  const details: string[] = [];
  if (model !== other.model) {
    details.push(model === undefined ? "its usual model" : yield* nameOfModel(model));
  }
  if (effort !== other.effort) {
    details.push(effort === undefined ? "its usual effort" : `the effort ${effortName(effort)}`);
  }
  const name = agentNames[agent];
  return details.length === 0 ? name : `${name} with ${details.join(" and ")}`;
});

/** Who did a step and who has it in the drawing, or `null` when more than that is different. */
export const otherWho = Effect.fnUntraced(function* (did: Step, drawn: Step | undefined) {
  if (drawn === undefined || !("agent" in did) || !("agent" in drawn)) return null;
  if (!Equal.equals(withoutWho(did), withoutWho(drawn))) return null;
  return { did: yield* whoDoes(did, drawn), drawn: yield* whoDoes(drawn, did) };
});
