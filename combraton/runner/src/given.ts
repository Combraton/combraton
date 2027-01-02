// What a step is given, part by part, with what the person changed of it for a second path.
import type { Step } from "@combraton/drawing";
import type { GivenPart } from "@combraton/drawing/views";

import { complaintsTold } from "./complaints.ts";
import { type HandOff, handOffs, lines } from "./hand-offs.ts";
import type { RunHistory } from "./history.ts";
import { type NewText, newTexts } from "./new-texts.ts";
import type { RunInput } from "./runs.ts";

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
      .map((one) => withChange(handedOn(one), one.now))
      .filter(({ text }) => text !== ""),
    ...complaintsTold(input.workflow, history.steps.get(step.id)?.mustChange ?? []).map(
      ({ from, text }): GivenPart => ({ part: "sentBack", from, text }),
    ),
    ...words.filter(({ part }) => part === "said"),
  ];
}
