// What one press on a proposal does at this moment: "Apply", or "Take it back" when it was applied. Only
// the server works this out. The page shows it, and sends back its name.
import { carryOver, type LeftStep, listed, quoted, type Workflow } from "@combraton/drawing";
import type { PressOfProposal } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Digest from "effect/crypto/Digest";

import { notNow } from "./errors.ts";
import { typedGoalOf } from "./goal.ts";
import { besidesDrawing } from "./proposal-answers.ts";
import { askAgain, type Place, placeOf } from "./proposal-place.ts";
import {
  changesIn,
  commandsToRead,
  instructionsToRead,
  noticesIn,
  problemsIn,
  repeatedBy,
} from "./proposal-words.ts";
import { hasOtherGoal, type ProposalRecord } from "./store-proposals.ts";

type Values = Readonly<Record<string, string>>;

/** The change that a press makes. Taking back goes the other way, from what "Apply" really did. */
const wayOf = ({ done, before, workflow }: ProposalRecord) =>
  done === null
    ? { from: before, to: workflow, isBack: false }
    : { from: done.workflow, to: done.before, isBack: true };

/** What a part does with each step that it touches. It never removes one: see `carry-part.ts`. */
const partInWords = (now: Workflow, after: Workflow, isBack: boolean) => {
  const waysBack = ({ loops }: Workflow, id: string) => loops.filter(({ from }) => from === id);
  const [added, changed] = isBack ? ["comes back", "is as before"] : ["is added", "is changed"];
  const said = after.steps.flatMap((step) => {
    const old = now.steps.find(({ id }) => id === step.id);
    if (old === undefined) return [`${quoted(step.name)} ${added}`];
    const isSame =
      Equal.equals(old, step) && Equal.equals(waysBack(now, step.id), waysBack(after, step.id));
    return isSame ? [] : [`${quoted(step.name)} ${changed}`];
  });
  return listed(said);
};

/** Why it is not all of the proposal, and what can be done all the same. */
const partly = (left: readonly LeftStep[], part: string | null, isBack: boolean) => {
  const why = left.map((one) => one.why).join(" ");
  if (part === null) {
    const rest = `No part of it can be ${isBack ? "taken back" : "done"} by itself.`;
    const next = isBack ? "Change the drawing yourself, or ask in the chat for it." : askAgain;
    return { message: `${why} ${rest}`, nextAction: next };
  }
  const can = isBack ? "This can still be taken back" : "This part can still be done";
  return { message: why, nextAction: `${can}: ${part}.` };
};

const written = (parts: readonly unknown[]) => new TextEncoder().encode(JSON.stringify(parts));

const nameOf = (...parts: readonly unknown[]) =>
  Effect.flatMap(Digest.Digest, ({ digestHex }) => digestHex(Digest.sha256, written(parts)));

/** All that the person reads before the press, with its name. */
const shownOf = Effect.fnUntraced(function* (
  { proposalId, runId, agent, why, asked }: ProposalRecord,
  { on, now: before, begun, values, work }: Place,
  { workflow: after, left, answers, besides }: Pressed,
) {
  const both = { before, after };
  const commands = commandsToRead(both, values, answers);
  const instructions = instructionsToRead(both, values, answers);
  const changes = [...changesIn(before, after), ...besides];
  const canRepeat = repeatedBy(before, after, begun);
  const steps = after.steps.map(({ id }) => id);
  // A run keeps its goal, whatever is typed for the next one.
  const goal = runId === null ? typedGoalOf(work) : null;
  const texts = [changes, commands, instructions, canRepeat, goal];
  return {
    before,
    after,
    on,
    changes,
    commands,
    instructions,
    notice: yield* noticesIn(before, after),
    toRun: runId === null ? [] : steps.filter((id) => !begun.includes(id)),
    canRepeat,
    ...problemsIn(before, after),
    left,
    // Not which steps have begun: one that the change does not touch may begin while the person reads.
    seen: yield* nameOf(proposalId, agent, why, asked, on, before, after, texts),
  } satisfies PressOfProposal;
});

interface Pressed {
  readonly workflow: Workflow;
  readonly left: readonly LeftStep[];
  readonly answers: Values;
  /** What it does to the work besides its drawing, in sentences. */
  readonly besides: readonly string[];
}

/**
 * What a press does now. It fails when nothing at all can be done. `cannot` says why it is only a part.
 * `number` is that of the drawing which the change has to name.
 */
export const pressOf = Effect.fn("pressOf")(function* (proposal: ProposalRecord) {
  const { from, to, isBack } = wayOf(proposal);
  const place = yield* placeOf(proposal);
  if (isBack && place.on === "afterEnd") {
    const next = "Change the drawing for the next run instead.";
    return yield* notNow("This run is over, so nothing in it is taken back.", next);
  }
  const { workflow, left } = carryOver({ from, to, now: place.now, begun: place.begun, isBack });
  const none = partly(left, null, isBack);
  if (Equal.equals(workflow, place.now)) {
    if (left.length > 0) return yield* notNow(none.message, none.nextAction);
    const all = isBack ? "All of this was changed back since." : "The drawing has all of this now.";
    return yield* notNow(all, isBack ? "There is nothing to take back." : "Discard this proposal.");
  }
  const next = place.workWith(workflow, proposal.done);
  yield* place.refuse(next, workflow, isBack ? [to] : []).pipe(
    // Then the sentence about the part that stays says more than the checker.
    Effect.mapError((error) =>
      left.length > 0 && error.reason !== "failed" ? notNow(none.message, none.nextAction) : error,
    ),
  );
  // The texts of a run have the answers in them already.
  const answers = proposal.runId === null ? next.values : {};
  const besides = yield* besidesDrawing(place.work, next);
  const can = yield* shownOf(proposal, place, { workflow, left, answers, besides });
  const cannot =
    left.length === 0 ? null : partly(left, partInWords(place.now, workflow, isBack), isBack);
  const hasMoved =
    !isBack && (!Equal.equals(from, place.now) || hasOtherGoal(proposal, place.work));
  return { can, cannot, hasMoved, number: place.number, values: place.values, answers };
});
