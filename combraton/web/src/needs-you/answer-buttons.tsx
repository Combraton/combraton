// The buttons of a question. A drawing's question and an agent's have the same, in every place.
import { Fragment, type ReactNode } from "react";

import { Button } from "../parts/button.tsx";
import type { Meanwhile, ShownAnswer } from "./shown-answers.ts";

/**
 * The yellow frame around one request. While the number keys answer that request, the outline goes
 * around the frame, and not a second one around the buttons in it.
 */
export const askFrame =
  "rounded-xl border border-warning bg-card outline-offset-2 outline-ring has-[[data-request]:focus-within]:outline-2 [&_[data-request]]:outline-none";

/** The word in front of what waits: what kind of thing it is. */
export function AskTag({ children }: { readonly children: string }) {
  return (
    <span className="rounded-full border border-warning bg-warning/8 px-2 text-xs leading-5 font-semibold text-warning-foreground">
      {children}
    </span>
  );
}

/** The key of a button, in front of its words. */
export function Numbered({
  number,
  onMain = false,
  keys = "",
}: {
  readonly number: number;
  /** It stands on the one filled button. */
  readonly onMain?: boolean;
  /** What is held down with it, such as "⌥". */
  readonly keys?: string;
}) {
  const look = onMain
    ? "border-transparent bg-black/18 text-primary-foreground"
    : "bg-muted text-muted-foreground";
  return (
    // Heard as the key of the button, not as a word in front of the answer.
    <kbd aria-hidden className={`rounded-sm border px-1 font-sans text-2xs ${look}`}>
      {keys}
      {number}
    </kbd>
  );
}

function AnswerButton({
  answer: { words, isSuggested, endsWork, isMain },
  number,
  small,
  keys,
  off,
  onChoose,
}: Pick<AnswerButtonsProps, "small" | "keys" | "off"> & {
  readonly answer: ShownAnswer;
  readonly number: number;
  readonly onChoose: () => void;
}) {
  // No key has two digits. The number still says which answer is meant.
  const hasKey = number < 10;
  return (
    <Button
      size={small ? "small" : "normal"}
      look={isMain ? "main" : "normal"}
      data-answer={number}
      aria-keyshortcuts={hasKey ? `${keys ? "Alt+" : ""}${number}` : undefined}
      disabled={off}
      onClick={onChoose}
    >
      <Numbered number={number} onMain={isMain} keys={hasKey ? (keys ?? "") : ""} />
      <span className="wrap-anywhere">
        {words}
        {endsWork ? <span className="text-muted-foreground">, ends the work</span> : null}
      </span>
      {isSuggested ? (
        // A card is narrow, and its filled button shows it.
        <span className={small ? "sr-only" : "text-xs font-medium opacity-85"}>suggested</span>
      ) : null}
    </Button>
  );
}

interface AnswerButtonsProps {
  readonly answers: readonly ShownAnswer[];
  /** On a card: small buttons, without what the agent says about each answer. */
  readonly small?: boolean;
  /** What is held down with a number, where a number alone is typed. */
  readonly keys?: string;
  readonly off: boolean;
  readonly onChoose: (index: number) => void;
  /** What stands after the answers in the same row. */
  readonly children?: ReactNode;
}

/** One button for each ready answer, with its number, and what the agent says about it beside it. */
export function AnswerButtons({ answers, children, onChoose, ...look }: AnswerButtonsProps) {
  // By its number, because two answers can look the same.
  const buttons = answers.map((answer, index) => ({
    number: index + 1,
    about: answer.about,
    button: (
      <AnswerButton {...look} answer={answer} number={index + 1} onChoose={() => onChoose(index)} />
    ),
  }));
  const row = `flex flex-wrap items-center ${look.small ? "gap-1.5" : "gap-2"}`;
  if (look.small || answers.every(({ about }) => about === "")) {
    return (
      <div className={row}>
        {buttons.map(({ number, button }) => (
          <Fragment key={number}>{button}</Fragment>
        ))}
        {children}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {buttons.map(({ number, button, about }) => (
        <div key={number} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {button}
          {about === "" ? null : (
            <p className="min-w-40 flex-1 text-[0.8125rem] whitespace-pre-line wrap-anywhere text-muted-foreground">
              {about}
            </p>
          )}
        </div>
      ))}
      <div className={`${row} empty:hidden`}>{children}</div>
    </div>
  );
}

/** Why it is asked, and what happens while nobody answers. */
export function WhyAndWait({ why, wait }: Meanwhile) {
  return (
    <dl className="grid grid-cols-[minmax(5.125rem,auto)_1fr] gap-x-2 gap-y-0.75 text-[0.8125rem]">
      {why === null ? null : (
        <>
          <dt className="text-muted-foreground">Why</dt>
          <dd>{why}</dd>
        </>
      )}
      <dt className="text-muted-foreground">If you wait</dt>
      <dd>{wait}</dd>
    </dl>
  );
}

/** A question that the person put off, in one line. It waits as before. */
export function PutOff({
  question,
  onAnswer,
}: {
  readonly question: string;
  readonly onAnswer: () => void;
}) {
  return (
    <div
      data-put-off
      className="flex flex-wrap items-center gap-2.5 rounded-[10px] border border-dashed border-warning px-3 py-2 text-[0.8125rem]"
    >
      <span className="min-w-40 flex-1 whitespace-pre-line wrap-anywhere">
        Waiting for your answer: {question}
      </span>
      <Button size="small" autoFocus onClick={onAnswer}>
        Answer now
      </Button>
    </div>
  );
}
