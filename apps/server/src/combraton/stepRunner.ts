import {
  emptyEnd,
  RunFolders,
  RunnerError,
  type SavePoint,
  type StartStep,
  type StepEnd,
  type StepHandle,
  StepRunner,
} from "@combraton/runner";
import { CommandId, type RunId, ThreadId } from "@combraton-base/contracts";
import { withoutRoutineSpans } from "@combraton-base/shared/observability";
import type * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type * as ProjectService from "../project/ProjectService.ts";
import * as ThreadWorkspace from "../project/ThreadWorkspaceService.ts";
import type * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import type * as ServerSettings from "../serverSettings.ts";
import { modelFor } from "./stepAgents.ts";
import {
  cannot,
  chatOf,
  namesOf,
  savedFilesOf,
  turnsOf,
  waitForSavedFiles,
  waitForTurn,
} from "./stepChats.ts";
import { answerRequest, requestsOf } from "./stepRequests.ts";
import { RunProjects } from "./runProjects.ts";
import { answerSchema, endOfTurn, kindOf, stoppedEnd } from "./stepEnd.ts";

const COPY = "copy/";
const byTheApp = { createdBy: "system", creationSource: "server" } as const;
const askAgain = (key: string) => `${key}/result`;
const ASK_AGAIN =
  "You ended without handing back the result of this step. Hand it back now, as you were asked to at the start. Do no more work.";

/** The steps that were stopped since the app started. What their agents still say does not count. */
type Stopped = Set<string>;

const startStep = Effect.fn("stepRunner.startStep")(function* (step: StartStep) {
  const names = yield* namesOf(step.key);
  const projectId = yield* (yield* RunProjects).of(step.folder);
  const message = { messageId: names.messageId, text: step.brief, attachments: [] };
  const outputSchema = answerSchema(step.kind);
  const { chatId } = step;
  if (chatId !== undefined) {
    const known = (yield* turnsOf(chatId)).some((turn) => turn.userMessageId === names.messageId);
    if (known) return { key: step.key, chatId };
    const modelSelection = yield* modelFor({ ...step, projectId });
    yield* (yield* ThreadManagement.ThreadManagementService)
      .sendToThread({
        ...message,
        ...byTheApp,
        projectId: (yield* chatOf(chatId)).projectId,
        commandId: names.commandId,
        threadId: ThreadId.make(chatId),
        modelSelection,
        mode: "queue",
        outputSchema,
      })
      .pipe(Effect.mapError(cannot("The agent could not be asked to go on.")));
    return { key: step.key, chatId };
  }
  const launched = yield* (yield* ThreadLaunch.ThreadLaunchService)
    .launch({
      ...byTheApp,
      commandId: names.commandId,
      threadId: names.chatId,
      projectId,
      title: step.title,
      titleRenamed: true,
      modelSelection: yield* modelFor({ ...step, projectId }),
      // It asks only for what the agent itself finds risky.
      runtimeMode: "auto",
      interactionMode: "default",
      workspaceStrategy: { type: "existing_worktree", worktreePath: step.folder },
      initialMessage: { ...message, outputSchema },
    })
    .pipe(Effect.mapError(cannot("The agent could not be started.")));
  return { key: step.key, chatId: launched.threadId };
});

/** The turn that a key started in its chat, or `undefined`. */
const turnOf = Effect.fnUntraced(function* (chatId: string, key: string) {
  const { messageId } = yield* namesOf(key);
  return (yield* turnsOf(chatId)).find((turn) => turn.userMessageId === messageId);
});

const startedTurn = Effect.fnUntraced(function* ({ key, chatId }: StepHandle) {
  const turn = yield* turnOf(chatId, key);
  if (turn !== undefined) return turn;
  const message = "This step never started in its chat.";
  return yield* new RunnerError({ why: "notFound", message });
});

/** Asks the agent once more for the result, in the same chat, and waits for that. */
const askForResult = Effect.fnUntraced(function* (step: StepHandle, asked: StartStep["kind"]) {
  const names = yield* namesOf(askAgain(step.key));
  const sent = yield* (yield* ThreadManagement.ThreadManagementService)
    .sendToThread({
      ...byTheApp,
      projectId: (yield* chatOf(step.chatId)).projectId,
      commandId: names.commandId,
      threadId: ThreadId.make(step.chatId),
      messageId: names.messageId,
      text: ASK_AGAIN,
      attachments: [],
      mode: "queue",
      outputSchema: answerSchema(asked),
    })
    .pipe(Effect.mapError(cannot("The agent could not be asked for the result.")));
  return yield* waitForTurn(sent.run);
});

const changedIn = Effect.fnUntraced(function* (chatId: string, first: number, last: number) {
  const turns = (yield* turnsOf(chatId)).filter(
    ({ ordinal }) => ordinal >= first && ordinal <= last,
  );
  const saved = yield* savedFilesOf(chatId, turns);
  return [...new Set(saved.flatMap(({ files }) => files.map(({ path }) => path)))].toSorted();
});

const waitForStep = Effect.fn("stepRunner.waitForStep")(function* (
  step: StepHandle,
  stopped: Stopped,
): Effect.fn.Return<StepEnd, RunnerError, Needs> {
  // A copied chat did nothing itself yet.
  if (step.key.startsWith(COPY)) return emptyEnd;
  const first = yield* startedTurn(step);
  let last = yield* waitForTurn(first);
  let end = yield* endOfTurn(last);
  if (end.why === "noResult" && !stopped.has(step.key)) {
    last = yield* askForResult(step, kindOf(first));
    const again = yield* endOfTurn(last);
    end = { ...again, said: [end.said, again.said].filter((text) => text !== "").join("\n\n") };
  }
  const changedFiles = yield* changedIn(step.chatId, first.ordinal, last.ordinal);
  return { ...(stopped.has(step.key) ? stoppedEnd : end), changedFiles };
});

