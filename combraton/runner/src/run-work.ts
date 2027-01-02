import { type AgentStep, type ReviewStep, type Step } from "@combraton/drawing";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import type * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { appClosedSaid } from "./app-closed.ts";
import {
  agentAtWork,
  agentsLeftAtWork,
  makeShared,
  placeOf,
  type Shared,
  stoppable,
  type StoppedBy,
  type Stops,
  withWhoStopped,
} from "./at-work.ts";
import { type ChecksAtWork, layerChecksAtWork } from "./checks-at-work.ts";
import { RunnerError } from "./errors.ts";
import type { RunFolders } from "./folders.ts";
import { readHistory } from "./history.ts";
import { type Move, nextMove, onlyReads } from "./next-move.ts";
import type { CommandEnvironment } from "./run-check.ts";
import type { Next } from "./run-drawing.ts";
import type { NumberedRunEvent, RunEvent } from "./run-events.ts";
import { checkFolder, filesBefore, undoChanges } from "./run-files.ts";
import { RunLog } from "./run-log.ts";
import { doAsk, doCheck } from "./run-own-step.ts";
import { pauseFor, workOn } from "./run-step.ts";
import type { RunInput } from "./runs.ts";
import { type Found, save, saveDecided, saveFailed } from "./save-move.ts";
import { StepRunner } from "./slot.ts";
import type { StepMemory } from "./step-memory.ts";

type Needs =
  | RunLog
  | RunFolders
  | StepRunner
  | StepMemory
  | CommandEnvironment
  | ChecksAtWork
  | FileSystem.FileSystem
  | ChildProcessSpawner.ChildProcessSpawner;

/** Does the work of runs, one move at a time. */
export class RunWork extends Context.Service<
  RunWork,
  {
    /** Reads what happened, decides what comes next and does it. Doing it again after it was cut off is safe. */
    readonly move: (input: RunInput) => Effect.Effect<Next, RunnerError>;
    /** Stops an agent or a check at work. The run pauses when all beside it have ended. */
    readonly stop: (step: {
      readonly runId: string;
      readonly stepId: string;
      readonly by: StoppedBy;
    }) => Effect.Effect<void, RunnerError>;
    /** For the answers of the person, which stand in the same rows as those of the app itself. */
    readonly shared: Shared;
  }
>()("@combraton/runner/run-work/RunWork") {}

const isAgentStep = (step: Step): step is AgentStep | ReviewStep =>
  step.kind === "agent" || step.kind === "review";

type AgentEnd = Effect.Success<ReturnType<typeof workOn>>;

const saveEnd = Effect.fnUntraced(function* (
  runId: string,
  ended: Extract<RunEvent, { readonly type: "stepEnded" }>,
  { openedAt }: Shared,
) {
  const events = yield* (yield* RunLog).read(runId);
  const isGone = ended.end.why === "restarted";
  yield* save(runId, { ...ended, ...appClosedSaid(events, ended.stepId, { openedAt, isGone }) });
});

/** Lets the agents of these steps work side by side, and ends when the last of them has. */
const doWork = Effect.fn("RunWork.work")(function* (
  found: Found,
  stepIds: readonly string[],
  shared: Shared,
) {
  const { input, history } = found;
  const { runId } = input;
  const steps = input.workflow.steps.filter(isAgentStep).filter(({ id }) => stepIds.includes(id));
  const began = steps.find(({ id }) => {
    const known = history.steps.get(id);
    return known?.working != null || known?.starting != null;
  });
  const oldest = began ?? steps[0];
  if (oldest === undefined) return;
  yield* checkFolder(input.folder);
  const before = yield* filesBefore(input, history, oldest);
  const reads = onlyReads(oldest);
  const ended: AgentEnd[] = [];
  let working = steps.length;
  // The last one counts as working until the files are back, so a restart in between is harmless.
  const leave = Effect.suspend(() => {
    working -= 1;
    return reads && working === 0 ? undoChanges(input, before, ended) : Effect.void;
  });
  const work = Effect.fnUntraced(function* (step: AgentStep | ReviewStep) {
    const agentEnd = yield* stoppable(shared.stops, placeOf(runId, step.id), (stopped) =>
      workOn({ ...found, step, filesBefore: before, stopped, shared }).pipe(
        Effect.flatMap((done) =>
          Effect.map(withWhoStopped(done.end, stopped), (end) => ({ ...done, end })),
        ),
      ),
    );
    const { chatId, ...how } = agentEnd;
    ended.push(agentEnd);
    const savePoint = yield* (yield* StepRunner)
      .savePoint({ chatId })
      .pipe(Effect.catch((error) => Effect.as(Effect.logWarning(error), null)));
    yield* leave;
    yield* saveEnd(runId, { type: "stepEnded", ...how, savePoint }, shared);
  });
  const pauseAt = (step: Step) => (error: RunnerError) =>
    Effect.andThen(leave, saveFailed(found, pauseFor(step.id, error), shared.openedAt));
  yield* Effect.forEach(
    steps,
    (step) =>
      work(step).pipe(Effect.catchTags({ RunnerError: pauseAt(step), NotAnyMore: () => leave })),
    { concurrency: "unbounded", discard: true },
  );
});

