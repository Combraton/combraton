import type { CallError, StartFrom } from "@combraton/drawing/views";
import { useState } from "react";

import type { Calls } from "../calls.ts";
import type { ReadyAgent } from "../host.ts";
import { asCallError } from "../problems.ts";

/** What stands between the message box and a new piece of work. */
export interface Start {
  /** Who draws, or what is there already. */
  readonly from: StartFrom;
  readonly setFrom: (from: StartFrom) => void;
  /** The goal was sent and the server has not answered yet. */
  readonly sending: boolean;
  readonly problem: CallError | null;
  /** Sends the goal. Gives the new work, or `null` when it failed and `problem` says why. */
  readonly draw: (goal: string) => Promise<string | null>;
}

/** Keeps the choice above the message box, and starts the work when the person presses Send. */
export function useStart({
  createWork,
  agents,
  projectId,
  chatId,
}: {
  readonly createWork: Calls["createWork"];
  readonly agents: readonly ReadyAgent[];
  readonly projectId: string | null;
  /** The chat the person is in, so that the agent that draws knows what was said there. */
  readonly chatId: string | null;
}): Start {
  const [chosen, setFrom] = useState<StartFrom | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<CallError | null>(null);
  const from = chosen ?? { kind: "agent", agent: agents[0]?.agent ?? "claude", model: null };
  const draw = async (goal: string) => {
    if (projectId === null || sending) return null;
    setSending(true);
    setProblem(null);
    const work = await createWork({ projectId, goal, from, chatId }).catch((error: unknown) => {
      setProblem(asCallError(error));
      return null;
    });
    setSending(false);
    return work?.workId ?? null;
  };
  return { from, setFrom, sending, problem, draw };
}
