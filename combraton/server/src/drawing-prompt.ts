// What an agent that draws is told: the goal, what is known about the project, and how to draw.
import { authorPrompt, changePrompt, type DrawingOrder } from "@combraton/drawing";
import { StepMemory } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { goalOf } from "./goal.ts";
import { projectFacts } from "./project-facts.ts";
import { drawingRules, projectFolderOf } from "./project-setup.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { ByAgent, WorkRecord } from "./records.ts";
import { isShared } from "./shared-templates.ts";

const orderFor = Effect.fnUntraced(function* (work: WorkRecord, byAgent: ByAgent) {
  const { projectId } = work;
  const goal = goalOf(work);
  const ready = yield* (yield* ReadyAgents).list;
  const memoryText = yield* (yield* StepMemory).textFor({
    runId: byAgent.drawingId,
    stepId: "drawing",
    round: 1,
    goal,
    brief: byAgent.words,
    agent: byAgent.agent,
  });
  const order: DrawingOrder = {
    goal: work.workflow === null ? [goal, byAgent.words].filter(Boolean).join("\n\n") : goal,
    agents: ready.includes(byAgent.agent) ? ready : [byAgent.agent, ...ready],
    drawingRules: yield* drawingRules(projectId),
    projectFacts: yield* projectFacts(projectId, yield* projectFolderOf(projectId)),
    memoryText,
  };
  return order;
});

/** The whole text for the agent: a new drawing for a goal, or a change of the one that is there. */
export const promptFor = Effect.fnUntraced(function* (work: WorkRecord, byAgent: ByAgent) {
  const { workflow, origin } = work;
  const order = yield* orderFor(work, byAgent);
  if (workflow === null) return authorPrompt(order);
  const isFromAFile = origin.kind === "template" && isShared(origin.templateId);
  return changePrompt(order, { workflow, words: byAgent.words, isFromAFile });
});
