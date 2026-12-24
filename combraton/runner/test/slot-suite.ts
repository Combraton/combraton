import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";

import { type StartStep, StepRunner } from "../src/slot.ts";
import { readFolder } from "../src/testing/folder-files.ts";

/**
 * What the suite asks its agents to do. A real agent can follow these texts. A made up or replayed
 * one must know them and do the same.
 */
export const slotBriefs = {
  writes:
    "Add one line with the word started to the file started.txt. Make the file if it is not there. Do not commit it. Then answer with the result: Wrote the file",
  waits: "Wait until somebody stops you. Do not answer.",
  saysNothing: "Change nothing, and end with an empty answer and no result.",
  approves: "Change nothing. Approve the work.",
  sendsBack: "Change nothing. Send the work back. What must change: The file needs a title",
} as const;

/** What a runner must bring to be tested. */
export interface SlotSuite<LayerError, RepositoryError> {
  readonly name: string;
  readonly layer: Layer.Layer<StepRunner, LayerError, NodeServices.NodeServices>;
  /** A new git repository with at least one commit. It is removed when the scope closes. */
  readonly makeRepository: Effect.Effect<
    string,
    RepositoryError,
    NodeServices.NodeServices | Scope.Scope
  >;
}

const step = (folder: string, change: Partial<StartStep> = {}): StartStep => ({
  key: "run-1/step/1",
  kind: "agent",
  folder,
  title: "Write a file",
  agent: "codex",
  brief: slotBriefs.writes,
  files: "changes",
  ...change,
});

/** The tests that every `StepRunner` must pass, whatever runs the agents behind it. */
export function describeSlot<LayerError, RepositoryError>({
  name,
  layer,
  makeRepository,
}: SlotSuite<LayerError, RepositoryError>) {
  const slotLayer = layer.pipe(Layer.provideMerge(NodeServices.layer));
  const run = <E>(
    test: Effect.Effect<void, E, StepRunner | NodeServices.NodeServices | Scope.Scope>,
  ) => test.pipe(Effect.provide(slotLayer));

  describe(`${name}: starting and ending a step`, () => {
    it.live("starts the same key once", () => run(startsOnce(makeRepository)));
    it.live("keeps a stopped step stopped", () => run(stopIsFinal(makeRepository)));
    it.live("fails a step without a result and says why", () => run(noResult(makeRepository)));
    it.live("gives the verdict of a review, and only of a review", () =>
      run(verdicts(makeRepository)),
    );
  });
  describe(`${name}: saved points`, () => {
    it.live(
      "hold files that were never committed, and a branch leaves the first folder alone",
      () => run(branches(makeRepository)),
    );
  });
}

const startsOnce = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const [first, second] = yield* Effect.all(
    [runner.startStep(step(folder)), runner.startStep(step(folder))],
    { concurrency: "unbounded" },
  );
  expect(second).toEqual(first);
  const end = yield* runner.waitForStep(first);
  expect(end).toMatchObject({ outcome: "done", reason: null, changedFiles: ["started.txt"] });
  expect(end.result).not.toBe("");

  expect(yield* runner.startStep(step(folder))).toEqual(first);
  expect(yield* runner.waitForStep(first)).toEqual(end);
  expect((yield* readFolder(folder)).get("started.txt")?.trim()).toBe("started");
});

const stopIsFinal = Effect.fnUntraced(function* <E, R>(
  makeRepository: Effect.Effect<string, E, R>,
) {
  const runner = yield* StepRunner;
  const waiting = step(yield* makeRepository, { brief: slotBriefs.waits });
  const handle = yield* runner.startStep(waiting);
  yield* runner.stopStep(handle);
  expect(yield* runner.waitForStep(handle)).toMatchObject({ outcome: "stopped" });

  yield* runner.stopStep(handle);
  expect(yield* runner.startStep(waiting)).toEqual(handle);
  expect(yield* runner.waitForStep(handle)).toMatchObject({ outcome: "stopped" });
});

const noResult = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const runner = yield* StepRunner;
  const silent = step(yield* makeRepository, { brief: slotBriefs.saysNothing });
  const end = yield* runner.waitForStep(yield* runner.startStep(silent));
  expect(end).toMatchObject({ outcome: "failed", reason: expect.stringMatching(/\w+/) });
});

const verdicts = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const endOf = (change: Partial<StartStep>) =>
    runner.startStep(step(folder, change)).pipe(Effect.flatMap(runner.waitForStep));
  const review = { kind: "review", files: "reads" } as const;

  const approved = { ...review, key: "run-1/review/1", brief: slotBriefs.approves };
  expect(yield* endOf(approved)).toMatchObject({ outcome: "done", verdict: "approved" });

  const sentBack = yield* endOf({ ...review, key: "run-1/review/2", brief: slotBriefs.sendsBack });
  expect(sentBack).toMatchObject({ outcome: "done", verdict: "sendBack" });
  expect(sentBack.mustChange).toContain("needs a title");

  expect(yield* endOf({})).toMatchObject({ outcome: "done", verdict: null, mustChange: null });
});

const branches = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  yield* fs.writeFileString(path.join(folder, "never committed é.txt"), "loose\n");
  const handle = yield* runner.startStep(step(folder));
  yield* runner.waitForStep(handle);
  const point = yield* runner.savePoint(handle);
  const atPoint = yield* readFolder(folder);
  yield* fs.writeFileString(path.join(folder, "later.txt"), "later\n");
  const first = yield* readFolder(folder);

  const parent = yield* fs.makeTempDirectoryScoped({ prefix: "a branch é " });
  const second = path.join(parent, "second");
  const copy = yield* runner.branchFrom(point, second);
  expect(yield* readFolder(second)).toEqual(atPoint);
  expect(atPoint.get("never committed é.txt")).toBe("loose\n");
  expect(copy.chatId).not.toBe(handle.chatId);

  const next = step(second, { key: "run-2/step/1", chatId: copy.chatId });
  yield* runner.waitForStep(yield* runner.startStep(next));
  expect((yield* readFolder(second)).get("started.txt")).not.toBe(atPoint.get("started.txt"));
  expect(yield* readFolder(folder)).toEqual(first);
});
