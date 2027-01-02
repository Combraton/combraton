// The examples of a change that the agent of the workflow's chat proposed, in the chat and with its box.
import {
  checkWorkflow,
  describeChanges,
  describeLostGuards,
  type Step,
  type Workflow,
} from "@combraton/drawing";
import type {
  CommandToRead,
  InstructionToRead,
  PressOfProposal,
  Proposal,
  RunView,
  WorkView,
} from "@combraton/drawing/views";

import { pickupWorkflow } from "./pickup.ts";
import { minute, runAt, step, work } from "./story.ts";

const newCommands = (before: Workflow, after: Workflow): readonly CommandToRead[] =>
  after.steps.flatMap((one) => {
    if (one.kind !== "check") return [];
    const old = before.steps.find(({ id }) => id === one.id);
    const was = old?.kind === "check" ? old.command : null;
    const { id: stepId, name, command } = one;
    return was === command ? [] : [{ stepId, name, command, before: was }];
  });

const newInstructions = (before: Workflow, after: Workflow): readonly InstructionToRead[] =>
  after.steps.flatMap((one) => {
    if (!("agent" in one)) return [];
    const old = before.steps.find(({ id }) => id === one.id);
    return (["brief", "gives"] as const).flatMap((what) => {
      const was = old !== undefined && "agent" in old ? old[what] : null;
      const text = one[what];
      return was === text ? [] : [{ stepId: one.id, name: one.name, what, text, before: was }];
    });
  });

/** What the server would say of a press that makes `after` out of `before`. `more` is what differs. */
export function pressFor(
  before: Workflow,
  after: Workflow,
  more: Partial<PressOfProposal> = {},
): PressOfProposal {
  const [wrong, stillWrong] = [before, after].map(
    (workflow) => checkWorkflow(workflow, "person").problems,
  );
  return {
    before,
    after,
    on: "draft",
    changes: describeChanges(before, after),
    commands: newCommands(before, after),
    instructions: newInstructions(before, after),
    notice: describeLostGuards(before, after),
    toRun: [],
    canRepeat: [],
    mends: (wrong ?? []).filter(({ text }) => !stillWrong?.some((one) => one.text === text)),
    stillWrong: stillWrong ?? [],
    left: [],
    seen: "what stands here",
    ...more,
  };
}

const twiceTest: Step = {
  kind: "agent",
  id: "twice",
  name: "Write a test for two sends",
  after: ["build"],
  agent: "claude",
  files: "changes",
  brief:
    "Write a test that sends the same pickup message twice within one second. It has to fail when two messages go out.",
  gives: "the new test",
};

const withTwice = (one: Step): Step => {
  if (one.id !== "tests" || one.kind !== "check") return one;
  return { ...one, after: ["twice"], command: "npm test -- notify && npm run test:twice" };
};

/** The drawing of the story with one more test, and without its review. */
const withoutReview: Workflow = {
  ...pickupWorkflow,
  steps: pickupWorkflow.steps.flatMap((one) =>
    one.id === "review" ? [twiceTest] : [withTwice(one)],
  ),
  loops: pickupWorkflow.loops.filter(({ from }) => from !== "review"),
};

/** The part of it that is left once the review has begun. */
const withReview: Workflow = {
  ...pickupWorkflow,
  steps: [
    ...pickupWorkflow.steps.slice(0, -1),
    { ...twiceTest, after: ["review"] },
    ...pickupWorkflow.steps.slice(-1).map(withTwice),
  ],
};

const notices: PressOfProposal["notice"] = [
  { stepId: "twice", about: "files", text: "“Write a test for two sends” may change files." },
  {
    stepId: "twice",
    about: "agent",
    text: "“Write a test for two sends” is new, and Claude Code does it.",
  },
];

/** What the press does while the first two steps work. */
const whole = pressFor(pickupWorkflow, withoutReview, {
  on: "run",
  notice: [...describeLostGuards(pickupWorkflow, withoutReview), ...notices],
  toRun: ["plan", "window", "build", "twice", "tests"],
});

/** What it does once the review is at work. */
const part = pressFor(pickupWorkflow, withReview, {
  on: "run",
  notice: notices,
  toRun: ["twice", "tests"],
  left: [
    {
      stepId: "review",
      name: "Review the change",
      what: "removed",
      why: "“Review the change” has begun already, so it stays.",
    },
  ],
  seen: "the part that is left",
});

