// What people do in the chat with the bot: a tap on a button, a reply in words, a first hello.
import { asSentence } from "@combraton/drawing";
import type { CallError } from "@combraton/drawing/views";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import type { Update } from "./bot.ts";
import { type Line, lookAgain } from "./line.ts";
import { clip, plainName, sameShown, type Shown, withEnding, write } from "./message.ts";
import { followLater } from "./outbox.ts";
import type { SentMessage } from "./store.ts";
import { type Button, type Decision, type Waiting, waitingOf } from "./wanted.ts";

const User = Schema.Struct({
  id: Schema.Int,
  is_bot: Schema.Boolean,
  first_name: Schema.String,
  last_name: Schema.optionalKey(Schema.String),
  username: Schema.optionalKey(Schema.String),
});
const Chat = Schema.Struct({ id: Schema.Int, type: Schema.String });
const Tap = Schema.Struct({
  id: Schema.String,
  from: User,
  data: Schema.String,
  message: Schema.Struct({ message_id: Schema.Int, chat: Chat }),
});
const Words = Schema.Struct({
  from: User,
  chat: Chat,
  text: Schema.optionalKey(Schema.String),
  reply_to_message: Schema.optionalKey(Schema.Struct({ message_id: Schema.Int })),
});

const readTap = Schema.decodeUnknownOption(Tap);
const readWords = Schema.decodeUnknownOption(Words);

const says = {
  help: "I write to you when a workflow needs you, failed or is done. Reply to a question in your own words: the message says whether they are your answer or a note with which the work goes back.",
  old: "This message is old, and there may be a newer one. Open Combraton to see what waits for you.",
  decided: "This was decided already. Nothing happened a second time.",
  starting: "Combraton has just started. Try again in a moment.",
  changed: "This has changed in the meantime. Read the new message first.",
  noWords: "Words do not work here. Use the buttons under the message, or open Combraton.",
  askToEnd: "End this run? Finished steps and their files stay.",
  kept: "The run stays as it is.",
  notShown: "Telegram did not answer in time, and nothing happened. Tap again.",
  broken: "Something went wrong. Open Combraton and answer there.",
};

// The number is how the person knows their own account in the app. It says nothing about what this is.
const stranger = (accountId: string) =>
  `This bot is private. Its owner has to let you in first. Your account number is ${accountId}.`;

/** What the bot says to an account when the person allows it in the app. */
export const welcome = write([`You are in. ${says.help}`]);

/** Only a private chat is answered. There, the chat has the number of the person. */
const accountIn = (chat: typeof Chat.Type, from: typeof User.Type) =>
  chat.type === "private" && !from.is_bot && chat.id === from.id ? String(from.id) : null;

function nameOf({ first_name, last_name, username }: typeof User.Type): string {
  // Only Telegram gives user names, so a chosen name cannot hold what looks like one.
  const chosen = [first_name, last_name].filter(Boolean).join(" ").normalize("NFKC");
  const name = plainName(chosen.replace(/[()@]/g, " "));
  return username === undefined ? name || "No name" : `${name} (@${username})`.trim();
}

const decide = ({ calls }: Line, { call, input }: Decision): Effect.Effect<unknown, CallError> => {
  if (call === "answer") return calls.answer(input);
  return call === "endRun" ? calls.endRun(input) : calls.continueRun(input);
};

const showInstead = (
  { bot }: Line,
  message: SentMessage,
  shown: Shown,
  buttons: readonly Button[],
) =>
  bot.change(message.accountId, message.messageId, shown, buttons).pipe(
    Effect.as(true),
    // Telegram refuses a change that changes nothing. Then the message is as it should be.
    Effect.catch(({ why }) => Effect.succeed(why === "refused")),
  );

// Ends nothing yet: the message itself asks, so nobody can miss it, and an old tap cannot be a "Yes".
const askToEnd = (line: Line, message: SentMessage, { shown, endButtons }: Waiting) =>
  Effect.map(showInstead(line, message, withEnding(shown, says.askToEnd), endButtons), (isShown) =>
    isShown ? says.askToEnd : says.notShown,
  );

const keepRun = (line: Line, message: SentMessage, { shown, buttons }: Waiting) =>
  Effect.map(showInstead(line, message, shown, buttons), (isShown) =>
    isShown ? says.kept : says.notShown,
  );

