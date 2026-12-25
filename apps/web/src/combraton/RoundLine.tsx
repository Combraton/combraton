// The line in a step's chat that says that a new round begins here, and why. The server knows it from
// the run. The words of the chat are not asked, because a person can write anything there.
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { type RoundBegins, RoundDivider } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { environmentPresentations } from "../state/presentation";
import { useWorkRows } from "./allWork";
import { callsFor } from "./calls";

type Rounds = ReadonlyMap<string, RoundBegins>;

const none: Rounds = new Map();
const RoundsContext = createContext(none);
// A draft has no server yet.
const noPhaseAtom = Atom.make(undefined).pipe(Atom.withLabel("combraton:no-phase"));

// Asked again each time a step of the work begins or ends, and when the connection is back. Without an
// answer there are no rounds.
function useRounds(threadRef: ScopedThreadRef | null): Rounds {
  const environmentId = threadRef?.environmentId ?? null;
  const threadId = threadRef?.threadId ?? "";
  const row = useWorkRows(environmentId).find(({ chats, heldChatIds }) =>
    [...heldChatIds, ...chats.map(({ chatId }) => chatId)].includes(threadId),
  );
  const phase = useAtomValue(
    environmentId === null
      ? noPhaseAtom
      : environmentPresentations.connectionPhaseAtom(environmentId),
  );
  const news = row ? `${phase} ${row.updatedAt} ${row.now}` : null;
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
