import { useState } from "react";

import { addWith } from "../edit/canvas-edits.ts";
import { useHost } from "../host.ts";
import { EndCard, Proof } from "../log/end-card.tsx";
import { breakButtons, Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { counted } from "../receipt/words.ts";
import { AnotherWay } from "./another-way.tsx";
import { anotherWay, canGrow, drawingOfChat } from "./grow-chat.ts";
import { chatStepId, type PlainChat } from "./plain-chat.ts";
import { useGrow } from "./use-grow.ts";

const nothingProved = { proved: [], notProved: [] };

// Whether an answer is a good one, nobody here can tell. So it says only that there is one.
function titleOf(files: number | null): string {
  if (files === null) return "the agent has answered.";
  return files === 0
    ? "the agent has answered. No file changed."
    : `the change is made in ${counted(files, "file")}.`;
}

// Starts what comes after the chat: a review behind it, or the same work in another way.
function NextSteps({ chat }: { readonly chat: PlainChat }) {
  const { agents } = useHost();
  const { grow, off, problem } = useGrow();
  const [asks, setAsks] = useState(false);
  const [note, setNote] = useState("");
  const ready = agents.map(({ agent }) => agent);
  const addReview = () => {
    const made = addWith(drawingOfChat(chat), "review", chatStepId, ready);
    if (!("refused" in made)) void grow(chat, made);
  };
  return (
    <>
      <div className={`flex flex-wrap gap-2 pt-1 ${breakButtons}`}>
        <Button size="small" disabled={off} onClick={addReview}>
          Add a review
        </Button>
        <Button size="small" disabled={off} onClick={() => setAsks(true)}>
          Try another way from here
        </Button>
      </div>
      {asks ? (
        <AnotherWay
          {...{ note, off, problem }}
          onNote={setNote}
          onMake={() => void grow(chat, anotherWay(chat, note, ready))}
          onClose={() => setAsks(false)}
        />
      ) : problem ? (
        <ProblemNote problem={problem} />
      ) : null}
    </>
  );
}

/**
 * The card under the last answer of a normal chat whose agent is at rest. It says only what the app
 * knows, and what can come next. It is no message, and no agent reads it.
 */
export function ChatDone({
  chat,
  files,
}: {
  readonly chat: PlainChat;
  /** How many files the last answer changed, or `null` when nobody counted. */
  readonly files: number | null;
}) {
  const { openWork } = useHost();
  const { draftWorkId } = chat;
  return (
    <EndCard label="Done" title={titleOf(files)}>
      <Proof {...nothingProved} />
      {draftWorkId !== null ? (
        <div className={`flex pt-1 ${breakButtons}`}>
          <Button size="small" onClick={() => openWork(draftWorkId)}>
            Open the drawing
          </Button>
        </div>
      ) : canGrow(chat) ? (
        <NextSteps chat={chat} />
      ) : null}
    </EndCard>
  );
}
