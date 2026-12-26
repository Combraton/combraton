// Archiving a piece of work and bringing it back, as the app does it with a chat.
import * as ThreadUndo from "@combraton-base/client-runtime/state/thread-undo";
import type { WorkState } from "@combraton/drawing/views";
import { asCallError, type Calls, canArchive } from "@combraton/web";
import { getMessages, msg } from "gt-react";
import { AsyncResult } from "effect/reactivity";

import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { showThreadUndoNotice } from "../hooks/showThreadUndoNotice";

/** A piece of work on one server, and the call of that server. */
export interface ArchiveTarget {
  /** Names it among the work of all servers. */
  readonly key: string;
  readonly workId: string;
  readonly archiveWork: Calls["archiveWork"];
}

const whyNot = (error: unknown) => {
  const { message, nextAction } = asCallError(error);
  return `${message} ${nextAction}`;
};

async function report(title: string, error: unknown) {
  const m = await getMessages();
  toastManager.add(
    stackedThreadToast({ type: "error", title: m(title), description: whyNot(error) }),
  );
}

/** Brings it back. A still open "Undo" for it goes. */
export async function unarchive({ key, workId, archiveWork }: ArchiveTarget): Promise<void> {
  ThreadUndo.invalidate("archive", key);
  try {
    await archiveWork({ workId, archived: false });
  } catch (error) {
    await report(msg("Failed to unarchive work"), error);
  }
}

/** Archives it and offers "Undo" for a moment. A refusal of the server is shown. */
export async function archive({ key, workId, archiveWork }: ArchiveTarget): Promise<void> {
  const claim = ThreadUndo.begin("archive", key);
  try {
    await archiveWork({ workId, archived: true });
  } catch (error) {
    claim.finish();
    await report(msg("Failed to archive work"), error);
    return;
  }
  showThreadUndoNotice({
    action: "ArchivedWork",
    claim,
    failureTitle: msg("Failed to undo archive"),
    undo: async () => {
      try {
        await archiveWork({ workId, archived: false });
        return AsyncResult.success(undefined);
      } catch (error) {
        return { _tag: "Refused", message: whyNot(error) };
      }
    },
  });
}

/** Asks, then archives only if it still may be: the row can change while the question is open. */
export async function archiveAfterAsking({
  ask,
  stateNow,
  ...target
}: ArchiveTarget & {
  readonly ask: () => Promise<boolean>;
  readonly stateNow: () => WorkState | undefined;
}): Promise<void> {
  if (!(await ask())) return;
  const state = stateNow();
  if (state !== undefined && canArchive(state)) await archive(target);
}
