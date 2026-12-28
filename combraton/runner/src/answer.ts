import { oneLine } from "@combraton/drawing";
import * as Schema from "effect/Schema";

import { AgentNote, type StartStep, type StepEnd, ToldFile } from "./slot.ts";

const everyAnswer = {
  result: Schema.String.annotate({
    description:
      "What came out, for the person who watches. At most 12 plain words, no file paths. Example: Found 3 places that send messages",
  }),
  notes: Schema.Array(AgentNote).annotate({
    description: "Notes for the next agent on this project. Empty when there is nothing to say.",
  }),
};

// Every agent is asked for these. A step that began before an update was not, so reading does without.
const alsoAsked = {
  notChecked: Schema.Array(Schema.String).annotate({
    description:
      "What you could not look at or check, one plain sentence each, no file paths. Empty only when you looked at all of it. Example: The queue on the server was not reachable, so I did not look at it",
  }),
  made: Schema.Array(ToldFile).annotate({
    description:
      'Each file that you made or changed outside of the folder you work in. "path" is its whole path, "what" says in a few words what it is. Empty when there is none. Files in that folder do not belong here',
  }),
};

/** What an agent hands back as data at the end of its step. */
export const StepAnswer = Schema.Struct({ ...everyAnswer, ...alsoAsked });

const verdictOfReview = {
  verdict: Schema.Literals(["approved", "sendBack"]),
  mustChange: Schema.String.annotate({
    description: "What must change, clear enough to act on. Empty when the work is approved.",
  }),
};

/** What a review hands back. Without its verdict nobody knows how the work goes on. */
export const ReviewAnswer = Schema.Struct({ ...StepAnswer.fields, ...verdictOfReview });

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

const readStepAnswer = Schema.decodeUnknownOption(
  Schema.Struct({
    ...everyAnswer,
    notChecked: Schema.optionalKey(alsoAsked.notChecked),
    made: Schema.optionalKey(alsoAsked.made),
  }),
);
const readVerdict = Schema.decodeUnknownOption(Schema.Struct(verdictOfReview));

const withoutEmpty = (sentences: readonly string[]) => [
  ...new Set(sentences.map((one) => one.trim()).filter((one) => one !== "")),
];

// All that happened in a run is read again at each new event, so an end must stay small.
const MOST_MADE = 100;

const filesIn = (made: readonly ToldFile[]): Pick<StepEnd, "made" | "madeLeftOut"> => {
  const all = made
    .map(({ path, what }) => ({ path: path.trim(), what: what.trim() }))
    .filter(({ path }) => path !== "");
  const leftOut = all.length - MOST_MADE;
  return { made: all.slice(0, MOST_MADE), ...(leftOut > 0 && { madeLeftOut: leftOut }) };
};

/**
 * What stands between the result of a step and its agent's own last words when both are handed on:
 * what a review wants changed, what the agent did not check and where it made a file outside.
 */
export const besideResult = ({
  mustChange,
  notChecked = [],
  made = [],
  madeLeftOut = 0,
}: StepEnd): string =>
  [
    ...(mustChange === null ? [] : [`Wants changed: ${mustChange}`]),
    ...notChecked.map((one) => `Not checked: ${one}`),
    ...made.map(({ path, what }) =>
      oneLine(`Outside of this folder: ${path}${what === "" ? "" : ` (${what})`}`),
    ),
    ...(madeLeftOut === 0
      ? []
      : [`Outside of this folder: ${madeLeftOut} more files, not named here`]),
  ].join("\n");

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
  const { result, notes, notChecked, made } = answer.value;
  const end: StepEnd = {
    ...emptyEnd,
    said,
    result: result.trim(),
    notes,
    // An empty list says that it looked at all of it. Without a list, nobody asked it.
    ...(notChecked && { notChecked: withoutEmpty(notChecked) }),
    ...(made && filesIn(made)),
  };
  if (kind === "agent") return end;
  const review = readVerdict(handedBack);
  if (review._tag === "None") return noResult("The review ended without a verdict.");
  const { verdict, mustChange } = review.value;
  if (verdict === "approved") return { ...end, verdict };
  if (mustChange.trim() === "") return noResult("The review does not say what must change.");
  return { ...end, verdict, mustChange: mustChange.trim() };
}
