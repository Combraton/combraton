import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { pastedSecretReferenceFiles } from "@combraton-base/client-runtime/secret-request";
import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";
import { wordsStayed } from "@combraton/web";
import { type AnyRouter, useRouter } from "@tanstack/react-router";

import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { moveDraftToProject } from "../lib/moveDraftToProject";
import { leaveBoxesOf, takeChoiceAlong } from "./startBoxes";

/** Whether the words of a new chat hold a pasted secret, and so stay on their computer. */
export const holdsSecret = (draftId: DraftId): boolean => {
  const words = useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt ?? "";
  return pastedSecretReferenceFiles(words).length > 0;
};

/**
 * Moves a new chat with its words to `project`. `false` when it is empty or its words stay behind,
 * which the person is told. The caller then opens the new chat of that project.
 */
export function moveChatWithWords(
  draftId: DraftId,
  project: EnvironmentProject,
  router: AnyRouter,
): boolean {
  const { draftThreadsByThreadKey: before, getDraftSession } = useComposerDraftStore.getState();
  if (moveDraftToProject(draftId, project)) {
    leaveBoxesOf(before);
    return true;
  }
  if (holdsSecret(draftId) && getDraftSession(draftId)?.environmentId !== project.environmentId) {
    const { button, ...says } = wordsStayed;
    const open = () => {
      toastManager.close(id);
      void router.navigate({ to: "/draft/$draftId", params: { draftId } });
    };
    const actionProps = { children: button, onClick: open };
    const id = toastManager.add(stackedThreadToast({ type: "info", ...says, actionProps }));
  }
  return false;
}

/**
 * Takes a new chat to the folder of another project, with its words and with the choice of Workflow.
 * For one that is still empty, the app opens the new chat of that project instead.
 */
export function useMoveNewChat() {
  const openNewChat = useNewThreadHandler();
  const router = useRouter();
  return async (draftId: DraftId, project: EnvironmentProject): Promise<void> => {
    if (moveChatWithWords(draftId, project, router)) return;
    const group = useComposerDraftStore.getState().getDraftSession(draftId)?.group;
    const follow = takeChoiceAlong(draftId);
    const place = scopeProjectRef(project.environmentId, project.id);
    follow(await openNewChat(place, group ? { group } : {}));
  };
}
