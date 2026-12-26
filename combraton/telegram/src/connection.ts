// The connection to the bot, as long as one is connected: it listens, and it sends.
import {
  applyWorkUpdate,
  type TelegramView,
  type WorkUpdate,
  type WorkView,
} from "@combraton/drawing/views";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import { type BotProblem, waitAfter } from "./bot.ts";
import { takeUpdate } from "./incoming.ts";
import type { Line } from "./line.ts";
import { saysOnlyDoing } from "./only-doing.ts";
import { followWork, sendNews } from "./outbox.ts";
import { numberIsGoodFor } from "./store.ts";

/** How the connection is, without the accounts. */
export type ConnectionState = Omit<TelegramView, "accounts">;

type Show = (state: ConnectionState) => Effect.Effect<void>;

/** What went wrong, and what the person can do or need not do. */
export function sentenceFor({ why, retryAfter }: BotProblem): string {
  switch (why) {
    case "keyRefused":
      return "Telegram does not know the key of your bot any more. Get the key from BotFather and enter it again.";
    case "usedElsewhere":
      return "Another program uses this bot. Stop it there, or make a new bot for Combraton.";
    case "tooMany":
      return `Telegram asks us to wait ${Math.max(1, Math.ceil(retryAfter))} seconds. Then it goes on by itself.`;
    default:
      return "Telegram cannot be reached. Combraton tries again by itself.";
  }
}

const stateFor = ({ why }: BotProblem): TelegramView["state"] =>
  why === "keyRefused" || why === "usedElsewhere" ? "refused" : "noAnswer";

// How long Telegram may keep a question open when nothing comes in.
const longSeconds = 50;

// Asks once for what came in, and takes it in. Gives the number to ask from the next time.
const listenOnce = Effect.fnUntraced(function* (line: Line, next: number | null, seconds: number) {
  const askedAt = yield* Clock.currentTimeMillis;
  const updates = yield* line.bot.updates(next, seconds);
  // Whatever stands between us and Telegram, an empty answer that comes too early must not lead to
  // one question after the other.
  const took = (yield* Clock.currentTimeMillis) - askedAt;
  if (seconds > 0 && updates.length === 0 && took < 1000) yield* Effect.sleep("1 second");
  let after = next;
  for (const update of updates) {
    if (after !== null && update.update_id < after) continue;
    yield* takeUpdate(line, update);
    after = update.update_id + 1;
  }
  return after;
});

/** Listens until Telegram refuses the key. After any other problem it goes on by itself. */
const listen = Effect.fnUntraced(function* (line: Line, show: Show) {
  yield* Effect.timeoutOption(Deferred.await(line.knowsWorks), "10 seconds");
  let botName: string | null = null;
  let next = yield* line.store.nextUpdate;
  let nextIsFrom = yield* Clock.currentTimeMillis;
  let problems = 0;
  while (true) {
    const now = yield* Clock.currentTimeMillis;
    if (now - nextIsFrom > numberIsGoodFor) next = null;
    // The first question, and the first one after a problem, has a quick answer. So the person sees
    // soon that all is well.
    const isFirst = botName === null || problems > 0;
    const heard: Result.Result<number | null, BotProblem> = yield* Effect.result(
      Effect.gen(function* () {
        botName ??= yield* line.bot.name;
        return yield* listenOnce(line, next, isFirst ? 0 : longSeconds);
      }),
    );
    if (Result.isFailure(heard)) {
      const problem = heard.failure;
      yield* show({ state: stateFor(problem), botName, problem: sentenceFor(problem) });
      if (problem.why === "keyRefused") return;
      yield* Effect.sleep(waitAfter(problem, ++problems));
      continue;
    }
    if (isFirst) yield* show({ state: "on", botName, problem: null });
    problems = 0;
    if (heard.success !== next) nextIsFrom = yield* Clock.currentTimeMillis;
    next = heard.success;
  }
});

const untilItWorks = Schedule.spaced("30 seconds");

const oneWork = ({ calls }: Line, workId: string): Stream.Stream<WorkView> =>
  Stream.suspend(() => calls.watchWork({ workId })).pipe(
    Stream.retry(untilItWorks),
    Stream.orDie,
    Stream.mapAccum(
      (): WorkView | null => null,
      (work, update: WorkUpdate) => {
        const next = applyWorkUpdate(work, update);
        return [next, next === null || saysOnlyDoing(work, update) ? [] : [next]] as const;
      },
    ),
  );

/** Every piece of work that is not in the archive, each time that something in it changes. */
const allWork = (line: Line, onList: Effect.Effect<void>): Stream.Stream<WorkView> => {
  const known = line.listed;
  return Stream.suspend(() => line.calls.watchAllWork({})).pipe(
    Stream.retry(untilItWorks),
    Stream.orDie,
    Stream.map((update) => {
      const rows = update.type === "whole" ? update.rows : [update.row];
      const more = rows.filter(({ workId, archived }) => !archived && !known.has(workId));
      for (const { workId } of more) known.add(workId);
      return more;
    }),
    // Also a list without any work is one.
    Stream.tap(() => onList),
    Stream.flattenIterable,
    Stream.flatMap(({ workId }) => oneWork(line, workId), { concurrency: "unbounded" }),
  );
};

const followAll = (line: Line) => {
  // Before that, a tap would find no work and be lost.
  const seeWhetherAll = Effect.suspend(() =>
    [...line.listed].every((workId) => line.works.has(workId))
      ? Effect.asVoid(Deferred.succeed(line.knowsWorks, undefined))
      : Effect.void,
  );
  return Stream.runForEach(allWork(line, seeWhetherAll), (work) =>
    followWork(line, work).pipe(
      Effect.catch((error) =>
        Effect.logWarning("A piece of work was not read for Telegram", { error }),
      ),
      Effect.andThen(seeWhetherAll),
    ),
  );
};

/** Listens and sends, until Telegram refuses the key or it is stopped. */
export const keepConnected = (line: Line, show: Show) =>
  Effect.raceFirst(
    listen(line, show),
    Effect.all([sendNews(line), Effect.andThen(followAll(line), Effect.never)], {
      concurrency: "unbounded",
      discard: true,
    }),
  );
