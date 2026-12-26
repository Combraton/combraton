// One request that waits for the person, with everything they can answer to it.
import { showCommand } from "@combraton/drawing";
import type { OpenRequest, RequestAnswer, RunView } from "@combraton/drawing/views";
import { useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Sending, useSend } from "../use-send.ts";
import { AnswerButtons, Numbered, PutOff, WhyAndWait } from "./answer-buttons.tsx";
import { leaveRequest } from "./answer-key.ts";
import { OwnWords, SendBack, useOwnWords } from "./own-words.tsx";
import { PermissionButtons } from "./permission.tsx";
import { meanwhileOf, type Question, shownAnswers } from "./shown-answers.ts";

interface QuestionProps {
  readonly request: Question;
  readonly onCard: boolean;
  readonly sending: Sending;
  readonly answer: (answer: RequestAnswer) => Promise<boolean>;
  /** Missing where nothing is put off: on a card, and in the list of what waits. */
  readonly onLater: (() => void) | undefined;
  readonly onOpenChat: () => void;
}

function Later({ onLater }: Pick<QuestionProps, "onLater">) {
  return onLater ? (
    <Button look="quiet" title="Keep it in Needs you" onClick={onLater}>
      Later
    </Button>
  ) : null;
}

// Several questions at once, or one without ready answers. The chat knows how to ask them.
function InTheChat({ onCard, onLater, onOpenChat }: QuestionProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size={onCard ? "small" : "normal"}
        data-answer="1"
        aria-keyshortcuts="1"
        onClick={onOpenChat}
      >
        <Numbered number={1} />
        Answer in the chat
      </Button>
      <Later onLater={onLater} />
    </div>
  );
}

// The same for a question of the drawing and for one of an agent.
function QuestionButtons(props: QuestionProps) {
  const { request, onCard, sending, answer, onLater, onOpenChat } = props;
  const own = useOwnWords(request);
  const answers = shownAnswers(request);
  if (answers === null) return <InTheChat {...props} />;
  const canSay = !onCard && request.canSay === true;
  return (
    <>
      <AnswerButtons
        answers={answers}
        small={onCard}
        off={sending.off}
        onChoose={(index) => void answer({ kind: "choose", index })}
      >
        {onCard && answers.some(({ about }) => about !== "") ? (
          <Button look="quiet" size="small" onClick={onOpenChat}>
            What do these mean?
          </Button>
        ) : null}
        {canSay ? (
          <Button
            look="quiet"
            aria-expanded={own.open !== null}
            disabled={sending.off}
            onClick={own.toggle}
          >
            Say something else
          </Button>
        ) : null}
        {request.kind === "question" && request.canSendBack ? (
          <SendBack small={onCard} {...{ request, sending, answer }} />
        ) : null}
        <Later onLater={onLater} />
      </AnswerButtons>
      {canSay ? <OwnWords {...{ request, own, sending, answer }} /> : null}
    </>
  );
}

// What happens while nobody answers, and the buttons.
function Answers({
  run,
  request,
  ...props
}: Omit<QuestionProps, "request"> & Pick<RequestProps, "run" | "request">) {
  const meanwhile = props.onCard ? null : <WhyAndWait {...meanwhileOf(run, request)} />;
  if (request.kind === "permission") {
    const { onCard, sending, answer } = props;
    return (
      <PermissionButtons {...{ request, onCard, sending, answer }}>{meanwhile}</PermissionButtons>
    );
  }
  return (
    <>
      {meanwhile}
      <QuestionButtons {...props} request={request} />
    </>
  );
}

interface RequestProps {
  readonly run: RunView;
  readonly request: OpenRequest;
  /** The name of the path that asks, where another one can ask the same. */
  readonly path?: string | undefined;
  /** Says what is asked above the buttons. A card with one request says it in its own line. */
  readonly titled: boolean;
  /** A card has room for the ready answers only. The rest is in the panel of its step. */
  readonly onCard?: boolean;
  /** Whether a question can be put off here. The list of all that waits keeps every one. */
  readonly canPutOff?: boolean;
  readonly onOpenChat: (stepId: string) => void;
}

/** One request with its answers. What an agent asks in several parts is answered in its chat. */
export function RequestButtons(props: RequestProps) {
  const { run, request, path, titled, onCard = false, canPutOff = false, onOpenChat } = props;
  const calls = useCalls();
  const sending = useSend();
  const [isPutOff, setIsPutOff] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { requestId, stepId } = request;
  const title = request.kind === "agentQuestion" ? showCommand(request.title) : request.title;
  const answer = (given: RequestAnswer) => {
    if (box.current) leaveRequest(box.current);
    return sending.send(() => calls.answer({ runId: run.runId, requestId, answer: given }));
  };
  const answerNow = () => {
    setIsPutOff(false);
    box.current?.focus();
  };
  return (
    // Its outline says which request the number keys answer.
    <div
      ref={box}
      data-request={requestId}
      role="group"
      aria-label={path ? `${path}. ${title}` : title}
      tabIndex={-1}
      className={`flex flex-col ${onCard ? "gap-2" : "gap-2.5"} rounded-lg outline-offset-4 outline-ring focus-within:outline-2 ${breakButtons} [&_button]:text-left`}
    >
      {isPutOff ? (
        <PutOff question={title} onAnswer={answerNow} />
      ) : (
        <>
          {titled ? (
            <p className="text-[0.9375rem] leading-5.5 font-bold whitespace-pre-line wrap-anywhere">
              {title}
            </p>
          ) : null}
          <Answers
            {...{ run, request, onCard, sending, answer }}
            onLater={canPutOff ? () => setIsPutOff(true) : undefined}
            onOpenChat={() => onOpenChat(stepId)}
          />
        </>
      )}
      {sending.sent ? <p className="text-xs text-muted-foreground">Sent.</p> : null}
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}
