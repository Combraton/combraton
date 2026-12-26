// The question of an agent in the chat of its step. The app's own card asks everything else.
import { showCommand } from "@combraton/drawing";
import type { OfferedAnswer } from "@combraton/drawing/views";
import { useRef } from "react";

import { breakButtons, Button } from "../parts/button.tsx";
import { AnswerButtons, AskTag, PutOff, WhyAndWait } from "./answer-buttons.tsx";
import { agentAnswers, stepWaits } from "./shown-answers.ts";

interface AskedProps {
  readonly stepName: string;
  readonly question: string;
  readonly answers: readonly OfferedAnswer[];
  /** Whether other steps of the run are working. */
  readonly othersWork: boolean;
  /** What is held down with a number while the keyboard is in the message box, such as "⌥". */
  readonly keys: string;
  readonly off: boolean;
  readonly onChoose: (index: number) => void;
  /** Goes to the message box, whose words are the answer. Missing when only an answer above counts. */
  readonly onSay: ((button: Element) => void) | undefined;
}

function Asked(props: AskedProps & { readonly onLater: () => void }) {
  const { stepName, question, answers, othersWork, off, onSay, onLater } = props;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
        <AskTag>Question</AskTag>
        <b className="font-semibold wrap-anywhere">{stepName}</b>
      </p>
      <p className="text-[0.9375rem] leading-5.5 font-bold whitespace-pre-line wrap-anywhere">
        {question}
      </p>
      <WhyAndWait {...stepWaits(othersWork)} />
      <AnswerButtons
        answers={agentAnswers(answers)}
        keys={props.keys}
        off={off}
        onChoose={props.onChoose}
      >
        {onSay ? (
          <Button look="quiet" disabled={off} onClick={(event) => onSay(event.currentTarget)}>
            Say something else
          </Button>
        ) : null}
        <Button look="quiet" title="Keep it in Needs you" onClick={onLater}>
          Later
        </Button>
      </AnswerButtons>
    </div>
  );
}

/** The same words and buttons as in "Needs you". The chat sends the answer in its own way. */
export function ChatQuestion({
  isPutOff,
  onPutOff,
  ...props
}: AskedProps & {
  readonly isPutOff: boolean;
  readonly onPutOff: (isPutOff: boolean) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const question = showCommand(props.question);
  const answerNow = () => {
    onPutOff(false);
    card.current?.focus();
  };
  const frame = isPutOff ? "" : "border border-warning px-3.25 pt-3 pb-3.25";
  return (
    <section
      ref={card}
      aria-label={question}
      tabIndex={-1}
      className={`max-h-[45dvh] overflow-y-auto rounded-xl bg-card text-sm text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring ${frame} ${breakButtons} [&_button]:text-left`}
    >
      {isPutOff ? (
        <PutOff question={question} onAnswer={answerNow} />
      ) : (
        <Asked {...props} question={question} onLater={() => onPutOff(true)} />
      )}
    </section>
  );
}
