// The line in a step's chat that says that a new round begins here, and why. The server knows it from
// the run. The words of the chat are not asked, because a person can write anything there.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { type RoundBegins, RoundDivider } from "@combraton/web";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { callsFor } from "./calls";
import { useChatNews } from "./chatNews";
import { GivenOfChat } from "./GivenNotes";

type Rounds = ReadonlyMap<string, RoundBegins>;

const none: Rounds = new Map();
const RoundsContext = createContext(none);

// Without an answer there are no rounds.
function useRounds(threadRef: ScopedThreadRef | null): Rounds {
  const { environmentId, chatId = "", news } = useChatNews(threadRef) ?? {};
  const [found, setFound] = useState({ chatId, rounds: none });
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- asks the server, and takes no answer for a chat that was left
  useEffect(() => {
    if (environmentId === undefined || news === undefined) return;
    let isWanted = true;
    callsFor(environmentId)
      .chatRounds({ chatId })
      .then(
        ({ rounds }) => {
          const byMessage = new Map(rounds.map(({ messageId, ...round }) => [messageId, round]));
          if (isWanted) setFound({ chatId, rounds: byMessage });
        },
        // Rather no line than a false one.
        () => undefined,
      );
    return () => {
      isWanted = false;
    };
  }, [environmentId, chatId, news]);
  return found.chatId === chatId ? found.rounds : none;
}

/**
 * Finds the rounds of a step's chat, and what each was given, for the messages below it. A draft, with
 * no chat yet, has none.
 */
export function RoundsOfChat({
  threadRef,
  isWhole,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  /** False while only some lines of the chat are asked for. */
  readonly isWhole: boolean;
  readonly children: ReactNode;
}) {
  return (
    <RoundsContext value={useRounds(threadRef)}>
      <GivenOfChat threadRef={threadRef} isShown={isWhole}>
        {children}
      </GivenOfChat>
    </RoundsContext>
  );
}

/** Stands above a message that sent the work of a step back, and is nothing above any other. */
export function RoundLine({ messageId }: { readonly messageId: string }) {
  const begins = use(RoundsContext).get(messageId);
  return begins ? <RoundDivider {...begins} /> : null;
}
