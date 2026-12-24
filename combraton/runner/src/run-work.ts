import type { AgentStep, CheckStep, QuestionStep, ReviewStep, Step } from "@combraton/drawing";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import type * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { RunnerError } from "./errors.ts";
import { type FilePoint, RunFolders } from "./folders.ts";
import { readHistory, type RunHistory } from "./history.ts";
import { type Move, nextMove, onlyReads } from "./next-move.ts";
import { type CommandEnd, runCommand } from "./run-check.ts";
import type { Next } from "./run-drawing.ts";
import type { RunEvent } from "./run-events.ts";
import { RunLog } from "./run-log.ts";
import { agentAtWork, stepsAtWork, keyOf, pauseFor, workOn } from "./run-step.ts";
import type { RunInput } from "./runs.ts";
import { StepRunner } from "./slot.ts";
import { StepMemory } from "./step-memory.ts";

type Needs =
  | RunLog
  | RunFolders
  | StepRunner
  | StepMemory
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

/** The checks that run now. A check has no chat, so only this process can stop it. */
type Checks = Map<string, Deferred.Deferred<void>>;

interface Place {
  readonly input: RunInput;
  readonly history: RunHistory;
}

const isAgentStep = (step: Step): step is AgentStep | ReviewStep =>
  step.kind === "agent" || step.kind === "review";

const save = (runId: string, ...events: readonly RunEvent[]) =>
  Effect.flatMap(RunLog, (log) => log.append(runId, events));

const checkFolder = Effect.fnUntraced(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  if (yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false))) return;
  const message = "The folder of this run is gone, so the work cannot go on.";
  return yield* new RunnerError({ why: "folderMissing", message });
});

/** The files before a step, and back to them when the person wants the step done again. */
const filesBefore = Effect.fnUntraced(function* ({ input, history }: Place, step: Step) {
  const folders = yield* RunFolders;
  const known = history.steps.get(step.id);
  if (known?.working?.filesBefore != null) return known.working.filesBefore;
  if (known?.reason.how === "redo" && known.filesBefore !== null) {
    yield* folders.restore({ folder: input.folder, to: known.filesBefore });
  }
  return yield* folders.save(input.folder);
});

type AgentEnd = Effect.Success<ReturnType<typeof workOn>>;

/** Puts back what readers changed, and says for each of them which of its files that were. */
const undoChanges = Effect.fnUntraced(function* (
  { runId, folder }: RunInput,
  before: FilePoint,
  ended: readonly AgentEnd[],
) {
  const undone = yield* (yield* RunFolders).restore({ folder, to: before });
  const reported = new Set(ended.flatMap(({ end }) => end.changedFiles));
  // The reader that ended last has to stand for a file that nobody reported.
  const rest = undone.filter((file) => !reported.has(file));
  const events = ended.map(({ stepId, end }, index) => {
    const own = undone.filter((file) => end.changedFiles.includes(file));
    const files = index === ended.length - 1 ? [...own, ...rest] : own;
    return { type: "changesUndone" as const, stepId, files };
  });
  yield* save(runId, ...events.filter(({ files }) => files.length > 0));
});

/** Lets the agents of these steps work side by side, and ends when the last of them has. */
const doWork = Effect.fn("RunWork.work")(function* (place: Place, stepIds: readonly string[]) {
  const { input, history } = place;
  const steps = input.workflow.steps.filter(isAgentStep).filter(({ id }) => stepIds.includes(id));
  const oldest = steps.find(({ id }) => history.steps.get(id)?.working != null) ?? steps[0];
  if (oldest === undefined) return;
  yield* checkFolder(input.folder);
  const before = yield* filesBefore(place, oldest);
  const reads = onlyReads(oldest);
  const ended: AgentEnd[] = [];
  let working = steps.length;
  // The last one counts as working until the files are back, so a restart in between is harmless.
  const leave = Effect.suspend(() => {
    working -= 1;
    return reads && working === 0 ? undoChanges(input, before, ended) : Effect.void;
  });
  const work = Effect.fnUntraced(function* (step: AgentStep | ReviewStep) {
    const agentEnd = yield* workOn({ ...place, step }, before);
    const { chatId, ...how } = agentEnd;
    ended.push(agentEnd);
    const savePoint = reads
      ? { chatId, files: before }
      : yield* (yield* StepRunner)
          .savePoint({ chatId })
          .pipe(Effect.catch((error) => Effect.as(Effect.logWarning(error), null)));
    yield* leave;
    yield* save(input.runId, { type: "stepEnded", ...how, savePoint });
  });
  const pauseAt = (step: Step) => (error: RunnerError) =>
    Effect.andThen(leave, save(input.runId, pauseFor(step.id, error)));
  yield* Effect.forEach(steps, (step) => work(step).pipe(Effect.catch(pauseAt(step))), {
    concurrency: "unbounded",
    discard: true,
  });
});

