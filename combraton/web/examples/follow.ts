// Following a run: the drawing, a step, what needs you, what went wrong, and the setup question.
import type { Workflow } from "@combraton/drawing";
import type { CallError, ProjectView, StepDetails, WorkUpdate } from "@combraton/drawing/views";

import { connectionLost } from "../src/index.ts";
import { type Answers, fails, type Lane, nothing, oneByOne } from "./lane.ts";
import { dictated } from "./memory.ts";
import { oneStep, pickupWorkflow } from "./pickup.ts";
import { runLogOf } from "./run-log.ts";
import { loops, notes, patch, projectId, runAt, step, work } from "./story.ts";
import { couldNotPrepare, failed, otherTroubles, stopped } from "./stuck.ts";

/** Both agents of the start read side by side. */
const running = runAt("Claude Code and Codex read at the same time.", [
  step("read", "working", { line: "Reading send.ts" }),
  step("errors", "working", { line: "Counting the failures by reason" }),
]);

/** The plan is ready, and a question of the drawing waits for the person. */
const asksQuestion = runAt(
  "Waiting for your answer: how long to try.",
  [
    step("window", "needsYou", {
      line: "How long should we keep trying to send a pickup message?",
    }),
  ],
  {
    state: "needsYou",
    requests: [
      {
        kind: "question",
        requestId: "request-1",
        stepId: "window",
        title: "How long should we keep trying to send a pickup message?",
        answers: [
          { say: "6 hours", then: "continue" },
          { say: "24 hours", then: "continue" },
          { say: "Stop here", then: "end" },
        ],
        canSendBack: true,
      },
    ],
  },
);

/** An agent wants to run a command and waits for a yes or no in its chat. */
const asksPermission = runAt(
  "Codex asks to run a command.",
  [step("build", "needsYou", { line: "Wants to change the database" })],
  {
    state: "needsYou",
    requests: [
      {
        kind: "permission",
        requestId: "request-2",
        stepId: "build",
        chatId: "chat-build",
        title: "Codex wants to run a command.",
        detail: "npm run db:migrate",
      },
    ],
  },
);

/** An agent asks something in words. The person answers it in the chat of that step. */
const agentAsks = runAt(
  "Claude Code asks you something.",
  [step("plan", "needsYou", { line: "Asks about old messages" })],
  {
    state: "needsYou",
    requests: [
      {
        kind: "agentQuestion",
        requestId: "request-3",
        stepId: "plan",
        chatId: "chat-plan",
        title: "Should the 214 messages from December be sent again?",
      },
    ],
  },
);

/** The tests failed once, so the build works on it again: round 2 of 3. */
const secondRound = runAt(
  "The tests failed. Codex fixes it, round 2 of 3.",
  [
    step("build", "working", { round: 2, line: "Saving the key before the send" }),
    step("review", "waiting"),
    step("tests", "failed", { line: "1 of 38 tests failed: the same message was sent twice." }),
  ],
  { loops: loops(2) },
);

/** The most steps that must fit on one screen. */
const eightSteps: Workflow = {
  ...pickupWorkflow,
  steps: [
    ...pickupWorkflow.steps,
    {
      kind: "question",
      id: "keep",
      name: "Keep the change",
      after: ["tests"],
      question: "Should this go into your project?",
      answers: [
        { say: "Yes", then: "continue" },
        { say: "No", then: "end" },
      ],
    },
  ],
};

/** A drawing that cannot run: nothing checks what the build changes. */
const unchecked: Workflow = {
  ...pickupWorkflow,
  steps: pickupWorkflow.steps.filter(({ id }) => id !== "review" && id !== "tests"),
  loops: [],
};

const { steps: _none, ...ranOnce } = runAt("Finished.", []);

const works = [
  work("running", { runs: [running] }),
  work("failed", { runs: [failed] }),
  work("eight-steps", { workflow: eightSteps }),
  work("cannot-run", {
    workflow: unchecked,
    canRun: false,
    problems: [
      {
        rule: 9,
        level: "mustFix",
        stepId: "build",
        text: "“Build the retry queue” changes files and nothing checks it afterwards.",
      },
    ],
  }),
  work("question", { runs: [asksQuestion] }),
  work("permission", { runs: [asksPermission] }),
  work("agent-question", { runs: [agentAsks] }),
  // Work from a template is named after its goal, which can be this long.
  work("second-round", {
    title: "Retry the pickup messages that failed, and never send anybody the same one twice",
    runs: [secondRound],
  }),
  work("stopped", { runs: [stopped] }),
  work("prepare-failed", { runs: [couldNotPrepare] }),
  ...Object.entries(otherTroubles).map(([name, run]) => work(name, { runs: [run] })),
  work("connection-lost", { runs: [running] }),
  work("one-step", {
    workflow: oneStep,
    runs: [
      {
        ...ranOnce,
        workflow: oneStep,
        loops: [],
        state: "running",
        now: "Codex fixes the typo.",
        steps: [
          {
            stepId: "fix",
            state: "working",
            line: "Looking for the footer",
            round: 1,
            chatId: "chat-fix",
            startedAt: ranOnce.startedAt,
            endedAt: null,
            proved: false,
            warning: null,
            cost: null,
            reused: false,
          },
        ],
      },
    ],
  }),
  work("changing", { runs: [running] }),
];

