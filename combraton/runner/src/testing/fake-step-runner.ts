import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { RunnerError } from "../errors.ts";
import type { FilePoint } from "../folders.ts";
import {
  type SavePoint,
  type StartStep,
  type StepEnd,
  type StepHandle,
  StepRunner,
} from "../slot.ts";
import { type FakeChat, makeFakeRequests } from "./fake-chat.ts";
import { filesAt, folderProblem, savePointOf } from "./file-points.ts";
import { changedNames, putFiles, readKeptFiles } from "./folder-files.ts";

/** What a made up agent answers. Without `result`, the step fails, as with a real agent. */
export type FakeAnswer = Partial<
  Pick<StepEnd, "result" | "said" | "notes" | "verdict" | "mustChange" | "cost">
>;

/**
 * An agent that a test makes up. It may change files in `step.folder` and ask for something in
 * `chat`. An error or a defect is a crash.
 */
export type FakeAgent = (
  step: StartStep,
  chat: FakeChat,
) => Effect.Effect<FakeAnswer, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path>;

interface Work {
  readonly handle: StepHandle;
  readonly folder: string;
  readonly requests: Effect.Success<ReturnType<typeof makeFakeRequests>>;
  readonly stop: Deferred.Deferred<void>;
  /** With the files as they were then. */
  readonly ended: Deferred.Deferred<
    { readonly end: StepEnd; readonly files: FilePoint },
    RunnerError
  >;
}

const blank: StepEnd = {
  outcome: "done",
  result: "",
  said: "",
  notes: [],
  changedFiles: [],
  why: null,
  reason: null,
  verdict: null,
  mustChange: null,
  cost: null,
};
const crashed: StepEnd = {
  ...blank,
  outcome: "failed",
  why: "crashed",
  reason: "The agent stopped with an error.",
};
const stopped: StepEnd = {
  ...blank,
  outcome: "stopped",
  why: "youStopped",
  reason: "You stopped this step.",
};

const reasonToFail = (step: StartStep, answer: FakeAnswer) => {
  if (!answer.result) return "The agent ended without a result.";
  if (step.kind === "review" && !answer.verdict) return "The review ended without a verdict.";
  return null;
};

const runAgent = Effect.fn("fakeStepRunner.runAgent")(function* (
  agent: FakeAgent,
  step: StartStep,
  chat: FakeChat,
) {
  const before = yield* readKeptFiles(step.folder);
  const answer = yield* agent(step, chat);
  const after = yield* readKeptFiles(step.folder);
  const reason = reasonToFail(step, answer);
  const isReview = step.kind === "review";
  const end: StepEnd = {
    outcome: reason === null ? "done" : "failed",
    result: answer.result ?? "",
    said: answer.said ?? answer.result ?? "",
    notes: answer.notes ?? [],
    changedFiles: changedNames(before, after),
    why: reason === null ? null : "noResult",
    reason,
    verdict: isReview ? (answer.verdict ?? null) : null,
    mustChange: isReview ? (answer.mustChange ?? null) : null,
    cost: answer.cost ?? null,
  };
  return end;
});

const notFound = new RunnerError({ why: "notFound", message: "Nothing has this name." });

/** Remembers the started steps, and the chats that were no step. */
const makeRecords = (chats: Readonly<Record<string, string>>) => {
  const works = new Map<string, Work>();
  return {
    byKey: Effect.fnUntraced(function* (key: string) {
      return works.get(key) ?? (yield* notFound);
    }),
    /** The newest work in a chat. A chat that was no step has none, only its folder. */
    byChat: Effect.fnUntraced(function* (chatId: string) {
      const work = [...works.values()].findLast(({ handle }) => handle.chatId === chatId);
      return work ?? chats[chatId] ?? (yield* notFound);
    }),
    started: (key: string) => works.get(key)?.handle,
    add: Effect.fnUntraced(function* (key: string, folder: string, chatId?: string) {
      const work: Work = {
        handle: { key, chatId: chatId ?? `chat-${works.size + 1}` },
        folder,
        requests: yield* makeFakeRequests(key),
        stop: Deferred.makeUnsafe(),
        ended: Deferred.makeUnsafe(),
      };
      works.set(key, work);
      return work;
    }),
    size: () => works.size,
  };
};

