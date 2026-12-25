import type { OpenRequest, RequestAnswer } from "@combraton/drawing/views";
import { givesUp } from "@combraton/drawing";
import { useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { type Sending, useSend } from "../use-send.ts";
import { leaveRequest } from "./answer-key.ts";
import { useKeptNote } from "./kept-notes.ts";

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

interface NoteProps {
  readonly request: Question;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
}

function NoteForm({
  note,
  onNote,
  isOpenedHere,
  sending,
  answer,
}: Omit<NoteProps, "request"> & {
  readonly note: string;
  readonly onNote: (note: string | null) => void;
  readonly isOpenedHere: boolean;
}) {
  const send = async () => {
    if (await answer({ kind: "sendBack", note: note.trim() })) onNote(null);
  };
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        // A note that was there before must not take the keyboard from where the person is.
        autoFocus={isOpenedHere}
        aria-label="What should be different?"
        placeholder="What should be different?"
        rows={2}
        value={note}
        onChange={(event) => onNote(event.target.value)}
        className="w-full rounded-lg border border-input bg-popover px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="small" disabled={sending.off || note.trim() === ""}>
          Send back
        </Button>
        <Button look="quiet" size="small" onClick={() => onNote(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// A note for the step before the question. The person is the limit, so this is not a loop.
function SendBack({ request, ...props }: NoteProps) {
  const [note, setNote] = useKeptNote(request.requestId);
  useWarnBeforeClose((note ?? "").trim() !== "", `Your note to “${request.title}”`);
  const [isOpenedHere, setIsOpenedHere] = useState(false);
  if (note !== null) return <NoteForm {...{ note, isOpenedHere, ...props }} onNote={setNote} />;
  const open = () => {
    setIsOpenedHere(true);
    setNote("");
  };
  return (
    <Button look="quiet" size="small" disabled={props.sending.off} onClick={open}>
      Send it back with a note
    </Button>
  );
}

function QuestionButtons({
  request,
  sending,
  answer,
}: {
  readonly request: Question;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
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
          onClick={() => void answer({ kind: "choose", index })}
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
        <SendBack request={request} sending={sending} answer={answer} />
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
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
}) {
  return (
    <div className="flex flex-col gap-2">
      <pre className="rounded-lg border bg-muted px-2.5 py-2 font-mono text-xs wrap-anywhere whitespace-pre-wrap">
        {detail}
      </pre>
      <div className="flex flex-wrap gap-1.5">
        {(["allow", "refuse"] as const).map((kind, index) => (
          <Button
            key={kind}
            size="small"
            look={kind === "allow" ? "main" : "normal"}
            data-answer={index + 1}
            aria-keyshortcuts={String(index + 1)}
            disabled={sending.off}
            onClick={() => void answer({ kind })}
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
    return sending.send(() => calls.answer({ runId, requestId: request.requestId, answer: given }));
  };
  return (
    // Its outline says which request the number keys answer.
    <div
      ref={box}
      data-request={request.requestId}
      role="group"
      aria-label={path ? `${path}. ${request.title}` : request.title}
      tabIndex={-1}
      className={`flex flex-col gap-2 rounded-lg outline-offset-4 outline-ring focus-within:outline-2 ${breakButtons} [&_button]:text-left`}
    >
      {titled ? (
        <p className="text-[0.9375rem] leading-5.5 font-bold wrap-anywhere">{request.title}</p>
      ) : null}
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
