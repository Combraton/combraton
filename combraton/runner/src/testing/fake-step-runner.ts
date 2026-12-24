import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import { RunnerError } from "../errors.ts";
import {
  type SavePoint,
  type StartStep,
  type StepEnd,
  type StepHandle,
  StepRunner,
} from "../slot.ts";
import { readFolder, writeFolder } from "./folder-files.ts";

/** What a made up agent answers. Without `result`, the step fails, as with a real agent. */
export type FakeAnswer = Partial<
  Pick<StepEnd, "result" | "said" | "notes" | "verdict" | "mustChange" | "cost">
>;

/** An agent that a test makes up. It may change files in `step.folder`. An error or a defect is a crash. */
export type FakeAgent = (
  step: StartStep,
) => Effect.Effect<FakeAnswer, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path>;

interface Work {
  readonly handle: StepHandle;
  readonly folder: string;
  readonly ended: Deferred.Deferred<StepEnd>;
}

const failed = (reason: string): StepEnd => ({
  outcome: "failed",
  result: "",
  said: "",
  notes: [],
  changedFiles: [],
  reason,
  verdict: null,
  mustChange: null,
  cost: null,
});
const stopped: StepEnd = { ...failed("You stopped this step."), outcome: "stopped" };

const reasonToFail = (step: StartStep, answer: FakeAnswer) => {
  if (!answer.result) return "The agent ended without a result.";
  if (step.kind === "review" && !answer.verdict) return "The review ended without a verdict.";
  return null;
};

const runAgent = Effect.fn("fakeStepRunner.runAgent")(function* (
  agent: FakeAgent,
  step: StartStep,
) {
  const before = yield* readFolder(step.folder);
  const answer = yield* agent(step);
  const after = yield* readFolder(step.folder);
  const names = new Set([...before.keys(), ...after.keys()]);
  const reason = reasonToFail(step, answer);
  const isReview = step.kind === "review";
  const end: StepEnd = {
    outcome: reason === null ? "done" : "failed",
    result: answer.result ?? "",
    said: answer.said ?? answer.result ?? "",
    notes: answer.notes ?? [],
    changedFiles: [...names].filter((name) => before.get(name) !== after.get(name)),
    reason,
    verdict: isReview ? (answer.verdict ?? null) : null,
    mustChange: isReview ? (answer.mustChange ?? null) : null,
    cost: answer.cost ?? null,
  };
  return end;
});

const known = Effect.fnUntraced(function* <A>(from: ReadonlyMap<string, A>, key: string) {
  const found = from.get(key);
  if (found !== undefined) return found;
  return yield* new RunnerError({ why: "agentFailed", message: "Nothing has this name." });
});

const fileProblem = (cause: PlatformError.PlatformError) =>
  new RunnerError({ why: "folderMissing", message: "The folder cannot be used.", cause });

/** Remembers the started steps and the saved points. */
const makeRecords = () => {
  const works = new Map<string, Work>();
  const points = new Map<string, { readonly work: Work; readonly files: Map<string, string> }>();
  return {
    works,
    points,
    addWork: (key: string, folder: string, chatId = `chat-${works.size + 1}`) => {
      const work: Work = { handle: { key, chatId }, folder, ended: Deferred.makeUnsafe() };
      works.set(key, work);
      return work;
    },
  };
};

const make = Effect.fnUntraced(function* (agent: FakeAgent) {
  const scope = yield* Effect.scope;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const { works, points, addWork } = makeRecords();

  return StepRunner.of({
    startStep: Effect.fnUntraced(function* (step) {
      const started = works.get(step.key);
      if (started !== undefined) return started.handle;
      const work = addWork(step.key, step.folder, step.chatId);
      yield* runAgent(agent, step).pipe(
        Effect.catchCause(() => Effect.succeed(failed("The agent stopped with an error."))),
        // A stop ends the wait first, and that interrupts the agent.
        Effect.raceFirst(Deferred.await(work.ended)),
        Effect.flatMap((end) => Deferred.succeed(work.ended, end)),
        Effect.provideContext(context),
        Effect.forkIn(scope),
      );
      return work.handle;
    }),
    waitForStep: ({ key }) =>
      known(works, key).pipe(Effect.flatMap((work) => Deferred.await(work.ended))),
    stopStep: ({ key }) =>
      known(works, key).pipe(
        Effect.flatMap((work) => Deferred.succeed(work.ended, stopped)),
        Effect.asVoid,
      ),
    savePoint: Effect.fnUntraced(function* ({ key }) {
      const work = yield* known(works, key);
      const files = yield* readFolder(work.folder).pipe(
        Effect.mapError(fileProblem),
        Effect.provideContext(context),
      );
      const point: SavePoint = { chatId: work.handle.chatId, ref: `point-${points.size + 1}` };
      points.set(point.ref, { work, files });
      return point;
    }),
    branchFrom: Effect.fnUntraced(function* (point, folder) {
      const { work, files } = yield* known(points, point.ref);
      yield* writeFolder(folder, files).pipe(
        Effect.mapError(fileProblem),
        Effect.provideContext(context),
      );
      const copy = addWork(`${work.handle.key}/copy-${works.size + 1}`, folder);
      yield* Deferred.succeed(copy.ended, yield* Deferred.await(work.ended));
      return copy.handle;
    }),
  });
});

/**
 * A runner without real agents, for tests. It passes the same suite as the real one, except that
 * its saved points also hold ignored files.
 */
export const layerFakeStepRunner = (agent: FakeAgent) => Layer.effect(StepRunner, make(agent));
