// Keeps the messages in Telegram as the work is: sends what is new, and changes what is decided.
import type { RunView, WorkView } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";

import { type BotProblem, isBotProblem, waitAfter } from "./bot.ts";
import { type Line, lookAgain } from "./line.ts";
import { sameShown, type Shown, withEnding } from "./message.ts";
import type { AllowedAccount, SentMessage } from "./store.ts";
import { finishedMessage } from "./finished.ts";
import { type Button, finishedOf, isFinished, type Waiting, waitingOf } from "./wanted.ts";

// How something ended that nobody decided in Telegram.
function endingOf(work: WorkView, { runId, event }: SentMessage): string {
  const run = work.runs.find((one) => one.runId === runId);
  if (!run || run.state === "done" || run.state === "ended") return "This run is over.";
  return event.startsWith("pause:")
    ? "The run goes on. It was decided in Combraton."
    : "This does not wait for you any more. Combraton shows what happened.";
}

const isSame = (
  message: Pick<SentMessage, "runId" | "event">,
  { runId, event }: Pick<Waiting, "runId" | "event">,
) => message.runId === runId && message.event === event;

// A refusal stays one however often we ask, so it counts as done. Everything else is tried again.
const unlessRefused = <A, E, R>(
  call: Effect.Effect<A, E | BotProblem, R>,
  onRefused: (status: number) => void = () => undefined,
) =>
  Effect.catchIf(
    call,
    (error): error is BotProblem => isBotProblem(error) && error.why === "refused",
    ({ status }) =>
      Effect.logWarning("Telegram refused a message", { status }).pipe(
        Effect.andThen(Effect.sync(() => onRefused(status))),
        Effect.as(null),
      ),
  );

const change = (
  { bot, store }: Line,
  message: SentMessage,
  to: { readonly shown: Shown; readonly buttons: readonly Button[]; readonly isEnd: boolean },
) =>
  unlessRefused(bot.change(message.accountId, message.messageId, to.shown, to.buttons)).pipe(
    Effect.andThen(store.changed(message, to.shown, !to.isEnd)),
  );

type NewMessage = Pick<Waiting, "runId" | "event" | "shown" | "buttons"> & {
  readonly workId: string;
};

// Telegram can be slow, so between two messages the person can remove an account or answer in the app.
const isStillRight = Effect.fnUntraced(function* (
  { store, works }: Line,
  accountId: string,
  message: NewMessage,
) {
  const work = works.get(message.workId);
  if (
    !isFinished(message.event) &&
    !(work && waitingOf(work).some((one) => isSame(message, one)))
  ) {
    return false;
  }
  return (yield* store.allowed).some((account) => account.accountId === accountId);
});

const send = Effect.fnUntraced(function* (line: Line, accountId: string, message: NewMessage) {
  const { bot, store, refused } = line;
  const { runId, event, shown, buttons } = message;
  const name = `${accountId} ${runId} ${event}`;
  if (refused.has(accountId) || refused.has(name)) return;
  if (!(yield* isStillRight(line, accountId, message))) return;
  const messageId = yield* unlessRefused(
    bot.send(accountId, shown, buttons),
    // 403 means that this account has blocked the bot.
    (status) => void refused.add(status === 403 ? accountId : name),
  );
  if (messageId === null) return;
  yield* store.addMessage({ ...message, accountId, messageId, canChange: !isFinished(event) });
});

// Shows new words and buttons, unless the message has come to its end while we waited for our turn.
const renew = Effect.fnUntraced(function* (line: Line, message: SentMessage, now: Waiting) {
  const latest = yield* line.store.messageAt(message.accountId, message.messageId);
  if (latest === null || latest.isOver || latest.ending !== null) return;
  yield* change(line, message, { ...now, isEnd: false });
});

// Brings the messages that are there to what is true now.
const changeOld = Effect.fnUntraced(function* (
  line: Line,
  work: WorkView,
  messages: readonly SentMessage[],
) {
  const waiting = waitingOf(work);
  for (const message of messages.filter(({ canChange }) => canChange)) {
    const now = waiting.find((one) => isSame(message, one));
    if (message.ending !== null || message.isOver || !now) {
      const shown = withEnding(message.shown, message.ending ?? endingOf(work, message));
      yield* line.oneAtATime.withPermit(change(line, message, { shown, buttons: [], isEnd: true }));
    } else if (!sameShown(now.shown, message.shown)) {
      yield* line.oneAtATime.withPermit(renew(line, message, now));
    }
  }
});

