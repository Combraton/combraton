// What one press on a proposal does at this moment: "Apply", or "Take it back" when it was applied. Only
// the server works this out. The page shows it, and sends back its name.
import { carryOver, type LeftStep, listed, quoted, type Workflow } from "@combraton/drawing";
import type { PressOfProposal } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Digest from "effect/crypto/Digest";

import { notNow } from "./errors.ts";
import { askAgain, otherSteps, type Place, placeOf } from "./proposal-place.ts";
import { changesIn, commandsToRead, noticesIn, problemsIn, repeatedBy } from "./proposal-words.ts";
import type { ProposalRecord } from "./store-proposals.ts";

type Values = Readonly<Record<string, string>>;

/** The change that a press makes. Taking back goes the other way, from what "Apply" really did. */
const wayOf = ({ done, before, workflow }: ProposalRecord) =>
  done === null
    ? { from: before, to: workflow, isBack: false }
    : { from: done.workflow, to: done.before, isBack: true };

/**
 * The answers after the press. One stays only where its question is the same: under another question it
 * would be something that the person never said. A question that comes back brings its old answer.
 */
function answersAfter({ now, values }: Place, after: Workflow, { done }: ProposalRecord): Values {
  const isIn = (one: Workflow, blank: Workflow["blanks"][number]) =>
    one.blanks.some((other) => other.id === blank.id && other.ask === blank.ask);
  const entries = after.blanks.flatMap((blank) => {
    const old = done !== null && isIn(done.before, blank) ? done.values[blank.id] : undefined;
    const value = isIn(now, blank) ? values[blank.id] : old;
    return value === undefined ? [] : [[blank.id, value] as const];
  });
  return Object.fromEntries(entries);
}

const stepNames = (place: Place, after: Workflow) => {
  const gone = place.now.steps.filter(({ id }) => !after.steps.some((step) => step.id === id));
  return listed([...otherSteps(place.now, after), ...gone].map(({ name }) => quoted(name)));
};

/** Why it is not all of the proposal, and what can be done all the same. */
const partly = (left: readonly LeftStep[], names: string | null, isBack: boolean) => {
  const why = left.map((one) => one.why).join(" ");
  if (names === null) {
    const rest = `No part of it can be ${isBack ? "taken back" : "done"} by itself.`;
    const next = isBack ? "Change the drawing yourself, or ask in the chat for it." : askAgain;
    return { message: `${why} ${rest}`, nextAction: next };
  }
  const can = isBack ? "This can still be taken back" : "This part can still be done";
  return { message: why, nextAction: `${can}: ${names}.` };
};

const written = (parts: readonly unknown[]) => new TextEncoder().encode(JSON.stringify(parts));

const nameOf = (...parts: readonly unknown[]) =>
  Effect.flatMap(Digest.Digest, ({ digestHex }) => digestHex(Digest.sha256, written(parts)));

/** All that the person reads before the press, with its name. */
const shownOf = Effect.fnUntraced(function* (
  { proposalId, agent, why, asked }: ProposalRecord,
  { on, now: before, begun, values }: Place,
  { workflow: after, left, answers }: Pressed,
) {
  const commands = commandsToRead({ before, after }, values, answers);
  const canRepeat = repeatedBy(before, after, begun);
  const steps = after.steps.map(({ id }) => id);
  return {
    before,
    after,
    on,
    changes: changesIn(before, after),
    commands,
    notice: yield* noticesIn(before, after),
    toRun: on === "draft" ? [] : steps.filter((id) => !begun.includes(id)),
    canRepeat,
    ...problemsIn(before, after),
    left,
    // Not which steps have begun: one that the change does not touch may begin while the person reads.
    seen: yield* nameOf(proposalId, agent, why, asked, on, before, after, commands, canRepeat),
  } satisfies PressOfProposal;
});

interface Pressed {
  readonly workflow: Workflow;
  readonly left: readonly LeftStep[];
  readonly answers: Values;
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
  yield* place.refuse(workflow, isBack ? [to] : []).pipe(
    // Then the sentence about the part that stays says more than the checker.
    Effect.mapError((error) =>
      left.length > 0 && error.reason !== "failed" ? notNow(none.message, none.nextAction) : error,
    ),
  );
  const answers = answersAfter(place, workflow, proposal);
  const can = yield* shownOf(proposal, place, { workflow, left, answers });
  const cannot = left.length === 0 ? null : partly(left, stepNames(place, workflow), isBack);
  const hasMoved = !isBack && !Equal.equals(from, place.now);
  return { can, cannot, hasMoved, number: place.number, values: place.values, answers };
});
