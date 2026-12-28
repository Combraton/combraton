// "One agent | Workflow" at the message box. With Workflow, Send draws a workflow for the goal.
import type { EnvironmentId } from "@combraton-base/contracts";
import { ClosedChatNote, KindChoice, type OldDraft, StartedNote, useStart } from "@combraton/web";
import { type ComponentProps, lazy, type ReactNode, Suspense } from "react";

import type { DraftId } from "../composerDraftStore";
import { useReadyAgents } from "./agents";
import { useIsClosedChat } from "./allWork";
import { callsFor } from "./calls";
import { CombratonScreens, useOpenWork } from "./host";
import { leftAsItIs, type MessageBox, sendGoal } from "./sendGoal";
import { type BoxState, projectKeyOf, useBox } from "./startBoxes";
import { useIsStepChat } from "./stepBox";
import { workflowBoxClass } from "./workflowBox";
import { WorkflowStartFolder } from "./WorkflowStartFolder";

type ChangeBox = (next: Partial<BoxState>) => void;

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

// In a narrow box, as beside a list or a panel, only its icons, so that the model keeps its room.
function Choice({ kind, change }: Pick<BoxState, "kind"> & { readonly change: ChangeBox }) {
  return (
    <div className="@max-[30rem]/composer-surface:[&_button>span]:sr-only">
      <KindChoice kind={kind} onChange={(next) => change({ kind: next, replaces: null })} />
    </div>
  );
}

// "Cancel" goes back to the old draft. A goal that the person did not touch goes too, and words of
// their own stay in the box.
const takesPlaceOf = (
  old: OldDraft | null,
  box: MessageBox,
  change: ChangeBox,
  goBack: (workId: string) => void,
) => {
  if (old === null) return undefined;
  const onCancel = () => {
    const isUntouched = box.readText().trim() === old.goal.trim();
    if (isUntouched) box.write("");
    change({ replaces: null, ...(isUntouched ? { kind: "agent" } : {}) });
    goBack(old.workId);
  };
  return { title: old.title, onCancel };
};

// The chat may have gone to another computer since Send, but its work has not.
function useStartedNote(started: BoxState["started"], here: EnvironmentId, close: () => void) {
  const openWork = useOpenWork(started?.environmentId ?? here);
  if (started === null) return null;
  const open = () => {
    close();
    openWork(started.workId);
  };
  return <StartedNote onOpen={open} onClose={close} />;
}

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

// Before a folder is chosen, Send does nothing, also not with the keyboard.
const withoutFolder = (draftId: DraftId, note: ReactNode) => ({
  panel: (
    <>
      {note}
      <WorkflowStartFolder draftId={draftId} />
    </>
  ),
  hidesBox: false,
  sendOff: "Choose a folder first.",
  send: async (event?: { preventDefault: () => void }) => event?.preventDefault(),
});

interface WorkflowPlace {
  readonly boxKey: string;
  readonly box: MessageBox;
  readonly environmentId: EnvironmentId;
  readonly projectId: string | null;
  readonly chatId: string | null;
  /** A chat that has no message yet, which can still go to another project. */
  readonly draftId: DraftId | null;
  /** The chat has no project, only a folder of its own, where no workflow can work. */
  readonly isWithoutProject: boolean;
  /** `false` while Send means something else, such as an answer to the agent. */
  readonly offered: boolean;
  /** The chat works in a worktree and not in the project's folder. */
  readonly ownWorkspace: boolean;
}

/**
 * Keeps the choice of each message box by its `boxKey`: the chat page stays the same component when
 * the person goes to another chat. `projectId` is `null` while no project is chosen.
 */
export function useWorkflowStart(place: WorkflowPlace): WorkflowStart {
  const { boxKey, box, environmentId, projectId, chatId, offered, ownWorkspace } = place;
  const { draftId, isWithoutProject } = place;
  const [{ kind, started, replaces: old }, change] = useBox(boxKey);
  // In another project it takes the place of nothing.
  const replaces = old?.projectId === projectId ? old : null;
  const isClosed = useIsClosedChat(environmentId, chatId);
  const isStep = useIsStepChat(environmentId, chatId);
  const agents = useReadyAgents(environmentId);
  const openWork = useOpenWork(environmentId);
  const { createWork } = callsFor(environmentId);
  const projectKey = projectKeyOf(environmentId, projectId);
  const start = useStart({ boxKey, createWork, agents, projectId, projectKey, chatId, replaces });
  const note = useStartedNote(started, environmentId, () => change({ started: null }));
  const boxClass = workflowBoxClass(false);
  const asAlways = { panel: note, send: null, sendOff: null, hidesBox: false, boxClass };
  if (isClosed) return { choice: null, ...asAlways, panel: <ClosedChatNote />, hidesBox: true };
  // The chat of a step belongs to a drawing already.
  const isStuck = isWithoutProject && draftId === null;
  if (!offered || isStep || isStuck || projectId === null) return { choice: null, ...asAlways };
  const choice = <Choice kind={kind} change={change} />;
  if (kind === "agent") return { choice, ...asAlways };
  const inSight = workflowBoxClass(true, ownWorkspace);
  if (isWithoutProject && draftId !== null) {
    return { choice, ...withoutFolder(draftId, note), boxClass: inSight };
  }
  const hidesBox = start.from?.kind === "template";
  const send = (event?: { preventDefault: () => void }) => {
    event?.preventDefault();
    return sendGoal(hidesBox ? leftAsItIs(box) : box, start.draw, ({ workId, open }) => {
      change({ kind: "agent", started: open ? null : { workId, environmentId }, replaces: null });
      if (open) openWork(workId);
    });
  };
  // The template goes with the new goal that it was chosen for.
  const goBack = (workId: string) => {
    start.setFrom(null);
    openWork(workId);
  };
  const panel = (
    <Panel
      {...{ environmentId, projectId, note, start }}
      onDraw={() => void send()}
      goalSoFar={box.readText}
      takesPlace={takesPlaceOf(replaces, box, change, goBack)}
    />
  );
  return { choice, panel, hidesBox, send, sendOff: start.sendOff, boxClass: inSight };
}
