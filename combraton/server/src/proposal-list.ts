// The proposals of a piece of work as lines: for its page, for the list of all of them, and for the agent.
import { changedSteps, type Workflow } from "@combraton/drawing";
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
import type { RunRecord } from "./records.ts";
import type { ProposalLine } from "./store-proposals.ts";
import { Store } from "./store.ts";

/**
 * What became of a proposal. "unknown" when the runner was asked to do it, or to take it back, and the
 * log that tells whether it did cannot be read. `runs` are all of its work.
 */
export function stateOf(
  { state, sentAs, runId }: Pick<ProposalLine, "state" | "sentAs" | "runId">,
  runs: readonly RunRecord[],
): ProposalState {
  if (sentAs === null || sentAs === state || state === "dismissed") return state;
  const seen = runs.find((run) => run.runId === runId)?.seen;
  return seen?.endedUnread === true || seen?.goingOn === true ? "unknown" : state;
}

/** What the person reads at a proposal that is "unknown". One that was open before can be discarded. */
export const nobodyKnows = {
  message: "Nobody knows whether this was done.",
  nextAction: "Look at the log.",
};

const shownFields = ["proposalId", "runId", "agent", "madeAt", "changes", "commands"] as const;

/** Everything that a line about a proposal is made of. */
type Listed = Omit<ProposalLine, "workId">;

/** The drawing of its work and all runs of that. */
interface OfWork {
  readonly workflow: Workflow | null;
  readonly runs: readonly RunRecord[];
}

/** Discarded after a press of which nobody knows whether it was done. */
const mayBeDone = ({ state, sentAs }: Listed) => state === "dismissed" && sentAs !== null;

/** The steps that "Apply" made or changed, and that are the same in the drawing of now. */
function asMade({ made, steps, runId }: Listed, { workflow, runs }: OfWork): readonly string[] {
  const run = runs.find((one) => one.runId === runId);
  const now = runId === null ? workflow : run?.plan.workflow;
  if (made === null || !now) return [];
  const others = new Set(changedSteps(made, now).map(({ step }) => step.id));
  return (steps ?? []).flatMap(({ what, stepId }) =>
    what === "removed" || others.has(stepId) ? [] : [stepId],
  );
}

/** A proposal as a line of the log. Once it was applied, it says what "Apply" really changed. */
export function inList(line: Listed, of: OfWork): ProposalInList {
  const { steps, takenBack } = line;
  const state = stateOf(line, of.runs);
  return {
    ...Struct.pick(line, [...shownFields, "decidedAt", "asked", "why"]),
    state,
    ...(steps !== null && { steps }),
    ...(state === "applied" && { asMade: asMade(line, of) }),
    ...(takenBack !== null && { takenBack }),
    ...(mayBeDone(line) && { mayBeDone: true }),
  };
}

/** The open proposal of a piece of work for its page. */
export const openProposalOf = Effect.fnUntraced(function* (
  workId: string,
  runs: readonly RunRecord[],
) {
  const open = yield* (yield* Store).openProposal(workId);
  if (open === null || stateOf(open, runs) !== "open") return undefined;
  return Struct.pick(open, shownFields) satisfies OpenProposal;
});

/** All proposals of a piece of work, the newest first. */
export const listProposals = Effect.fn("listProposals")(function* ({
  workId,
}: CallInput<"listProposals">) {
  const store = yield* Store;
  const runs = yield* store.runsOf(workId);
  const lines = yield* store.proposalLines(workId);
  const { workflow } = yield* store.work(workId);
  return { proposals: lines.map((line) => inList(line, { workflow, runs })) };
});

const told: Readonly<Record<ProposalState, string>> = {
  open: "It waits: nothing of it is done, and only the person can apply or discard it.",
  replaced: "A newer one took its place.",
  applied: "The person applied it, or a part of it. The drawing shows which.",
  dismissed: "The person discarded it, so nothing of it was done.",
  takenBack:
    "The person applied it and took it back later, or a part of it. The drawing shows which.",
  unknown:
    "The person pressed, and the log of the run cannot be read. Nobody knows whether it was done, so say that.",
};

const discardedUnread =
  "The person discarded it. Nobody knows whether it was done before, because the log of the run could not be read, so say that.";

/** What the agent of the chat is told about the newest proposal. Empty when there is none. */
export const lastProposalText = (
  [last]: readonly ProposalLine[],
  runs: readonly RunRecord[],
): string => {
  if (last === undefined) return "";
  const what = mayBeDone(last) ? discardedUnread : told[stateOf(last, runs)];
  return `# Your last proposal\nIt was made ${last.madeAt}. ${what}`;
};

/**
 * Closes the proposal that this event of a run comes from, and gives its id. Only the log knows that a
 * change was made, so this is the one place where a proposal for a run becomes "applied" or "takenBack".
 */
export const closeProposal = Effect.fnUntraced(function* (
  run: RunRecord,
  { workflow, proposedBy }: PlanEvent,
  at: string,
) {
  const store = yield* Store;
  const proposal = (yield* store.proposalsSent(run)).find(
    ({ sent, state, agent }) =>
      sent !== null &&
      sent.as !== state &&
      proposedBy === (sent.as === "applied" ? agent : "person") &&
      Equal.equals(sent.workflow, workflow),
  );
  if (proposal === undefined || proposal.sent === null) return {};
  const { proposalId } = proposal;
  const { as, changes, commands, left, ...done } = proposal.sent;
  yield* store.changeProposal(proposalId, (one) => {
    if (as === "applied") return { ...one, state: as, decidedAt: at, done, changes, commands };
    // An older app sent it, so nobody knows whether it was all of it. Then only the time is known.
    if (left === undefined) return { ...one, state: as, decidedAt: at };
    return { ...one, state: as, takenBack: { at, changes, steps: done.steps ?? [], left } };
  });
  return { proposalId };
});

/**
 * For when nothing is on its way to the runner and the log is read: what was sent and is not in it was
 * never done. Otherwise a log that is lost much later would put that in doubt again.
 */
export const nothingElseWasDone = Effect.fnUntraced(function* (run: RunRecord) {
  const store = yield* Store;
  const undone = (yield* store.proposalsSent(run)).filter(({ sent, state }) => sent?.as !== state);
  yield* Effect.forEach(
    undone,
    ({ proposalId }) => store.changeProposal(proposalId, (one) => ({ ...one, sent: null })),
    { discard: true },
  );
});
