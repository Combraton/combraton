// What each message box is to start: one agent, or a workflow, maybe in the place of an old draft.
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, ProjectId } from "@combraton-base/contracts";
import type { Host, OldDraft, StartKind } from "@combraton/web";
import { create } from "zustand";

import { useNewThreadHandler } from "../hooks/useHandleNewThread";

/** The choice at one message box. */
export interface BoxState {
  readonly kind: StartKind;
  /** The work that has started while the person went on typing or was in another chat. */
  readonly startedWorkId: string | null;
  /** The draft whose place the new workflow takes. */
  readonly replaces: OldDraft | null;
}

const oneAgent: BoxState = { kind: "agent", startedWorkId: null, replaces: null };

// Kept outside the chat page, so that the choice and the note are there after a look elsewhere.
const useBoxes = create<Readonly<Record<string, BoxState>>>(() => ({}));

const changeBox = (boxKey: string, next: Partial<BoxState>) =>
  useBoxes.setState((boxes) => ({ [boxKey]: { ...(boxes[boxKey] ?? oneAgent), ...next } }));

/** The choice at this message box, and the way to change it. */
export function useBox(boxKey: string) {
  const state = useBoxes((boxes) => boxes[boxKey]) ?? oneAgent;
  return [state, (next: Partial<BoxState>) => changeBox(boxKey, next)] as const;
}

/**
 * Opens a new chat with the old goal in its message box, where the next drawing takes the place of
 * the old draft. A box that holds other words of the person is left alone.
 */
export function useChangeGoal(environmentId: EnvironmentId): Host["changeGoal"] {
  const openNewChat = useNewThreadHandler();
  return (old) => {
    const project = scopeProjectRef(environmentId, ProjectId.make(old.projectId));
    void openNewChat(project, { prompt: old.goal }).then((opened) => {
      if (opened === null) return;
      const boxKey = scopedThreadKey(scopeThreadRef(environmentId, opened.threadId));
      changeBox(boxKey, { kind: "workflow", replaces: old });
    });
  };
}
