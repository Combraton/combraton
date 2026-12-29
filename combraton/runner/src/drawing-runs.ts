import type { RequestAnswer } from "@combraton/drawing/views";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import type * as Scope from "effect/Scope";

import { agentAtWork, placeOf, stepsAtWork } from "./at-work.ts";
import { changePlan } from "./change-plan.ts";
import { RunnerError } from "./errors.ts";
import { allowByItself, allowedForRun, handOver } from "./permissions.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { RunEngine, start } from "./run-engine.ts";
import { RunLog } from "./run-log.ts";
import { RunWork } from "./run-work.ts";
import { DrawingRuns } from "./runs.ts";
import { StepRunner } from "./slot.ts";

// Together at most 3 seconds.
const LOOK_AGAIN = Schedule.spaced("200 millis");
const LOOKS = 15;

const refuse = (why: "notFound" | "notNow", message: string) => new RunnerError({ why, message });

type Asked = Extract<RunEvent, { type: "asked" | "permissionAsked" | "agentAsked" }>;

const isAsked = (event: RunEvent): event is Asked =>
  event.type === "asked" || event.type === "permissionAsked" || event.type === "agentAsked";

/** The request with this id, when it still waits for an answer. */
const openRequest = Effect.fnUntraced(function* (
  events: readonly NumberedRunEvent[],
  requestId: string,
) {
  const about = events
    .map(({ event }) => event)
    .filter((event) => "requestId" in event && event.requestId === requestId);
  const last = about.at(-1);
  if (last === undefined) return yield* refuse("notFound", "Nobody asks this in this run.");
  if (!isAsked(last)) return yield* refuse("notNow", "This was answered already.");
  return last;
});

/** The events of a run that is not over. */
const openRun = Effect.fnUntraced(function* (runId: string) {
  const events = yield* (yield* RunLog).read(runId);
  const last = events.at(-1)?.event.type;
  if (last === undefined) return yield* refuse("notFound", "This run did not start.");
  if (last !== "finished" && last !== "ended") return events;
  return yield* refuse("notNow", "This run is over.");
});

type PermissionAsked = Extract<Asked, { type: "permissionAsked" }>;
type AgentAsked = Extract<Asked, { type: "agentAsked" }>;

/** Other agents of the run can wait for a yes to the same command at this moment. */
const allowOpenOnes = Effect.fnUntraced(function* (runId: string) {
  const { shared } = yield* RunWork;
  const events = yield* (yield* RunLog).read(runId);
  const newest = new Map(
    events.flatMap(({ event }) => ("requestId" in event ? [[event.requestId, event]] : [])),
  );
  for (const asked of newest.values()) {
    if (asked.type !== "permissionAsked") continue;
    const step = agentAtWork(runId, asked.stepId, events);
    if (step !== null) yield* allowByItself(shared, runId, step, asked);
  }
});

const nobodyWaits = refuse("notNow", "The agent does not wait for this any more.");
const doesNotFit = refuse("notFound", "This answer does not fit the question.");

const answerPermission = Effect.fnUntraced(function* (
  runId: string,
  asked: PermissionAsked,
  given: "allow" | "allowForRun" | "refuse",
  events: readonly NumberedRunEvent[],
) {
  const { requestId, stepId } = asked;
  const forRun = given === "allowForRun";
  if (forRun && asked.wholeCommand === undefined) {
    return yield* refuse("notFound", "This can be allowed only once.");
  }
  const step = agentAtWork(runId, stepId, events);
  if (step === null) return yield* nobodyWaits;
  const allowed = given !== "refuse";
  yield* handOver({ step, requestId, allowed });
  const answered = { type: "permissionAnswered", requestId, allowed } as const;
  yield* (yield* RunLog).append(runId, [forRun ? { ...answered, forRun } : answered]);
  if (forRun) yield* allowOpenOnes(runId);
  // An agent must not get an answer that is not saved, also when the person closes the page.
}, Effect.uninterruptible);

/** The words that go to the agent: those of its own answer exactly as it gave them, or the person's. */
const wordsFor = ({ answers, canSay }: AgentAsked, given: RequestAnswer): string => {
  if (given.kind === "choose") return answers?.[given.index]?.say ?? "";
  return given.kind === "say" && canSay === true ? given.text.trim() : "";
};

const answerAgent = Effect.fnUntraced(function* (
  runId: string,
  asked: AgentAsked,
  given: RequestAnswer,
  events: readonly NumberedRunEvent[],
) {
  const { requestId, stepId } = asked;
  const words = wordsFor(asked, given);
  if (words === "") return yield* doesNotFit;
  const step = agentAtWork(runId, stepId, events);
  if (step === null) return yield* nobodyWaits;
  yield* handOver({ step, requestId, answer: words });
  yield* (yield* RunLog).append(runId, [{ type: "agentAnswered", requestId, answer: words }]);
}, Effect.uninterruptible);

// Two clicks at the same moment must not both count.
const inRow =
  (row: "answers" | "decisions") =>
  <A, E, R>(work: Effect.Effect<A, E, R>, { runId }: { readonly runId: string }) =>
    Effect.flatMap(RunWork, ({ shared }) => shared[row](runId)(work));

