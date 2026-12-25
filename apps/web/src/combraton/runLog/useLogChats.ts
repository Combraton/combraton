// Which chats of the log are loaded. The app loads a chat when somebody reads its atoms and keeps it
// for a while. So that a run of many steps does not ask for all of them at once, they are read one
// after the other: the newest whose place in the log is in sight, or each one while something is
// looked for.
import { shouldShowLoadEarlierControl } from "@combraton-base/client-runtime/state/threads";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@combraton-base/contracts";
import type { LogChat } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useState } from "react";

import { environmentThreadDetails } from "../../state/threads";
import type { EarlierInput } from "../chatHistory";
import type { LoadedChat } from "./chatLogRows";

type Known = Pick<LoadedChat, "items" | "state" | "earlier" | "folder">;
const closed: Known = { items: [], state: "closed", earlier: null, folder: null };
type History = Parameters<typeof shouldShowLoadEarlierControl>[0];

function earlierOf(threadId: ThreadId, history: History): EarlierInput | null {
  if (shouldShowLoadEarlierControl(history)) return { threadId };
  const gap = history.gaps?.at(-1);
  return gap ? { threadId, gapSeamItemId: gap.seamItemId } : null;
}

// While an answer is written its text moves, and the line reads that itself. These atoms hold still.
const knownAtom = Atom.family((key: string) => {
  const [environmentId = "", chatId = ""] = key.split("\n");
  const threadId = ThreadId.make(chatId);
  const ref = scopeThreadRef(EnvironmentId.make(environmentId), threadId);
  return Atom.make((get): Known => {
    const items = get(environmentThreadDetails.isolatedTimelineVisibleTurnItemsAtom(ref));
    const isThere = get(environmentThreadDetails.quietThreadAtom(ref)) !== null;
    const earlier = earlierOf(threadId, get(environmentThreadDetails.historyAtom(ref)));
    if (get(environmentThreadDetails.statusAtom(ref)) === "deleted") {
      return { ...closed, state: "deleted" };
    }
    const folder = get(environmentThreadDetails.worktreePathAtom(ref));
    if (isThere) return { items, state: "there", earlier, folder };
    const hasFailed = get(environmentThreadDetails.errorAtom(ref)) !== null;
    return { ...closed, state: hasFailed ? "failed" : "loading" };
  });
});

const allKnownAtom = Atom.family((key: string) =>
  Atom.make((get) => {
    const [environmentId, ...chatIds] = key.split("\n");
    return new Map(
      chatIds.map((chatId) => [chatId, get(knownAtom(`${environmentId}\n${chatId}`))] as const),
    );
  }),
);

/** The chat to load next, or `null` while one is on its way or none is wanted. */
export function nextToOpen(
  chats: readonly LoadedChat[],
  isWanted: (chatId: string) => boolean,
): string | null {
  if (chats.some(({ state }) => state === "loading")) return null;
  const next = chats
    .filter(({ chat, state }) => state === "closed" && isWanted(chat.chatId))
    .toSorted((a, b) => (a.chat.from < b.chat.from ? 1 : -1));
  return next[0]?.chat.chatId ?? null;
}

/** The chats of a log as far as they are loaded. `onSight` says that the place of one is in sight. */
export function useLogChats(
  environmentId: EnvironmentId,
  chats: readonly LogChat[],
  wantsAll: boolean,
) {
  const [opened, setOpened] = useState<readonly string[]>([]);
  const [inSight, setInSight] = useState<ReadonlySet<string>>(new Set());
  // Always the same function, because a line tells it when it comes and goes.
  const [onSight] = useState(() => (chatId: string, isInSight: boolean) => {
    setInSight((before) => {
      const now = new Set(before);
      if (isInSight) now.add(chatId);
      else now.delete(chatId);
      return now;
    });
  });
  const known = useAtomValue(allKnownAtom([environmentId, ...opened].join("\n")));
  const loaded = chats.map((chat): LoadedChat => ({
    chat,
    ...(known.get(chat.chatId) ?? closed),
  }));
  const next = nextToOpen(loaded, (chatId) => wantsAll || inSight.has(chatId));
  // One more after the one before it has come. What is in sight then decides which.
  if (next !== null && !opened.includes(next)) setOpened([...opened, next]);
  return { loaded, onSight };
}
