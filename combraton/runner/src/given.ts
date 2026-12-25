// What a step is given, part by part, with what the person changed of it for a second path.
import type { Step } from "@combraton/drawing";
import type { GivenChange, GivenPart } from "@combraton/drawing/views";

import { type HandOff, handOffs, lines } from "./hand-offs.ts";
import type { RunHistory } from "./history.ts";
import type { RunInput } from "./runs.ts";

/** What the person changed for this step. Nothing for every other step of the path. */
const changesFor = ({ given }: Pick<RunInput, "given">, stepId: string): readonly GivenChange[] =>
  given?.stepId === stepId ? given.changes : [];

type NewText = string | null | undefined;

/** The person's own words for a part, `null` when they left it out, and nothing when it stayed. */
export function newTexts(input: RunInput, stepId: string) {
  const changes = changesFor(input, stepId);
  const of = (part: "brief" | "goal"): NewText => changes.find((one) => one.part === part)?.text;
  // It stands for the result that the person saw. A step that ran again on this path has a new one.
  const ofHandOff = ({ step, isTaken }: Pick<HandOff, "step" | "isTaken">): NewText =>
    isTaken
      ? changes.find((one) => one.part === "handOff" && one.stepId === step.id)?.text
      : undefined;
  return { goal: of("goal"), brief: of("brief"), handOff: ofHandOff };
}

/** The ids of the notes from memory that the person left out for this step. */
export const notesLeftOut = (input: Pick<RunInput, "given">, stepId: string): readonly string[] =>
  changesFor(input, stepId).flatMap((one) => (one.part === "memory" ? [one.memoryId] : []));

const withChange = (part: GivenPart, now: NewText): GivenPart => {
  if (now === undefined) return part;
  return now === null
    ? { ...part, change: "leftOut" }
    : { ...part, text: now, change: "rewritten" };
};

const handedOn = ({ step, ours, theirs }: HandOff): GivenPart => ({
  part: "handOff",
  from: step.id,
  text: lines(ours, theirs.trim()),
});

/**
 * The parts of what a step is told when it starts at this point of its run. A part that was left out
 * is here too, marked, so that a person can see what the step did not get.
 */
export function givenParts(input: RunInput, step: Step, history: RunHistory): readonly GivenPart[] {
  if (step.kind !== "agent" && step.kind !== "review") return [];
  const now = newTexts(input, step.id);
  const { note, saidBefore = [] } = input;
  // The note stands right after the older words. One without a word was never said.
  const noteAt = note !== null && note.text.trim() !== "" ? saidBefore.length : -1;
  const words = history.said.map(({ text, to, asked }, at): GivenPart => {
    const part = at === noteAt && to.includes(step.id) ? "note" : "said";
    return { part, text, ...(asked === undefined ? {} : { asked }) };
  });
  return [
    withChange({ part: "brief", text: step.brief }, now.brief),
    withChange({ part: "goal", text: input.goal }, now.goal),
    ...words.filter(({ part }) => part === "note"),
    ...handOffs(input, step, history)
      .map((one) => withChange(handedOn(one), now.handOff(one)))
      .filter(({ text }) => text !== ""),
    ...(history.steps.get(step.id)?.mustChange ?? []).map(({ from, text }): GivenPart => ({
      part: "sentBack",
      from,
      text,
    })),
    ...words.filter(({ part }) => part === "said"),
  ];
}
