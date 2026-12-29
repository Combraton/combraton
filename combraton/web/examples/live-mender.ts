// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- Plain examples with no Effect runtime.
// The agent of an example that proposes how to mend a drawing. Only the person's press applies it.
import { checkWorkflow, describeChanges, type Workflow } from "@combraton/drawing";
import {
  CallError,
  type PressOfProposal,
  type Proposal,
  type WorkView,
} from "@combraton/drawing/views";

import type { Answers } from "./lane.ts";

/** How long the agent takes. A test puts a moment of its own here. */
export const mender = {
  isReady: () => new Promise<unknown>((resolve) => setTimeout(resolve, 1500)),
};

const check = "npm test -- notify && npm run test:twice -- --reporter=verbose";

/** The drawing without the circle, with another command in its last check. */
export const mended = (workflow: Workflow): Workflow => ({
  ...workflow,
  steps: workflow.steps.map((step) => {
    if (step.id === "plan") return { ...step, after: ["read", "errors"] };
    return step.id === "tests" && step.kind === "check" ? { ...step, command: check } : step;
  }),
});

// What the press would do, as far as this example goes: it proposes nothing but this one command.
function pressFor(before: Workflow, version: number): PressOfProposal {
  const after = mended(before);
  const tests = before.steps.find(({ id }) => id === "tests");
  const was = tests?.kind === "check" ? tests.command : null;
  const [wrong, stillWrong] = [before, after].map(
    (workflow) => checkWorkflow(workflow, "person").problems,
  );
  return {
    before,
    after,
    on: "draft",
    changes: describeChanges(before, after),
    commands: [{ stepId: "tests", name: tests?.name ?? "", command: check, before: was }],
    instructions: [],
    notice: [],
    toRun: [],
    canRepeat: [],
    mends: (wrong ?? []).filter(({ text }) => !stillWrong?.some((one) => one.text === text)),
    stillWrong: stillWrong ?? [],
    left: [],
    seen: `drawing ${version}`,
  };
}

const asOpen = {
  runId: null,
  state: "open",
  decidedAt: null,
  cannot: null,
  hasMoved: false,
  why: "Three steps wait for each other. The plan needs only the two steps that read, so it can start after them. I also made the last check look for messages that go out twice.",
} as const;

const gone = () =>
  new CallError({
    reason: "notNow",
    message: "This proposal is another one by now.",
    nextAction: "Read it again.",
  });

/**
 * The calls about proposals of one example. `now` is its work, and `change` tells every page. `close`
 * does the same and takes the open proposal away.
 */
export function mending(
  now: () => WorkView,
  change: (next: Partial<WorkView>) => void,
  close: (next: Partial<WorkView>) => void,
): Answers {
  let made: Pick<Proposal, "proposalId" | "agent" | "madeAt" | "asked"> | null = null;
  const shown = (): Proposal => {
    const { workflow, version } = now();
    if (made === null || workflow === null) throw gone();
    const can = pressFor(workflow, version);
    const { before, after, changes, commands } = can;
    return { ...asOpen, ...made, before, after, changes, can, commands: commands.length };
  };
  return {
    askWorkflow: async ({ words, by }) => {
      void mender.isReady().then(() => {
        const madeAt = new Date().toISOString();
        const agent = by?.agent ?? "claude";
        made = { proposalId: `proposal ${madeAt}`, agent, madeAt, asked: words };
        const { proposalId, runId, changes, commands } = shown();
        change({ proposal: { proposalId, runId, agent, madeAt, changes, commands } });
      });
      change({ workflowChatId: "workflow-chat:example" });
      return { chatId: "workflow-chat:example" };
    },
    showProposal: async () => shown(),
    applyProposal: async ({ seen }) => {
      const { can, changes } = shown();
      if (can?.seen !== seen) throw gone();
      made = null;
      close({ workflow: can.after, lastChange: changes[0] ?? null });
      return {};
    },
    dismissProposal: async () => {
      made = null;
      close({});
      return {};
    },
  };
}