const answer = Effect.fn("DrawingRuns.answer")(function* (to: {
  readonly runId: string;
  readonly requestId: string;
  readonly answer: RequestAnswer;
}) {
  const { runId, requestId, answer: given } = to;
  const events = yield* openRun(runId);
  const asked = yield* openRequest(events, requestId);
  const permits = given.kind === "allow" || given.kind === "allowForRun" || given.kind === "refuse";
  if (asked.type === "permissionAsked" && permits) {
    return yield* answerPermission(runId, asked, given.kind, events);
  }
  if (asked.type === "agentAsked") return yield* answerAgent(runId, asked, given, events);
  if (asked.type !== "asked" || permits) return yield* doesNotFit;
  const { stepId } = asked;
  yield* (yield* RunLog).append(runId, [{ type: "answered", requestId, stepId, answer: given }]);
  yield* (yield* RunEngine).wake(runId);
}, inRow("answers"));

const takeBackPermission = Effect.fn("DrawingRuns.takeBackPermission")(function* (to: {
  readonly runId: string;
  readonly requestId: string;
}) {
  const { runId, requestId } = to;
  const allowed = allowedForRun(yield* openRun(runId));
  if (!allowed.some((one) => one.requestId === requestId)) {
    return yield* refuse("notNow", "This is not allowed for the run any more.");
  }
  yield* (yield* RunLog).append(runId, [{ type: "permissionTakenBack", requestId }]);
}, inRow("decisions"));

const continueRun = Effect.fn("DrawingRuns.continueRun")(function* (how: {
  readonly runId: string;
  readonly redo: boolean;
  readonly note: string;
}) {
  const { runId, redo, note } = how;
  const events = yield* openRun(runId);
  const last = events.findLast(({ event }) => ["paused", "continued"].includes(event.type));
  if (last?.event.type !== "paused") return yield* refuse("notNow", "This run is not paused.");
  const { stepId } = last.event;
  yield* (yield* RunLog).append(runId, [{ type: "continued", stepId, redo, note }]);
  yield* (yield* RunEngine).wake(runId);
}, inRow("decisions"));

const stopAtWork = Effect.fnUntraced(function* (runId: string) {
  const work = yield* RunWork;
  const stepIds = stepsAtWork(yield* (yield* RunLog).read(runId));
  yield* Effect.forEach(
    stepIds,
    (stepId) => Effect.ignore(work.stop({ runId, stepId, by: "endOfRun" })),
    { concurrency: "unbounded", discard: true },
  );
});

/** Stops what this process works on for a run, without its log. */
const stopHere = Effect.fnUntraced(function* (runId: string) {
  const { stops, agents } = (yield* RunWork).shared;
  const runner = yield* StepRunner;
  const isOfRun = ([place]: readonly [string, unknown]) => place.startsWith(placeOf(runId, ""));
  // First, so that no agent starts any more.
  for (const [, stopped] of [...stops].filter(isOfRun)) {
    yield* Deferred.succeed(stopped, "endOfRun");
  }
  yield* Effect.forEach(
    [...agents].filter(isOfRun),
    ([, agent]) => Effect.ignore(runner.stopStep(agent)),
    { concurrency: "unbounded", discard: true },
  );
});

/**
 * Ends a run, also one without an event yet: its first agent may just be starting. The person does
 * not wait for an agent that is slow to stop. That goes on in `background`.
 */
const endByLog = Effect.fnUntraced(function* (runId: string, background: Scope.Scope) {
  const log = yield* RunLog;
  const isOver = refuse("notNow", "This run is over.");
  if (!(yield* log.append(runId, []))) return yield* isOver;
  const inBackground = Effect.forkIn(background);
  yield* stopAtWork(runId).pipe(Effect.ignore, inBackground);
  // After "ended" nothing is saved, so wait a moment for the end of what was stopped.
  const isQuiet = Effect.map(log.read(runId), (events) => stepsAtWork(events).length === 0);
  yield* isQuiet.pipe(
    Effect.repeat({ until: (quiet) => quiet, times: LOOKS, schedule: LOOK_AGAIN }),
  );
  if (!(yield* log.append(runId, [{ type: "ended" }]))) return yield* isOver;
  // One may have started in between, and it must stop too.
  yield* stopAtWork(runId).pipe(Effect.ignore, inBackground);
  yield* (yield* RunEngine).wake(runId);
});

/**
 * Without its log a run cannot end, and one that hangs is left by whoever asked. Its agents stop
 * then. Not when the run was over: agents at work now belong to a change that let it go on.
 */
const endRun = Effect.fn("DrawingRuns.endRun")((runId: string, background: Scope.Scope) =>
  endByLog(runId, background).pipe(
    Effect.onError((cause) => {
      const wasOver = cause.reasons.some(
        (one) => one._tag === "Fail" && one.error.why === "notNow",
      );
      return wasOver ? Effect.void : Effect.forkIn(stopHere(runId), background);
    }),
  ),
);

const stopStep = Effect.fn("DrawingRuns.stopStep")(function* (step: {
  readonly runId: string;
  readonly stepId: string;
}) {
  yield* openRun(step.runId);
  yield* (yield* RunWork).stop({ ...step, by: "person" });
});

/** Runs whole drawings on any engine, with any runner behind the slot. */
export const layerDrawingRuns = Layer.effect(
  DrawingRuns,
  Effect.gen(function* () {
    type Needs = RunLog | RunWork | RunEngine | StepRunner;
    const here = Effect.provideContext(yield* Effect.context<Needs>());
    const background = yield* Effect.scope;
    const { follow } = yield* RunLog;
    return DrawingRuns.of({
      start: flow(start, here),
      answer: flow(answer, here),
      takeBackPermission: flow(takeBackPermission, here),
      stopStep: flow(stopStep, here),
      continueRun: flow(continueRun, here),
      changePlan: flow(changePlan, here),
      // Not in the row with the others: nothing that hangs may keep a run from ending.
      endRun: flow((runId: string) => endRun(runId, background), here),
      events: follow,
    });
  }),
);
