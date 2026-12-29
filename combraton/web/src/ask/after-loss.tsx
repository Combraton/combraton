// After a lost connection the chat itself shows whether the person's last words arrived. Until it was read
// again they cannot be sent once more, because then the agent would get them twice.
import { useEffect } from "react";

import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { outcomeUnknown } from "../problems.ts";
import type { AskChat } from "./ask-chat.ts";
import { compareWithChat, reopenBox, type Unsure } from "./box-store.ts";

/** Follows the chat for as long as the box is open, to know what of the person's words has arrived. */
export function useArrivals(workId: string, chat: AskChat | null): void {
  const isLost = useLost() !== null;
  const lines = chat?.lines;
  const isOld = isLost || chat?.isUpToDate === false;
  useEffect(() => reopenBox(workId), [workId]);
  useEffect(() => compareWithChat(workId, { lines: lines ?? [], isOld }), [workId, lines, isOld]);
}

/** Whether these words may not be sent again yet. */
export const isStillUnsure = (unsure: Unsure | null): boolean =>
  unsure !== null && unsure.chat !== "read";

/** Says what is known of the words whose answer was lost. */
export function UnsureNote({ unsure }: { readonly unsure: Unsure }) {
  const { message } = outcomeUnknown();
  const nextAction = isStillUnsure(unsure)
    ? "Send is off until the chat above shows whether your words arrived. It comes back by itself."
    : "Your words are not in the chat above, so they did not arrive. You can send them again.";
  return <ProblemNote problem={{ message, nextAction }} />;
}
