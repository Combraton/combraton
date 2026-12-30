// What a work becomes when something is new about the agent that draws, without saving it.
import {
  type AgentId,
  agentNames,
  type CheckResult,
  describeChange,
  keepChatCard,
  withChatInFront,
  type Workflow,
} from "@combraton/drawing";
import type { CallError, DrawingCheck } from "@combraton/drawing/views";
import * as Equal from "effect/Equal";

import { cardOfChat, titleOf } from "./goal.ts";
import type { ByAgent, DrawingCopy, WorkRecord } from "./records.ts";

/** What is said of another drawing when `describeChange` finds nothing that will happen differently. */
export const onlyWords = "Only names and descriptions are different now.";

const saidAboutChange = (agent: AgentId, before: Workflow, after: Workflow): string => {
  if (Equal.equals(before, after)) return `${agentNames[agent]} left the drawing as it was.`;
  return describeChange(before, after) ?? onlyWords;
};

/** The work with something new about the agent that draws. */
export const withAgent = (work: WorkRecord, news: Partial<ByAgent>): WorkRecord => ({
  ...work,
  byAgent: work.byAgent && { ...work.byAgent, ...news },
});

/** The work whose agent has got its copy of the project. */
export const withCopy = (work: WorkRecord, copy: DrawingCopy): WorkRecord =>
  withAgent(work, { copies: [...(work.byAgent?.copies ?? []), copy] });

/** The work whose agent has begun in this chat. */
export const withChat = (work: WorkRecord, chatId: string): WorkRecord => {
  const { drawingId, copies } = work.byAgent ?? { drawingId: null, copies: [] };
  return withAgent(work, {
    chatId,
    copies: copies.map((copy) => (copy.drawingId === drawingId ? { ...copy, chatId } : copy)),
  });
};

// When that was new which a work says of its last change: now, or as `before`.
const sinceWhen = (before: WorkRecord, { lastChange }: WorkRecord, now: string) => {
  if (lastChange === before.lastChange) return before.lastChanged;
  return lastChange === null ? null : { at: now };
};

/** The work after something new. When its agent is through, it says since when. */
export const withTime = (before: WorkRecord, work: WorkRecord, updatedAt: string): WorkRecord => ({
  ...(work.drawingState === "drawing" ? work : withAgent(work, { endedAt: updatedAt })),
  lastChanged: sinceWhen(before, work, updatedAt),
  updatedAt,
});

/** The work whose drawing the checker reads now. */
export const withCheckerAtWork = (work: WorkRecord): WorkRecord =>
  withAgent(work, { checker: { found: work.byAgent?.checker?.found ?? null, isAtWork: true } });

/** The work whose drawing went back to its agent for the first or second time. */
export const withSentBack = (
  work: WorkRecord,
  sentBack: number,
  found: DrawingCheck["found"],
): WorkRecord => ({ ...withAgent(work, { checker: { isAtWork: false, found } }), sentBack });

/** The work with a trouble. A drawing that was there before stays, and can still run. */
export const withTrouble = (
  work: WorkRecord,
  { message, nextAction }: Pick<CallError, "message" | "nextAction">,
): WorkRecord => ({
  ...withAgent(work, { trouble: { message, nextAction } }),
  drawingState: work.workflow === null ? "couldNotDraw" : "draft",
  lastChange:
    work.workflow === null ? work.lastChange : `The drawing is as it was. ${message} ${nextAction}`,
});

/** Whether a step has the same agent, model and effort in both drawings. */
const hasSameStep = (one: Workflow | null, other: Workflow | null, stepId: string | null) => {
  const [before, after] = [one, other].map((workflow) =>
    workflow?.steps.find(({ id }) => id === stepId),
  );
  if (!before || !after || !("agent" in before) || !("agent" in after)) return false;
  return (
    before.agent === after.agent && before.model === after.model && before.effort === after.effort
  );
};

/**
 * What an agent drew, with the card of the chat that the work began in. The agent does not draw it.
 * `agent` is the one of that chat, or `null` when no drawing can use it.
 */
export function withChatCard(
  { origin, startedFromChat, workflow: before }: WorkRecord,
  given: CheckResult,
  agent: AgentId | null,
): CheckResult {
  const { workflow } = given;
  if (workflow === null || startedFromChat === null || origin.kind === "chat") return given;
  return {
    ...given,
    workflow: before === null ? withChatInFront(workflow, agent) : keepChatCard(before, workflow),
  };
}

/** The work with what the agent gave. A change that cannot run never replaces a drawing. */
export function withDrawing(
  work: WorkRecord,
  agent: AgentId,
  given: CheckResult,
  isRunning: boolean,
) {
  const { workflow, problems, canRun } = given;
  const name = agentNames[agent];
  if (workflow === null || (work.workflow !== null && !canRun)) {
    const wrong = problems.find(({ level }) => level === "mustFix");
    const message =
      `${name} tried 3 times, but its drawing does not work. ${wrong?.text ?? ""}`.trim();
    // Other words change nothing about a model that was there before.
    const wasThere = wrong?.rule === 19 && hasSameStep(work.workflow, workflow, wrong.stepId);
    const nextAction = wasThere
      ? "Choose another model on its card, then ask again."
      : "Say it in other words.";
    return withTrouble(work, { message, nextAction });
  }
  const before = work.workflow;
  const said = before === null ? null : saidAboutChange(agent, before, workflow);
  const later = isRunning ? " The run that goes on now keeps its drawing." : "";
  const next: WorkRecord = {
    ...work,
    workflow,
    drawingState: "draft",
    title: titleOf({ ...work, workflow }),
    startedFromStep: cardOfChat(work, workflow),
    lastChange: said === null ? null : `${said}${later}`,
  };
  return next;
}
