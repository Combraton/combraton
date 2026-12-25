import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@combraton-base/client-runtime/environment";
import { type EnvironmentId, ProjectId } from "@combraton-base/contracts";
import type { Host } from "@combraton/web";

import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { changeBox } from "./startBoxes";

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
