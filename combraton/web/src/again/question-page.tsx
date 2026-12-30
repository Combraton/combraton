// The page of a question before a new run: the drawing as that run will begin, and the question beside
// it or over it. It starts nothing by itself, and Escape leads back to where it was asked.
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useRef, useState } from "react";

import type { Frame } from "../frame/use-frame.ts";
import { KeysRestContext } from "../keys/page-keys.tsx";
import { Button } from "../parts/button.tsx";
import { SetupQuestion } from "../setup/setup-question.tsx";
import { useKeyboardOver } from "../work/use-keyboard-back.ts";
import { Veil } from "../work/veil.tsx";
import { StillDrawing } from "./drawing-to-begin.tsx";
import { type Asked, QuestionPanel } from "./question-panel.tsx";
import type { Question } from "./use-question.ts";

interface PageProps {
  readonly work: WorkView;
  readonly frame: Frame;
  readonly question: Question;
  readonly asked: Asked;
  /** The line of the bar, under "Run 5, not started". */
  readonly barLine: string;
  /** A press on a card, and what is different on the cards. */
  readonly cards: Pick<Parameters<typeof StillDrawing>[0], "openId" | "onOpen" | "change">;
  /** A press on a card is an answer to the question, so it brings the question back into sight. */
  readonly cardsAnswer?: boolean;
  /** The panel of a step, which stands in place of the question. */
  readonly step?: ReactNode;
  readonly onOther: () => void;
  readonly more?: ReactNode;
}

// What stands over the drawing. While another run works it does not say that nothing has started.
function Line({
  question: { number, isStarting, other },
  onQuestion,
}: {
  readonly question: Question;
  /** Leads back to the question, where that is out of sight. */
  readonly onQuestion: (() => void) | null;
}) {
  const which = number === null ? "the new run" : `run ${number}`;
  const [title, text] = other
    ? ["Another run has begun.", "This one was not started."]
    : [`This is how ${which} will begin.`, isStarting ? "Starting…" : "Nothing has started yet."];
  return (
    <>
      <p className="min-w-0 flex-[1_1_12rem]">
        <strong className="me-2 font-semibold text-foreground">{title}</strong>
        <span className="inline-block">{text}</span>
      </p>
      {onQuestion ? (
        <Button size="small" onClick={onQuestion}>
          Back to the question
        </Button>
      ) : null}
    </>
  );
}

/** The drawing with the question. On a narrow page only one of the two is in sight. */
export function QuestionPage(props: PageProps) {
  const { work, frame, question, asked, barLine, cards, cardsAnswer = false } = props;
  const { step = null, onOther, more } = props;
  const box = useRef<HTMLDivElement>(null);
  const { number, start, other } = question;
  const [isDrawing, setDrawing] = useState(false);
  const isPanel = !frame.isNarrow || !isDrawing || step !== null;
  const isOver = frame.isNarrow && isPanel;
  useKeyboardOver(box, isPanel ? `${asked.title} ${step === null ? "" : cards.openId}` : null);
  const showDrawing = () => setDrawing(true);
  const onOpen = (stepId: string) => {
    if (cardsAnswer) setDrawing(false);
    cards.onOpen(stepId);
  };
  const name = number === null ? "The new run" : `Run ${number}`;
  const title = other ? "Another run has begun" : `${name}, not started`;
  return (
    <div ref={box} className="@container/work relative flex min-h-0 flex-1">
      <main inert={isOver} className="flex min-h-0 min-w-0 flex-1 flex-col inert:overflow-hidden">
        <KeysRestContext value={isOver}>
          <StillDrawing
            {...{ work, ...cards, onOpen }}
            run={null}
            line={
              <Line question={question} onQuestion={isPanel ? null : () => setDrawing(false)} />
            }
            bar={{ title, line: barLine }}
          />
        </KeysRestContext>
      </main>
      {isOver ? <Veil onPress={step === null ? showDrawing : frame.leave} /> : null}
      {step ??
        (isPanel ? (
          <QuestionPanel
            {...{ work, asked, question, onOther, more }}
            backTo={frame.back.label}
            onBack={frame.back.go}
            onDrawing={frame.isNarrow ? showDrawing : null}
          />
        ) : null)}
      {start.setupNeeded ? (
        <SetupQuestion
          projectId={work.projectId}
          onDone={() => void start.run()}
          onClose={start.giveUp}
        />
      ) : null}
    </div>
  );
}
