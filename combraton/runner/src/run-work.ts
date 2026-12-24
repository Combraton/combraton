import {
  type AgentStep,
  type CheckStep,
  type QuestionStep,
  type ReviewStep,
  riskyCommand,
  type Step,
} from "@combraton/drawing";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import type * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { agentAtWork, agentsLeftAtWork, keyOf, placeOf, type Stops } from "./at-work.ts";
import { RunnerError } from "./errors.ts";
import type { RunFolders } from "./folders.ts";
import { readHistory, type RunHistory } from "./history.ts";
import { type Move, nextMove, onlyReads } from "./next-move.ts";
import { type CommandEnd, CommandEnvironment, runCommand } from "./run-check.ts";
import type { Next } from "./run-drawing.ts";
import type { RunEvent } from "./run-events.ts";
import { checkFolder, filesBefore, filesOfCommand, undoChanges } from "./run-files.ts";
import { RunLog } from "./run-log.ts";
import { pauseFor, workOn } from "./run-step.ts";
import type { RunInput } from "./runs.ts";
import { StepRunner } from "./slot.ts";
import type { StepMemory } from "./step-memory.ts";

type Needs =
  | RunLog
  | RunFolders
  | StepRunner
  | StepMemory
  | CommandEnvironment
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
    }) => Effect.Effect<void, RunnerError>;
  }
>()("@combraton/runner/run-work/RunWork") {}

interface Place {
  readonly input: RunInput;
  readonly history: RunHistory;
}

const isAgentStep = (step: Step): step is AgentStep | ReviewStep =>
  step.kind === "agent" || step.kind === "review";

const save = (runId: string, ...events: readonly RunEvent[]) =>
  Effect.flatMap(RunLog, (log) => log.append(runId, events));

/** Lets the person stop a step from its first moment to its last. */
const stoppable = Effect.fnUntraced(function* <A, E, R>(
  stops: Stops,
  place: string,
  work: (stopped: Deferred.Deferred<void>) => Effect.Effect<A, E, R>,
) {
  const stopped = Deferred.makeUnsafe<void>();
  stops.set(place, stopped);
  return yield* work(stopped).pipe(Effect.ensuring(Effect.sync(() => stops.delete(place))));
});

type AgentEnd = Effect.Success<ReturnType<typeof workOn>>;

/** Lets the agents of these steps work side by side, and ends when the last of them has. */
const doWork = Effect.fn("RunWork.work")(function* (
  { input, history }: Place,
  stepIds: readonly string[],
  stops: Stops,
) {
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
    const agentEnd = yield* stoppable(stops, placeOf(runId, step.id), (stopped) =>
      workOn({ input, history, step, filesBefore: before, stopped }),
    );
    const { chatId, ...how } = agentEnd;
    ended.push(agentEnd);
    const savePoint = yield* (yield* StepRunner)
      .savePoint({ chatId })
      .pipe(Effect.catch((error) => Effect.as(Effect.logWarning(error), null)));
    yield* leave;
    yield* save(runId, { type: "stepEnded", ...how, savePoint });
  });
  const pauseAt = (step: Step) => (error: RunnerError) =>
    Effect.andThen(leave, save(runId, pauseFor(step.id, error)));
  yield* Effect.forEach(steps, (step) => work(step).pipe(Effect.catch(pauseAt(step))), {
    concurrency: "unbounded",
    discard: true,
  });
});

const byPerson: CommandEnd = { exitCode: null, output: "You stopped this command." };
const byTheApp: CommandEnd = {
  exitCode: null,
  output: "The app was stopped while this command ran. It may have done its work.",
};

const pausedAfter = (end: CommandEnd, { id: stepId, name }: CheckStep): readonly RunEvent[] => {
  const text = `You stopped "${name}".`;
  if (end === byPerson) return [{ type: "paused", stepId, why: "youStopped", text }];
  return end === byTheApp ? [{ type: "paused", stepId, why: "restarted", text: end.output }] : [];
};

/** Whether a second start may do harm. Who asks right before a command does not want it twice. */
const mayDoHarm = ({ workflow: { steps } }: RunInput, { command, after }: CheckStep) =>
  riskyCommand(command) || steps.some(({ id, kind }) => kind === "question" && after.includes(id));

