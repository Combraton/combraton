// What the examples of every lane are made of: the steps, a run and the work around it.
import { agentNames } from "@combraton/drawing";
import type {
  LoopView,
  Receipt,
  RunView,
  StepState,
  StepView,
  WorkView,
} from "@combraton/drawing/views";

import { pickupGoal, pickupWorkflow } from "./pickup.ts";

/** A moment of the story, in minutes after its start. */
export const minute = (count: number) => `2026-12-24T10:${String(count).padStart(2, "0")}:00.000Z`;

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
export function step(stepId: string, state: StepState, change: Partial<StepView> = {}): StepView {
  const place = pickupWorkflow.steps.findIndex((one) => one.id === stepId);
  const kind = pickupWorkflow.steps[place]?.kind;
  const started = state !== "waiting";
  return {
    stepId,
    state,
    line: state === "done" ? (results[stepId] ?? "") : "",
    // As the server has it: no round before the first start.
    round: started ? 1 : 0,
    chatId: started && (kind === "agent" || kind === "review") ? `chat-${stepId}` : null,
    startedAt: started ? minute(place * 4) : null,
    endedAt: state === "done" || state === "failed" ? minute(place * 4 + 3) : null,
    proved: state === "done" && kind === "check",
    warning: null,
    cost: state === "done" && kind !== "check" && kind !== "question" ? 0.21 : null,
    reused: false,
    ...(state === "done" && stepId === "build" ? { changedFiles: 1 } : {}),
    ...change,
  };
}

/** The loops of the story, for a run: how often the tests and the review were reached. */
export const loops = (testRound: number, reviewRound = 1): readonly LoopView[] =>
  pickupWorkflow.loops.map(({ from, backTo, max }) => ({
    from,
    backTo,
    round: from === "tests" ? testRound : reviewRound,
    rounds: max + 1,
  }));

// What the server says on a card on which nothing has happened: what it waits for.
function withWaitingLines(steps: readonly StepView[]): readonly StepView[] {
  const done = new Set(steps.filter(({ state }) => state === "done").map(({ stepId }) => stepId));
  const waitedFor = (id: string) => {
    const before = pickupWorkflow.steps.find((one) => one.id === id);
    if (before?.kind === "agent") return agentNames[before.agent];
    return before?.kind === "question" ? "your answer" : `the ${before?.kind}`;
  };
  return steps.map((one) => {
    if (one.state !== "waiting" || one.line !== "") return one;
    const after = pickupWorkflow.steps.find(({ id }) => id === one.stepId)?.after ?? [];
    const missing = [...new Set(after.filter((id) => !done.has(id)).map(waitedFor))];
    const line = missing.length === 0 ? "Starts next" : `Waits for ${missing.join(" and ")}`;
    return { ...one, line };
  });
}

/** A run in which the named steps are as given, the ones before are done and the rest wait. */
export function runAt(
  now: string,
  special: readonly StepView[],
  change: Partial<RunView> = {},
): RunView {
  const ids = pickupWorkflow.steps.map(({ id }) => id);
  const firstSpecial = Math.min(...special.map(({ stepId }) => ids.indexOf(stepId)), ids.length);
  const steps = ids.map(
    (id, index) =>
      special.find(({ stepId }) => stepId === id) ??
      step(id, index < firstSpecial ? "done" : "waiting"),
  );
  return {
    runId: "run-1",
    workId: "work",
    path: "first",
    branchedFrom: null,
    workflow: pickupWorkflow,
    state: "running",
    now,
    steps: withWaitingLines(steps),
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
    version: 1,
    problems: [],
    canRun: true,
    drawnBy: null,
    sentBack: 0,
    lastChange: null,
    ...change,
    runs,
  };
}

/** Everything is finished and the tests prove it. */
export const done = runAt("Finished. The notification tests passed.", [], {
  state: "done",
  endedAt: minute(31),
});

/** One changed file, as the server sends it. */
export const patch = `diff --git a/src/notify/send.ts b/src/notify/send.ts
--- a/src/notify/send.ts
+++ b/src/notify/send.ts
@@ -31,3 +31,3 @@
 const body = arrivalText(parcel);
-await provider.sendText(owner.phone, body);
+await enqueue({ parcelId: parcel.id, event: "arrived", to: owner.phone, body });
 log.info("message sent");
`;

/** What an agent noted in the story. Nobody has confirmed it. */
export const notes: Receipt["decisions"] = [
  {
    memoryId: "memory-4",
    kind: "decision",
    text: "Mark a message as sending before the send.",
    by: "codex",
    confirmed: false,
    files: ["src/notify/worker.ts"],
  },
];
