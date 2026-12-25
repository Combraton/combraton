import type { OpenRequest, RequestAnswer } from "@combraton/drawing/views";
import { givesUp } from "@combraton/drawing";
import { useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Sending, useSend } from "../use-send.ts";
import { leaveRequest } from "./answer-key.ts";

type Question = Extract<OpenRequest, { readonly kind: "question" }>;

function Numbered({ number }: { readonly number: number }) {
  return (
    // Heard as the key of the button, not as a word in front of the answer.
    <kbd
      aria-hidden
      className="rounded-sm border bg-muted px-1 font-sans text-2xs text-muted-foreground"
    >
      {number}
    </kbd>
  );
}

// A note for the step before the question. The person is the limit, so this is not a loop.
function SendBack({
  sending,
  onSend,
}: {
  readonly sending: Sending;
  readonly onSend: (note: string) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  if (note === null) {
    return (
      <Button look="quiet" size="small" disabled={sending.off} onClick={() => setNote("")}>
        Send it back with a note
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(note.trim());
      }}
    >
      <textarea
        autoFocus
        aria-label="What should be different?"
        placeholder="What should be different?"
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex gap-2">
        <Button type="submit" size="small" disabled={sending.off || note.trim() === ""}>
          Send back
        </Button>
        <Button look="quiet" size="small" onClick={() => setNote(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function QuestionButtons({
  request,
  sending,
  answer,
}: {
  readonly request: Question;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {request.answers.map((one, index) => (
        <Button
          key={one.say}
          size="small"
          data-answer={index + 1}
          aria-keyshortcuts={String(index + 1)}
          disabled={sending.off}
          onClick={() => answer({ kind: "choose", index })}
        >
          <Numbered number={index + 1} />
          <span>
            {one.say}
            {givesUp(request.answers, one) ? (
              <span className="text-muted-foreground">, ends the work</span>
            ) : null}
          </span>
        </Button>
      ))}
      {request.canSendBack ? (
        <SendBack sending={sending} onSend={(note) => answer({ kind: "sendBack", note })} />
      ) : null}
    </div>
  );
}

function PermissionButtons({
  detail,
  sending,
  answer,
}: {
  readonly detail: string;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <pre className="rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs wrap-anywhere whitespace-pre-wrap">
        {detail}
      </pre>
      <div className="flex gap-1.5">
        {(["allow", "refuse"] as const).map((kind, index) => (
          <Button
            key={kind}
            look={kind === "allow" ? "main" : "normal"}
            size="small"
            data-answer={index + 1}
            aria-keyshortcuts={String(index + 1)}
            disabled={sending.off}
            onClick={() => answer({ kind })}
          >
            <Numbered number={index + 1} />
            {kind === "allow" ? "Allow" : "Refuse"}
          </Button>
        ))}
      </div>
    </div>
  );
}

function ChatButton({ onOpen }: { readonly onOpen: () => void }) {
  return (
    <div>
      <Button size="small" data-answer="1" aria-keyshortcuts="1" onClick={onOpen}>
        <Numbered number={1} />
        Answer in the chat
      </Button>
    </div>
  );
}

// A long answer takes more lines, so that its button stays inside the card or the panel.
const wrapping =
  "[&_button]:h-auto [&_button]:min-h-7 [&_button]:max-w-full [&_button]:shrink [&_button]:py-0.5 [&_button]:text-left [&_button]:whitespace-normal";

/** The buttons that answer one request. An agent's question in words is answered in its chat. */
export function RequestButtons({
  runId,
  request,
  path,
  titled,
  onOpenChat,
}: {
  readonly runId: string;
  readonly request: OpenRequest;
  /** The name of the path that asks, where another one can ask the same. */
  readonly path?: string | undefined;
  /** Says what is asked above the buttons. A card with one request says it in its own line. */
  readonly titled: boolean;
  readonly onOpenChat: (stepId: string) => void;
}) {
  const calls = useCalls();
  const sending = useSend();
  const box = useRef<HTMLDivElement>(null);
  const answer = (given: RequestAnswer) => {
    if (box.current) leaveRequest(box.current);
    void sending.send(() => calls.answer({ runId, requestId: request.requestId, answer: given }));
  };
  return (
    // Its outline says which request the number keys answer.
    <div
      ref={box}
      data-request={request.requestId}
      role="group"
      aria-label={path ? `${path}. ${request.title}` : request.title}
      tabIndex={-1}
      className={`flex flex-col gap-2 rounded-lg outline-offset-4 outline-ring focus-within:outline-2 ${wrapping}`}
    >
      {titled ? <p className="text-sm font-medium">{request.title}</p> : null}
      {request.kind === "question" ? (
        <QuestionButtons request={request} sending={sending} answer={answer} />
      ) : request.kind === "permission" ? (
        <PermissionButtons detail={request.detail} sending={sending} answer={answer} />
      ) : (
        <ChatButton onOpen={() => onOpenChat(request.stepId)} />
      )}
      {sending.sent ? <p className="text-xs text-muted-foreground">Sent.</p> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}
