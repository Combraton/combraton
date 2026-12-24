import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import type { RunnerError } from "../src/errors.ts";
import type { FilePoint } from "../src/folders.ts";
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
  /** Only a replayed or made up agent can do this. */
  crashes: "A replayed agent breaks off here, as after a crash. A real one only waits.",
  asks: "Ask for the permission to make the file permitted.txt. When it is allowed, make it with the text yes and answer with the result: Made it. When it is refused, change nothing and answer with the result: Was refused",
  saysNothing: "Change nothing, and end with an empty answer and no result.",
  approves: "Change nothing. Approve the work.",
  sendsBack: "Change nothing. Send the work back. What must change: The file needs a title",
} as const;

/** What a runner must bring to be tested. */
export interface SlotSuite<LayerError, RepositoryError> {
  readonly name: string;
  /** Its app must know a project with the id "project". */
  readonly layer: Layer.Layer<StepRunner, LayerError, NodeServices.NodeServices>;
  /** A new git repository with at least one commit. It is removed when the scope closes. */
  readonly makeRepository: Effect.Effect<
    string,
    RepositoryError,
    NodeServices.NodeServices | Scope.Scope
  >;
  /** `restore` of the `RunFolders` that belong to this runner, to see what a point holds. */
  readonly restore: Restore;
}

type Restore = (how: {
  readonly folder: string;
  readonly to: FilePoint;
}) => Effect.Effect<unknown, RunnerError, NodeServices.NodeServices>;

const step = (folder: string, change: Partial<StartStep> = {}): StartStep => ({
  key: "run-1/step/1",
  projectId: "project",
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
  restore,
}: SlotSuite<LayerError, RepositoryError>) {
  const slotLayer = layer.pipe(Layer.provideMerge(NodeServices.layer));
  const run = <E>(
    test: Effect.Effect<void, E, StepRunner | NodeServices.NodeServices | Scope.Scope>,
  ) => test.pipe(Effect.provide(slotLayer));

  describe(`${name}: starting and ending a step`, () => {
    it.live("starts the same key once", () => run(startsOnce(makeRepository)));
    it.live("keeps a stopped step stopped", () => run(stopIsFinal(makeRepository)));
    it.live("fails a step without a result and says why", () => run(noResult(makeRepository)));
    it.live("ends a step whose agent crashed as failed, and says that it crashed", () =>
      run(crash(makeRepository)),
    );
    it.live("gives the verdict of a review, and only of a review", () =>
      run(verdicts(makeRepository)),
    );
  });
  it.live(`${name}: says that a chat to go on in is not there`, () =>
    run(goneChat(makeRepository)),
  );
  describe(`${name}: permissions`, () => {
    it.live.each([true, false])("lets the agent go on when the answer is %s", (allowed) =>
      run(permission(makeRepository, allowed)),
    );
  });
  describe(`${name}: saved points`, () => {
    it.live("hold only the earlier files, also when they are asked for after a later step", () =>
      run(latePoint(makeRepository, restore)),
    );
    it.live(
      "hold files that were never committed, and a branch leaves the first folder alone",
      () => run(branches(makeRepository, restore)),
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
  expect(end).toMatchObject({
    outcome: "done",
    why: null,
    reason: null,
    changedFiles: ["started.txt"],
  });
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
  expect(end).toMatchObject({
    outcome: "failed",
    why: "noResult",
    reason: expect.stringMatching(/\w+/),
  });
});

const crash = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const runner = yield* StepRunner;
  const broken = step(yield* makeRepository, { brief: slotBriefs.crashes });
  const end = yield* runner.waitForStep(yield* runner.startStep(broken));
  expect(end).toMatchObject({
    outcome: "failed",
    why: "crashed",
    reason: expect.stringMatching(/\w+/),
  });
});

