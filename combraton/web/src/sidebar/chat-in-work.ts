// Where a chat stands among all work. The header, the card under an answer and the drawing of a normal
// chat ask only here, so that they never disagree.
import type { WorkRow } from "@combraton/drawing/views";

import { canArchive, shownRows } from "./rows.ts";

/** What a chat has to do with the work of its server. */
export interface ChatInWork {
  /**
   * The step whose chat it is. `null` for the person's own chat, also when work began with it. The
   * step in it is `null` for the agent that drew, and for a chat of an earlier round or run.
   */
  readonly step: { readonly workId: string; readonly stepId: string | null } | null;
  /** The drawing that began with it and did not run yet, or else the newest work that goes on. */
  readonly begun: { readonly workId: string; readonly isDraft: boolean } | null;
  /** The newest work that began with it and is over. */
  readonly lastWorkId: string | null;
  /** When something last happened in work that began with it and ran, also in the archive. */
  readonly ranAt: string | null;
}

const neverRan = ({ state }: WorkRow) =>
  state === "draft" || state === "drawing" || state === "couldNotDraw";

/** Where this chat stands. Work in the archive does not count for the chat that it began with. */
export function chatInWork(rows: readonly WorkRow[], chatId: string): ChatInWork {
  const stepIn = ({ chats }: WorkRow) => chats.find((one) => one.chatId === chatId);
  const others = rows.filter(({ startedFromChat }) => startedFromChat !== chatId);
  const holder =
    others.find((row) => stepIn(row) !== undefined) ??
    others.find(({ heldChatIds }) => heldChatIds.includes(chatId));
  const own = rows.filter(({ startedFromChat }) => startedFromChat === chatId);
  const shown = shownRows(own);
  const draft = shown.find(({ state }) => state === "draft");
  const open = draft ?? shown.find(({ state }) => !canArchive(state));
  return {
    step: holder ? { workId: holder.workId, stepId: stepIn(holder)?.stepId ?? null } : null,
    begun: open ? { workId: open.workId, isDraft: open === draft } : null,
    lastWorkId: shown.find(({ state }) => state !== "draft" && canArchive(state))?.workId ?? null,
    ranAt:
      own
        .filter((row) => !neverRan(row))
        .map(({ updatedAt }) => updatedAt)
        .toSorted()
        .at(-1) ?? null,
  };
}