const tellFinished = Effect.fnUntraced(function* (
  line: Line,
  work: WorkView,
  run: RunView,
  accounts: readonly AllowedAccount[],
) {
  if (accounts.length === 0) return;
  const receipt = yield* line.calls
    .receipt({ runId: run.runId })
    .pipe(Effect.orElseSucceed(() => null));
  const shown = finishedMessage(work, run, receipt);
  const { runId } = run;
  const message = { workId: work.workId, runId, event: finishedOf(run), shown, buttons: [] };
  for (const { accountId } of accounts) {
    yield* line.oneAtATime.withPermit(send(line, accountId, message));
  }
});

const tellWork = Effect.fnUntraced(function* (line: Line, work: WorkView) {
  const accounts = yield* line.store.allowed;
  const messages = yield* line.store.messagesOf(work.workId);
  yield* changeOld(line, work, messages);
  const isTold = (accountId: string, event: Pick<Waiting, "runId" | "event">) =>
    messages.some((one) => one.accountId === accountId && !one.isOver && isSame(one, event));
  for (const one of waitingOf(work)) {
    for (const { accountId } of accounts) {
      if (isTold(accountId, one)) continue;
      yield* line.oneAtATime.withPermit(send(line, accountId, { ...one, workId: work.workId }));
    }
  }
  for (const run of work.runs.filter(({ state }) => state === "done")) {
    const event = { runId: run.runId, event: finishedOf(run) };
    const missing = accounts.filter(
      ({ accountId, allowedAt }) => (run.endedAt ?? "") > allowedAt && !isTold(accountId, event),
    );
    yield* tellFinished(line, work, run, missing);
  }
});

// Tells every work that has news. Gives the problem when one could not be told.
const tellAll = Effect.fnUntraced(function* (line: Line) {
  for (const workId of line.toTell) {
    const work = line.works.get(workId);
    line.toTell.delete(workId);
    if (!work) continue;
    const told = yield* Effect.result(tellWork(line, work));
    if (Result.isSuccess(told)) continue;
    line.toTell.add(workId);
    return told.failure;
  }
  return null;
});

/** Sends whenever there is news, until it is stopped. */
export const sendNews = (line: Line) =>
  Queue.take(line.bell).pipe(
    Effect.andThen(
      Effect.gen(function* () {
        for (let tries = 1; ; tries++) {
          const problem = yield* tellAll(line);
          if (problem === null) return;
          if (!isBotProblem(problem)) {
            yield* Effect.logWarning("A message for Telegram was not saved", { problem });
          }
          yield* Effect.sleep(isBotProblem(problem) ? waitAfter(problem, tries) : "30 seconds");
        }
      }),
    ),
    Effect.catchDefect((defect) => Effect.logError("A message for Telegram failed", { defect })),
    Effect.forever,
  );

// How long our server may need to go on after an answer. What still waits then waits a second time.
const settled = Duration.seconds(5);

/** Takes in how a piece of work is now. */
export const followWork = Effect.fnUntraced(function* (line: Line, work: WorkView) {
  line.works.set(work.workId, work);
  const waiting = waitingOf(work);
  const settledSince = DateTime.formatIso(DateTime.subtractDuration(yield* DateTime.now, settled));
  // Written down at once, also while Telegram cannot be reached: if the same thing happens a second
  // time in the meantime, it is news.
  for (const message of yield* line.store.messagesOf(work.workId)) {
    if (message.isOver || isFinished(message.event)) continue;
    const now = waiting.find((one) => isSame(message, one));
    const isAgain =
      now?.canRepeat && message.decidedAt !== null && message.decidedAt <= settledSince;
    if (!now || isAgain) yield* line.store.over(message);
  }
  yield* lookAgain(line, [work.workId]);
});

/**
 * Looks at a piece of work again once our server has gone on after an answer. When a run pauses again
 * for the same reason at once, it looks the same as before, and our server has no news to send.
 */
export const followLater = Effect.fnUntraced(
  function* (line: Line, workId: string) {
    yield* Effect.sleep(settled);
    const work = line.works.get(workId);
    if (work) yield* followWork(line, work);
  },
  Effect.catch((error) =>
    Effect.logWarning("A piece of work was not read for Telegram", { error }),
  ),
);
