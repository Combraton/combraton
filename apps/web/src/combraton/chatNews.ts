// When to ask the server about a chat of a workflow again.
import type { EnvironmentId, ScopedThreadRef } from "@combraton-base/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { environmentPresentations } from "../state/presentation";
import { useWorkRows } from "./allWork";

// A draft has no server yet.
const noPhaseAtom = Atom.make(undefined).pipe(Atom.withLabel("combraton:no-phase"));

/**
 * The work that a chat belongs to, or `null`. `news` changes each time a step of the work begins or
 * ends, and when the connection is back.
 */
export function useChatNews(threadRef: ScopedThreadRef | null): {
  readonly environmentId: EnvironmentId;
  readonly chatId: string;
  readonly workId: string;
  readonly news: string;
} | null {
  const environmentId = threadRef?.environmentId ?? null;
  const chatId = threadRef?.threadId ?? "";
  const row = useWorkRows(environmentId).find(({ chats, heldChatIds }) =>
    [...heldChatIds, ...chats.map((one) => one.chatId)].includes(chatId),
  );
  const phase = useAtomValue(
    environmentId === null
      ? noPhaseAtom
      : environmentPresentations.connectionPhaseAtom(environmentId),
  );
  if (environmentId === null || !row) return null;
  const news = `${phase} ${row.updatedAt} ${row.now}`;
  return { environmentId, chatId, workId: row.workId, news };
}