/** A proposal with this press, as the server sends it. */
export const proposalWith = (
  can: PressOfProposal | null,
  more: Partial<Proposal> = {},
): Proposal => ({
  proposalId: "proposal-1",
  runId: null,
  agent: "claude",
  madeAt: minute(8),
  changes: whole.changes,
  commands: 1,
  state: "open",
  decidedAt: null,
  asked: "Add a test for two sends, and skip the review.",
  why: "Nothing tests what happens when the same message goes out twice, so I would add that test after the build. The review goes, as you asked.",
  before: pickupWorkflow,
  after: withoutReview,
  hasMoved: false,
  can,
  cannot: null,
  ...more,
});

const readers = runAt("Claude Code and Codex are reading.", [
  step("read", "working", { line: "Reading send.ts" }),
  step("errors", "working", { line: "Reading the log of December" }),
]);
const reviewing = runAt("Claude Code reviews.", [
  step("review", "working", { line: "Reading queue.ts" }),
]);

/** A work with an open proposal, and all of that one as the server sends it. */
export const withProposal = (
  name: string,
  proposal: Proposal,
  change: Partial<WorkView> = {},
): { readonly work: WorkView; readonly proposal: Proposal } => {
  const [run] = change.runs ?? [];
  const runId = run === undefined ? null : `${name}-${run.runId}`;
  const { proposalId, agent, madeAt, changes, commands } = proposal;
  const open = { proposalId, runId, agent, madeAt, changes, commands };
  const own = work(name, { workflowChatId: name, proposal: open, ...change });
  return { work: own, proposal: { ...proposal, runId } };
};

const why = {
  message: "“Review the change” has begun already, so it stays.",
  nextAction:
    "This part can still be done: “Write a test for two sends” is added and “Notification tests” is changed.",
};
const over = {
  message: "This run is over, and its result is in your folder.",
  nextAction: "Ask the agent in the chat again, or discard this proposal.",
};

/** The works with a proposal, each with all of it as the server sends it. */
export const proposed = [
  withProposal("ask-proposal", proposalWith(whole), { runs: [readers] }),
  withProposal("ask-proposal-part", proposalWith(part, { cannot: why }), { runs: [reviewing] }),
  withProposal("ask-proposal-none", proposalWith(null, { cannot: over }), { runs: [reviewing] }),
  withProposal("ask-proposal-draft", proposalWith({ ...whole, on: "draft", toRun: [] })),
];

/** What "Take it back" does while the first two steps still work. */
const wayBack = pressFor(withoutReview, pickupWorkflow, {
  on: "run",
  toRun: ["plan", "window", "build", "review", "tests"],
  seen: "the way back",
});

const changedRun: RunView = {
  ...readers,
  steps: withoutReview.steps.map(
    ({ id }) =>
      readers.steps.find(({ stepId }) => stepId === id) ??
      step(id, "waiting", { line: "Waits for Claude Code" }),
  ),
  workflow: withoutReview,
  loops: [],
  plan: 2,
};

const decidedWork = (name: string, proposals: readonly Proposal[], run: RunView) => ({
  work: work(name, { workflowChatId: name, runs: [run] }),
  proposals: proposals.map((one) => ({ ...one, runId: `${name}-${run.runId}` })),
});

const applied = proposalWith(wayBack, {
  state: "applied",
  decidedAt: minute(10),
  steps: [
    { stepId: "twice", what: "added", name: "Write a test for two sends" },
    { stepId: "tests", what: "changed", name: "Notification tests" },
    { stepId: "review", what: "removed", name: "Review the change" },
  ],
  asMade: ["twice", "tests"],
});
const unread = { can: null, cannot: null, state: "unknown" } as const;

const { asMade: _asMade, ...wasApplied } = applied;
/** Taken back when the new step had begun, so only the others went back. */
const partBack: Proposal = {
  ...wasApplied,
  can: null,
  state: "takenBack",
  takenBack: {
    at: minute(12),
    changes: ["“Review the change” is back.", "“Notification tests” runs another command."],
    steps: [
      { stepId: "review", what: "added", name: "Review the change" },
      { stepId: "tests", what: "changed", name: "Notification tests" },
    ],
    left: [
      {
        stepId: "twice",
        name: "Write a test for two sends",
        what: "added",
        why: "“Write a test for two sends” has begun already, so it stays as it is.",
      },
    ],
  },
};

/** The works whose proposals are decided, each with all of them, the newest first. */
export const decided = [
  decidedWork(
    "ask-applied",
    [
      applied,
      proposalWith(null, { proposalId: "proposal-0", state: "dismissed", decidedAt: minute(7) }),
    ],
    changedRun,
  ),
  decidedWork("ask-unknown", [proposalWith(null, unread)], readers),
  decidedWork("ask-part-back", [partBack], reviewing),
];
