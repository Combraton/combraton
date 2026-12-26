import {
  type CallAnswer,
  CallError,
  type CallInput,
  type TelegramView,
} from "@combraton/drawing/views";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import { flow, identity } from "effect/Function";
import { HttpClient } from "effect/http";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { makeBot } from "./bot.ts";
import { type ConnectionState, keepConnected, sentenceFor } from "./connection.ts";
import { welcome } from "./incoming.ts";
import { type Line, lookAgain, makeLine } from "./line.ts";
import { BotKeyPlace, TelegramCalls } from "./needs.ts";
import { makeStore } from "./store.ts";

type Answers<Name extends "connectTelegram" | "allowTelegramAccount" | "disconnectTelegram"> = (
  input: CallInput<Name>,
) => Effect.Effect<CallAnswer<Name>, CallError>;

/** The four calls of the page about Telegram. Everything else happens by itself. */
export class Telegram extends Context.Service<
  Telegram,
  {
    readonly watchTelegram: () => Stream.Stream<TelegramView, CallError>;
    readonly connectTelegram: Answers<"connectTelegram">;
    readonly allowTelegramAccount: Answers<"allowTelegramAccount">;
    readonly disconnectTelegram: Answers<"disconnectTelegram">;
  }
>()("@combraton/telegram/telegram") {}

const off: ConnectionState = { state: "off", botName: null, problem: null };

const broken = "Something went wrong. Start Combraton again.";

// The number of the bot, a colon and a secret. It becomes a part of an address, so nothing else fits.
const wholeKey = /^(\d{1,20}):[\w-]{30,100}$/;
const botOf = (key: Redacted.Redacted) => wholeKey.exec(Redacted.value(key))?.[1];

const callProblem = (reason: CallError["reason"], message: string, nextAction: string) =>
  new CallError({ reason, message, nextAction });

const wrongKey = (message: string) =>
  callProblem("wrongInput", message, "Copy the whole key from BotFather and enter it again.");

const orSay =
  (message: string) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    work.pipe(
      Effect.tapError((error) => Effect.logError(message, { error })),
      Effect.mapError(() =>
        callProblem("failed", message, "Try again. If it fails again, start Combraton again."),
      ),
    );

/** What stays when a bot is connected and disconnected. */
const makeOffice = Effect.gen(function* () {
  const store = yield* makeStore;
  const view = yield* SubscriptionRef.make<TelegramView>({ ...off, accounts: [] });
  const office = {
    store,
    view,
    keys: yield* BotKeyPlace,
    calls: yield* TelegramCalls,
    client: yield* HttpClient.HttpClient,
    connection: yield* FiberHandle.make(),
    line: yield* Ref.make<Line | null>(null),
    show: (state: ConnectionState) =>
      SubscriptionRef.update(view, ({ accounts }) => ({ ...state, accounts })),
    accountsChanged: store.accounts.pipe(
      Effect.flatMap((accounts) => SubscriptionRef.update(view, (all) => ({ ...all, accounts }))),
      Effect.catch((error) => Effect.logWarning("The Telegram accounts are not read", { error })),
    ),
  };
  return office;
});
type Office = Effect.Success<typeof makeOffice>;

const stop = ({ line, connection }: Office) =>
  Effect.andThen(Ref.set(line, null), FiberHandle.clear(connection));

/** Connects with the key that is saved, or stays off when there is none. */
const start = Effect.fnUntraced(
  function* (office: Office) {
    const { store, calls, client, show, accountsChanged } = office;
    yield* stop(office);
    yield* accountsChanged;
    const key = yield* office.keys.read;
    if (key === null) return yield* show(off);
    yield* show({ ...off, state: "connecting" });
    const line = yield* makeLine({ bot: makeBot(client, key), store, calls, accountsChanged });
    yield* Ref.set(office.line, line);
    yield* FiberHandle.run(
      office.connection,
      keepConnected(line, show).pipe(
        Effect.tapCause((cause) => Effect.logError("The connection to Telegram ended", { cause })),
        Effect.catch(() => show({ ...off, state: "noAnswer", problem: broken })),
      ),
    );
  },
  (work, { show }) =>
    Effect.catch(work, () =>
      show({ ...off, state: "refused", problem: "The key cannot be read. Enter it again." }),
    ),
);

const connectBot = Effect.fn("Telegram.connect")(function* (office: Office, words: string) {
  const { keys, store } = office;
  const key = Redacted.make(words.trim());
  if (botOf(key) === undefined) return yield* wrongKey("This is not the key of a bot.");
  yield* makeBot(office.client, key).name.pipe(
    Effect.tapError(({ why, status }) =>
      Effect.logWarning("A new key for Telegram was not taken", { why, status }),
    ),
    Effect.mapError((problem) =>
      problem.why === "keyRefused"
        ? wrongKey("Telegram does not know this key.")
        : callProblem(
            "failed",
            sentenceFor(problem),
            "Nothing was saved. Enter the key again later.",
          ),
    ),
  );
  yield* Effect.gen(function* () {
    const before = yield* keys.read.pipe(Effect.orElseSucceed(() => null));
    yield* stop(office);
    // A new key for the same bot, after the old one was withdrawn, changes nothing else.
    if (before === null || botOf(before) !== botOf(key)) yield* store.forget;
    yield* keys.save(key);
  }).pipe(
    orSay("The key could not be saved."),
    Effect.ensuring(start(office)),
    Effect.uninterruptible,
  );
  return {};
});

const disconnectBot = Effect.fn("Telegram.disconnect")(function* (office: Office) {
  yield* office.keys.remove.pipe(
    Effect.andThen(stop(office)),
    Effect.andThen(office.store.forget),
    orSay("The key could not be removed."),
    Effect.andThen(start(office)),
    Effect.uninterruptible,
  );
  return {};
});

const allowAccount = Effect.fn("Telegram.allow")(function* (
  { store, view, accountsChanged, line }: Office,
  { accountId, allowed }: CallInput<"allowTelegramAccount">,
) {
  const { accounts } = yield* SubscriptionRef.get(view);
  const wasWaiting = accounts.some((one) => one.accountId === accountId && !one.allowed);
  const open = yield* Ref.get(line);
  // A message that is on its way is written down first, so that its buttons go away too.
  const inTurn = open === null ? identity : open.oneAtATime.withPermit;
  const isThere = yield* inTurn(store.allow(accountId, allowed)).pipe(orSay("This was not saved."));
  yield* accountsChanged;
  if (!isThere) {
    return yield* callProblem(
      "notFound",
      "This account is no longer in the list.",
      "Write to your bot again from this account.",
    );
  }
  if (open === null) return {};
  yield* lookAgain(open, open.works.keys());
  if (allowed && wasWaiting) yield* open.bot.say(accountId, welcome);
  return {};
});

const makeService = Effect.gen(function* () {
  const office = yield* makeOffice;
  const { withPermit } = yield* Semaphore.make(1);
  yield* start(office);
  return Telegram.of({
    watchTelegram: () => SubscriptionRef.changes(office.view),
    connectTelegram: flow(({ botKey }) => connectBot(office, botKey), withPermit),
    allowTelegramAccount: flow((input) => allowAccount(office, input), withPermit),
    disconnectTelegram: flow(() => disconnectBot(office), withPermit),
  });
});

/**
 * Telegram for one person and their own bot. It needs our database, an HTTP client, the place for
 * the key and the calls of our server. Without a key it asks nobody anything.
 */
export const layer = Layer.effect(Telegram, makeService);
