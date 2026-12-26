// One full example of everything that goes over the wire, for the tests of this package.
import type { CheckResult, Problem } from "../src/check.ts";
import type { Workflow } from "../src/workflow.ts";
import type {
  Comparison,
  MemoryRow,
  NoteView,
  PathSummary,
  ProjectView,
  Receipt,
  RunView,
  StepDetails,
  StepView,
  TelegramView,
  WorkRow,
  WorkView,
} from "../src/views/index.ts";

const at = "2026-12-24T10:00:00.000Z";

const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Fix a bug",
  summary: "Codex mends the bug, Claude Code reviews it, the tests prove it, then you decide.",
  useWhen: "Something is broken and you can say what.",
  blanks: [{ id: "test_command", ask: "Which command runs the tests?", example: "npm test" }],
  steps: [
    {
      kind: "agent",
      id: "fix",
      name: "Mend the bug",
      agent: "codex",
      model: "gpt-6-luna",
      files: "changes",
      brief: "Find out why it breaks and mend it.",
      gives: "the change",
      after: [],
    },
    {
      kind: "review",
      id: "review",
      name: "Review the change",
      agent: "claude",
      files: "reads",
      brief: "Look for mistakes.",
      gives: "reviewed change",
      after: ["fix"],
    },
    {
      kind: "check",
      id: "tests",
      name: "Run the tests",
      command: "{{test_command}}",
      after: ["review"],
    },
    {
      kind: "question",
      id: "decide",
      name: "Your decision",
      question: "Keep this work?",
      answers: [
        { say: "Keep it", then: "continue" },
        { say: "Stop here", then: "end" },
      ],
      after: ["tests"],
    },
  ],
  loops: [{ from: "review", backTo: "fix", max: 3 }],
};

const problem: Problem = {
  rule: 9,
  level: "mustFix",
  stepId: "fix",
  text: "Nothing checks this change.",
};

const checkResult: CheckResult = { workflow, problems: [problem], canRun: false };

/** A step that waits, with what a test wants different. */
export const step = (stepId: string, change: Partial<StepView> = {}): StepView => ({
  stepId,
  state: "waiting",
  line: "Waits for the step before it",
  round: 1,
  chatId: null,
  startedAt: null,
  endedAt: null,
  proved: false,
  warning: null,
  cost: null,
  reused: false,
  ...change,
});

const run: RunView = {
  runId: "run-1",
  workId: "work-1",
  path: "second",
  branchedFrom: { runId: "run-0", stepId: "fix", kind: "redo", note: "Try it without a cache." },
  workflow,
  state: "needsYou",
  now: "Codex asks for a permission.",
  steps: [step("fix", { state: "needsYou", chatId: "chat-1", startedAt: at }), step("review")],
  loops: [{ from: "review", backTo: "fix", round: 2, rounds: 4 }],
  requests: [
    {
      kind: "question",
      requestId: "request-1",
      stepId: "decide",
      title: "Keep this work?",
      answers: [{ say: "Keep it", then: "continue" }],
      canSendBack: true,
    },
    {
      kind: "permission",
      requestId: "request-2",
      stepId: "fix",
      chatId: "chat-1",
      title: "Codex wants to run a command",
      detail: "npm install",
    },
    {
      kind: "agentQuestion",
      requestId: "request-3",
      stepId: "fix",
      chatId: "chat-1",
      title: "Which time zone do you use?",
      answers: [{ say: "UTC (Recommended)", about: "It never jumps." }, { say: "The shop's" }],
      canSay: true,
    },
  ],
  answered: [
    {
      requestId: "request-0",
      stepId: "fix",
      title: "May I?",
      detail: "ls",
      answer: "Allowed once",
    },
  ],
  pause: {
    stepId: "fix",
    why: "agentFailed",
    text: "Codex stopped with an error.",
    output: null,
    exitCode: null,
    actions: ["continue", "redo", "end"],
  },
  startedAt: at,
  endedAt: null,
  mergedAt: null,
};