const failedTests = [
  "✓ returns an error for an unknown parcel",
  "× does not send twice when the worker restarts mid send",
  "  expected 1 text message, got 2",
  "Tests  1 failed, 37 passed (38)",
  "",
].join("\n");

const testsResult = (runId: string) =>
  runId.startsWith("check-not-run")
    ? { command: "npm test -- notify", exitCode: 127, output: "sh: npm: command not found\n" }
    : runId.startsWith("failed")
      ? { command: "npm test -- notify", exitCode: 1, output: failedTests }
      : { command: "npm test -- notify", exitCode: 0, output: "Tests  38 passed (38)\n" };

/** What one step was given in one of its rounds, and what came out of it. */
const stepDetails = (runId: string, stepId: string, round: number): StepDetails => ({
  runId,
  stepId,
  round,
  brief: "Build the retry queue to the approved plan. Write tests. Use Postgres only.",
  memoryGiven: [
    {
      memoryId: "memory-1",
      text: "All pickup messages go through src/notify/send.ts.",
      confirmed: true,
      maybeOutdated: true,
    },
    {
      memoryId: "memory-2",
      text: "Use Postgres only. No second datastore.",
      confirmed: true,
      maybeOutdated: false,
    },
    {
      memoryId: "memory-4",
      text: "Write to customers in English and Hindi.",
      confirmed: false,
      maybeOutdated: false,
      quote: dictated,
    },
  ],
  memoryText:
    "What this project already knows:\n1. All pickup messages go through src/notify/send.ts.\n2. Use Postgres only.",
  notSearched: ["Chats that were deleted"],
  command: stepId === "tests" ? testsResult(runId) : null,
  changedFiles: [{ path: "src/notify/send.ts", how: "changed", patch }],
  notes,
  attempts: 1,
});

/** A project that was never asked how to prepare a new folder. */
const project: ProjectView = {
  projectId,
  problem: null,
  setup: null,
  suggestion: { prepareCommand: "npm install", ignoredFiles: [".env"] },
  drawingRules: "Always run npm test before asking me.",
};

const latestRound = (runId: string, stepId: string): number =>
  works
    .flatMap(({ runs }) => runs)
    .find((run) => run.runId === runId)
    ?.steps.find((one) => one.stepId === stepId)?.round ?? 1;

/** How the server answers while a run goes on. The project was never asked how to prepare. */
export const followAnswers = {
  startRun: fails("This project was never run.", "Say how to prepare its folder.", "setupNeeded"),
  answer: nothing,
  stopStep: nothing,
  continueRun: nothing,
  endRun: nothing,
  stepDetails: ({ runId, stepId, round }) =>
    Promise.resolve(stepDetails(runId, stepId, round ?? latestRound(runId, stepId))),
  chatRounds: () => Promise.resolve({ rounds: [] }),
  chatGoal: () => Promise.resolve({ goal: "Show when the last try was.\n\nAnd why it failed." }),
  runLog: ({ runId }) => {
    const run = works.flatMap(({ runs }) => runs).find((one) => one.runId === runId);
    return Promise.resolve(run ? runLogOf(run) : { chats: [], lines: [] });
  },
  getProject: () => Promise.resolve(project),
  saveProjectSetup: nothing,
} satisfies Answers;

// The work arrives, and then the connection to the server is gone.
const lost = (
  _input: unknown,
  onUpdate: (update: WorkUpdate) => void,
  onProblem: (problem: CallError) => void,
) => {
  onUpdate({ type: "whole", work: work("connection-lost", { runs: [running] }) });
  onProblem(connectionLost());
  return () => undefined;
};

/** The examples of a run that goes on, waits or stands still. */
export const follow: Lane = {
  works,
  pages: {},
  answers: {
    "connection-lost": { watchWork: lost },
    changing: {
      watchWork: oneByOne(
        [running, asksQuestion, secondRound].map((run) => ({
          type: "whole" as const,
          work: work("changing", { runs: [run] }),
        })),
      ),
    },
  },
};
