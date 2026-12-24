// "One agent | Workflow" at the message box. With Workflow, Send draws a workflow for the goal.
import type { EnvironmentId } from "@combraton-base/contracts";
import { KindChoice, type StartKind, useStart } from "@combraton/web";
import { lazy, type ReactNode, Suspense, useState } from "react";

import { useReadyAgents } from "./agents";
import { callsFor } from "./calls";
import { CombratonScreens, useOpenWork } from "./host";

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

/** Keeps the choice of one message box. `projectId` is `null` while no project is chosen. */
export function useWorkflowStart({
  environmentId,
  projectId,
  chatId,
  offered,
  readGoal,
  clearGoal,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: string | null;
  readonly chatId: string | null;
  readonly offered: boolean;
  readonly readGoal: () => string;
  readonly clearGoal: () => void;
}): WorkflowStart {
  const [kind, setKind] = useState<StartKind>("agent");
  const agents = useReadyAgents(environmentId);
  const openWork = useOpenWork(environmentId);
  const { createWork } = callsFor(environmentId);
  const start = useStart({ createWork, agents, projectId, chatId });
  if (!offered || projectId === null) return { choice: null, panel: null, send: null };
  const draw = async () => {
    const workId = await start.draw(readGoal().trim());
    if (workId === null) return;
    clearGoal();
    setKind("agent");
    openWork(workId);
  };
  return {
    choice: <KindChoice kind={kind} onChange={setKind} />,
    panel:
      kind === "agent" ? null : (
        <Suspense fallback={null}>
          <CombratonScreens environmentId={environmentId}>
            <StartPanel projectId={projectId} start={start} />
          </CombratonScreens>
        </Suspense>
      ),
    send:
      kind === "agent"
        ? null
        : (event) => {
            event?.preventDefault();
            return draw();
          },
  };
}
