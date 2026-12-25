// The line in a step's chat that says that a new round begins here, and why.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { type RoundBegins, RoundDivider } from "@combraton/web";
import { createContext, type ReactNode, use } from "react";

import { roundsOf } from "./chatRounds";

const RoundsContext = createContext<ReadonlyMap<string, RoundBegins>>(new Map());

/** Finds the rounds of a step's chat for the messages below it. */
export function RoundsOfChat({
  items,
  whole,
  children,
}: {
  readonly items: readonly OrchestrationV2ProjectedTurnItem[];
  /** All of the chat is loaded, so that its rounds can be counted. */
  readonly whole: boolean;
  readonly children: ReactNode;
}) {
  return <RoundsContext value={roundsOf(items, whole)}>{children}</RoundsContext>;
}

/** Stands above a message that sent the work of a step back, and is nothing above any other. */
export function RoundLine({ messageId }: { readonly messageId: string }) {
  const begins = use(RoundsContext).get(messageId);
  return begins ? <RoundDivider {...begins} /> : null;
}
