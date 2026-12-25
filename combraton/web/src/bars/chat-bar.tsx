import type { CallError } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { whyNotGrow } from "../work/grow-chat.ts";
import type { PlainChat } from "../work/plain-chat.ts";
import { Bar, barLine, barTitle } from "./bar.tsx";

/**
 * The bar under the drawing of a normal chat: what comes next can be added here once its agent is at
 * rest. A chat that has a drawing already leads to that one.
 */
export function ChatBar({
  chat,
  now,
  tools,
  said,
  problem,
}: {
  readonly chat: PlainChat;
  /** What its agent does, in a sentence. */
  readonly now: string;
  readonly tools: ReactNode;
  readonly said: ReactNode;
  /** Why the last step could not be added. */
  readonly problem: CallError | null;
}) {
  const { openWork } = useHost();
  const { draftWorkId } = chat;
  const why = whyNotGrow(chat);
  const line =
    draftWorkId === null
      ? (why ?? "Add a review, a check or another agent")
      : "You have begun a drawing with this chat.";
  return (
    <Bar
      tools={draftWorkId === null && why === null ? tools : null}
      above={
        <>
          {said}
          {problem ? <ProblemNote problem={problem} /> : null}
        </>
      }
      words={
        <>
          <p className={barTitle}>{why === null ? "One step, finished" : now}</p>
          <p className={why === null ? barLine : "text-foreground"}>{line}</p>
        </>
      }
    >
      {draftWorkId === null ? null : (
        <Button look="main" size="big" onClick={() => openWork(draftWorkId)}>
          Open the drawing
        </Button>
      )}
    </Bar>
  );
}
