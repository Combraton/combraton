import type { WorkView } from "@combraton/drawing/views";
import type * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";

import type { Bot } from "./bot.ts";
import type { TelegramCalls } from "./needs.ts";
import type { Store } from "./store.ts";

/** Everything that listening and sending share, for as long as one bot is connected. */
export interface Line {
  readonly bot: Bot;
  readonly store: Store;
  readonly calls: Context.Service.Shape<typeof TelegramCalls>;
  /** Tells the page that the list of accounts is another one. */
  readonly accountsChanged: Effect.Effect<void>;
  /** Keeps a tap from being read while the message it belongs to is still being written down. */
  readonly oneAtATime: Semaphore.Semaphore;
  /** All work as it is now. A piece is missing until the server has told us about it. */
  readonly works: Map<string, WorkView>;
  /** The work with news that Telegram may not have yet, and the bell for it. */
  readonly toTell: Set<string>;
  readonly bell: Queue.Queue<void>;
  /** What Telegram will not take, such as a message to somebody who blocked the bot. */
  readonly refused: Set<string>;
  /** The work that our server has told us about, also what is not in `works` yet. */
  readonly listed: Set<string>;
  /** Done as soon as all work that was there at the start is in `works`. */
  readonly knowsWorks: Deferred.Deferred<void>;
}

/** A new line to a bot. Nothing goes over it yet. */
export const makeLine = Effect.fn("combraton.telegram.makeLine")(function* (
  parts: Pick<Line, "bot" | "store" | "calls" | "accountsChanged">,
) {
  const line: Line = {
    ...parts,
    oneAtATime: yield* Semaphore.make(1),
    works: new Map(),
    listed: new Set(),
    toTell: new Set(),
    bell: yield* Queue.sliding<void>(1),
    refused: new Set(),
    knowsWorks: yield* Deferred.make<void>(),
  };
  return line;
});

/** Compares the messages about these pieces of work with how they are now, soon. */
export const lookAgain = ({ toTell, bell }: Line, workIds: Iterable<string>) =>
  Effect.suspend(() => {
    for (const workId of workIds) toTell.add(workId);
    return Queue.offer(bell, undefined);
  });
