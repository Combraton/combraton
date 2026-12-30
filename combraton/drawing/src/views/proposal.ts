// A change of a drawing that the agent in the chat about a workflow proposed. Only a person applies it.
import * as Schema from "effect/Schema";

import { Problem } from "../check.ts";
import { AgentId, Workflow } from "../workflow.ts";
import { operate, read } from "./call.ts";

const text = Schema.String;
const textOrNull = Schema.NullOr(Schema.String);

/**
 * What became of a proposal. A newer one of the same work takes the place of an open one. "unknown": the
 * person pressed, and the log cannot be read. "Nobody knows whether this was done. Look at the log."
 */
export const ProposalState = Schema.Literals([
  "open",
  "replaced",
  "applied",
  "dismissed",
  "takenBack",
  "unknown",
]);
export type ProposalState = typeof ProposalState.Type;

/** The open proposal of a piece of work, as small as a page needs it to show that there is one. */
export const OpenProposal = Schema.Struct({
  proposalId: text,
  /** The run whose drawing it changes. `null` for a drawing that has not run yet. */
  runId: textOrNull,
  agent: AgentId,
  madeAt: text,
  /** What would be different, each in one plain sentence of ours. */
  changes: Schema.Array(text),
  /** How many new or changed commands the person has to read. */
  commands: Schema.Int,
});
export type OpenProposal = typeof OpenProposal.Type;

/** A step that a press really changed, with its name after the press, or the last one of a removed step. */
export const ChangedStep = Schema.Struct({
  stepId: text,
  what: Schema.Literals(["added", "changed", "removed"]),
  name: text,
});
export type ChangedStep = typeof ChangedStep.Type;

/** A part of a proposal that cannot be done, or was not, and why. */
export const LeftOut = Schema.Struct({
  stepId: text,
  name: text,
  what: Schema.Literals(["added", "changed", "removed"]),
  why: text,
});
export type LeftOut = typeof LeftOut.Type;

/** What a press on "Take it back" really did. It is a line of its own beside the one of "Apply". */
export const TakenBack = Schema.Struct({
  at: text,
  changes: Schema.Array(text),
  steps: Schema.Array(ChangedStep),
  /** What stayed as "Apply" had made it, with the reason of then. Empty when all of it went back. */
  left: Schema.Array(LeftOut),
});
export type TakenBack = typeof TakenBack.Type;

/** A proposal as a line of the log, also an old one. */
export const ProposalInList = Schema.Struct({
  ...OpenProposal.fields,
  state: ProposalState,
  /**
   * When it was applied, dismissed or replaced. It stays when it is taken back later. Without
   * `takenBack`, a proposal that was taken back has the time of that: an older app wrote it over.
   */
  decidedAt: textOrNull,
  /** The person's last words in the chat before it. `null` when they cannot be read. */
  asked: textOrNull,
  /** Why the agent wants this. These are the agent's words and never ours. */
  why: text,
  /** The steps that "Apply" really changed. Not there before it, and not for one from an older app. */
  steps: Schema.optionalKey(Schema.Array(ChangedStep)),
  /** Those of them that are now as "Apply" made them. Only for one that is applied. */
  asMade: Schema.optionalKey(Schema.Array(text)),
  /** Only once it was taken back. */
  takenBack: Schema.optionalKey(TakenBack),
  /** Dismissed, while nobody knew whether it had been done. Nobody knows it now either. */
  mayBeDone: Schema.optionalKey(Schema.Literal(true)),
});
export type ProposalInList = typeof ProposalInList.Type;

/** A new or changed command, with the person's answers in its blanks, as a shell would get it. */
export const CommandToRead = Schema.Struct({
  stepId: text,
  name: text,
  command: text,
  /** What stood there before. `null` for a new step. */
  before: textOrNull,
});
export type CommandToRead = typeof CommandToRead.Type;

/** What an agent is told anew, whole and with the person's answers in its blanks. An agent wrote it. */
export const InstructionToRead = Schema.Struct({
  stepId: text,
  name: text,
  /** "brief" is its task, and "gives" is what it has to hand on. */
  what: Schema.Literals(["brief", "gives"]),
  text,
  /** What stood there before. `null` for a new step. */
  before: textOrNull,
});
export type InstructionToRead = typeof InstructionToRead.Type;

/**
 * What the person must not overlook. "waits" is a step that no longer waits for a question, a check or a
 * review, and "loop" one that a loop no longer covers. The others an agent may only write when the person
 * asked for it, and nobody but the person knows that.
 */
export const ToNotice = Schema.Struct({
  stepId: text,
  about: Schema.Literals(["waits", "loop", "files", "agent", "model", "effort"]),
  text,
});
export type ToNotice = typeof ToNotice.Type;

/** What one press does now: "Apply" for an open proposal, "Take it back" for an applied one. */
export const PressOfProposal = Schema.Struct({
  /** The drawing of now, and the one after the press. */
  before: Workflow,
  after: Workflow,
  /**
   * "draft" is before the first run and starts nothing. "run" goes on with it, and "afterEnd" lets a
   * finished run go on. "nextRun" starts nothing: the person presses "Run it again" for it.
   */
  on: Schema.Literals(["draft", "run", "afterEnd", "nextRun"]),
  changes: Schema.Array(text),
  commands: Schema.Array(CommandToRead),
  instructions: Schema.Array(InstructionToRead),
  notice: Schema.Array(ToNotice),
  /** The steps of the run that work after the press and have not begun. Empty without a run. */
  toRun: Schema.Array(text),
  /** The steps that have begun and that a new or changed loop can send work back to. */
  canRepeat: Schema.Array(text),
  /** What the checker finds only before the press, and what it still finds after it. */
  mends: Schema.Array(Problem),
  stillWrong: Schema.Array(Problem),
  /** What of the proposal is not in it. Empty when it is all of it. */
  left: Schema.Array(LeftOut),
  /** The name of all this. The press sends it back, and does nothing when it is another one by now. */
  seen: text,
});
export type PressOfProposal = typeof PressOfProposal.Type;

/** All of a proposal. */
export const Proposal = Schema.Struct({
  ...ProposalInList.fields,
  /** The drawing that the agent saw, and the one that it proposed. */
  before: Workflow,
  after: Workflow,
  /** Whether the drawing is another one by now than the agent saw. Only for an open proposal. */
  hasMoved: Schema.Boolean,
  /**
   * What the press would do. With `cannot` it is only a part of the proposal. `null` when no part can
   * be done, and for a proposal on which there is nothing to press any more.
   */
  can: Schema.NullOr(PressOfProposal),
  /** Why not all of it can be done, and what the person can do. */
  cannot: Schema.NullOr(Schema.Struct({ message: text, nextAction: text })),
});
export type Proposal = typeof Proposal.Type;

const nothing = Schema.Struct({});
const press = { proposalId: text, seen: text };

/** The calls about proposals. None makes one: only the agent in the chat about a workflow does. */
export const proposalCalls = {
  /** All proposals of a piece of work, the newest first. */
  listProposals: read({ workId: text }, Schema.Struct({ proposals: Schema.Array(ProposalInList) })),
  showProposal: read({ proposalId: text }, Proposal),
  /** Does what `showProposal` showed. `seen` is the one in its `can`. */
  applyProposal: operate(press, nothing),
  /** Makes one more change, which puts back what the proposal changed and nobody changed since. */
  takeBackProposal: operate(press, nothing),
  dismissProposal: operate({ proposalId: text }, nothing),
};
