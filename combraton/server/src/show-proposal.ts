// One proposal as the person reads it before they press. Reading it changes nothing.
import type { CallError, CallInput, Proposal } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { untilRead } from "./going-on.ts";
import { inList, nobodyKnows } from "./proposal-list.ts";
import { pressOf } from "./proposal-press.ts";
import { hasOtherGoal, type ProposalRecord } from "./store-proposals.ts";
import { Store } from "./store.ts";

/** Whether the drawing, or the goal that it is for, is another one by now than the agent saw. */
const hasMoved = Effect.fnUntraced(function* (proposal: ProposalRecord) {
  const { workId, runId, state, before } = proposal;
  if (state !== "open") return false;
  const store = yield* Store;
  if (runId !== null) return !Equal.equals((yield* store.run(runId)).plan.workflow, before);
  const work = yield* store.work(workId);
  return !Equal.equals(work.workflow, before) || hasOtherGoal(proposal, work);
});

// What broke of ours is no answer about the proposal.
const asReason = (error: CallError) =>
  error.reason === "failed"
    ? Effect.fail(error)
    : Effect.succeed({
        can: null,
        cannot: { message: error.message, nextAction: error.nextAction },
      });

/** One proposal with what a press on it would do now, or why nothing can be done. */
export const showProposal = Effect.fn("showProposal")(function* ({
  proposalId,
}: CallInput<"showProposal">) {
  const store = yield* Store;
  const { workId } = yield* store.proposal(proposalId);
  // Until the log of a changed run is read, nobody knows its drawing, nor whether this was applied.
  const unread = yield* untilRead(workId).pipe(Effect.as(null), Effect.catch(asReason));
  const proposal = yield* store.proposal(proposalId);
  const { before, workflow: after, sent, done } = proposal;
  const applied = { steps: done?.steps ?? null, made: done?.workflow ?? null };
  const line = inList(
    { ...proposal, sentAs: sent?.as ?? null, ...applied },
    { workflow: (yield* store.work(workId)).workflow, runs: yield* store.runsOf(workId) },
  );
  const press = Effect.gen(function* () {
    if (unread !== null) return unread;
    if (line.state === "unknown") return { can: null, cannot: nobodyKnows };
    if (line.state !== "open" && line.state !== "applied") return { can: null, cannot: null };
    return yield* pressOf(proposal).pipe(Effect.catch(asReason));
  });
  const { can, cannot } = yield* press;
  return {
    ...line,
    before,
    after,
    hasMoved: yield* hasMoved(proposal),
    can,
    cannot,
  } satisfies Proposal;
});
