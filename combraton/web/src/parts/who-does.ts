import type { Step } from "@combraton/drawing";

import { agentNames } from "./agent-mark.tsx";

/** Who does a step, in a word or two. */
export const whoDoes = (step: Step) =>
  step.kind === "check" ? "a command" : step.kind === "question" ? "you" : agentNames[step.agent];
