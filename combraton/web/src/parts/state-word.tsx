import type { StepState, StepView, WorkState } from "@combraton/drawing/views";

import { useLost } from "./lost.ts";

/**
 * How loud a state is. Only "proved" is green, and only a command that passed gives it. "stopped" is as
 * quiet as "quiet", and its sign is a square: it did not come to its end.
 */
export type Tone = "quiet" | "stopped" | "working" | "needsYou" | "failed" | "proved";

/** A state in the one word the whole app uses for it, with its colour. */
export interface StateLook {
  readonly word: string;
  readonly tone: Tone;
}

const looks: Readonly<Record<StepState | WorkState, StateLook>> = {
  drawing: { word: "Being drawn", tone: "working" },
  couldNotDraw: { word: "Could not be drawn", tone: "failed" },
  draft: { word: "Draft", tone: "quiet" },
  running: { word: "Working", tone: "working" },
  paused: { word: "Paused", tone: "needsYou" },
  ended: { word: "Ended", tone: "quiet" },
  waiting: { word: "Not started", tone: "quiet" },
  working: { word: "Working", tone: "working" },
  needsYou: { word: "Needs you", tone: "needsYou" },
  done: { word: "Finished", tone: "quiet" },
  failed: { word: "Failed", tone: "failed" },
  stopped: { word: "Stopped", tone: "stopped" },
};

/** The word and colour of a piece of work or a chat, never green: only a single step can be proved. */
export const workLook = (state: WorkState | StepState): StateLook => looks[state];

/**
 * The word and colour of a step. A result that was taken over says so, `from` naming where from,
 * and is never green: nothing passed here.
 */
export const stepLook = (
  { state, proved, reused }: Pick<StepView, "state" | "proved" | "reused">,
  from: string | null = null,
): StateLook => {
  if (state === "done" && reused) {
    // "From run 4" could be read as when it ran.
    const isOlderRun = from?.startsWith("run ") === true;
    const word =
      from === null ? "Taken over" : `${isOlderRun ? "Taken over from" : "From"} ${from}`;
    return { word, tone: "quiet" };
  }
  return state === "done" && proved ? { word: "Passed", tone: "proved" } : looks[state];
};

/** The shape and the colour of the dot of each state. */
export const dots: Readonly<Record<Tone, string>> = {
  quiet: "rounded-full bg-muted-foreground/50",
  stopped: "rounded-[2px] bg-line-loud",
  working: "rounded-full bg-info",
  needsYou: "rounded-full bg-warning",
  failed: "rounded-full bg-error",
  proved: "rounded-full bg-success",
};

/**
 * The dot of a step, on its card and in a row of all steps. It is filled and grey before the step has
 * begun (`null`), an empty ring once it is over with nothing proved, and a square where it was stopped.
 */
export function stepDot(tone: Tone | null): string {
  if (tone === null) return "rounded-full bg-line-strong";
  return tone === "quiet" ? "rounded-full border-2 border-line-loud" : dots[tone];
}

const words: Readonly<Record<Tone, string>> = {
  quiet: "text-muted-foreground",
  stopped: "text-muted-foreground",
  working: "text-info-foreground",
  needsYou: "text-warning-foreground",
  failed: "text-error-foreground",
  proved: "text-success-foreground",
};

/** The dot of a state. Its word stands near it, because a colour alone says nothing to many people. */
export const StateDot = ({ tone }: Pick<StateLook, "tone">) => (
  <span aria-hidden className={`size-1.5 shrink-0 ${dots[tone]}`} />
);

/** A state as a dot and its word, or as the word alone where the dot stands apart from it. */
export function StateWord(props: StateLook & { readonly dot?: boolean }) {
  const { dot = true } = props;
  // Without a connection nobody knows whether it still works.
  const isOld = useLost() !== null && props.tone === "working";
  const { word, tone } = isOld ? { word: "Last seen at work", tone: "quiet" as const } : props;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${words[tone]}`}
    >
      {dot ? <StateDot tone={tone} /> : null}
      {word}
    </span>
  );
}
