// The story of the examples: failed pickup messages are tried again, and nobody gets one twice.
import type { AgentStep, ReviewStep, Step, Workflow } from "@combraton/drawing";

type Work = Omit<AgentStep, "kind" | "files" | "gives" | "after"> & { readonly after?: string[] };

const reads = (step: Work, gives: string): Step => ({
  after: [],
  ...step,
  kind: "agent",
  files: "reads",
  gives,
});
const builds = (step: Work, gives: string): Step => ({
  after: [],
  ...step,
  kind: "agent",
  files: "changes",
  gives,
});
const reviews = (step: Work, gives: string): ReviewStep => ({
  after: [],
  ...step,
  kind: "review",
  files: "reads",
  gives,
});

/** The goal the person typed. */
export const pickupGoal =
  "When a pickup message fails, try again later. Nobody should get a message twice. Show retries on the admin page.";

/** The drawing of the story: two agents read, one plans, then build, review and prove. */
export const pickupWorkflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Retry failed pickup messages",
  summary:
    "Claude Code and Codex read side by side. Claude Code writes the retry rules and asks you about one of them. Codex builds, Claude Code reviews, and the tests prove that nobody gets a message twice.",
  useWhen: "A message or a job can fail and should be tried again safely.",
  blanks: [],
  steps: [
    reads(
      {
        id: "read",
        name: "Read how sending works",
        agent: "claude",
        brief:
          "Find every place a pickup message is sent. Note how failures are handled today. Change nothing.",
      },
      "where messages are sent",
    ),
    reads(
      {
        id: "errors",
        name: "Look at sending errors",
        agent: "codex",
        brief:
          "Look at past sending errors in the logs. Say how often they happen and why. Change nothing.",
      },
      "what failed before",
    ),
    reads(
      {
        id: "plan",
        name: "Plan the retry rules",
        agent: "claude",
        after: ["read", "errors"],
        brief:
          "Write the rules for retrying without sending twice. Name what only the person can decide.",
      },
      "retry rules",
    ),
    {
      kind: "question",
      id: "window",
      name: "How long to try",
      after: ["plan"],
      question: "How long should we keep trying to send a pickup message?",
      answers: [
        { say: "6 hours", then: "continue" },
        { say: "24 hours", then: "continue" },
        { say: "Stop here", then: "end" },
      ],
    },
    builds(
      {
        id: "build",
        name: "Build the retry queue",
        agent: "codex",
        after: ["window"],
        brief: "Build the retry queue to the approved plan. Write tests. Use Postgres only.",
      },
      "the change",
    ),
    reviews(
      {
        id: "review",
        name: "Review the change",
        agent: "claude",
        after: ["build"],
        brief: "Review the queue change. Look hard for any way someone gets a message twice.",
      },
      "reviewed code",
    ),
    {
      kind: "check",
      id: "tests",
      name: "Notification tests",
      after: ["review"],
      command: "npm test -- notify",
    },
  ],
  loops: [
    { from: "review", backTo: "build", max: 2 },
    { from: "tests", backTo: "build", max: 2 },
  ],
};

/** Two checks side by side, and the work goes back if one of them fails. */
export const twoChecks: Workflow = {
  ...pickupWorkflow,
  steps: [
    ...pickupWorkflow.steps,
    {
      kind: "check",
      id: "lint",
      name: "Style check",
      after: ["review"],
      command: "npm run lint",
    },
  ],
  loops: [...pickupWorkflow.loops, { from: "lint", backTo: "build", max: 2 }],
};

/** The most steps a drawing may have, for a look at how the screens hold them. */
export const twelveSteps: Workflow = {
  ...pickupWorkflow,
  name: "Move search to a new service",
  summary: "Twelve steps, the most a drawing may have.",
  steps: Array.from({ length: 12 }, (_, index) => {
    const before = index === 0 ? [] : [`step${index}`];
    const step = {
      id: `step${index + 1}`,
      name: `Part ${index + 1} of the move`,
      after: index === 2 ? ["step1"] : index === 3 ? ["step2", "step3"] : before,
      agent: index % 2 === 0 ? ("claude" as const) : ("codex" as const),
      brief: `Do part ${index + 1} of the move and nothing else.`,
    };
    return index === 11
      ? {
          kind: "check" as const,
          id: "step12",
          name: step.name,
          after: before,
          command: "npm test",
        }
      : reads(step, `part ${index + 1}`);
  }),
  loops: [],
};

/** The smallest drawing: one agent does the whole task. */
export const oneStep: Workflow = {
  ...pickupWorkflow,
  name: "Fix a typo in the footer",
  summary: "Codex does the whole task.",
  steps: [
    builds(
      { id: "fix", name: "Fix the typo", agent: "codex", brief: "Fix the typo in the footer." },
      "the fix",
    ),
  ],
  loops: [],
};
