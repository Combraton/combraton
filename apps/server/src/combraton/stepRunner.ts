import {
  emptyEnd,
  RunFolders,
  RunnerError,
  type ChatPoint,
  type StartStep,
  type StepEnd,
  type StepHandle,
  StepRunner,
  stoppedEnd,
} from "@combraton/runner";
import {
  CommandId,
  type OrchestrationV2Run,
  ProjectId,
  RunId,
  ThreadId,
} from "@combraton-base/contracts";
import { withoutRoutineSpans } from "@combraton-base/shared/observability";
import type * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import type * as CheckpointStore from "../checkpointing/CheckpointStore.ts";
import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import type * as ProjectService from "../project/ProjectService.ts";
import * as ThreadWorkspace from "../project/ThreadWorkspaceService.ts";
import type * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import type * as ServerSettings from "../serverSettings.ts";
import { modelFor, startedStep } from "./stepAgents.ts";
import type { Answers } from "./stepAnswers.ts";
import { cannot, chatOf, namesOf, turnsOf, waitForSavedFiles, waitForTurn } from "./stepChats.ts";
import { changedIn, keepStart } from "./stepFiles.ts";
import { answerQuestion } from "./stepQuestion.ts";
import { answerRequest, requestsOf } from "./stepRequests.ts";
import { answerSchema, endBeforeWork, endOfTurn, kindOf, otherModelOf } from "./stepEnd.ts";
import { personSaidIn } from "./stepWords.ts";

const COPY = "copy/";
const byTheApp = { createdBy: "system", creationSource: "server" } as const;
const askAgain = (key: string) => `${key}/result`;
const ASK_AGAIN =
  "You ended without handing back the result of this step. Hand it back now, as you were asked to at the start. Do no more work.";

/** The steps that were stopped since the app started. What their agents still say does not count. */
type Stopped = Set<string>;

