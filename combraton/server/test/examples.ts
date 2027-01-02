// A small drawing and its events, for the tests of this package.
import type { Workflow } from "@combraton/drawing";
import type {
  CommandFiles,
  NumberedRunEvent,
  RunEvent,
  ChatPoint,
  StepEnd,
} from "@combraton/runner";

import { nothingSeen, type RunRecord, type WorkRecord } from "../src/records.ts";

/** Codex builds, Claude reviews, the tests prove it, and the person decides. */
export const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Mend the login",
  summary: "Codex mends the login, Claude Code reviews it, the tests prove it, then you decide.",
  useWhen: "The login is broken.",
  blanks: [],
  steps: [
    {
      kind: "agent",
      id: "build",
      name: "Mend the login",
      agent: "codex",
      files: "changes",
      brief: "Find out why the login fails and mend it.",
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
      gives: "reviewed code",
      after: ["build"],
    },
    { kind: "check", id: "tests", name: "Login tests", command: "npm test", after: ["review"] },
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
  loops: [
    { from: "review", backTo: "build", max: 2 },
    { from: "tests", backTo: "build", max: 2 },
  ],
};

/** A run that is ready to work, with what a test wants different. */
export const runRecord = (change: Partial<RunRecord> = {}): RunRecord => ({
  runId: "run-1",
  workId: "work-1",
  path: "first",
  branchedFrom: null,
  plan: {
    runId: "run-1",
    projectId: "project-1",
    projectFolder: "/project",
    goal: "The login fails on Sundays.",
    workflow,
    reused: [],
    note: null,
    continueChats: [],
  },
  folder: "/runs/run-1",
  folderRemoved: null,
  trouble: null,
  startedAt: "2026-12-24T10:00:00.000Z",
  endedAt: null,
  mergedAt: null,
  view: null,
  eventsSeen: 0,
  receipt: null,
  seen: nothingSeen,
  ...change,
});

/** A piece of work with the small drawing, before its first run. */
export const workRecord: WorkRecord = {
  workId: "work-1",
  projectId: "project-1",
  goal: "",
  title: "Mend the login",
  origin: { kind: "person" },
  drawingState: "draft",
  byAgent: null,
  startedFromChat: null,
  startedFromStep: null,
  workflow,
  values: {},
  version: 1,
  sentBack: 0,
  lastChange: null,
  lastChanged: null,
  written: [],
  changedByHand: false,
  changedByHandAt: null,
  replaces: null,
  workflowChat: null,
  archived: false,
  createdAt: "2026-12-24T09:00:00.000Z",
  updatedAt: "2026-12-24T09:00:00.000Z",
};

/** Numbers the events from 1, one minute apart. */
export const numbered = (events: readonly RunEvent[]): readonly NumberedRunEvent[] =>
  events.map((event, index) => ({
    number: index + 1,
    at: `2026-12-24T10:${String(index + 1).padStart(2, "0")}:00.000Z`,
    event,
  }));

/** A step starts, an agent's one in its chat. */
export const started = (stepId: string, round = 1): RunEvent => ({
  type: "stepStarted",
  stepId,
  round,
  chatId: stepId === "tests" || stepId === "decide" ? null : `chat-${stepId}`,
  brief: stepId === "tests" || stepId === "decide" ? null : `The brief of ${stepId}, word for word`,
  filesBefore: null,
});

/** An agent's step ends, done unless the test says something else. */
export const ended = (
  stepId: string,
  change: Partial<StepEnd> = {},
  round = 1,
  savePoint: ChatPoint | null = { chatId: `chat-${stepId}`, turn: `turn ${round}` },
): RunEvent => ({
  type: "stepEnded",
  stepId,
  round,
  savePoint,
  end: {
    outcome: "done",
    result: `${stepId} is ready`,
    said: "",
    notes: [],
    changedFiles: [],
    why: null,
    reason: null,
    verdict: null,
    mustChange: null,
    cost: null,
    ...change,
  },
});

/** What a command that changed nothing did to the files. */
export const sameFiles = (state: string): CommandFiles => ({
  before: state,
  after: state,
  changed: { paths: [], count: 0 },
  added: { paths: [], count: 0 },
});

/** The command of the drawing ends. */
export const checked = (exitCode: number | null, output = "", round = 1): RunEvent => ({
  type: "checkEnded",
  stepId: "tests",
  round,
  command: "npm test",
  exitCode,
  output,
  files: sameFiles("files 1"),
});

/** The build and the review are done, and the review approved. */
export const reviewed: readonly RunEvent[] = [
  started("build"),
  ended("build", { changedFiles: ["login.ts"], cost: 0.25 }),
  started("review"),
  ended("review", { verdict: "approved", result: "All good" }),
];

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

const wholeCommand = { command: "npm install", folder: "/runs/run-1", hasReason: false };
/** Codex asks for a command that is known as a whole, in the request with this id. */
export const asksForCommand = (requestId: string): EventOf<"permissionAsked"> => ({
  type: "permissionAsked",
  requestId,
  stepId: "build",
  chatId: "chat-build",
  title: "Codex wants to run a command",
  detail: "npm install\ncwd /runs/run-1",
  wholeCommand,
});
/** The person allows it for the run. */
export const allowsForRun = (requestId: string): RunEvent => ({
  type: "permissionAnswered",
  requestId,
  allowed: true,
  forRun: true,
});
/** The app allows it by itself in a later request. */
export const allowedAgain = (requestId: string, stepId = "build"): EventOf<"allowedByItself"> => ({
  type: "allowedByItself",
  requestId,
  stepId,
  wholeCommand,
  because: "request-1",
});
/** Codex asks whether it may run a command. */
export const permission: EventOf<"permissionAsked"> = {
  type: "permissionAsked",
  requestId: "request-1",
  stepId: "build",
  chatId: "chat-build",
  title: "Codex wants to run a command",
  detail: "npm install",
};
/** The work goes back to Codex, by a loop or, with their words, by the person. */
export const sentBack = (from: string, round: number, personSays?: string): RunEvent => ({
  type: "sentBack",
  from,
  to: "build",
  round,
  note: personSays ?? "Look again",
  ...(personSays === undefined ? {} : { personSays }),
});
/** The command failed after a review that approved. */
export const failedOnce = [
  ...reviewed,
  started("tests"),
  checked(1, "Tests  1 failed | 37 passed (38)"),
];
/** The drawing asks the person. */
export const asks: RunEvent = { type: "asked", requestId: "request-2", stepId: "decide" };
/** The person chooses one of the answers. */
export const answers = (index: number): RunEvent => ({
  type: "answered",
  requestId: "request-2",
  stepId: "decide",
  answer: { kind: "choose", index },
});
/** The command passed after a review that approved. */
export const proved = [...reviewed, started("tests"), checked(0, "Tests  38 passed (38)")];
/** The run stands still. */
export const paused = (
  why: Extract<RunEvent, { type: "paused" }>["why"],
  stepId: string,
): RunEvent => ({
  type: "paused",
  stepId,
  why,
  text: "This is why.",
});
