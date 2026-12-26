// Two paths of one piece of work in the states that a drawing of both has to hold.
import type { Step, Workflow } from "@combraton/drawing";
import type { RunView, StepState, StepView, WorkView } from "@combraton/drawing/views";

import type { Lane } from "./lane.ts";
import { firstRun, secondRun } from "./compare-data.ts";
import { oneStep, pickupWorkflow, twoChecks } from "./pickup.ts";
import { minute, step, work } from "./story.ts";

type Told = readonly [StepState, string, Partial<StepView>?];

const stepOf = (workflow: Workflow, id: string): Step => {
  const found = workflow.steps.find((one) => one.id === id);
  if (!found) throw new Error(`There is no step "${id}".`);
  return found;
};

/** The drawing of the design: two agents beside each other, a review loop, and the tests. */
const designed: Workflow = {
  ...pickupWorkflow,
  summary:
    "Claude Code reads and plans. Two agents build, Claude Code reviews, and the tests prove it.",
  steps: [
    { ...stepOf(pickupWorkflow, "read") },
    { ...stepOf(pickupWorkflow, "plan"), after: ["read"] },
    {
      ...stepOf(pickupWorkflow, "errors"),
      id: "admin",
      name: "Admin page retries",
      after: ["plan"],
      kind: "agent",
      agent: "gemini",
      files: "reads",
      gives: "admin page",
      brief: "Say what the admin page has to show about messages that are tried again.",
    },
    { ...stepOf(pickupWorkflow, "build"), after: ["plan"] },
    stepOf(pickupWorkflow, "review"),
    { ...stepOf(pickupWorkflow, "tests"), after: ["admin", "review"] },
  ],
  loops: [{ from: "review", backTo: "build", max: 2 }],
};

// The steps of a drawing as they stand. A step that is not named has not started.
const viewsOf = (workflow: Workflow, told: Readonly<Record<string, Told>>, from: number) =>
  workflow.steps.map(({ id, kind }, index): StepView => {
    const [state, line, change] = told[id] ?? ["waiting", ""];
    const over = state === "done" || state === "failed";
    return {
      ...step(id, state),
      line,
      chatId: state === "waiting" || kind === "check" ? null : `chat-${id}`,
      startedAt: state === "waiting" ? null : minute(from + index * 3),
      endedAt: over ? minute(from + index * 3 + 2) : null,
      proved: state === "done" && kind === "check",
      ...change,
    };
  });

const loopsOf = ({ loops }: Workflow, round = 1): RunView["loops"] =>
  loops.map(({ from, backTo, max }) => ({ from, backTo, round, rounds: max + 1 }));

const run = (
  workflow: Workflow,
  told: Readonly<Record<string, Told>>,
  change: Partial<RunView> = {},
): RunView => ({
  ...firstRun,
  workflow,
  steps: viewsOf(workflow, told, 0),
  loops: loopsOf(workflow, 2),
  ...change,
});

const second = (
  workflow: Workflow,
  told: Readonly<Record<string, Told>>,
  branchedFrom: Omit<NonNullable<RunView["branchedFrom"]>, "runId">,
  change: Partial<RunView> = {},
): RunView => ({
  ...secondRun(),
  workflow,
  steps: viewsOf(workflow, told, 32),
  loops: loopsOf(workflow),
  branchedFrom: { runId: "run-1", ...branchedFrom },
  ...change,
});

/** A result that was taken over from the first path. */
const taken = (line: string): Told => [
  "done",
  line,
  { reused: true, startedAt: null, endedAt: null, proved: false, cost: null },
];

const read = "Found three places that send messages. None of them tries again.";
const plan = "One key per parcel and event stops a second send.";
const finished: Readonly<Record<string, Told>> = {
  read: ["done", read],
  plan: ["done", plan],
  admin: ["done", "The page needs a list of retries. Today it shows only the last error."],
  build: ["done", "Added a retry queue, a table and 6 tests.", { round: 2 }],
  review: ["done", "Approved. All three messages go through the queue."],
  tests: ["done", "38 tests passed."],
};
const kept = { read: taken(read), plan: taken(plan) };
const fromPlan = {
  stepId: "plan",
  kind: "branch" as const,
  note: "No new table. Keep it on the parcel.",
};
const works = (now: string) => ({ state: "running" as const, now, endedAt: null });

const asDesigned = [
  run(designed, finished),
  second(
    designed,
    {
      ...finished,
      ...kept,
      build: ["done", "Added two columns to parcels and 4 tests."],
      review: ["done", "Approved. Sending happens in one place."],
      tests: ["done", "36 tests passed."],
    },
    fromPlan,
  ),
];