const stopStep = Effect.fn("stepRunner.stopStep")(function* (step: StepHandle, stopped: Stopped) {
  if (step.key.startsWith(COPY)) return;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { projectId } = yield* chatOf(step.chatId);
  const turn = (yield* turnOf(step.chatId, askAgain(step.key))) ?? (yield* startedTurn(step));
  const about = { projectId, threadId: turn.threadId, runId: turn.id };
  const bytes = yield* (yield* SecureRandom.SecureRandom).randomBytes(8);
  const asked = yield* threads
    .interruptThread({
      ...about,
      commandId: CommandId.make(`drawing-stop:${Hex.encode(bytes)}`),
      reason: "The step was stopped",
      followRestart: true,
    })
    .pipe(Effect.mapError(cannot("The agent could not be stopped.")));
  if (asked.type !== "interrupt_requested") return;
  stopped.add(step.key);
  yield* threads
    .waitForThread({ ...about, timeoutMs: Duration.toMillis("30 seconds") })
    .pipe(Effect.mapError(cannot("The agent could not be stopped.")));
});

const savePoint = Effect.fn("stepRunner.savePoint")(function* (chatId: string) {
  const folder = (yield* chatOf(chatId)).worktreePath;
  if (folder === null) {
    const message = "This chat has no folder of its own to save.";
    return yield* new RunnerError({ why: "notNow", message });
  }
  const turns = yield* turnsOf(chatId);
  const saved = (yield* savedFilesOf(chatId, turns)).at(-1);
  if (saved !== undefined) return { chatId, files: { folder, ref: saved.ref } };
  return { chatId, files: yield* (yield* RunFolders).save(folder) };
});

/** The turn after which a point was saved. Its files name it; otherwise it is the last that ended. */
const turnAt = Effect.fnUntraced(function* ({ chatId, files }: SavePoint) {
  const turns = yield* turnsOf(chatId);
  const saved = yield* savedFilesOf(chatId, turns);
  const named = saved.find(({ ref }) => ref === files.ref)?.runId;
  const ended = turns.findLast(({ completedAt }) => completedAt !== null)?.id;
  const runId: RunId | null | undefined = named ?? ended;
  if (runId != null) return runId;
  const message = "There is no conversation in this chat to copy.";
  return yield* new RunnerError({ why: "notNow", message });
});

const branchFrom = Effect.fn("stepRunner.branchFrom")(function* (point: SavePoint, folder: string) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const runId = yield* turnAt(point);
  const name = Hex.encode(yield* (yield* SecureRandom.SecureRandom).randomBytes(16));
  const copy = ThreadId.make(`drawing-copy:${name}`);
  const cannotCopy = cannot("The earlier chat could not be copied.");
  yield* threads
    .dispatch({
      type: "thread.fork",
      ...byTheApp,
      commandId: CommandId.make(`drawing-copy:${name}`),
      sourceThreadId: ThreadId.make(point.chatId),
      targetThreadId: copy,
      sourcePoint: { type: "run", runId },
    })
    .pipe(Effect.mapError(cannotCopy));
  // Nothing is sent before the copy works in its new folder: it would write into the old one.
  yield* (yield* ThreadWorkspace.ThreadWorkspaceService)
    .moveWorkspace({ threadId: copy, target: { type: "directory", path: folder } })
    .pipe(
      Effect.mapError(cannotCopy),
      Effect.onError(() =>
        threads
          .dispatch({
            type: "thread.delete",
            commandId: CommandId.make(`drawing-copy-remove:${name}`),
            threadId: copy,
          })
          .pipe(Effect.ignore),
      ),
    );
  yield* waitForSavedFiles(copy);
  return { key: `${COPY}${name}`, chatId: copy };
});

type Needs =
  | Digest.Digest
  | ProjectService.ProjectService
  | ProviderRegistry.ProviderRegistry
  | RunFolders
  | SecureRandom.SecureRandom
  | ServerSettings.ServerSettingsService
  | RunProjects
  | ThreadLaunch.ThreadLaunchService
  | ThreadManagement.ThreadManagementService
  | ThreadWorkspace.ThreadWorkspaceService;

/** Runs each step as a normal chat of the app, so the person can open it and write in it. */
export const layerStepRunner = Layer.effect(
  StepRunner,
  Effect.gen(function* () {
    const context = yield* Effect.context<Needs>();
    // The engine marks its own work as routine. What the agents do is not.
    const here = flow(withoutRoutineSpans, Effect.provideContext(context));
    const stopped: Stopped = new Set();
    const answered = new Set<string>();
    const wait = (step: StepHandle) => waitForStep(step, stopped);
    return StepRunner.of({
      startStep: flow(startStep, here),
      waitForStep: flow(wait, here),
      requests: (step) =>
        requestsOf(step.chatId, answered).pipe(
          Stream.interruptWhen(Effect.ignore(wait(step))),
          Stream.provideContext(context),
        ),
      answerRequest: flow((to) => answerRequest(to, answered), here),
      stopStep: flow((step: StepHandle) => stopStep(step, stopped), here),
      savePoint: flow(({ chatId }: { readonly chatId: string }) => savePoint(chatId), here),
      branchFrom: flow(branchFrom, here),
    });
  }),
);
