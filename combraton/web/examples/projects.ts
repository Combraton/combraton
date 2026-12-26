// oxlint-disable effecttsgo/global-date -- Plain examples with no Effect runtime.
// The page of one project and that of all projects, in the states that a person can meet.
import type { Workflow } from "@combraton/drawing";
import type { ProjectWork, RunView, WorkRow, WorkView } from "@combraton/drawing/views";

import { connectionLost, type OneProject, type ProjectChat } from "../src/index.ts";
import { type Answers, type Lane, slowly } from "./lane.ts";
import { asksQuestion } from "./questions.ts";
import { pickupWorkflow, twelveSteps } from "./pickup.ts";
import { projectId, runAt, step, work } from "./story.ts";
import { twoPaths } from "./two-paths.ts";

const noStop = () => undefined;

const small = ({ steps, loops }: Workflow) => ({
  steps: steps.map(({ id, kind, after }) => ({ id, kind, after })),
  loops: loops.map(({ from, backTo }) => ({ from, backTo })),
});

const smallRun = ({ path, startedAt, workflow, steps }: RunView): ProjectWork["runs"][number] => ({
  path,
  startedAt,
  workflow: small(workflow),
  steps: steps.map((one) => ({
    stepId: one.stepId,
    state: one.state,
    proved: one.proved,
    reused: one.reused,
    startedAt: one.startedAt,
  })),
});

/** A piece of work as the server tells of it on these pages. */
type Told = readonly [WorkRow, ProjectWork];

const tell = (one: WorkView, row: Partial<WorkRow> = {}, more: Partial<ProjectWork> = {}): Told => {
  const run = one.runs.at(-1);
  return [
    {
      workId: one.workId,
      projectId,
      title: one.title,
      state: one.state,
      stepsDone: run?.steps.filter(({ state }) => state === "done").length ?? 0,
      steps: one.workflow?.steps.length ?? 0,
      requests: run?.requests.length ?? 0,
      requestIds: run?.requests.map(({ requestId }) => requestId) ?? [],
      pausedRunIds: [],
      now: run?.now ?? "",
      updatedAt: new Date().toISOString(),
      archived: false,
      startedFromChat: null,
      chats: [],
      heldChatIds: [],
      ...row,
    },
    {
      workId: one.workId,
      goal: one.goal,
      workflow: one.runs.length === 0 && one.workflow ? small(one.workflow) : null,
      runs: one.runs.map(smallRun),
      merged: false,
      changesFiles: true,
      checks: more.proved?.length ?? 0,
      proved: [],
      result: null,
      given: [],
      ...more,
    },
  ];
};

const finished = (workflow: Workflow): Partial<WorkView> => ({
  workflow,
  runs: [
    runAt("Finished.", [], {
      workflow,
      state: "done",
      steps: workflow.steps.map(({ id }) => step(id, "done")),
    }),
  ],
});
const only = (...ids: readonly string[]): Workflow => ({
  ...pickupWorkflow,
  steps: pickupWorkflow.steps
    .filter(({ id }) => ids.includes(id))
    .map((one, index) => ({ ...one, after: ids.slice(index - 1, index) })),
  loops: pickupWorkflow.loops.filter(({ from }) => from === "review" && ids.includes("review")),
});
const tests = [{ name: "Notification tests", command: "npm test -- notify" }];

const reports = tell(
  work("work-reports", {
    ...finished(only("build", "review")),
    title: "Provider delivery reports",
  }),
  { updatedAt: "2026-11-29T12:00:00.000Z" },
  { merged: true, proved: tests, result: "Reads the delivery reports and keeps them" },
);
const codes = tell(
  work("work-codes", {
    ...finished(only("errors", "plan", "build", "tests")),
    title: "Duplicate pickup codes",
  }),
  { updatedAt: "2026-12-09T12:00:00.000Z" },
  { merged: true, proved: tests, result: "Fixed a race when two parcels arrived at once" },
);
const given = {
  workId: "work-reports",
  memoryId: "memory-1",
  kind: "finding",
  isPersons: false,
  text: "The SMS service sends “failed” reports up to an hour late.",
} as const;
const retries = tell(work("work-now", { runs: [asksQuestion] }), {}, { given: [given] });

const wording: ProjectChat = {
  chatId: "chat-wording",
  title: "Shorter message wording",
  state: "done",
  at: "2026-12-16T12:00:00.000Z",
};

const long = "Every message that a parcel locker sends to somebody who waits for a parcel ".repeat(
  3,
);
const manyTold = Array.from({ length: 200 }, (_, index) =>
  tell(
    work(`work-${index}`, {
      ...finished(index % 3 === 0 ? twelveSteps : pickupWorkflow),
      title: `Piece of work ${index + 1}`,
    }),
    { updatedAt: new Date(Date.UTC(2026, 11, 20) - index * 7_200_000).toISOString() },
    { merged: index % 2 === 0, proved: index % 4 === 0 ? tests : [], result: "Did what was asked" },
  ),
);
const running = tell(
  work("work-running", {
    workflow: twelveSteps,
    title: twelveSteps.name,
    runs: [
      runAt("Codex works on it.", [], {
        workflow: twelveSteps,
        steps: twelveSteps.steps.map(({ id }, index) =>
          step(id, index < 4 ? "done" : index === 4 ? "working" : "waiting"),
        ),
      }),
    ],
  }),
);
const paths = twoPaths.works.slice(0, 2).map((one) => tell(one));
const draft = tell(work("work-draft", { goal: long }), { title: long, state: "draft" });

