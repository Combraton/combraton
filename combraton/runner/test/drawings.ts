// Small drawings and the runs of them, for the tests.
import type {
  AgentStep,
  CheckStep,
  Loop,
  QuestionStep,
  ReviewStep,
  Step,
} from "@combraton/drawing";
import { WORKFLOW_FORMAT } from "@combraton/drawing";

import type { NumberedRunEvent, RunEvent, RunInput, StepEnd } from "../src/index.ts";
import { emptyEnd } from "../src/index.ts";

const every = (id: string, after: readonly string[]) => ({ id, name: id, after });
const work = { agent: "claude", gives: "one sentence" } as const;

/** A step whose agent changes files. */
export const agent = (id: string, after: readonly string[] = []): AgentStep => ({
  ...every(id, after),
  ...work,
  kind: "agent",
  brief: `do ${id}`,
  files: "changes",
});

/** A step whose agent only reads. */
export const reader = (id: string, after: readonly string[] = []): AgentStep => ({
  ...agent(id, after),
  files: "reads",
});

/** A step that judges. */
export const review = (id: string, after: readonly string[] = []): ReviewStep => ({
  ...every(id, after),
  ...work,
  kind: "review",
  brief: `do ${id}`,
  files: "reads",
});

/** A step that runs a command. */
export const check = (id: string, after: readonly string[], command: string): CheckStep => ({
  ...every(id, after),
  kind: "check",
  command,
});

/** A question with the answers "Yes", which goes on, and "No", which ends the run. */
export const question = (id: string, after: readonly string[] = []): QuestionStep => ({
  ...every(id, after),
  kind: "question",
  question: "Is this right?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ],
});

/** Everything a run of these steps needs. */
export const runOf = (
  steps: readonly Step[],
  loops: readonly Loop[] = [],
  more: Partial<RunInput> = {},
): RunInput => ({
  runId: "run-1",
  projectId: "project-1",
  projectFolder: "/a project",
  folder: "/runs/run-1",
  goal: "Tidy the list",
  workflow: {
    format: WORKFLOW_FORMAT,
    name: "A drawing",
    summary: "",
    useWhen: "",
    blanks: [],
    steps,
    loops,
  },
  reused: [],
  note: null,
  continueChats: [],
  ...more,
});

/** Numbers events as they are saved. */
export const numbered = (events: readonly RunEvent[]): readonly NumberedRunEvent[] =>
  events.map((event, index) => ({ number: index + 1, at: "2026-12-24T10:00:00.000Z", event }));

const files = { folder: "/runs/run-1", ref: "point" };

/** The events of an agent's or a review's round that ended like this. */
export const did = (stepId: string, round = 1, end: Partial<StepEnd> = {}): readonly RunEvent[] => [
  {
    type: "stepStarted",
    stepId,
    round,
    chatId: `chat of ${stepId}`,
    brief: "a brief",
    filesBefore: files,
  },
  {
    type: "stepEnded",
    stepId,
    round,
    end: { ...emptyEnd, result: `${stepId} is done`, ...end },
    savePoint: null,
  },
];

/** The events of a check that ended with this number. */
export const checked = (stepId: string, exitCode: number, round = 1): readonly RunEvent[] => [
  { type: "stepStarted", stepId, round, chatId: null, brief: null, filesBefore: files },
  { type: "checkEnded", stepId, round, command: "npm test", exitCode, output: "1 failed" },
];

/** What a review ends with that wants something changed. */
export const unhappy = { verdict: "sendBack", mustChange: "Name the birds" } as const;