const goneChat = Effect.fnUntraced(function* <E, R>(makeRepository: Effect.Effect<string, E, R>) {
  const runner = yield* StepRunner;
  const lost = step(yield* makeRepository, { chatId: "a chat that is not there" });
  expect(yield* Effect.flip(runner.startStep(lost))).toMatchObject({ why: "notFound" });
});

const permission = Effect.fnUntraced(function* <E, R>(
  makeRepository: Effect.Effect<string, E, R>,
  allowed: boolean,
) {
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const handle = yield* runner.startStep(step(folder, { brief: slotBriefs.asks }));
  const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
  if (request?.kind !== "permission") return expect(request?.kind).toBe("permission");
  expect(request.title).toMatch(/\w+/);

  const answer = { step: handle, requestId: request.requestId, allowed };
  yield* runner.answerRequest(answer);
  expect(yield* Effect.flip(runner.answerRequest(answer))).toMatchObject({ why: "notNow" });
  expect(yield* runner.waitForStep(handle)).toMatchObject({ outcome: "done" });
  expect((yield* readFolder(folder)).has("permitted.txt")).toBe(allowed);
  expect(yield* runner.requests(handle).pipe(Stream.runCollect)).toEqual([]);
});

const latePoint = Effect.fnUntraced(function* <E, R>(
  makeRepository: Effect.Effect<string, E, R>,
  restore: Restore,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const first = yield* runner.startStep(step(folder));
  yield* runner.waitForStep(first);
  const afterFirst = yield* readFolder(folder);
  const later = step(folder, { key: "run-1/later/1" });
  yield* runner.waitForStep(yield* runner.startStep(later));
  expect(yield* readFolder(folder)).not.toEqual(afterFirst);

  const point = yield* runner.savePoint({ chatId: first.chatId });
  expect(point).toMatchObject({ chatId: first.chatId, files: { folder } });
  // A later step goes on in a copy of the first chat, and the work in between stays.
  yield* fs.writeFileString(path.join(folder, "newer.txt"), "newer\n");
  const afterLater = yield* readFolder(folder);
  yield* runner.branchFrom(point, folder, "run-1/next/1");
  expect(yield* readFolder(folder)).toEqual(afterLater);

  yield* restore({ folder, to: point.files });
  expect(yield* readFolder(folder)).toEqual(afterFirst);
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

const branches = Effect.fnUntraced(function* <E, R>(
  makeRepository: Effect.Effect<string, E, R>,
  restore: Restore,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  yield* fs.writeFileString(path.join(folder, "never committed é.txt"), "loose\n");
  const handle = yield* runner.startStep(step(folder));
  yield* runner.waitForStep(handle);
  const point = yield* runner.savePoint({ chatId: handle.chatId });
  const atPoint = yield* readFolder(folder);
  yield* fs.writeFileString(path.join(folder, "later.txt"), "later\n");
  const first = yield* readFolder(folder);

  const second = yield* makeRepository;
  yield* restore({ folder: second, to: point.files });
  expect(yield* readFolder(second)).toEqual(atPoint);
  const copy = yield* runner.branchFrom(point, second, "run-2/step/1");
  // Asked for once more, as after a restart of the app.
  expect(yield* runner.branchFrom(point, second, "run-2/step/1")).toEqual(copy);
  expect(atPoint.get("never committed é.txt")).toBe("loose\n");
  expect(copy.chatId).not.toBe(handle.chatId);

  // The copied chat was no step yet, and can be saved all the same.
  expect((yield* runner.savePoint({ chatId: copy.chatId })).files.folder).toBe(second);
  const next = step(second, { key: "run-2/step/1", chatId: copy.chatId });
  const started = yield* runner.startStep(next);
  yield* runner.waitForStep(started);
  expect(yield* runner.branchFrom(point, second, "run-2/step/1")).toEqual(copy);
  expect(yield* runner.startStep(next)).toEqual(started);
  expect((yield* readFolder(second)).get("started.txt")).not.toBe(atPoint.get("started.txt"));
  expect(yield* readFolder(folder)).toEqual(first);
});