/** Does what was picked under a message, and gives the sentence that says what happened. */
const answer = Effect.fnUntraced(
  function* (
    line: Line,
    message: SentMessage | null,
    pick: (waiting: Waiting) => Button["does"] | { readonly says: string },
  ) {
    if (message === null) return says.old;
    if (message.ending !== null || message.isOver || !message.canChange) return says.decided;
    const work = line.works.get(message.workId);
    // Work that is not there once all of it was read is in the archive.
    if (!work) return (yield* Deferred.isDone(line.knowsWorks)) ? says.old : says.starting;
    const waiting = waitingOf(work).find(
      ({ runId, event }) => runId === message.runId && event === message.event,
    );
    if (!waiting) return says.decided;
    // Nobody may allow a command that is not the one they have read.
    if (!sameShown(waiting.shown, message.shown)) return says.changed;
    const choice = pick(waiting);
    if (choice === "askToEnd") return yield* askToEnd(line, message, waiting);
    if (choice === "keep") return yield* keepRun(line, message, waiting);
    if ("says" in choice) return choice.says;
    const done = yield* Effect.result(decide(line, choice.decision));
    if (Result.isFailure(done)) {
      const { reason, message: why, nextAction } = done.failure;
      return reason === "notNow" || reason === "notFound"
        ? `${says.decided} ${why}`
        : `${why} ${nextAction}`;
    }
    yield* line.store.decided(message, choice.did);
    yield* lookAgain(line, [message.workId]);
    if (waiting.canRepeat) yield* Effect.forkChild(followLater(line, message.workId));
    return clip(asSentence(`You ${choice.did}`), 200);
  },
  (work) =>
    work.pipe(
      Effect.tapCause((cause) => Effect.logError("An answer from Telegram failed", { cause })),
      Effect.orElseSucceed(() => says.broken),
    ),
);

const onTap = Effect.fnUntraced(function* (line: Line, tap: typeof Tap.Type, update: number) {
  const { bot, store } = line;
  const accountId = accountIn(tap.message.chat, tap.from);
  if (accountId === null) return;
  if ((yield* store.take(accountId, nameOf(tap.from), update)) !== "allowed") return;
  const messageId = tap.message.message_id;
  const message = yield* store.messageAt(accountId, messageId);
  const said = yield* answer(line, message, ({ buttons, endButtons }) => {
    const button = [...buttons, ...endButtons].find(({ data }) => data === tap.data);
    // The tap was made under words that are not there any more.
    return button?.does ?? { says: says.changed };
  });
  yield* Effect.ignore(bot.answerTap(tap.id, said));
});

const onWords = Effect.fnUntraced(function* (line: Line, words: typeof Words.Type, update: number) {
  const { bot, store } = line;
  const accountId = accountIn(words.chat, words.from);
  if (accountId === null) return;
  // What was decided is saved, and its message will show it.
  const say = (text: string) => bot.say(accountId, write([text]));
  const taken = yield* store.take(accountId, nameOf(words.from), update);
  yield* line.accountsChanged;
  if (taken === "new") return yield* say(stranger(accountId));
  if (taken !== "allowed") return;
  // Somebody who had blocked the bot is back, and gets what they missed.
  if (line.refused.delete(accountId)) yield* lookAgain(line, line.works.keys());
  const note = words.text?.trim() ?? "";
  if (words.reply_to_message === undefined || note === "") return yield* say(says.help);
  const message = yield* store.messageAt(accountId, words.reply_to_message.message_id);
  yield* say(
    yield* answer(line, message, ({ withWords }) => withWords?.(note) ?? { says: says.noWords }),
  );
});

/** Takes in one thing that somebody did in the chat with the bot. */
export const takeUpdate = Effect.fn("combraton.telegram.takeUpdate")(
  function* (line: Line, { update_id, message, callback_query }: Update) {
    const tap = readTap(callback_query);
    if (Option.isSome(tap)) yield* onTap(line, tap.value, update_id);
    const words = readWords(message);
    if (Option.isSome(words)) yield* onWords(line, words.value, update_id);
  },
  (work, { oneAtATime }) =>
    work.pipe(
      oneAtATime.withPermit,
      // One update that fails must not keep the ones after it from being read.
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.interrupt
          : Effect.logError("Something from Telegram could not be read", { cause }),
      ),
    ),
);
