import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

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

/** The same for `describeQuestions`. */
export const questionBrief =
  "Ask the person one question: Where should it stand? Offer the answers: At the front (Recommended), and: At the end. Then change nothing and answer with a result that begins with: They said: and goes on with the words of the answer";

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
}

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
  it.live(`${name}: copies a chat once, and the copy works in its own folder`, () =>
    run(branches(makeRepository)),
  );
}

/** The same for a runner whose agents can ask in words. A replayed program often cannot. */
export function describeQuestions<LayerError, RepositoryError>({
  name,
  layer,
  makeRepository,
}: SlotSuite<LayerError, RepositoryError>) {
  it.live.each(["At the front (Recommended)", "In the middle"])(
    `${name}: gives the agent the answer "%s" word for word, once, and tells it at the end`,
    (answer) =>
      wonders(makeRepository, answer).pipe(
        Effect.provide(layer.pipe(Layer.provideMerge(NodeServices.layer))),
      ),
  );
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

const wonders = Effect.fnUntraced(function* <E, R>(
  makeRepository: Effect.Effect<string, E, R>,
  answer: string,
) {
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const handle = yield* runner.startStep(step(folder, { brief: questionBrief }));
  const [request] = yield* runner.requests(handle).pipe(Stream.take(1), Stream.runCollect);
  if (request?.kind !== "question") return expect(request?.kind).toBe("question");
  expect(request).toMatchObject({ title: "Where should it stand?", canSay: true });
  const says = request.answers?.map(({ say }) => say);
  expect(says).toEqual(["At the front (Recommended)", "At the end"]);

  const to = { step: handle, requestId: request.requestId };
  const permission = runner.answerRequest({ ...to, allowed: true });
  expect(yield* Effect.flip(permission)).toMatchObject({ why: "notFound" });
  yield* runner.answerQuestion({ ...to, answer });
  const late = runner.answerQuestion({ ...to, answer: "At the end" });
  expect(yield* Effect.flip(late)).toMatchObject({ why: "notNow" });
  const end = yield* runner.waitForStep(handle);
  expect(end).toMatchObject({ outcome: "done", result: `They said: ${answer}` });
  expect(end.personSaid).toEqual([{ text: answer, asked: "Where should it stand?" }]);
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
  const runner = yield* StepRunner;
  const folder = yield* makeRepository;
  const handle = yield* runner.startStep(step(folder));
  yield* runner.waitForStep(handle);
  const point = yield* runner.savePoint(handle);
  const first = yield* readFolder(folder);

  const second = yield* makeRepository;
  const before = yield* readFolder(second);
  const copy = yield* runner.branchFrom(point, second, "run-2/step/1");
  // Asked for once more, as after a restart of the app.
  expect(yield* runner.branchFrom(point, second, "run-2/step/1")).toEqual(copy);
  expect(copy.chatId).not.toBe(handle.chatId);
  expect(yield* readFolder(second)).toEqual(before);

  const next = step(second, { key: "run-2/step/1", chatId: copy.chatId });
  const started = yield* runner.startStep(next);
  yield* runner.waitForStep(started);
  expect(yield* runner.branchFrom(point, second, "run-2/step/1")).toEqual(copy);
  expect(yield* runner.startStep(next)).toEqual(started);
  expect((yield* readFolder(second)).get("started.txt")?.trim()).toBe("started");
  expect(yield* readFolder(folder)).toEqual(first);
});
