import type { Workflow } from "@combraton/drawing";
import type { OpenRequest, Receipt, RunView, StepView, WorkView } from "@combraton/drawing/views";

/** Plan, then a build with its tests, then a question to the person. */
const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Mend the login",
  summary: "",
  useWhen: "",
  blanks: [],
  steps: [
    {
      kind: "agent",
      id: "build",
      name: "Build it",
      after: [],
      agent: "claude",
      brief: "",
      gives: "",
      files: "changes",
    },
    { kind: "check", id: "tests", name: "Run the tests", after: ["build"], command: "npm test" },
    {
      kind: "question",
      id: "ask",
      name: "Your decision",
      after: ["build", "tests"],
      question: "Is this good enough to ship?",
      answers: [
        { say: "Yes", then: "continue" },
        { say: "Stop here", then: "end" },
      ],
    },
  ],
  loops: [],
};

const step = (stepId: string, state: StepView["state"], line: string): StepView => ({
  stepId,
  state,
  line,
  round: 1,
  chatId: null,
  startedAt: "1970-01-01T00:00:00.000Z",
  endedAt: state === "done" ? "1970-01-01T00:00:01.000Z" : null,
  proved: stepId === "tests" && state === "done",
  warning: null,
  cost: null,
  reused: false,
});

/** The question of the drawing, as it waits for the person. */
export const question: OpenRequest = {
  kind: "question",
  requestId: "request-1",
  stepId: "ask",
  title: "Is this good enough to ship?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "Stop here", then: "end" },
  ],
  canSendBack: true,
};

/** An agent that asks whether it may run a command. */
export const permission = (
  detail: string,
  canAllowForRun = false,
): Extract<OpenRequest, { kind: "permission" }> => ({
  kind: "permission",
  requestId: "request-2",
  stepId: "build",
  chatId: "chat-1",
  title: "Run a command",
  detail,
  ...(canAllowForRun ? { folder: ".", canAllowForRun } : {}),
});

/** A run in the middle of its work. */
export const run: RunView = {
  runId: "run-1",
  workId: "work-1",
  path: "first",
  branchedFrom: null,
  workflow,
  state: "running",
  now: "Claude Code is working on “Build it”.",
  steps: [step("build", "working", ""), step("tests", "waiting", ""), step("ask", "waiting", "")],
  loops: [],
  requests: [],
  pause: null,
  startedAt: "1970-01-01T00:00:00.000Z",
  endedAt: null,
  mergedAt: null,
};

/** A piece of work with this run. */
export const workWith = (change: Partial<RunView>): WorkView => ({
  workId: "work-1",
  projectId: "project-1",
  goal: "The login fails on Sundays.",
  title: "Mend the login",
  origin: { kind: "person" },
  state: change.state === undefined ? "running" : change.state,
  startedFromChat: null,
  workflow,
  values: {},
  version: 1,
  problems: [],
  canRun: true,
  drawnBy: null,
  sentBack: 0,
  lastChange: null,
  runs: [{ ...run, ...change }],
});

/** The run stands at the question, and both steps before it have said something. */
export const asking = workWith({
  state: "needsYou",
  requests: [question],
  steps: [
    step("build", "done", "Sundays are counted from 0 now."),
    step("tests", "done", "12 tests passed."),
    step("ask", "needsYou", question.title),
  ],
});

/** The run stands because a check did not pass. */
export const paused = (endedAt = "1970-01-01T00:00:05.000Z"): WorkView =>
  workWith({
    state: "paused",
    pause: {
      stepId: "tests",
      why: "checkFailed",
      text: "The tests did not pass.",
      output: "a secret in the output",
      exitCode: 1,
      actions: ["continue", "redo", "end"],
    },
    steps: [
      step("build", "done", "Sundays are counted from 0 now."),
      { ...step("tests", "failed", "2 of 12 failed."), endedAt },
      step("ask", "waiting", ""),
    ],
  });

/** What the server says about the run when it is done. */
export const receipt: Receipt = {
  runId: "run-1",
  asked: "The login fails on Sundays.",
  done: [{ name: "Build it", line: "Sundays are counted from 0 now." }],
  proved: [{ name: "Run the tests", command: "npm test", line: "12 tests passed." }],
  notProved: ["Nothing checked what “Write the notes” changed."],
  decisions: [],
  files: ["login.ts"],
  cost: null,
  costMissingFor: [],
  milliseconds: 60_000,
  mergedAt: null,
};
