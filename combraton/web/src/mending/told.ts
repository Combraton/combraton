// What became of a proposal, one line for each thing that happened. The chat and the Plan tell the same
// lines. A taking back stands beside the line of the "Apply", which stays as it was.
import { type AgentId, agentNames } from "@combraton/drawing";
import type { ChangedStep } from "@combraton/drawing/views";

import type { DecidedProposal } from "./use-decided.ts";

type What =
  | "applied"
  | "dismissed"
  | "replaced"
  // The log cannot be read: was it applied, was it taken back, or was it done before it was discarded?
  | "unknown"
  | "backUnknown"
  | "mayBeDone"
  | "takenBack"
  | "partBack"
  // From an older app, which kept neither the time of the "Apply" nor how much went back.
  | "someBack";

/** One thing that happened to a proposal. */
export interface Told {
  readonly what: What;
  readonly proposalId: string;
  readonly agent: AgentId;
  /** `null` where nobody knows the time. It still has its place after the line before it. */
  readonly at: string | null;
  readonly changes: readonly string[];
  readonly steps: readonly ChangedStep[];
  /** Why something stayed, when only a part went back. */
  readonly stayed: readonly string[];
}

/** What stands over the sentences of a line, where somebody can open them. */
export const whatItDid: Readonly<Record<What, string>> = {
  applied: "What it changed",
  dismissed: "What it would have changed",
  replaced: "What it would have changed",
  unknown: "What it may have changed",
  backUnknown: "What it had changed",
  mayBeDone: "What it may have changed",
  takenBack: "What that changed",
  partBack: "What that changed",
  someBack: "What it had changed",
};

/** All that happened to a proposal which is not open any more, the oldest first. */
export function toldOf(one: DecidedProposal): readonly Told[] {
  const { proposalId, agent, state, decidedAt, changes, steps = [], takenBack } = one;
  const same = { proposalId, agent, at: decidedAt, changes, steps, stayed: [] };
  const applied: Told = { ...same, what: "applied" };
  switch (state) {
    case "applied":
    case "replaced":
      return [{ ...same, what: state }];
    case "dismissed":
      return [{ ...same, what: one.mayBeDone ? "mayBeDone" : "dismissed" }];
    case "unknown":
      return decidedAt === null
        ? [{ ...same, what: "unknown" }]
        : [applied, { ...same, what: "backUnknown", at: null }];
    case "takenBack": {
      if (takenBack === undefined) return [{ ...same, what: "someBack" }];
      const { left, ...back } = takenBack;
      const what = left.length === 0 ? "takenBack" : "partBack";
      return [applied, { ...same, ...back, what, stayed: left.map(({ why }) => why) }];
    }
  }
}

const noLog = "Look at the log.";
const older = (agent: string) =>
  `You applied what ${agent} proposed, and took it back later, or a part of it`;

/** A line as the chat says it. `counted` is how many steps "Apply" changed, where that is known. */
export function inChat({ what, agent: id, stayed }: Told, counted: string | null): string {
  const agent = agentNames[id];
  switch (what) {
    case "applied":
      return counted === null
        ? `You applied what ${agent} proposed.`
        : `You applied it: ${counted}.`;
    case "dismissed":
      return `You discarded what ${agent} proposed.`;
    case "replaced":
      return `A newer proposal took the place of one by ${agent}.`;
    case "unknown":
      return `Nobody knows whether this was done. ${noLog}`;
    case "backUnknown":
      return `Nobody knows whether this was taken back. ${noLog}`;
    case "mayBeDone":
      return `You discarded what ${agent} proposed. Nobody knows whether it was done before that. ${noLog}`;
    case "takenBack":
      return `You took back what ${agent} had proposed.`;
    case "partBack":
      return ["You took back a part of it.", ...stayed].join(" ");
    case "someBack":
      return `${older(agent)}.`;
  }
}

/** A line as the Plan says it. `null` for one that surely changed nothing. */
export function inPlan({ what, agent: id }: Told, isAsked: boolean): string | null {
  const agent = agentNames[id];
  switch (what) {
    case "applied":
      return isAsked
        ? `You asked in the chat, ${agent} proposed, you applied`
        : `${agent} proposed in the chat, you applied`;
    case "dismissed":
    case "replaced":
      return null;
    case "unknown":
      return `Nobody knows whether what ${agent} proposed was done`;
    case "backUnknown":
      return `Nobody knows whether what ${agent} had proposed was taken back`;
    case "mayBeDone":
      return `You discarded what ${agent} proposed, and nobody knows whether it was done before`;
    case "takenBack":
      return `You took back what ${agent} had proposed`;
    case "partBack":
      return `You took back a part of what ${agent} had proposed`;
    case "someBack":
      return older(agent);
  }
}
