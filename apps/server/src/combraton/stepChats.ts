// What a step needs to know about its chat, read from the app's own records.
import { RunnerError } from "@combraton/runner";
import { CommandId, MessageId, type OrchestrationV2Run, ThreadId } from "@combraton-base/contracts";
import * as Digest from "effect/crypto/Digest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as Schedule from "effect/Schedule";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { isWorkflowChat } from "./workflowChatIds.ts";

// A turn can run for hours. Each look has an end, so a wait that missed its event looks again.
const LOOK = Duration.toMillis(Duration.minutes(10));
const SAVING = Schedule.max([Schedule.spaced("100 millis"), Schedule.recurs(600)]);

/** Says what could not be done in one sentence, and keeps the cause for the log. */
export const cannot = (message: string) => (cause: unknown) =>
  new RunnerError({ why: "failed", message, cause });

const OURS = "drawing:";
const OUR_COPY = "drawing-copy:";
/**
 * Whether Combraton itself began this chat, for a step, for an agent that draws or about a workflow.
 * Every name that `namesOf` gives to a chat must be known here, because what only a person may do there
 * hangs on it.
 */
export const isOurChat = (chatId: string): boolean =>
  isWorkflowChat(chatId) || [OURS, OUR_COPY].some((ours) => chatId.startsWith(ours));

/**
 * The names of what a key starts. They come from the key alone, so asking for the same work again
 * after a crash finds what was started already.
 */
export const namesOf = Effect.fn("stepRunner.namesOf")(function* (key: string) {
  const digest = yield* Digest.Digest;
  const bytes = yield* digest
    .digest(Digest.sha256, new TextEncoder().encode(key))
    .pipe(Effect.mapError(cannot("The step could not be given a name.")));
  const hash = Hex.encode(bytes);
  const name = `${OURS}${hash}`;
  return {
    hash,
    chatId: ThreadId.make(name),
    /** The copy of an earlier chat, in which a second path goes on. */
    copyId: ThreadId.make(`${OUR_COPY}${hash}`),
    commandId: CommandId.make(name),
    messageId: MessageId.make(name),
  };
});

/** A chat as the app shows it, or an error when it was deleted. */
export const chatOf = Effect.fn("stepRunner.chatOf")(function* (chatId: string) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const chat = yield* threads
    .getThreadShell(ThreadId.make(chatId))
    .pipe(Effect.mapError(cannot("The chat of this step could not be read.")));
  if (chat !== null && chat.deletedAt === null) return chat;
  const message = "The chat of this step was deleted.";
  return yield* new RunnerError({ why: "notFound", message });
});

/** The turns of a chat, oldest first. */
export const turnsOf = Effect.fn("stepRunner.turnsOf")(function* (chatId: string) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { runs } = yield* threads
    .getThreadRecords(ThreadId.make(chatId), ["runs"])
    .pipe(Effect.mapError(cannot("The chat of this step could not be read.")));
  return runs.toSorted((a, b) => a.ordinal - b.ordinal);
});

/**
 * Waits for a turn to end. A turn that a restart of the app cut off goes on as another one, and
 * so does one whose agent waits for a command it left running. The last of them is the end.
 */
export const waitForTurn = Effect.fn("stepRunner.waitForTurn")(function* (
  turn: OrchestrationV2Run,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { projectId } = yield* chatOf(turn.threadId);
  const look = (more: { readonly untilDelegatedWorkSettled?: boolean }) =>
    threads
      .waitForThread({
        projectId,
        threadId: turn.threadId,
        runId: turn.id,
        timeoutMs: LOOK,
        ...more,
      })
      .pipe(
        Effect.repeat({ while: ({ timedOut }) => timedOut }),
        Effect.mapError(cannot("The agent could not be waited for.")),
      );
  let first = (yield* look({})).run ?? turn;
  // The app reads the turns before it asks whether one goes on. When the new turn begins between the
  // two, the cut off one looks like the last. A second look finds the new one, which is saved by then.
  if (first.status === "cancelled") first = (yield* look({})).run ?? first;
  if (first.status !== "completed" || first.output !== undefined) return first;
  const last = yield* look({ untilDelegatedWorkSettled: true });
  if (last.run?.output !== undefined) return last.run;
  return last.resultRun ?? last.run ?? first;
});

/** Waits until the app has saved the files as they were after the last turn of a chat. */
export const waitForSavedFiles = Effect.fn("stepRunner.waitForSavedFiles")(function* (
  chatId: string,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* threads
    .hasUnsettledCheckpointCapture(ThreadId.make(chatId))
    .pipe(
      Effect.repeat({ while: (saving) => saving, schedule: SAVING }),
      Effect.mapError(cannot("The files of this step could not be saved.")),
    );
});

/** The saved files of these turns, oldest first. */
export const savedFilesOf = Effect.fn("stepRunner.savedFilesOf")(function* (
  chatId: string,
  turns: readonly OrchestrationV2Run[],
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  yield* waitForSavedFiles(chatId);
  const ids = new Set(turns.map(({ id }) => id));
  const { checkpoints } = yield* threads
    .getThreadRecords(ThreadId.make(chatId), ["checkpoints"])
    .pipe(Effect.mapError(cannot("The saved files of this step could not be read.")));
  return checkpoints
    .filter(({ runId, status }) => status === "ready" && runId !== null && ids.has(runId))
    .toSorted((a, b) => (a.appRunOrdinal ?? 0) - (b.appRunOrdinal ?? 0));
});
