// Not in `startBoxes.ts`: the connections import that file, and the archived chats need them.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { ScopedProjectRef, ScopedThreadRef } from "@combraton-base/contracts";

import { useComposerDraftStore } from "../composerDraftStore";
import { readArchivedThreadShells } from "../lib/archivedThreadsState";
import { forgetBox } from "./startBoxes";

type Chat = Pick<ScopedThreadRef, "environmentId"> & { readonly id: ScopedThreadRef["threadId"] };

/**
 * Forgets what was chosen and typed above the message boxes of a project that is gone: of its new and
 * its archived chats, and of `chats`. A new chat that went to another project before is not one.
 */
export function forgetBoxesOf(project: ScopedProjectRef, chats: readonly Chat[] = []): void {
  const { environmentId, projectId } = project;
  const drafts = Object.values(useComposerDraftStore.getState().draftThreadsByThreadKey).filter(
    (draft) => draft.environmentId === environmentId && draft.projectId === projectId,
  );
  const archived = readArchivedThreadShells(environmentId).filter(
    (chat) => chat.projectId === projectId,
  );
  for (const draft of drafts) forgetBox(draft);
  for (const chat of [...chats, ...archived]) {
    forgetBox(scopeThreadRef(chat.environmentId, chat.id));
  }
}
