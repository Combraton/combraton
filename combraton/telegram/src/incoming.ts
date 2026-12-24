// What people do in the chat with the bot: a tap on a button, a reply in words, a first hello.
import type { CallError } from "@combraton/drawing/views";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import type { Update } from "./bot.ts";
import { type Line, lookAgain } from "./line.ts";
import { clip, plainName, sameShown, write } from "./message.ts";
import type { SentMessage } from "./store.ts";
import { type Choice, type Decision, type Waiting, waitingOf } from "./wanted.ts";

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
  stranger: "This bot is private. Its owner has to let you in first.",
  help: "I write to you when a workflow needs you, failed or is done. Reply to a question to send it back with a note.",
  old: "This message is old. Open Combraton to see what waits for you.",
  decided: "This was decided already. Nothing happened a second time.",
  starting: "Combraton has just started. Try again in a moment.",
  changed: "This has changed in the meantime. Read the new message first.",
  noWords: "Words do not work here. Use the buttons under the message, or open Combraton.",
  askToEnd: 'Tap "End the run" once more to end it. Finished steps and their files stay.',
  broken: "Something went wrong. Open Combraton and answer there.",
};

/** What the bot says to an account when the person allows it in the app. */
export const welcome = write([`You are in. ${says.help}`]);

/** Only a private chat is answered. There, the chat has the number of the person. */
const accountIn = (chat: typeof Chat.Type, from: typeof User.Type) =>
  chat.type === "private" && !from.is_bot && chat.id === from.id ? String(from.id) : null;

function nameOf({ first_name, last_name, username }: typeof User.Type): string {
  const name = plainName([first_name, last_name].filter(Boolean).join(" "));
  return username === undefined ? name || "No name" : `${name} (@${username})`.trim();
}

const decide = ({ calls }: Line, { call, input }: Decision): Effect.Effect<unknown, CallError> => {
  if (call === "answer") return calls.answer(input);
  return call === "endRun" ? calls.endRun(input) : calls.continueRun(input);
};

/** Does what was picked under a message, and gives the sentence that says what happened. */
const answer = Effect.fnUntraced(
  function* (line: Line, message: SentMessage | null, pick: (waiting: Waiting) => Choice | string) {
    if (message === null) return says.old;
    if (message.ending !== null || message.isOver || !message.canChange) return says.decided;
    const work = line.works.get(message.workId);
    if (!work) return says.starting;
    const waiting = waitingOf(work).find(
      ({ runId, event }) => runId === message.runId && event === message.event,
    );
    if (!waiting) return says.decided;
    // Nobody may allow a command that is not the one they have read.
    if (!sameShown(waiting.shown, message.shown)) return says.changed;
    const choice = pick(waiting);
    if (typeof choice === "string") return choice;
    const done = yield* Effect.result(decide(line, choice.decision));
    if (Result.isFailure(done)) {
      const { reason, message: why, nextAction } = done.failure;
      return reason === "notNow" || reason === "notFound"
        ? `${says.decided} ${why}`
        : `${why} ${nextAction}`;
    }
    yield* line.store.decided(message, choice.did);
    yield* lookAgain(line, [message.workId]);
    return clip(`You ${choice.did}.`, 200);
  },
  (work) =>
    work.pipe(
      Effect.tapCause((cause) => Effect.logError("An answer from Telegram failed", { cause })),
      Effect.orElseSucceed(() => says.broken),
    ),
);

const onTap = Effect.fnUntraced(function* (line: Line, tap: typeof Tap.Type, update: number) {
  const { bot, store, askedToEnd } = line;
  const accountId = accountIn(tap.message.chat, tap.from);
  if (accountId === null) return;
  if ((yield* store.take(accountId, nameOf(tap.from), update)) !== "allowed") return;
  const messageId = tap.message.message_id;
  const message = yield* store.messageAt(accountId, messageId);
  const said = yield* answer(line, message, ({ buttons }) => {
    const button = buttons.find(({ data }) => data === tap.data);
    if (!button) return says.old;
    // Ending a run cannot be taken back, and a phone in a pocket taps too.
    const name = `${accountId} ${messageId}`;
    if (button.decision.call !== "endRun" || askedToEnd.has(name)) return button;
    askedToEnd.add(name);
    return says.askToEnd;
  });
  yield* Effect.ignore(bot.answerTap(tap.id, said));
});

const onWords = Effect.fnUntraced(function* (line: Line, words: typeof Words.Type, update: number) {
  const { bot, store } = line;
  const accountId = accountIn(words.chat, words.from);
  if (accountId === null) return;
  // What was decided is saved, and its message will show it. So these words may get lost.
  const say = (text: string) => Effect.ignore(bot.send(accountId, write([text])));
  const taken = yield* store.take(accountId, nameOf(words.from), update);
  yield* line.accountsChanged;
  if (taken === "new") return yield* say(says.stranger);
  if (taken !== "allowed") return;
  // Somebody who had blocked the bot is back, and gets what they missed.
  if (line.refused.delete(accountId)) yield* lookAgain(line, line.works.keys());
  const note = words.text?.trim() ?? "";
  if (words.reply_to_message === undefined || note === "") return yield* say(says.help);
  const message = yield* store.messageAt(accountId, words.reply_to_message.message_id);
  yield* say(yield* answer(line, message, ({ withWords }) => withWords?.(note) ?? says.noWords));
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
