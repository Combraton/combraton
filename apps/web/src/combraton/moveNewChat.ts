import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";

import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { moveDraftToProject } from "../lib/moveDraftToProject";
import { takeChoiceAlong } from "./startBoxes";

/**
 * Takes a new chat to the folder of another project, with its words and with the choice of Workflow.
 * For one that is still empty, the app opens the new chat of that project instead.
 */
export function useMoveNewChat() {
  const openNewChat = useNewThreadHandler();
  return async (draftId: DraftId, project: EnvironmentProject): Promise<void> => {
    if (moveDraftToProject(draftId, project)) return;
    const group = useComposerDraftStore.getState().getDraftSession(draftId)?.group;
    const follow = takeChoiceAlong(draftId);
    const place = scopeProjectRef(project.environmentId, project.id);
    follow(await openNewChat(place, group ? { group } : {}));
  };
}
