// The few calls of Telegram's Bot API that we use: https://core.telegram.org/bots/api
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { clip, type Shown } from "./message.ts";
import type { Button } from "./wanted.ts";

/**
 * Why a call to Telegram failed. It never holds the address of the call or an error from below,
 * because the key of the bot is a part of that address.
 */
export class BotProblem extends Schema.TaggedError<BotProblem>()("BotProblem", {
  why: Schema.Literals(["keyRefused", "usedElsewhere", "tooMany", "unreachable", "refused"]),
  /** The number Telegram answered with, or 0 when there was no answer. */
  status: Schema.Int,
  /** How many seconds Telegram asks us to wait, or 0. */
  retryAfter: Schema.Finite,
}) {}

/** Tells a problem with Telegram from one with our database. */
export const isBotProblem = Schema.is(BotProblem);

const Answer = Schema.Struct({
  ok: Schema.Boolean,
  result: Schema.optionalKey(Schema.Unknown),
  parameters: Schema.optionalKey(Schema.Struct({ retry_after: Schema.optionalKey(Schema.Finite) })),
});

const Me = Schema.Struct({ username: Schema.String });
const Sent = Schema.Struct({ message_id: Schema.Int });
/** What somebody did in a chat with the bot. What it holds is read later, one by one. */
const Update = Schema.Struct({
  update_id: Schema.Int,
  message: Schema.optionalKey(Schema.Unknown),
  callback_query: Schema.optionalKey(Schema.Unknown),
});
export type Update = typeof Update.Type;

const noAnswer = new BotProblem({ why: "unreachable", status: 0, retryAfter: 0 });

function problemOf(status: number, retryAfter = 0): BotProblem {
  const problem = (why: BotProblem["why"]) => new BotProblem({ why, status, retryAfter });
  // For a key that never existed the answer is 404, and for one that was withdrawn 401.
  if (status === 401 || status === 404) return problem("keyRefused");
  if (status === 409) return problem("usedElsewhere");
  if (status === 429) return problem("tooMany");
  return status >= 400 && status < 500 ? problem("refused") : problem("unreachable");
}

/** How long to wait after a problem, before the next try. `tries` counts from 1. */
export function waitAfter({ why, retryAfter }: BotProblem, tries: number): Duration.Duration {
  if (why === "tooMany") return Duration.seconds(Math.max(1, retryAfter));
  if (why === "usedElsewhere") return Duration.seconds(30);
  return Duration.seconds(Math.min(60, 2 ** Math.min(tries, 6)));
}

const answerWithin = Duration.seconds(15);
// A message that Telegram took, but was slow to confirm, would be sent a second time.
const sentWithin = Duration.seconds(60);

const readAnswer = Schema.decodeUnknownEffect(Answer);
const readMe = Schema.decodeUnknownEffect(Me);
const readSent = Schema.decodeUnknownEffect(Sent);
const readUpdates = Schema.decodeUnknownEffect(Schema.Array(Update));

/** Makes the one function that every call of a bot goes through. It gives what Telegram answers. */
const makeAsk = (client: HttpClient.HttpClient, key: Redacted.Redacted) =>
  Effect.fnUntraced(
    function* (method: string, body: object, _within = answerWithin) {
      const address = `https://api.telegram.org/bot${Redacted.value(key)}/${method}`;
      const request = HttpClientRequest.post(address).pipe(HttpClientRequest.bodyJsonUnsafe(body));
      const response = yield* client.execute(request);
      // A hotel's sign in page also answers, but not like this, so it is no answer of Telegram.
      const answer = yield* readAnswer(yield* response.json);
      if (answer.ok) return answer.result;
      return yield* problemOf(response.status, answer.parameters?.retry_after);
    },
    (call, _method, _body, within = answerWithin) =>
      call.pipe(
        Effect.scoped,
        Effect.mapError((error) => (error._tag === "BotProblem" ? error : noAnswer)),
        Effect.timeoutOrElse({ duration: within, orElse: () => Effect.fail(noAnswer) }),
        // The app writes down the address of every request that it traces.
        Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
      ),
  );

const content = ({ text, entities }: Shown, buttons: readonly Button[]) => ({
  text,
  entities,
  link_preview_options: { is_disabled: true },
  reply_markup: {
    inline_keyboard: buttons.map(({ label, data }) => [{ text: label, callback_data: data }]),
  },
});

const orNoAnswer = Effect.mapError(() => noAnswer);

/** One bot. Every function is one call of Telegram's Bot API. */
export function makeBot(client: HttpClient.HttpClient, key: Redacted.Redacted) {
  const ask = makeAsk(client, key);
  return {
    /** The name of the bot, which also proves that the key is good. */
    name: ask("getMe", {}).pipe(
      Effect.flatMap((me) => orNoAnswer(readMe(me))),
      Effect.map(({ username }) => username),
    ),
    /** What came in from `offset` on. Telegram answers at once, or when something comes in. */
    updates: (offset: number | null, timeout: number) =>
      ask(
        "getUpdates",
        {
          ...(offset === null ? {} : { offset }),
          timeout,
          allowed_updates: ["message", "callback_query"],
        },
        Duration.sum(Duration.seconds(timeout), answerWithin),
      ).pipe(Effect.flatMap((updates) => orNoAnswer(readUpdates(updates)))),
    /** Writes to an account, and gives the number of the message. */
    send: (accountId: string, shown: Shown, buttons: readonly Button[]) =>
      ask(
        "sendMessage",
        { chat_id: Number(accountId), ...content(shown, buttons) },
        sentWithin,
      ).pipe(
        Effect.flatMap((sent) => orNoAnswer(readSent(sent))),
        Effect.map(({ message_id }) => message_id),
      ),
    /** Says something that may get lost. It is not said again, so nobody waits long for it. */
    say: (accountId: string, shown: Shown) =>
      Effect.ignore(ask("sendMessage", { chat_id: Number(accountId), ...content(shown, []) })),
    /** Replaces a message and its buttons. */
    change: (accountId: string, message_id: number, shown: Shown, buttons: readonly Button[]) =>
      ask("editMessageText", {
        chat_id: Number(accountId),
        message_id,
        ...content(shown, buttons),
      }),
    /** Answers a tap. Until then the button looks as if it were still at work. */
    answerTap: (callback_query_id: string, text: string) =>
      ask("answerCallbackQuery", { callback_query_id, text: clip(text, 200), show_alert: true }),
  };
}

/** The bot of the person, with the calls that we make to it. */
export type Bot = ReturnType<typeof makeBot>;