// The new path has another agent for one step, one step more, and a second check.
const otherDrawing: Workflow = {
  ...twoChecks,
  steps: twoChecks.steps.map((one) =>
    one.id === "build"
      ? {
          ...stepOf(pickupWorkflow, "build"),
          agent: "claude" as const,
          kind: "agent" as const,
          files: "changes" as const,
          gives: "the change",
          brief: "Build it on the parcel.",
        }
      : one,
  ),
};

const story = {
  read: taken(read),
  errors: taken("214 messages failed in December. 171 of them were timeouts."),
  plan: taken(plan),
  window: taken("You chose 6 hours."),
} as const;

const permission: RunView["requests"] = [
  {
    kind: "permission",
    requestId: "second-permission",
    stepId: "build",
    chatId: "chat-build",
    title: "Codex wants to run a command",
    detail: "npm install pg-boss --save-exact --workspace packages/notifications",
  },
];

const question: RunView["requests"] = [
  {
    kind: "question",
    requestId: "second-question",
    stepId: "window",
    title: "How long should we keep trying to send a pickup message?",
    answers: [
      { say: "6 hours", then: "continue" },
      { say: "24 hours", then: "continue" },
      { say: "Stop here and keep only what was planned until now", then: "end" },
    ],
    canSendBack: true,
  },
];

const redo = (stepId: string, note = "") => ({ stepId, kind: "redo" as const, note });

const bare = { now: "Finished. No command proved it." };

const pair = (name: string, runs: readonly RunView[]): WorkView => work(name, { runs: [...runs] });

/** The examples of two paths on one drawing. */
export const twoPaths: Lane = {
  works: [
    pair("paths-designed", asDesigned),
    pair("paths-other-drawing", [
      firstRun,
      second(
        otherDrawing,
        {
          ...story,
          build: ["done", "Added two columns to parcels and 4 tests."],
          review: ["working", "Reading the work"],
        },
        redo("build"),
        works("Claude Code reviews on the new path."),
      ),
    ]),
    pair("paths-permission", [
      firstRun,
      second(
        pickupWorkflow,
        { ...story, build: ["needsYou", "Wants to run a command"] },
        redo("build", "Use a library."),
        { ...works("Codex needs your answer."), state: "needsYou", requests: permission },
      ),
    ]),
    pair("paths-question", [
      firstRun,
      second(
        pickupWorkflow,
        { read: story.read, errors: story.errors, plan: ["done", plan], window: ["needsYou", ""] },
        redo("plan"),
        { ...works("Waits for your answer."), state: "needsYou", requests: question },
      ),
    ]),
    pair("paths-failed", [
      firstRun,
      second(
        pickupWorkflow,
        {
          ...story,
          build: ["done", "Added two columns to parcels and 4 tests.", { round: 3 }],
          review: ["done", "Approved. Sending happens in one place."],
          tests: ["failed", "2 of 36 tests failed: a message was sent twice after a restart."],
        },
        redo("build"),
        {
          ...works("The tests failed."),
          state: "paused",
          pause: {
            stepId: "tests",
            why: "loopLimit",
            text: "The tests failed 3 times, and the loop may not go back any more.",
            output: "expected 1 message, got 2",
            exitCode: 1,
            actions: ["continue", "redo", "end"],
          },
        },
      ),
    ]),
    pair("paths-both-work", [
      run(
        pickupWorkflow,
        {
          read: ["done", read],
          errors: ["done", "214 messages failed in December. 171 of them were timeouts."],
          plan: ["done", plan],
          window: ["done", "You chose 6 hours."],
          build: ["working", "Writing queue.ts"],
        },
        { ...works("Codex builds."), loops: loopsOf(pickupWorkflow) },
      ),
      second(
        pickupWorkflow,
        { ...story, build: ["working", "Writing the two columns"] },
        redo("build"),
        works("Codex builds on the new path."),
      ),
    ]),
    pair("paths-review-again", [
      firstRun,
      second(
        pickupWorkflow,
        {
          ...story,
          build: taken("Added a retry queue, a table and 6 tests."),
          review: ["working", "Reading the work"],
        },
        redo("review"),
        works("Claude Code reviews on the new path."),
      ),
    ]),
    {
      ...pair("paths-from-start", [
        run(oneStep, { fix: ["done", "Fixed the typo. It now says: All rights reserved."] }, bare),
        second(
          oneStep,
          { fix: ["done", "Fixed the typo and the year beside it."] },
          redo("fix", "Look at the year too."),
          bare,
        ),
      ]),
      goal: "Fix the typo in the footer.",
      title: oneStep.name,
      workflow: oneStep,
    },
  ],
  pages: {},
  answers: {},
};