const answers = (told: readonly Told[]): Answers => ({
  watchAllWork: (_input, onUpdate) => {
    onUpdate({ type: "whole", rows: told.map(([row]) => row) });
    return noStop;
  },
  projectWork: () => Promise.resolve({ works: told.map(([, one]) => one) }),
});
const day = [reports, codes, retries];

const chatsOf: Readonly<Record<string, readonly ProjectChat[]>> = {
  work: [wording],
  "work-lost": [wording],
  "work-long": [{ ...wording, title: long }],
  "work-chats": [
    wording,
    { ...wording, chatId: "chat-asks", state: "needsYou", title: "Move the docs" },
    { ...wording, chatId: "chat-works", state: "working", title: "Add a health check" },
  ],
};

/** The normal chats of the project in one of these examples. */
export const exampleChats = (example: string): readonly ProjectChat[] => chatsOf[example] ?? [];

const moments = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const project = (name: string, change: Partial<OneProject> = {}): OneProject => ({
  key: name,
  name,
  folder: `~/code/${name}`,
  computer: null,
  connected: true,
  rows: [],
  chats: [],
  ...change,
});
const ask = { ...wording, title: "Move docs to the new layout", state: "needsYou" } as const;
const all: readonly OneProject[] = [
  project("sprout-cli", { chats: [{ ...wording, title: "Add a --json flag", at: moments(4400) }] }),
  project("gridhouse-api", {
    folder: "~/work/gridhouse-api",
    rows: [{ ...running[0], title: "Rate limits per team", updatedAt: moments(70) }],
  }),
  project("lumen-docs", { chats: [{ ...ask, at: moments(4) }] }),
  project("fernpost", { rows: day.map(([row]) => row), chats: [wording] }),
];
const working = {
  stepId: "build",
  name: "Build",
  chatId: "chat-1",
  state: "working",
  endedAt: null,
} as const;
const projectsOf: Readonly<Record<string, readonly OneProject[]>> = {
  projects: all,
  "projects-one": all.slice(3),
  "projects-away": all.slice(3),
  "projects-long": [
    project("long", {
      name: long.replaceAll(" ", ""),
      folder: `~/code/${long.replaceAll(" ", "-")}`,
      rows: [{ ...draft[0], requests: 1, state: "needsYou", now: long }],
    }),
    ...all,
  ],
  "projects-computers": all.map((one, index) => ({
    ...one,
    computer: index % 2 === 0 ? "Studio" : "This computer",
    connected: index % 2 === 1,
    rows: one.rows.map((row) => ({ ...row, chats: [working] })),
  })),
};

/** The computers of one of these examples that could not be asked. */
export const exampleAway = (example: string): readonly string[] =>
  example === "projects-away" ? ["Studio", "Laptop"] : example === "projects-off" ? ["Studio"] : [];

/** The projects of one of these examples. */
export const exampleProjects = (example: string): readonly OneProject[] =>
  projectsOf[example] ?? [];

const rowsOnly = (example: string): Answers => ({
  watchAllWork: (_input, onUpdate) => {
    onUpdate({ type: "whole", rows: exampleProjects(example).flatMap(({ rows }) => rows) });
    return noStop;
  },
});

/** The examples of both pages. */
export const projects: Lane = {
  works: [],
  pages: {
    work: "work",
    "work-none": "work",
    "work-chats": "work",
    "work-many": "work",
    "work-long": "work",
    "work-paths": "work",
    "work-lost": "work",
    "work-slow": "work",
    "work-gone": "work",
    projects: "projects",
    "projects-none": "projects",
    "projects-one": "projects",
    "projects-long": "projects",
    "projects-computers": "projects",
    "projects-away": "projects",
    "projects-off": "projects",
  },
  answers: {
    work: answers(day),
    "work-none": answers([]),
    "work-chats": answers([reports]),
    "work-many": answers([...manyTold, running, retries]),
    "work-long": answers([
      draft,
      tell(work("work-long-1", finished(pickupWorkflow)), { title: long }),
    ]),
    "work-paths": answers([...paths, running]),
    "work-lost": {
      watchAllWork: (_input, onUpdate, onProblem) => {
        onUpdate({ type: "whole", rows: day.map(([row]) => row) });
        onProblem(connectionLost());
        return noStop;
      },
      projectWork: () => Promise.reject(connectionLost()),
    },
    ...Object.fromEntries(
      ["projects", "projects-none", "projects-one", "projects-long", "projects-computers"].map(
        (example) => [example, rowsOnly(example)],
      ),
    ),
    "work-slow": {
      ...answers(day),
      projectWork: slowly({ works: day.map(([, one]) => one) }),
    },
  },
};

/** What every other example answers. */
export const projectAnswers = { projectWork: () => Promise.resolve({ works: [] }) };
