// The line in a step's chat that says that a new round begins here, and why. The server knows it from
// the run. The words of the chat are not asked, because a person can write anything there.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { type RoundBegins, RoundDivider } from "@combraton/web";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { useWorkRows } from "./allWork";
import { callsFor } from "./calls";

type Rounds = ReadonlyMap<string, RoundBegins>;

const none: Rounds = new Map();
const RoundsContext = createContext(none);

// Asked again each time a step of the work begins or ends. Without an answer there are no rounds.
function useRounds(threadRef: ScopedThreadRef | null): Rounds {
  const environmentId = threadRef?.environmentId ?? null;
  const threadId = threadRef?.threadId ?? "";
  const row = useWorkRows(environmentId).find(({ chats, heldChatIds }) =>
    [...heldChatIds, ...chats.map(({ chatId }) => chatId)].includes(threadId),
  );
  const news = row ? `${row.updatedAt} ${row.now}` : null;
  const [found, setFound] = useState({ threadId, rounds: none });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- asks the server, and takes no answer for a chat that was left
  useEffect(() => {
    if (environmentId === null || news === null) return;
    let isWanted = true;
    callsFor(environmentId)
      .chatRounds({ chatId: threadId })
      .then(
        ({ rounds }) => {
          const byMessage = new Map(rounds.map(({ messageId, ...round }) => [messageId, round]));
          if (isWanted) setFound({ threadId, rounds: byMessage });
        },
        // Rather no line than a false one.
        () => undefined,
      );
    return () => {
      isWanted = false;
    };
  }, [environmentId, threadId, news]);
  return found.threadId === threadId ? found.rounds : none;
}

/** Finds the rounds of a step's chat for the messages below it. A draft, with no chat yet, has none. */
export function RoundsOfChat({
  threadRef,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly children: ReactNode;
}) {
  return <RoundsContext value={useRounds(threadRef)}>{children}</RoundsContext>;
}

/** Stands above a message that sent the work of a step back, and is nothing above any other. */
export function RoundLine({ messageId }: { readonly messageId: string }) {
  const begins = use(RoundsContext).get(messageId);
  return begins ? <RoundDivider {...begins} /> : null;
}