const startStep = Effect.fn("stepRunner.startStep")(function* (step: StartStep) {
  const names = yield* namesOf(step.key);
  const projectId = ProjectId.make(step.projectId);
  const message = { messageId: names.messageId, text: step.brief, attachments: [] };
  const outputSchema = answerSchema(step.kind);
  const { chatId } = step;
  if (chatId !== undefined) {
    const chat = yield* chatOf(chatId);
    const known = (yield* turnsOf(chatId)).some((turn) => turn.userMessageId === names.messageId);
    if (known) return yield* startedStep(step.key, chatId, names.messageId);
    const modelSelection = yield* modelFor({ ...step, projectId });
    yield* keepStart(step.key, step.folder);
    yield* (yield* ThreadManagement.ThreadManagementService)
      .sendToThread({
        ...message,
        ...byTheApp,
        projectId: chat.projectId,
        commandId: names.commandId,
        threadId: ThreadId.make(chatId),
        modelSelection,
        mode: "queue",
        outputSchema,
      })
      .pipe(Effect.mapError(cannot("The agent could not be asked to go on.")));
    return yield* startedStep(step.key, chatId, names.messageId);
  }
  const modelSelection = yield* modelFor({ ...step, projectId });
  yield* keepStart(step.key, step.folder);
  const launched = yield* (yield* ThreadLaunch.ThreadLaunchService)
    .launch({
      ...byTheApp,
      commandId: names.commandId,
      threadId: names.chatId,
      projectId,
      title: step.title,
      titleRenamed: true,
      modelSelection,
      // It asks only for what the agent itself finds risky.
      runtimeMode: "auto",
      interactionMode: "default",
      workspaceStrategy: { type: "existing_worktree", worktreePath: step.folder },
      initialMessage: { ...message, outputSchema },
    })
    .pipe(Effect.mapError(cannot("The agent could not be started.")));
  return yield* startedStep(step.key, launched.threadId, names.messageId);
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

/** Stops a turn, also one that the app is about to go on with after a restart. */
const stopTurn = Effect.fn("stepRunner.stopTurn")(function* (
  turn: OrchestrationV2Run,
  reason: string,
  onAsked: () => void = () => undefined,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { projectId } = yield* chatOf(turn.threadId);
  const about = { projectId, threadId: turn.threadId, runId: turn.id };
  const bytes = yield* (yield* SecureRandom.SecureRandom).randomBytes(8);
  const commandId = CommandId.make(`drawing-stop:${Hex.encode(bytes)}`);
  const cannotStop = Effect.mapError(cannot("The agent could not be stopped."));
  const asked = yield* threads
    .interruptThread({ ...about, commandId, reason, followRestart: true })
    .pipe(cannotStop);
  if (asked.type !== "interrupt_requested") return;
  onAsked();
  yield* threads
    .waitForThread({ ...about, timeoutMs: Duration.toMillis("30 seconds") })
    .pipe(cannotStop);
});

const wordsOfPerson = Effect.fnUntraced(function* (
  first: OrchestrationV2Run,
  last: OrchestrationV2Run,
) {
  const personSaid = yield* personSaidIn(first, last);
  return personSaid.length === 0 ? {} : { personSaid };
});

const waitForStep = Effect.fn("stepRunner.waitForStep")(function* (
  step: StepHandle,
  stopped: Stopped,
): Effect.fn.Return<StepEnd, RunnerError, Needs> {
  // A copied chat did nothing itself yet.
  if (step.key.startsWith(COPY)) return emptyEnd;
  const first = yield* startedTurn(step);
  const early = yield* endBeforeWork(first);
  if (early !== null) {
    yield* stopTurn(first, "The agent may not know its step");
    return { ...early, ...(yield* wordsOfPerson(first, first)) };
  }
  let last = yield* waitForTurn(first);
  let end = yield* endOfTurn(last);
  if (end.why === "noResult" && !stopped.has(step.key)) {
    last = yield* askForResult(step, kindOf(first));
    const again = yield* endOfTurn(last);
    end = { ...again, said: [end.said, again.said].filter((text) => text !== "").join("\n\n") };
  }
  const changedFiles = yield* changedIn(step, first.ordinal, last.ordinal);
  const words = yield* wordsOfPerson(first, last);
  const other = yield* otherModelOf(last);
  return { ...(stopped.has(step.key) ? stoppedEnd : end), changedFiles, ...words, ...other };
});

const stopStep = Effect.fn("stepRunner.stopStep")(function* (step: StepHandle, stopped: Stopped) {
  if (step.key.startsWith(COPY)) return;
  const turn = (yield* turnOf(step.chatId, askAgain(step.key))) ?? (yield* startedTurn(step));
  // Marked before its end is known, because `waitForStep` reads it then.
  yield* stopTurn(turn, "The step was stopped", () => stopped.add(step.key));
});

const savePoint = Effect.fn("stepRunner.savePoint")(function* (chatId: string) {
  yield* chatOf(chatId);
  const turn = (yield* turnsOf(chatId)).findLast(({ completedAt }) => completedAt !== null)?.id;
  return turn === undefined ? { chatId } : { chatId, turn };
});

const turnAt = Effect.fnUntraced(function* (point: ChatPoint) {
  const { turn } = point.turn === undefined ? yield* savePoint(point.chatId) : point;
  if (turn !== undefined) return RunId.make(turn);
  const message = "There is no conversation in this chat to copy.";
  return yield* new RunnerError({ why: "notNow", message });
});

/** A copy has the modes of its chat, and in a chat that only plans no step could change a file. */
const letWork = Effect.fnUntraced(function* (threadId: ThreadId) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads.dispatch({
    type: "thread.runtime-mode.set",
    commandId: CommandId.make(`${threadId}:runtime`),
    threadId,
    runtimeMode: "auto",
  });
  yield* threads.dispatch({
    type: "thread.interaction-mode.set",
    commandId: CommandId.make(`${threadId}:interaction`),
    threadId,
    interactionMode: "default",
  });
});

const branchFrom = Effect.fn("stepRunner.branchFrom")(function* (
  point: ChatPoint,
  folder: string,
  key: string,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* chatOf(point.chatId);
  const { copyId: copy } = yield* namesOf(`${COPY}${key}`);
  const cannotCopy = cannot("The earlier chat could not be copied.");
  const isThere = (yield* threads.getThreadShell(copy).pipe(Effect.mapError(cannotCopy))) !== null;
  if (!isThere) {
    yield* threads
      .dispatch({
        type: "thread.fork",
        ...byTheApp,
        commandId: CommandId.make(copy),
        sourceThreadId: ThreadId.make(point.chatId),
        targetThreadId: copy,
        sourcePoint: { type: "run", runId: yield* turnAt(point) },
      })
      .pipe(Effect.mapError(cannotCopy));
  }
  yield* letWork(copy).pipe(Effect.mapError(cannotCopy));
  // Nothing is sent before the copy works in its new folder: it would write into the old one. One
  // that could not move stays, because its name is used up. Asking again moves it.
  if ((yield* chatOf(copy)).worktreePath !== folder) {
    yield* (yield* ThreadWorkspace.ThreadWorkspaceService)
      .moveWorkspace({ threadId: copy, target: { type: "directory", path: folder } })
      .pipe(Effect.mapError(cannotCopy));
  }
  yield* waitForSavedFiles(copy);
  return { key: `${COPY}${key}`, chatId: copy };
});

type Needs =
  | CheckpointStore.CheckpointStore
  | Digest.Digest
  | ProjectService.ProjectService
  | ProviderRegistry.ProviderRegistry
  | RunFolders
  | SecureRandom.SecureRandom
  | ServerSettings.ServerSettingsService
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
    const answered: Answers = new Map();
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
      answerQuestion: flow((to) => answerQuestion(to, answered), here),
      stopStep: flow((step: StepHandle) => stopStep(step, stopped), here),
      savePoint: flow(({ chatId }: { readonly chatId: string }) => savePoint(chatId), here),
      branchFrom: flow(branchFrom, here),
    });
  }),
);
