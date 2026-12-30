// The last answer of a run, in the words of the agent that gave it. Nothing in it is ours.
import { agentNames } from "@combraton/drawing";
import type { RunAnswer, RunView } from "@combraton/drawing/views";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { type ReactNode, type Ref, useId, useLayoutEffect, useRef, useState } from "react";

import { useHost } from "../host.ts";
import { AgentMark } from "../parts/agent-mark.tsx";
import { Button, breakButtons } from "../parts/button.tsx";
import { stepDot, stepLook } from "../parts/state-word.tsx";
import { momentOf } from "../step/times.ts";
import { CopyAnswer } from "./copy-answer.tsx";
import { shown, wholeAnswer } from "./result-words.ts";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

// Who said it, in which step, and when. The time of what a second path took over is not known here.
function Who({
  run,
  answer: { agent, stepId, name, reused },
  onStep,
}: {
  readonly run: RunView;
  readonly answer: RunAnswer;
  readonly onStep: (stepId: string) => void;
}) {
  const view = run.steps.find((step) => step.stepId === stepId);
  const at = reused ? null : momentOf(view?.endedAt);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.8125rem] text-muted-foreground">
      <AgentMark agent={agent} named />
      <span>
        <b className="font-semibold text-foreground">{agentNames[agent]}</b> said this in
      </span>{" "}
      <button
        type="button"
        onClick={() => onStep(stepId)}
        className="inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.25 rounded-[7px] border border-input bg-card py-px ps-0.75 pe-1.75 leading-4.5 font-semibold text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex shrink-0 *:size-4 [&_svg]:size-3.5!">
          <AgentMark agent={agent} named />
        </span>
        <span className="min-w-0 truncate">{shown(name)}</span>
        {view ? (
          <span aria-hidden className={`size-1.75 rounded-full ${stepDot(stepLook(view).tone)}`} />
        ) : null}
      </button>{" "}
      {at === null ? null : (
        <time dateTime={view?.endedAt ?? undefined} className="text-xs">
          {clock.format(at)}
        </time>
      )}
    </p>
  );
}

// The height from which on an answer is folded, and how much of it is then in sight. Between the two
// it stays whole: a button that brings two more lines would be more to read than they are.
const longFrom = 360;
const lineHeight = 21;

// How high the answer is, measured again when its width or its letters change.
function useHeight(box: Ref<HTMLElement> & { readonly current: HTMLElement | null }): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return undefined;
    const measure = () => setHeight(element.scrollHeight);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [box]);
  return height;
}

function TurnButton({
  id,
  isOpen,
  height,
  onTurn,
}: {
  /** Of what it opens. */
  readonly id: string;
  readonly isOpen: boolean;
  readonly height: number;
  readonly onTurn: () => void;
}) {
  const Arrow = isOpen ? ChevronUpIcon : ChevronDownIcon;
  const lines = Math.round(height / lineHeight);
  return (
    <Button size="small" aria-expanded={isOpen} aria-controls={id} onClick={onTurn}>
      {isOpen ? "Show less" : `Show the whole answer, about ${lines} lines`}
      <Arrow aria-hidden className="size-3.5!" />
    </Button>
  );
}

function Folded({
  isOpen,
  onTurn,
  onLong,
  copy,
  who,
  children,
}: {
  /** Stands over the words, in the same frame. */
  readonly who: ReactNode;
  readonly isOpen: boolean;
  readonly onTurn: () => void;
  /** Hears whether the answer is long enough to be folded. */
  readonly onLong: ((isLong: boolean) => void) | undefined;
  readonly copy: ReactNode;
  readonly children: ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const height = useHeight(box);
  const isLong = height > longFrom;
  useLayoutEffect(() => onLong?.(isLong), [isLong, onLong]);
  const isFolded = isLong && !isOpen;
  return (
    <div className="flex flex-col items-start gap-2">
      {/* The line at its side goes over all of the agent's words and over nothing of ours, so that a
          heading in them cannot pass as one of this page. */}
      <blockquote className="flex w-full flex-col gap-2.5 border-s-3 border-input ps-3.5">
        {who}
        <div
          id={id}
          className={`relative w-full ${isFolded ? "max-h-58 overflow-hidden mask-[linear-gradient(to_top,transparent,black_2.75rem)]" : ""}`}
          // What is out of sight must not take the keyboard.
          inert={isFolded}
        >
          <div ref={box}>{children}</div>
        </div>
      </blockquote>
      {isLong ? (
        <div className={`flex max-w-full flex-wrap items-center gap-2 ${breakButtons}`}>
          <TurnButton {...{ id, isOpen, height, onTurn }} />
          {copy}
        </div>
      ) : null}
    </div>
  );
}

// In the chat a table stands flush with the text. Here it is a box, so its outer cells need room too.
const boxedTables =
  "[&_h1]:text-lg! [&_table]:border-separate! [&_table]:border-spacing-0 [&_table]:rounded-[9px] [&_table]:border [&_table]:bg-card [&_table]:text-[0.8125rem]! [&_:is(th,td)]:px-2.5! [&_:is(th,td)]:py-1.5! [&_thead_th]:text-muted-foreground [&_tbody_tr:last-child_td]:border-b-0!";

/** What the agent said last, with a very long answer folded until the person opens it. */
export function Answer({
  run,
  answer,
  isOpen,
  onTurn,
  onLong,
  onStep,
}: {
  readonly run: RunView;
  readonly answer: RunAnswer;
  readonly isOpen: boolean;
  readonly onTurn: () => void;
  readonly onLong: ((isLong: boolean) => void) | undefined;
  readonly onStep: (stepId: string) => void;
}) {
  const { AgentText } = useHost();
  const { said, line } = answer;
  return (
    <section
      aria-label="What the agent said"
      data-result="answer"
      className="scroll-mt-12 outline-none"
    >
      <Folded
        {...{ isOpen, onTurn, onLong }}
        who={<Who {...{ run, answer, onStep }} />}
        copy={<CopyAnswer answer={answer} />}
      >
        {said === null ? (
          <p className="text-sm leading-5.25 wrap-anywhere">{shown(line)}</p>
        ) : (
          <div className={boxedTables}>
            <AgentText text={wholeAnswer(answer)} />
          </div>
        )}
      </Folded>
    </section>
  );
}
