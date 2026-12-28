import type { CallError, StartFrom } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import type { OldDraft, ReadyAgent } from "../host.ts";
import { asCallError } from "../problems.ts";
import {
  afterMaking,
  choosing,
  type Fields,
  openTemplate,
  ownAnswers,
  settle,
  useChoice,
} from "./start-choices.ts";
import { type Goal, whyAgentCannot, whyNotDraw } from "./why-not-draw.ts";

/** What stands between the message box and a new piece of work. */
export interface Start {
  /** Who draws, or what is there already. `null` while no agent is ready and nothing is chosen. */
  readonly from: StartFrom | null;
  /** `null` leaves a template also where no agent is ready. */
  readonly setFrom: (from: StartFrom | null) => void;
  /** What "Draw it for me" goes back to: the agent and model chosen last. */
  readonly byAgent: StartFrom | null;
  /** Why Send is off: the chosen agent or model is not there any more. `null` while nothing is wrong with it. */
  readonly sendOff: string | null;
  /** What the person typed into the blanks of a template, without the goal of the message box. */
  readonly typedFor: (templateId: string) => Readonly<Record<string, string>>;
  /** Tells the templates of the project, so that no answer stands at one that is not there. */
  readonly settle: (fields: Fields) => void;
  /** The goal was sent and the server has not answered yet. */
  readonly sending: boolean;
  readonly problem: CallError | null;
  /** Sends the goal. Gives the new work, or `null` when it failed and `problem` says why. */
  readonly draw: (goal: Goal) => Promise<string | null>;
}

const inPlaceOf = (old: OldDraft | null) =>
  old === null ? {} : { replaces: { workId: old.workId, seen: old.seen } };

interface Box {
  /** Names the message box, because the app keeps one component for many chats. */
  readonly boxKey: string;
  readonly createWork: Calls["createWork"];
  readonly agents: readonly ReadyAgent[];
  readonly projectId: string | null;
  /** Tells the project from the one with the same id on another computer. */
  readonly projectKey?: string;
  /** The chat the person is in, so that the agent that draws knows what was said there. */
  readonly chatId: string | null;
  /** The draft whose place the new work takes. Its agent and model are chosen at first. */
  readonly replaces?: OldDraft | null;
}

/** Keeps the choice above one message box, and starts the work when the person presses Send. */
export function useStart({
  boxKey,
  createWork,
  agents,
  projectId,
  projectKey = projectId ?? "",
  chatId,
  replaces = null,
}: Box): Start {
  const [choice, change] = useChoice(boxKey);
  const { drawers, sending, problem } = choice;
  // A new goal begins with the agent of the old draft, whatever was chosen at this box before.
  const oldId = replaces?.workId ?? null;
  const drawer = drawers[oldId ?? ""];
  const agent = agents[0]?.agent;
  const usual = replaces?.from ?? null;
  const byAgent =
    drawer ?? usual ?? (agent ? { kind: "agent" as const, agent, model: null } : null);
  const from = openTemplate(choice, oldId) ?? byAgent;
  const off = whyAgentCannot(from, agents);
  const draw = async (goal: Goal) => {
    if (projectId === null || sending) return null;
    const notSent = off ?? whyNotDraw({ ...goal, from });
    if (notSent !== null || from === null) {
      change(() => ({ problem: notSent }));
      return null;
    }
    change(() => ({ sending: true, problem: null }));
    try {
      const asked = { projectId, goal: goal.goal, from, chatId, ...inPlaceOf(replaces) };
      const { workId } = await createWork(asked);
      change((now) => afterMaking(now, choice));
      return workId;
    } catch (error) {
      change(() => ({ sending: false, problem: asCallError(error) }));
      return null;
    }
  };
  const setFrom = (next: StartFrom | null) =>
    change((now) => ({ ...choosing(now, next, oldId), problem: null }));
  const typedFor = (templateId: string) => ownAnswers(choice, templateId);
  const settleHere = (fields: Fields) => settle(boxKey, projectKey, fields);
  const sendOff = off === null ? null : `${off.message} ${off.nextAction}`;
  const start = { from, setFrom, byAgent, sendOff, typedFor, sending, problem, draw };
  return { ...start, settle: settleHere };
}
