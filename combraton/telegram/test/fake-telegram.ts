// A small Telegram server for the tests. Its answers are written out as Telegram's documentation
// shows them: https://core.telegram.org/bots/api
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

/** The example key of the documentation. */
export const botKey = "123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11";

/** Answers of the documentation for calls that do not work, with their HTTP status. */
export const refusals = {
  withdrawn: [401, '{"ok":false,"error_code":401,"description":"Unauthorized"}'],
  unknownKey: [404, '{"ok":false,"error_code":404,"description":"Not Found"}'],
  usedElsewhere: [
    409,
    '{"ok":false,"error_code":409,"description":"Conflict: terminated by other getUpdates request; make sure that only one bot instance is running"}',
  ],
  tooMany: [
    429,
    '{"ok":false,"error_code":429,"description":"Too Many Requests: retry after 35","parameters":{"retry_after":35}}',
  ],
  blocked: [
    403,
    '{"ok":false,"error_code":403,"description":"Forbidden: bot was blocked by the user"}',
  ],
  broken: [502, "<html><body>Bad Gateway</body></html>"],
  hotel: [200, "<html><body>Sign in to the network</body></html>"],
} as const;

const Body = Schema.fromJsonString(
  Schema.Struct({
    chat_id: Schema.optionalKey(Schema.Int),
    message_id: Schema.optionalKey(Schema.Int),
    text: Schema.optionalKey(Schema.String),
    entities: Schema.optionalKey(Schema.Array(Schema.Unknown)),
    reply_markup: Schema.optionalKey(
      Schema.Struct({
        inline_keyboard: Schema.Array(
          Schema.Array(Schema.Struct({ text: Schema.String, callback_data: Schema.String })),
        ),
      }),
    ),
    offset: Schema.optionalKey(Schema.Int),
    timeout: Schema.optionalKey(Schema.Int),
    callback_query_id: Schema.optionalKey(Schema.String),
  }),
);
const readBody = Schema.decodeUnknownSync(Body);

/** One call that the bot made. */
export interface Asked {
  readonly method: string;
  readonly body: typeof Body.Type;
}

interface Person {
  readonly id: number;
  readonly first: string;
  readonly username: string;
}
/** The person who uses Combraton. Most tests let her in. */
export const ada: Person = { id: 1111111, first: "Ada", username: "ada" };
/** Somebody else who writes to the bot. */
export const ben: Person = { id: 2222222, first: "Ben", username: "ben" };

const from = ({ id, first, username }: Person) =>
  `{"id":${id},"is_bot":false,"first_name":"${first}","last_name":"Test","username":"${username}","language_code":"en"}`;
const privateChat = ({ id, first, username }: Person) =>
  `{"id":${id},"first_name":"${first}","last_name":"Test","username":"${username}","type":"private"}`;

const me =
  '{"id":123456,"is_bot":true,"first_name":"My helper","username":"my_helper_bot","can_join_groups":true,"can_read_all_group_messages":false,"supports_inline_queries":false}';

type Update = string;

/** A person writes to the bot, or replies to one of its messages. */
export const wrote = (person: Person, text: string, replyTo?: number): Update => {
  const reply = `"reply_to_message":{"message_id":${replyTo},"chat":${privateChat(person)},"date":1766570000,"text":"..."},`;
  return `"message":{"message_id":9001,"from":${from(person)},"chat":${privateChat(person)},"date":1766570001,${replyTo === undefined ? "" : reply}"text":${JSON.stringify(text)}}`;
};

/** A person writes in a group that the bot is in. */
export const wroteInGroup = (person: Person): Update =>
  `"message":{"message_id":9002,"from":${from(person)},"chat":{"id":-1001234567890,"title":"A group","type":"supergroup"},"date":1766570001,"text":"/start"}`;

/** A person taps a button under a message. */
export const tapped = (person: Person, messageId: number, data: string): Update =>
  `"callback_query":{"id":"4382bfdwdsb323b2d9","from":${from(person)},"message":{"message_id":${messageId},"from":${me},"chat":${privateChat(person)},"date":1766570000,"text":"..."},"chat_instance":"-3215432112345678901","data":"${data}"}`;

type Refusal = readonly [number, string];

/** What comes in, until the bot says that it has read it. */
class Incoming {
  private next = 10_000;
  private waiting: { readonly id: number; readonly json: string }[] = [];
  /** Whether something in between answers each long question at once, with nothing. */
  answersAtOnce = false;

  /** Puts one more there, and gives its number. The same number can come a second time. */
  add(update: Update, id = this.next++): number {
    this.waiting.push({ id, json: `{"update_id":${id},${update}}` });
    return id;
  }

  read({ offset = 0, timeout = 0 }: Asked["body"]) {
    return Effect.gen({ self: this }, function* () {
      // Telegram answers as soon as something comes in. Here, that is looked at once a second.
      for (let second = 0; second < timeout && !this.answersAtOnce; second++) {
        if (this.waiting.some(({ id }) => id >= offset)) break;
        yield* Effect.sleep("1 second");
      }
      this.waiting = this.waiting.filter(({ id }) => id >= offset);
      return `[${this.waiting.map(({ json }) => json).join(",")}]`;
    });
  }
}

/** Makes a Telegram server. A test changes what it does by its functions. */
export function makeFakeTelegram() {
  const asked: Asked[] = [];
  const urls: string[] = [];
  const problems = new Map<string, Refusal | "noNetwork">();
  const incoming = new Incoming();
  let nextMessage = 365;

  const result = (method: string, body: Asked["body"]): Effect.Effect<string> => {
    if (method === "getUpdates") return incoming.read(body);
    if (method === "getMe") return Effect.succeed(me);
    if (method === "answerCallbackQuery") return Effect.succeed("true");
    return Effect.succeed(
      `{"message_id":${body.message_id ?? nextMessage++},"from":${me},"chat":{"id":${body.chat_id},"first_name":"Ada","type":"private"},"date":1766570000,"text":"..."}`,
    );
  };

  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      urls.push(url.href);
      const method = url.pathname.split("/").at(-1) ?? "";
      const sent = request.body._tag === "Uint8Array" ? request.body.body : new Uint8Array();
      const body = readBody(new TextDecoder().decode(sent));
      asked.push({ method, body });
      const problem = problems.get(method) ?? problems.get("everything");
      if (problem === "noNetwork") {
        const reason = new HttpClientError.TransportError({ request, cause: "fetch failed" });
        return yield* new HttpClientError.HttpClientError({ reason });
      }
      const [status, answer] = problem ?? [
        200,
        `{"ok":true,"result":${yield* result(method, body)}}`,
      ];
      return HttpClientResponse.fromWeb(request, new Response(answer, { status }));
    }),
  );

  return {
    layer: Layer.succeed(HttpClient.HttpClient, client),
    incoming,
    asked,
    urls,
    calls: (method: string) => asked.filter((one) => one.method === method),
    /** From now on, this method (or "everything") gets this answer. `null` ends that. */
    fail: (method: string, problem: Refusal | "noNetwork" | null) => {
      if (problem === null) problems.delete(method);
      else problems.set(method, problem);
    },
  };
}
