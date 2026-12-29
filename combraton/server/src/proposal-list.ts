// The proposals of a piece of work as lines: for its page, for the list of all of them, and for the agent.
import type {
  CallInput,
  OpenProposal,
  ProposalInList,
  ProposalState,
} from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Struct from "effect/Struct";

import type { PlanEvent } from "./plan-changes.ts";
import { changesIn, commandsToRead } from "./proposal-words.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import type { ProposalRecord } from "./store-proposals.ts";
import { Store } from "./store.ts";

/** A proposal as a line of the log. Once it was applied, it says what "Apply" really changed. */
export const inList = (
  proposal: ProposalRecord,
  { values }: Pick<WorkRecord, "values">,
): ProposalInList => {
  const { before, workflow: after } = proposal.done ?? proposal;
  // A drawing of a run has the answers in its texts already, and what looks like a blank there is none.
  const answers = proposal.runId === null ? values : {};
  return {
    ...Struct.pick(proposal, ["proposalId", "runId", "agent", "madeAt", "state", "decidedAt"]),
    ...Struct.pick(proposal, ["asked", "why"]),
    changes: changesIn(before, after),
    commands: commandsToRead({ before, after }, answers).length,
  };
};

/** The open proposal of a piece of work for its page. */
export const openProposalOf = Effect.fnUntraced(function* (work: WorkRecord) {
  const proposals = yield* (yield* Store).proposalsOf(work.workId);
  const open = proposals.find(({ state }) => state === "open");
  if (open === undefined) return undefined;
  const { proposalId, runId, agent, madeAt, changes, commands } = inList(open, work);
  return { proposalId, runId, agent, madeAt, changes, commands } satisfies OpenProposal;
});

/** All proposals of a piece of work, the newest first. */
export const listProposals = Effect.fn("listProposals")(function* ({
  workId,
}: CallInput<"listProposals">) {
  const store = yield* Store;
  const work = yield* store.work(workId);
  const proposals = yield* store.proposalsOf(workId);
  return { proposals: proposals.map((one) => inList(one, work)) };
});

const told: Readonly<Record<ProposalState, string>> = {
  open: "It waits: nothing of it is done, and only the person can apply or discard it.",
  replaced: "A newer one took its place.",
  applied: "The person applied it, or a part of it. The drawing shows which.",
  dismissed: "The person discarded it, so nothing of it was done.",
  takenBack: "The person applied it and took it back later.",
};

/** What the agent of the chat is told about the newest proposal. Empty when there is none. */
export const lastProposalText = ([last]: readonly ProposalRecord[]): string =>
  last === undefined ? "" : `# Your last proposal\nIt was made ${last.madeAt}. ${told[last.state]}`;

/**
 * Closes the proposal that this event of a run comes from. Only the log knows that a change was made, so
 * this is the one place where a proposal for a run becomes "applied" or "takenBack".
 */
export const closeProposal = Effect.fnUntraced(function* (
  { runId, workId }: RunRecord,
  { workflow, proposedBy }: PlanEvent,
  decidedAt: string,
) {
  const store = yield* Store;
  const proposal = (yield* store.proposalsOf(workId)).find(
    ({ runId: of, sent, state, agent }) =>
      of === runId &&
      sent !== null &&
      sent.as !== state &&
      proposedBy === (sent.as === "applied" ? agent : "person") &&
      Equal.equals(sent.workflow, workflow),
  );
  if (proposal === undefined || proposal.sent === null) return;
  const { as, ...done } = proposal.sent;
  yield* store.changeProposal(proposal.proposalId, (one) => ({
    ...one,
    state: as,
    decidedAt,
    done: as === "applied" ? done : one.done,
  }));
});