type Records = ReturnType<typeof makeRecords>;

// The files are saved before the step counts as ended, so a later step cannot get into them.
const finish = (parent: string, work: Work, end: StepEnd) =>
  savePointOf(parent, work.folder).pipe(
    Effect.map((files) => ({ end, files })),
    Effect.tap(() => work.requests.end),
    Deferred.into(work.ended),
  );

const savePoint = Effect.fnUntraced(function* (parent: string, records: Records, chatId: string) {
  const work = yield* records.byChat(chatId);
  if (typeof work === "string") return { chatId, files: yield* savePointOf(parent, work) };
  if (!(yield* Deferred.isDone(work.ended))) {
    const message = "The agent is still working in this chat.";
    return yield* new RunnerError({ why: "notNow", message });
  }
  return { chatId, files: (yield* Deferred.await(work.ended)).files };
});

const branchFrom = Effect.fnUntraced(function* (
  parent: string,
  records: Records,
  { chatId, files }: SavePoint,
  folder: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const work = yield* records.byChat(chatId);
  const wanted = yield* filesAt(files);
  yield* fs.makeDirectory(folder, { recursive: true }).pipe(
    Effect.andThen(readKeptFiles(folder)),
    Effect.flatMap((now) => putFiles(folder, changedNames(now, wanted), wanted)),
    Effect.mapError(folderProblem),
  );
  const copy = yield* records.add(`${chatId}/copy-${records.size() + 1}`, folder);
  // The chat may be at work again since the point was saved.
  const hasEnd = typeof work !== "string" && (yield* Deferred.isDone(work.ended));
  yield* finish(parent, copy, hasEnd ? (yield* Deferred.await(work.ended)).end : blank);
  return copy.handle;
});

const make = Effect.fnUntraced(function* (
  agent: FakeAgent,
  chats: Readonly<Record<string, string>>,
) {
  const scope = yield* Effect.scope;
  const fs = yield* FileSystem.FileSystem;
  const here = Effect.provideContext(yield* Effect.context<FileSystem.FileSystem | Path.Path>());
  const parent = yield* fs.makeTempDirectoryScoped({ prefix: "saved points é " });
  const oneByOne = Semaphore.makeUnsafe(1).withPermits(1);
  const records = makeRecords(chats);
  const { byKey } = records;

  return StepRunner.of({
    startStep: Effect.fnUntraced(function* (step) {
      const known = records.started(step.key);
      if (known !== undefined) return known;
      const work = yield* records.add(step.key, step.folder, step.chatId);
      yield* runAgent(agent, step, work.requests.chat).pipe(
        Effect.catchCause(() => Effect.succeed(crashed)),
        Effect.raceFirst(Deferred.await(work.stop).pipe(Effect.as(stopped))),
        Effect.flatMap((end) => finish(parent, work, end)),
        here,
        Effect.forkIn(scope),
      );
      return work.handle;
    }, oneByOne),
    waitForStep: Effect.fnUntraced(function* ({ key }) {
      return (yield* Deferred.await((yield* byKey(key)).ended)).end;
    }),
    requests: ({ key }) =>
      Stream.unwrap(byKey(key).pipe(Effect.map((work) => work.requests.requests))),
    answerRequest: Effect.fnUntraced(function* ({ step, requestId, allowed }) {
      yield* (yield* byKey(step.key)).requests.answer(requestId, allowed);
    }),
    stopStep: Effect.fnUntraced(function* ({ key }) {
      const work = yield* byKey(key);
      yield* Deferred.succeed(work.stop, undefined);
      yield* Deferred.await(work.ended);
    }),
    savePoint: ({ chatId }) => savePoint(parent, records, chatId).pipe(here),
    branchFrom: (point, folder) => branchFrom(parent, records, point, folder).pipe(here),
  });
});

/**
 * A runner without real agents, for tests. It passes the same suite as the real one. `chats` are
 * normal chats that were no step: the id of each, and the folder it worked in.
 */
export const layerFakeStepRunner = (
  agent: FakeAgent,
  chats: Readonly<Record<string, string>> = {},
) => Layer.effect(StepRunner, make(agent, chats));
