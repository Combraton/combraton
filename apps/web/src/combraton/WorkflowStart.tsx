// "One agent | Workflow" at the message box. With Workflow, Send draws a workflow for the goal.
import type { EnvironmentId } from "@combraton-base/contracts";
import { KindChoice, type StartKind, useStart, useStateFor } from "@combraton/web";
import { lazy, type ReactNode, Suspense } from "react";

import { useReadyAgents } from "./agents";
import { callsFor } from "./calls";
import { CombratonScreens, useOpenWork } from "./host";
import { type MessageBox, sendGoal } from "./sendGoal";

const StartPanel = lazy(() =>
  import("@combraton/web/start-panel").then((module) => ({ default: module.StartPanel })),
);

/** What the chat puts into its message box, and the Send it uses while Workflow is chosen. */
export interface WorkflowStart {
  readonly choice: ReactNode;
  readonly panel: ReactNode;
  /** `null` while one agent is chosen: the chat then sends as always. */
  readonly send: ((event?: { preventDefault: () => void }) => Promise<void>) | null;
}

const oneAgent: { readonly kind: StartKind } = { kind: "agent" };

/**
 * Keeps the choice of each message box by its `boxKey`: the chat page stays the same component when
 * the person goes to another chat. `projectId` is `null` while no project is chosen.
 */
export function useWorkflowStart({
  boxKey,
  box,
  environmentId,
  projectId,
  chatId,
  offered,
}: {
  readonly boxKey: string;
  readonly box: MessageBox;
  readonly environmentId: EnvironmentId;
  readonly projectId: string | null;
  readonly chatId: string | null;
  /** `false` while Send means something else, such as an answer to the agent. */
  readonly offered: boolean;
}): WorkflowStart {
  const [{ kind }, choose] = useStateFor(boxKey, oneAgent);
  const agents = useReadyAgents(environmentId);
  const openWork = useOpenWork(environmentId);
  const { createWork } = callsFor(environmentId);
  const start = useStart({ boxKey, createWork, agents, projectId, chatId });
  if (!offered || projectId === null) return { choice: null, panel: null, send: null };
  const choice = <KindChoice kind={kind} onChange={(next) => choose({ kind: next })} />;
  if (kind === "agent") return { choice, panel: null, send: null };
  const clear = () => {
    box.clear();
    choose(oneAgent);
  };
  const send = () => sendGoal({ ...box, clear }, start.draw, openWork);
  const panel = (
    <Suspense fallback={null}>
      <CombratonScreens environmentId={environmentId}>
        <StartPanel projectId={projectId} start={start} onDraw={() => void send()} />
      </CombratonScreens>
    </Suspense>
  );
  return {
    choice,
    panel,
    send: (event) => {
      event?.preventDefault();
      return send();
    },
  };
}
