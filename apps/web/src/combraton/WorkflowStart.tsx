// "One agent | Workflow" at the message box. With Workflow, Send draws a workflow for the goal.
import type { EnvironmentId } from "@combraton-base/contracts";
import { ClosedChatNote, KindChoice, StartedNote, type StartKind, useStart } from "@combraton/web";
import { type ComponentProps, lazy, type ReactNode, Suspense } from "react";
import { create } from "zustand";

import { useReadyAgents } from "./agents";
import { useIsClosedChat } from "./allWork";
import { callsFor } from "./calls";
import { CombratonScreens, useOpenWork } from "./host";
import { leftAsItIs, type MessageBox, sendGoal } from "./sendGoal";
import { workflowBoxClass } from "./workflowBox";

const StartPanel = lazy(() =>
  import("@combraton/web/start-panel").then((module) => ({ default: module.StartPanel })),
);

/** What the chat puts into its message box, and the Send it uses while Workflow is chosen. */
export interface WorkflowStart {
  readonly choice: ReactNode;
  readonly panel: ReactNode;
  /** The box is out of sight: the questions of a template take its place, or the chat cannot go on. */
  readonly hidesBox: boolean;
  /** Why Send is off: the agent chosen to draw is not ready. */
  readonly sendOff: string | null;
  /** For the box around the message box: with Workflow it hides the controls of a normal chat. */
  readonly boxClass: string;
  /** `null` while one agent is chosen: the chat then sends as always. */
  readonly send: ((event?: { preventDefault: () => void }) => Promise<void>) | null;
}

interface BoxState {
  readonly kind: StartKind;
  /** The work that has started while the person went on typing or was in another chat. */
  readonly startedWorkId: string | null;
}

const oneAgent: BoxState = { kind: "agent", startedWorkId: null };

// Kept outside the chat page, so that the choice and the note are there after a look elsewhere.
const useBoxes = create<Readonly<Record<string, BoxState>>>(() => ({}));

function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? oneAgent;
  const change = (next: Partial<BoxState>) =>
    useBoxes.setState((boxes) => ({ [boxKey]: { ...(boxes[boxKey] ?? oneAgent), ...next } }));
  return [state, change] as const;
}

const startedNote = (
  workId: string | null,
  close: () => void,
  openWork: (workId: string) => void,
): ReactNode => {
  if (workId === null) return null;
  const open = () => {
    close();
    openWork(workId);
  };
  return <StartedNote onOpen={open} onClose={close} />;
};

// The panel above the message box, with the note of a work that has started.
function Panel({
  environmentId,
  note,
  ...panel
}: ComponentProps<typeof StartPanel> & {
  readonly environmentId: EnvironmentId;
  readonly note: ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      {note}
      <CombratonScreens environmentId={environmentId}>
        <StartPanel {...panel} />
      </CombratonScreens>
    </Suspense>
  );
}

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
  ownWorkspace,
}: {
  readonly boxKey: string;
  readonly box: MessageBox;
  readonly environmentId: EnvironmentId;
  readonly projectId: string | null;
  readonly chatId: string | null;
  /** `false` while Send means something else, such as an answer to the agent. */
  readonly offered: boolean;
  /** The chat works in a worktree and not in the project's folder. */
  readonly ownWorkspace: boolean;
}): WorkflowStart {
  const [{ kind, startedWorkId }, change] = useBox(boxKey);
  const isClosed = useIsClosedChat(environmentId, chatId);
  const agents = useReadyAgents(environmentId);
  const openWork = useOpenWork(environmentId);
  const { createWork } = callsFor(environmentId);
  const start = useStart({ boxKey, createWork, agents, projectId, chatId });
  const note = startedNote(startedWorkId, () => change({ startedWorkId: null }), openWork);
  const boxClass = workflowBoxClass(false);
  const asAlways = { panel: note, send: null, sendOff: null, hidesBox: false, boxClass };
  if (isClosed) return { choice: null, ...asAlways, panel: <ClosedChatNote />, hidesBox: true };
  if (!offered || projectId === null) return { choice: null, ...asAlways };
  const choice = <KindChoice kind={kind} onChange={(next) => change({ kind: next })} />;
  if (kind === "agent") return { choice, ...asAlways };
  const hidesBox = start.from?.kind === "template";
  const send = (event?: { preventDefault: () => void }) => {
    event?.preventDefault();
    return sendGoal(hidesBox ? leftAsItIs(box) : box, start.draw, ({ workId, open }) => {
      change({ kind: "agent", startedWorkId: open ? null : workId });
      if (open) openWork(workId);
    });
  };
  const panel = (
    <Panel
      {...{ environmentId, projectId, note, start }}
      onDraw={() => void send()}
      goalSoFar={box.readText}
    />
  );
  const inSight = workflowBoxClass(true, ownWorkspace);
  return { choice, panel, hidesBox, send, sendOff: start.sendOff, boxClass: inSight };
}
