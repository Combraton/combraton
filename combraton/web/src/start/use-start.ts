import type { CallError, StartFrom } from "@combraton/drawing/views";

import type { Calls } from "../calls.ts";
import type { ReadyAgent } from "../host.ts";
import { asCallError } from "../problems.ts";
import { useStateFor } from "../use-state-for.ts";
import { type Goal, whyNotDraw } from "./why-not-draw.ts";

/** What stands between the message box and a new piece of work. */
export interface Start {
  /** Who draws, or what is there already. `null` while no agent is ready and nothing is chosen. */
  readonly from: StartFrom | null;
  readonly setFrom: (from: StartFrom) => void;
  /** The goal was sent and the server has not answered yet. */
  readonly sending: boolean;
  readonly problem: CallError | null;
  /** Sends the goal. Gives the new work, or `null` when it failed and `problem` says why. */
  readonly draw: (goal: Goal) => Promise<string | null>;
}

interface Choice {
  readonly chosen: StartFrom | null;
  readonly sending: boolean;
  readonly problem: CallError | null;
}

const nothingChosen: Choice = { chosen: null, sending: false, problem: null };

/** Keeps the choice above one message box, and starts the work when the person presses Send. */
export function useStart({
  boxKey,
  createWork,
  agents,
  projectId,
  chatId,
}: {
  /** Names the message box, because the app keeps one component for many chats. */
  readonly boxKey: string;
  readonly createWork: Calls["createWork"];
  readonly agents: readonly ReadyAgent[];
  readonly projectId: string | null;
  /** The chat the person is in, so that the agent that draws knows what was said there. */
  readonly chatId: string | null;
}): Start {
  const [{ chosen, sending, problem }, change] = useStateFor(boxKey, nothingChosen);
  const agent = agents[0]?.agent;
  const from = chosen ?? (agent ? { kind: "agent" as const, agent, model: null } : null);
  const draw = async (goal: Goal) => {
    if (projectId === null || sending) return null;
    const notSent = whyNotDraw({ ...goal, from });
    if (notSent !== null || from === null) {
      change({ problem: notSent });
      return null;
    }
    change({ sending: true, problem: null });
    try {
      const { workId } = await createWork({ projectId, goal: goal.goal, from, chatId });
      change({ sending: false });
      return workId;
    } catch (error) {
      change({ sending: false, problem: asCallError(error) });
      return null;
    }
  };
  return { from, setFrom: (next) => change({ chosen: next }), sending, problem, draw };
}