const work: WorkView = {
  workId: "work-1",
  projectId: "project-1",
  goal: "The login fails on Sundays.",
  title: "Mend the login",
  origin: { kind: "agent", agent: "claude" },
  state: "needsYou",
  startedFromChat: { chatId: "chat-0", stepId: null },
  workflow,
  values: { test_command: "npm test" },
  version: 3,
  problems: [problem],
  canRun: true,
  drawnBy: { agent: "claude", isDrawing: false, chatId: "chat-0", startedAt: at },
  sentBack: 1,
  lastChange: "Codex now checks before Claude Code builds.",
  runs: [run],
};

const row: WorkRow = {
  workId: "work-1",
  projectId: "project-1",
  title: "Mend the login",
  state: "running",
  stepsDone: 1,
  steps: 4,
  requests: 0,
  requestIds: [],
  pausedRunIds: [],
  now: "Claude Code reviews the change.",
  updatedAt: at,
  archived: false,
  startedFromChat: null,
  chats: [
    { stepId: "fix", name: "Mend the bug", chatId: "chat-1", state: "working", endedAt: null },
  ],
  heldChatIds: ["chat-1"],
};

const note: NoteView = {
  memoryId: "memory-1",
  kind: "rejected",
  text: "A cache hides the bug.",
  by: "codex",
  confirmed: false,
  files: ["src/login.ts"],
};

const stepDetails: StepDetails = {
  runId: "run-1",
  stepId: "fix",
  round: 2,
  brief: "Find out why it breaks and mend it.",
  memoryGiven: [{ memoryId: "memory-1", text: note.text, confirmed: true, maybeOutdated: false }],
  memoryText: "A cache hides the bug.",
  notSearched: ["Old chats"],
  command: { command: "npm test", exitCode: 1, output: "1 failed" },
  changedFiles: [{ path: "src/login.ts", how: "changed", patch: "@@ -1 +1 @@" }],
  notes: [note],
  attempts: 1,
};

const path = (name: "first" | "second"): PathSummary => ({
  runId: `run-${name}`,
  path: name,
  approach: "Mends the date.",
  checksPassed: 1,
  checksFailed: 0,
  reviewRounds: 2,
  wentWrong: [],
  filesChanged: 1,
  milliseconds: 61_000,
  cost: 0.25,
  notProved: [],
});

const comparison: Comparison = {
  sameUntil: "fix",
  paths: [path("first"), path("second")],
  files: [{ path: "src/login.ts", first: { how: "changed", patch: "@@ -1 +1 @@" }, second: null }],
};

const receipt: Receipt = {
  runId: "run-1",
  asked: "The login fails on Sundays.",
  done: [{ name: "Mend the bug", line: "Mended the date" }],
  proved: [{ name: "Run the tests", command: "npm test", line: "12 passed" }],
  notProved: ["Nobody tried it in a browser."],
  decisions: [note],
  files: ["src/login.ts"],
  cost: 0.4,
  costMissingFor: ["gemini"],
  milliseconds: 61_000,
  mergedAt: null,
};

const project: ProjectView = {
  projectId: "project-1",
  problem: null,
  setup: { prepareCommand: "npm install", copyFiles: [".env"] },
  suggestion: { prepareCommand: "npm install", ignoredFiles: [".env"] },
  drawingRules: "Always run the tests before asking me.",
};

const memory: MemoryRow = {
  ...note,
  maybeOutdated: true,
  changedFiles: ["src/login.ts"],
  savedAt: at,
  source: { workId: "work-1", runId: "run-1", stepId: "fix", chatId: null },
  uses: [{ how: "actedOn", by: "claude", workId: null, stepId: null, chatId: "chat-2", at }],
};

const telegram: TelegramView = {
  state: "on",
  botName: "my_bot",
  problem: null,
  accounts: [{ accountId: "42", name: "Ada", allowed: true }],
};

/** One full example of everything that goes over the wire. */
export const example = {
  workflow,
  problem,
  checkResult,
  run,
  work,
  row,
  stepDetails,
  comparison,
  receipt,
  project,
  memory,
  telegram,
};
