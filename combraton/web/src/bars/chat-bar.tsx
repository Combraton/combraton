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
 * rest. A chat with a draft, or with work that goes on, leads to that. The last one that is over stays
 * in reach.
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
  const { begun, lastWorkId } = chat;
  const why = whyNotGrow(chat);
  const line =
    begun === null
      ? (why ?? "Add a review, a check or another agent")
      : begun.isDraft
        ? "You have begun a drawing with this chat."
        : "The drawing that began with this chat is not finished yet.";
  return (
    <Bar
      tools={begun === null && why === null ? tools : null}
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
      {begun !== null ? (
        <Button look="main" size="big" onClick={() => openWork(begun.workId)}>
          Open the drawing
        </Button>
      ) : lastWorkId !== null ? (
        <Button onClick={() => openWork(lastWorkId)}>Last drawing</Button>
      ) : null}
    </Bar>
  );
}
