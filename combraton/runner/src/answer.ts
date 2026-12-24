import * as Schema from "effect/Schema";

import { AgentNote, type StartStep, type StepEnd } from "./slot.ts";

const everyAnswer = {
  result: Schema.String.annotate({
    description:
      "What came out, for the person who watches. At most 12 plain words, no file paths. Example: Found 3 places that send messages",
  }),
  notes: Schema.Array(AgentNote).annotate({
    description: "Notes for the next agent on this project. Empty when there is nothing to say.",
  }),
};

/** What an agent hands back as data at the end of its step. */
export const StepAnswer = Schema.Struct(everyAnswer);

/** What a review hands back. Without its verdict nobody knows how the work goes on. */
export const ReviewAnswer = Schema.Struct({
  ...everyAnswer,
  verdict: Schema.Literals(["approved", "sendBack"]),
  mustChange: Schema.String.annotate({
    description: "What must change, clear enough to act on. Empty when the work is approved.",
  }),
});

/** An end in which nothing is known yet, to fill in what is. */
export const emptyEnd: StepEnd = {
  outcome: "done",
  result: "",
  said: "",
  notes: [],
  changedFiles: [],
  why: null,
  reason: null,
  verdict: null,
  mustChange: null,
  cost: null,
};

/** The end of a step that the person stopped. */
export const stoppedEnd: StepEnd = {
  ...emptyEnd,
  outcome: "stopped",
  why: "youStopped",
  reason: "You stopped this step.",
};

const readStepAnswer = Schema.decodeUnknownOption(StepAnswer);
const readReviewAnswer = Schema.decodeUnknownOption(ReviewAnswer);

/**
 * Makes the end of a step from what its agent handed back. Without a result it is "failed", so that
 * no later step starts on nothing.
 */
export function endOfAnswer(kind: StartStep["kind"], handedBack: unknown, said: string): StepEnd {
  const noResult = (reason: string): StepEnd => ({
    ...emptyEnd,
    said,
    outcome: "failed",
    why: "noResult",
    reason,
  });
  const answer = readStepAnswer(handedBack);
  if (answer._tag === "None" || answer.value.result.trim() === "") {
    return noResult("The agent ended without a result.");
  }
  const { result, notes } = answer.value;
  const end = { ...emptyEnd, said, result: result.trim(), notes };
  if (kind === "agent") return end;
  const review = readReviewAnswer(handedBack);
  if (review._tag === "None") return noResult("The review ended without a verdict.");
  const { verdict, mustChange } = review.value;
  if (verdict === "approved") return { ...end, verdict };
  if (mustChange.trim() === "") return noResult("The review does not say what must change.");
  return { ...end, verdict, mustChange: mustChange.trim() };
}