const doCheck = Effect.fn("RunWork.check")(function* (
  { input, history }: Place,
  step: CheckStep,
  stopped: Deferred.Deferred<void>,
) {
  const { runId, folder } = input;
  const { command } = step;
  yield* checkFolder(folder);
  const known = history.steps.get(step.id);
  const began = known?.working != null;
  const round = (known?.rounds ?? 0) + (began ? 0 : 1);
  const about = { stepId: step.id, round };
  const before = yield* filesBefore(input, history, step);
  // Nobody knows how far it came. Only the person can say whether it may be done twice.
  const isCutOff = began && mayDoHarm(input, step);
  if (!isCutOff) {
    // Saved also for the second start of the same round, so that the card can tell of it.
    const started = { type: "stepStarted", ...about, chatId: null, brief: null } as const;
    // The run may have ended just now, and then nothing of it starts any more.
    if (!(yield* save(runId, { ...started, filesBefore: before }))) return;
  }
  const environment = yield* (yield* CommandEnvironment).current;
  const end = isCutOff
    ? byTheApp
    : yield* runCommand(command, folder, environment).pipe(
        Effect.raceFirst(Effect.as(Deferred.await(stopped), byPerson)),
      );
  // Before the next step can start, because it may change the files.
  const files = yield* filesOfCommand(folder, before);
  const ended = { type: "checkEnded", ...about, command, ...end, ...files } as const;
  yield* save(runId, ended, ...pausedAfter(end, step));
});

const doAsk = Effect.fn("RunWork.ask")(function* ({ input, history }: Place, step: QuestionStep) {
  const round = (history.steps.get(step.id)?.rounds ?? 0) + 1;
  const requestId = keyOf(input.runId, step.id, round, false);
  yield* save(
    input.runId,
    {
      type: "stepStarted",
      stepId: step.id,
      round,
      chatId: null,
      brief: null,
      filesBefore: null,
    },
    { type: "asked", requestId, stepId: step.id },
  );
});

const stepOf = <Kind extends Step["kind"]>({ input }: Place, stepId: string, kind: Kind) => {
  const isIt = (step: Step): step is Extract<Step, { kind: Kind }> =>
    step.id === stepId && step.kind === kind;
  const step = input.workflow.steps.find(isIt);
  return step === undefined ? Effect.die(`No ${kind} is named ${stepId}.`) : Effect.succeed(step);
};

/** Stops the agents that still work for a run that ended, as after a restart of the app. */
const stopLeft = Effect.fnUntraced(function* (runId: string) {
  const events = yield* (yield* RunLog).read(runId);
  const runner = yield* StepRunner;
  yield* Effect.forEach(
    agentsLeftAtWork(runId, events),
    (agent) => Effect.ignore(runner.stopStep(agent)),
    { concurrency: "unbounded", discard: true },
  );
});

const doMove = Effect.fnUntraced(function* (place: Place, next: Move, stops: Stops) {
  const { runId } = place.input;
  switch (next.type) {
    case "over":
      return yield* stopLeft(runId);
    case "wait":
      return;
    case "finish":
      return yield* save(runId, { type: "finished" });
    case "end":
      return yield* save(runId, { type: "ended" });
    case "pause":
      return yield* save(runId, next.event);
    case "sendBack":
      return yield* save(runId, ...next.events);
    case "ask":
      return yield* doAsk(place, yield* stepOf(place, next.stepId, "question"));
    case "check": {
      const step = yield* stepOf(place, next.stepId, "check");
      return yield* stoppable(stops, placeOf(runId, step.id), (stopped) =>
        doCheck(place, step, stopped),
      ).pipe(Effect.catch((error) => save(runId, pauseFor(step.id, error))));
    }
    case "work":
      return yield* doWork(place, next.stepIds, stops).pipe(
        Effect.catch((error) => save(runId, pauseFor(next.stepIds[0], error))),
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

const move = (stops: Stops) =>
  Effect.fn("RunWork.move")(function* (input: RunInput) {
    const makeMove = Effect.gen(function* () {
      const history = readHistory(input, yield* (yield* RunLog).read(input.runId));
      const next = nextMove(input, history);
      yield* doMove({ input, history }, next, stops);
      return next.type === "over" || next.type === "wait" ? next.type : ("again" as const);
    });
    return yield* makeMove.pipe(Effect.catchCause(pauseAtFault(input.runId)));
  });

const stop = (stops: Stops) =>
  Effect.fn("RunWork.stop")(function* ({
    runId,
    stepId,
  }: {
    readonly runId: string;
    readonly stepId: string;
  }) {
    const stopped = stops.get(placeOf(runId, stepId));
    // First, so that no second agent starts after a crash.
    if (stopped !== undefined) yield* Deferred.succeed(stopped, undefined);
    const agent = agentAtWork(runId, stepId, yield* (yield* RunLog).read(runId));
    if (agent !== null) return yield* (yield* StepRunner).stopStep(agent);
    if (stopped !== undefined) return;
    const message = "This step is not at work, so there is nothing to stop.";
    return yield* new RunnerError({ why: "notNow", message });
  });

/** Works with the agents, folders and events that it is given. */
export const layerRunWork = Layer.effect(
  RunWork,
  Effect.gen(function* () {
    const here = Effect.provideContext(yield* Effect.context<Needs>());
    const stops: Stops = new Map();
    return RunWork.of({
      move: flow(move(stops), here),
      stop: flow(stop(stops), here),
    });
  }),
);
