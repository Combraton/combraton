// The person decides about a change that an agent proposed. This is the only way from a proposal to a
// drawing, and only a call of a person leads here: `onlyAPerson.ts` in the app's server sees to it.
import type { CallInput, ProposalState } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { changePlanNow } from "./change-plan.ts";
import { notNow } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { nobodyKnows, nothingElseWasDone, stateOf } from "./proposal-list.ts";
import { pressOf } from "./proposal-press.ts";
import { stepsIn } from "./proposal-words.ts";
import type { ProposalRecord } from "./store-proposals.ts";
import { Store } from "./store.ts";
import { saveEdit } from "./works.ts";

const lookAgain = "Look at it once more, then press again.";

const closed: Readonly<Record<Exclude<ProposalState, "unknown">, string>> = {
  open: "This proposal was not applied yet.",
  replaced: "A newer proposal took the place of this one.",
  applied: "You applied this proposal already.",
  dismissed: "You discarded this proposal.",
  takenBack: "You took this proposal back.",
};

/** Refuses a decision about a proposal that is not in this state any more, or perhaps not. */
const refuseUnless = Effect.fnUntraced(function* (from: ProposalState, proposal: ProposalRecord) {
  const { sent, workId } = proposal;
  const runs = yield* (yield* Store).runsOf(workId);
  const state = stateOf({ ...proposal, sentAs: sent?.as ?? null }, runs);
  if (state === from) return;
  if (state === "unknown") return yield* notNow(nobodyKnows.message, nobodyKnows.nextAction);
  return yield* notNow(closed[state], "Look at what stands there now.");
});

/** One decision about a proposal, in the row of its work and with the proposal as it is by then. */
const inItsRow = Effect.fnUntraced(function* <A, E, R>(
  proposalId: string,
  decide: (proposal: ProposalRecord) => Effect.Effect<A, E, R>,
) {
  const store = yield* Store;
  const { workId } = yield* store.proposal(proposalId);
  const now = Effect.flatMap(store.proposal(proposalId), decide);
  yield* (yield* Following).oneByOne(workId)(now);
  yield* (yield* Live).refresh(workId);
  return {};
});

type Press = Effect.Success<ReturnType<typeof pressOf>>;

/** Changes the drawing of a work, for its first or its next run, with the proposal in one go. */
const changeWork = Effect.fnUntraced(function* (
  { proposalId, workId, agent }: ProposalRecord,
  as: "applied" | "takenBack",
  { can, number, values, answers }: Press,
) {
  const store = yield* Store;
  const at = DateTime.formatIso(yield* DateTime.now);
  const { before, after: workflow, changes, commands, left } = can;
  const steps = stepsIn(can, values, answers);
  // Taken back, the line of "Apply" stays as it is.
  const did =
    as === "takenBack"
      ? { takenBack: { at, changes, steps, left } }
      : {
          decidedAt: at,
          done: { before, workflow, values, steps },
          changes,
          commands: commands.length,
        };
  const close = (one: ProposalRecord) => ({ ...one, state: as, ...did });
  const edit = { workId, basedOn: number, workflow, values: answers };
  yield* store.inOneGo(
    saveEdit(edit, { proposalId, by: as === "takenBack" ? "person" : agent }).pipe(
      Effect.andThen(store.changeProposal(proposalId, close)),
      Effect.provideService(Store, store),
    ),
  );
});

/** After a press that failed. While the run is marked, only its log can tell whether it was done. */
const forgetUnheard = Effect.fnUntraced(function* (runId: string) {
  const run = yield* (yield* Store).run(runId);
  if (run.seen.goingOn !== true) yield* nothingElseWasDone(run);
});

/**
 * Changes the drawing of a run. What is sent is saved before, and `drawAnew` in `take-in.ts` closes the
 * proposal when the change stands in the log. So a stop of the app in between never applies it twice.
 */
const changeRun = Effect.fnUntraced(function* (
  { proposalId, runId, agent }: ProposalRecord & { readonly runId: string },
  as: "applied" | "takenBack",
  { can, number, values }: Press,
) {
  const did = {
    before: can.before,
    workflow: can.after,
    values,
    // The texts of a run have the answers in them already.
    steps: stepsIn(can, values),
  };
  const { changes, commands, left } = can;
  const sent = { as, ...did, changes, commands: commands.length, left };
  yield* (yield* Store).changeProposal(proposalId, (one) => ({ ...one, sent }));
  yield* changePlanNow({
    runId,
    workflow: can.after,
    // They count as the person's own everywhere, and what the agent wrote never may.
    words: "",
    proposedBy: as === "applied" ? agent : "person",
    basedOn: number,
  }).pipe(Effect.tapError(() => forgetUnheard(runId)));
});

/** Does what the page showed, and nothing when it would be something else by now. */
const press = (
  { proposalId, seen }: CallInput<"applyProposal">,
  { from, as }: { readonly from: ProposalState; readonly as: "applied" | "takenBack" },
) =>
  inItsRow(
    proposalId,
    Effect.fnUntraced(function* (proposal) {
      // The second of two presses, perhaps in another window. The first one did it.
      if (proposal.state === as) return;
      yield* refuseUnless(from, proposal);
      const now = yield* pressOf(proposal);
      if (now.can.seen !== seen) {
        if (now.cannot !== null) return yield* notNow(now.cannot.message, now.cannot.nextAction);
        const what = now.hasMoved ? "This workflow" : "This proposal";
        return yield* notNow(`${what} has changed since you looked at it.`, lookAgain);
      }
      const { runId } = proposal;
      if (runId === null) return yield* changeWork(proposal, as, now);
      yield* changeRun({ ...proposal, runId }, as, now);
    }),
  );

/** The person applies a proposal, or the part of it that can still be done. */
export const applyProposal = Effect.fn("applyProposal")((input: CallInput<"applyProposal">) =>
  press(input, { from: "open", as: "applied" }),
);

/** The person takes back what a proposal changed, as one more change. Nothing in the log goes away. */
export const takeBackProposal = Effect.fn("takeBackProposal")(
  (input: CallInput<"takeBackProposal">) => press(input, { from: "applied", as: "takenBack" }),
);

/**
 * The person does not want it. Also while nobody knows whether it was done, or it would stand there for
 * good. A log that is read later still says what was done.
 */
export const dismissProposal = Effect.fn("dismissProposal")(
  ({ proposalId }: CallInput<"dismissProposal">) =>
    inItsRow(
      proposalId,
      Effect.fnUntraced(function* (proposal) {
        if (proposal.state === "dismissed") return;
        if (proposal.state !== "open") yield* refuseUnless("open", proposal);
        const decidedAt = DateTime.formatIso(yield* DateTime.now);
        yield* (yield* Store).changeProposal(proposalId, (one) => ({
          ...one,
          state: "dismissed",
          decidedAt,
        }));
      }),
    ),
);