const stepOf = <Kind extends Step["kind"]>({ input }: Found, stepId: string, kind: Kind) => {
  const isIt = (step: Step): step is Extract<Step, { kind: Kind }> =>
    step.id === stepId && step.kind === kind;
  const step = input.workflow.steps.find(isIt);
  return step === undefined ? Effect.die(`No ${kind} is named ${stepId}.`) : Effect.succeed(step);
};

/**
 * Stops the agents that still work for a run that ended, as after a restart of the app. It takes the
 * events that the move read: the person may go on just now, and those agents must not stop.
 */
const stopLeft = Effect.fnUntraced(function* (runId: string, events: readonly NumberedRunEvent[]) {
  const runner = yield* StepRunner;
  yield* Effect.forEach(
    agentsLeftAtWork(runId, events),
    (agent) => Effect.ignore(runner.stopStep(agent)),
    { concurrency: "unbounded", discard: true },
  );
});

const doMove = Effect.fnUntraced(function* (found: Found, next: Move, shared: Shared) {
  const { runId } = found.input;
  switch (next.type) {
    case "over":
    case "wait":
      return;
    case "finish":
      return yield* saveDecided(found, { type: "finished" });
    case "end":
      return yield* saveDecided(found, { type: "ended" });
    case "pause":
      return yield* saveDecided(found, next.event);
    case "sendBack":
      return yield* saveDecided(found, ...next.events);
    case "ask":
      return yield* doAsk(found, yield* stepOf(found, next.stepId, "question"));
    case "check": {
      const step = yield* stepOf(found, next.stepId, "check");
      return yield* stoppable(shared.stops, placeOf(runId, step.id), (stopped) =>
        doCheck(found, step, stopped),
      ).pipe(Effect.catch((error) => saveFailed(found, pauseFor(step.id, error), shared.openedAt)));
    }
    case "work":
      return yield* doWork(found, next.stepIds, shared).pipe(
        Effect.catch((error) =>
          saveFailed(found, pauseFor(next.stepIds[0], error), shared.openedAt),
        ),
      );
  }
});

const OUR_FAULT =
  "Something went wrong inside Combraton, so the run stopped here. Continue to try it again.";

/** A mistake in our own code must not end a run without a word. Only the person may go on then. */
const pauseAtFault = (runId: string) => (cause: Cause.Cause<RunnerError>) => {
  if (!Cause.hasDies(cause) || Cause.hasInterrupts(cause)) return Effect.failCause(cause);
  const paused = { type: "paused", stepId: null, why: "agentFailed", text: OUR_FAULT } as const;
  return Effect.logError("A move of a run broke off", { runId, cause }).pipe(
    Effect.andThen(save(runId, paused)),
    Effect.as("again" as const),
  );
};

const move = (shared: Shared) =>
  Effect.fn("RunWork.move")(function* (begin: RunInput) {
    const { runId } = begin;
    const makeMove = Effect.gen(function* () {
      const events = yield* (yield* RunLog).read(runId);
      const history = readHistory(begin, events);
      // The person went on after the end, so a newer part does the work now.
      if (history.part !== (begin.part ?? 1)) return "over" as const;
      const { input } = history;
      const next = nextMove(input, history);
      if (next.type === "over") yield* stopLeft(runId, events);
      yield* doMove({ begin, input, history }, next, shared);
      return next.type === "over" || next.type === "wait" ? next.type : ("again" as const);
    });
    return yield* makeMove.pipe(Effect.catchCause(pauseAtFault(runId)));
  });

const stop = (stops: Stops) =>
  Effect.fn("RunWork.stop")(function* ({
    runId,
    stepId,
    by,
  }: {
    readonly runId: string;
    readonly stepId: string;
    readonly by: StoppedBy;
  }) {
    const stopped = stops.get(placeOf(runId, stepId));
    // First, so that no second agent starts after a crash. Who stopped it first is the one who did.
    if (stopped !== undefined) yield* Deferred.succeed(stopped, by);
    const agent = agentAtWork(runId, stepId, yield* (yield* RunLog).read(runId));
    if (agent !== null) return yield* (yield* StepRunner).stopStep(agent);
    if (stopped !== undefined) return;
    const message = "This step is not at work, so there is nothing to stop.";
    return yield* new RunnerError({ why: "notNow", message });
  });

/** Works with the agents, folders and events that it is given. It also gives the checks at work. */
export const layerRunWork = Layer.effect(
  RunWork,
  Effect.gen(function* () {
    const here = Effect.provideContext(yield* Effect.context<Needs>());
    const shared = yield* makeShared;
    return RunWork.of({
      shared,
      move: flow(move(shared), here),
      stop: flow(stop(shared.stops), here),
    });
  }),
).pipe(Layer.provideMerge(layerChecksAtWork));
