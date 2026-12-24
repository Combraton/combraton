// Runs of the pickup story, each stopped at another moment.
import type { LoopView, RunView, StepState, StepView, WorkView } from "@combraton/drawing/views";

import { pickupGoal, pickupWorkflow } from "./pickup.ts";

const minute = (count: number) => `2026-12-24T10:${String(count).padStart(2, "0")}:00.000Z`;

/** The project of all examples. */
export const projectId = "fernpost";

/** What each step of the story says when it has finished. */
const results: Readonly<Record<string, string>> = {
  read: "Found three places that send messages. None of them tries again.",
  errors: "214 messages failed in December. 171 of them were timeouts.",
  plan: "One key per parcel and event stops a second send.",
  window: "You chose 6 hours.",
  build: "Added a retry queue, a table and 6 tests.",
  review: "Approved. All three messages go through the queue.",
  tests: "38 tests passed.",
};

/** A step as the server sends it. The chat is there as soon as an agent has started. */
function step(stepId: string, state: StepState, change: Partial<StepView> = {}): StepView {
  const place = pickupWorkflow.steps.findIndex((one) => one.id === stepId);
  const kind = pickupWorkflow.steps[place]?.kind;
  const started = state !== "waiting";
  return {
    stepId,
    state,
    line: state === "done" ? (results[stepId] ?? "") : "",
    round: 1,
    chatId: started && (kind === "agent" || kind === "review") ? `chat-${stepId}` : null,
    startedAt: started ? minute(place * 4) : null,
    endedAt: state === "done" || state === "failed" ? minute(place * 4 + 3) : null,
    proved: state === "done" && kind === "check",
    warning: null,
    cost: state === "done" && kind !== "check" && kind !== "question" ? 0.21 : null,
    reused: false,
    ...change,
  };
}

/** The loops of the story. Only the one from the tests ever goes back. */
const loops = (testRound: number): readonly LoopView[] =>
  pickupWorkflow.loops.map(({ from, backTo, max }) => ({
    from,
    backTo,
    round: from === "tests" ? testRound : 1,
    rounds: max + 1,
  }));

/** A run in which the named steps are as given, the ones before are done and the rest wait. */
export function runAt(
  now: string,
  special: readonly StepView[],
  change: Partial<RunView> = {},
): RunView {
  const ids = pickupWorkflow.steps.map(({ id }) => id);
  const firstSpecial = Math.min(...special.map(({ stepId }) => ids.indexOf(stepId)), ids.length);
  return {
    runId: "run-1",
    workId: "work",
    path: "first",
    branchedFrom: null,
    workflow: pickupWorkflow,
    state: "running",
    now,
    steps: ids.map(
      (id, index) =>
        special.find(({ stepId }) => stepId === id) ??
        step(id, index < firstSpecial ? "done" : "waiting"),
    ),
    loops: loops(1),
    requests: [],
    pause: null,
    startedAt: minute(0),
    endedAt: null,
    mergedAt: null,
    ...change,
  };
}

/** A piece of work around the story. Without runs it is a drawing that can be started. */
export function work(workId: string, change: Partial<WorkView> = {}): WorkView {
  const own = (chatId: string | null) => (chatId === null ? null : `${workId}-${chatId}`);
  const runs = (change.runs ?? []).map((run) => ({
    ...run,
    workId,
    runId: `${workId}-${run.runId}`,
    steps: run.steps.map((one) => ({ ...one, chatId: own(one.chatId) })),
    requests: run.requests.map((one) =>
      one.kind === "question" ? one : { ...one, chatId: `${workId}-${one.chatId}` },
    ),
  }));
  return {
    workId,
    projectId,
    goal: pickupGoal,
    title: change.workflow?.name ?? pickupWorkflow.name,
    origin: { kind: "agent", agent: "claude" },
    state: runs.at(-1)?.state ?? "draft",
    startedFromChat: null,
    workflow: pickupWorkflow,
    values: {},
    problems: [],
    canRun: true,
    sentBack: 0,
    lastChange: null,
    ...change,
    runs,
  };
}

/** Both agents of the start read side by side. */
export const running = runAt("Claude Code and Codex read at the same time.", [
  step("read", "working", { line: "Reading send.ts" }),
  step("errors", "working", { line: "Counting the failures by reason" }),
]);

/** The plan is ready, and a question of the drawing waits for the person. */
export const asksQuestion = runAt(
  "Waiting for your answer: how long to try.",
  [step("window", "needsYou", { line: "How long should we keep trying?" })],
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
export const asksPermission = runAt(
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
export const agentAsks = runAt(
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
export const secondRound = runAt(
  "The tests failed. Codex fixes it, round 2 of 3.",
  [
    step("build", "working", { round: 2, line: "Saving the key before the send" }),
    step("review", "waiting"),
    step("tests", "failed", { line: "1 of 38 tests failed: the same message was sent twice." }),
  ],
  { loops: loops(2) },
);

/** The person pressed Stop on the build. */
export const stopped = runAt(
  "You stopped Build the retry queue.",
  [step("build", "stopped", { line: "Stopped after 4 minutes." })],
  {
    state: "paused",
    pause: {
      stepId: "build",
      why: "youStopped",
      text: "You stopped this step. Its files are kept.",
      output: null,
      actions: ["continue", "redo", "end"],
    },
  },
);

/** The command that prepares the folder failed, so no step has started. */
export const couldNotPrepare = runAt(
  "The folder could not be prepared.",
  [step("read", "waiting"), step("errors", "waiting")],
  {
    state: "paused",
    pause: {
      stepId: null,
      why: "prepareFailed",
      text: "npm install failed, so no step has started.",
      output: [
        "npm error code ERESOLVE",
        "npm error ERESOLVE could not resolve",
        "npm error While resolving: fernpost@2.4.0",
        "npm error Found: react@19.2.0",
      ].join("\n"),
      actions: ["continue", "end"],
    },
  },
);

/** Everything is finished and the tests prove it. */
export const done = runAt("Finished. The notification tests passed.", [], {
  state: "done",
  endedAt: minute(31),
});

/** A second path that builds the queue again in another way, from the same plan. */
export const secondPath = runAt("Finished. The notification tests passed.", [], {
  runId: "run-2",
  path: "second",
  state: "done",
  branchedFrom: {
    runId: "two-paths-run-1",
    stepId: "build",
    kind: "redo",
    note: "Try it without a new table.",
  },
  steps: pickupWorkflow.steps.map(({ id }, index) => step(id, "done", { reused: index < 4 })),
  startedAt: minute(35),
  endedAt: minute(52),
});