const doCheck = Effect.fn("RunWork.check")(function* (
  place: Place,
  step: CheckStep,
  stopped: Deferred.Deferred<void>,
) {
  const { input, history } = place;
  const { runId, folder } = input;
  yield* checkFolder(folder);
  const known = history.steps.get(step.id);
  const began = known?.working != null;
  const round = (known?.rounds ?? 0) + (began ? 0 : 1);
  const about = { stepId: step.id, round };
  if (!began) {
    const before = yield* filesBefore(place, step);
    const started = { type: "stepStarted", ...about, chatId: null, brief: null } as const;
    // The run may have ended just now, and then nothing of it starts any more.
    if (!(yield* save(runId, { ...started, filesBefore: before }))) return;
  }
  const byPerson: CommandEnd = { exitCode: null, output: "You stopped this command." };
  const end = yield* runCommand(step.command, folder).pipe(
    Effect.raceFirst(Effect.as(Deferred.await(stopped), byPerson)),
  );
  const { command } = step;
  const text = `You stopped "${step.name}".`;
  yield* save(
    runId,
    { type: "checkEnded", ...about, command, ...end },
    ...(end === byPerson
      ? [{ type: "paused" as const, stepId: step.id, why: "youStopped" as const, text }]
      : []),
  );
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
  const left = stepsAtWork(events).map((stepId) => agentAtWork(runId, stepId, events));
  yield* Effect.forEach(
    left.filter((agent) => agent !== null),
    (agent) => Effect.ignore(runner.stopStep(agent)),
    { concurrency: "unbounded", discard: true },
  );
});

const doMove = Effect.fnUntraced(function* (place: Place, next: Move, checks: Checks) {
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
      const key = `${runId}/${step.id}`;
      const stopped = Deferred.makeUnsafe<void>();
      // Before it starts, so that the person can stop it as soon as they see it.
      checks.set(key, stopped);
      return yield* doCheck(place, step, stopped).pipe(
        Effect.catch((error) => save(runId, pauseFor(step.id, error))),
        Effect.ensuring(Effect.sync(() => checks.delete(key))),
      );
    }
    case "work":
      return yield* doWork(place, next.stepIds).pipe(
        Effect.catch((error) => save(runId, pauseFor(next.stepIds[0], error))),
      );
  }
});

const move = (checks: Checks) =>
  Effect.fn("RunWork.move")(function* (input: RunInput) {
    const history = readHistory(input, yield* (yield* RunLog).read(input.runId));
    const next = nextMove(input, history);
    yield* doMove({ input, history }, next, checks);
    return next.type === "over" || next.type === "wait" ? next.type : "again";
  });

const stop = (checks: Checks) =>
  Effect.fn("RunWork.stop")(function* ({
    runId,
    stepId,
  }: {
    readonly runId: string;
    readonly stepId: string;
  }) {
    const check = checks.get(`${runId}/${stepId}`);
    if (check !== undefined) return yield* Effect.asVoid(Deferred.succeed(check, undefined));
    const agent = agentAtWork(runId, stepId, yield* (yield* RunLog).read(runId));
    if (agent !== null) return yield* (yield* StepRunner).stopStep(agent);
    const message = "This step is not at work, so there is nothing to stop.";
    return yield* new RunnerError({ why: "notNow", message });
  });

/** Works with the agents, folders and events that it is given. */
export const layerRunWork = Layer.effect(
  RunWork,
  Effect.gen(function* () {
    const here = Effect.provideContext(yield* Effect.context<Needs>());
    const checks: Checks = new Map();
    return RunWork.of({
      move: flow(move(checks), here),
      stop: flow(stop(checks), here),
    });
  }),
);
