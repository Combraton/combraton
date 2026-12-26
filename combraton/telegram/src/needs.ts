// What this package needs from the server around it.
import type { CallAnswer, CallError, CallInput } from "@combraton/drawing/views";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import type * as Stream from "effect/Stream";

/** One watching call of the page, as the server answers it. */
type Watch<Name extends "watchAllWork" | "watchWork"> = (
  input: CallInput<Name>,
) => Stream.Stream<CallAnswer<Name>, CallError>;

/** One call of the page with one answer. */
type Ask<Name extends "answer" | "continueRun" | "endRun" | "receipt"> = (
  input: CallInput<Name>,
) => Effect.Effect<CallAnswer<Name>, CallError>;

/** The calls of the page that Telegram uses too, so that an answer goes the same way as in the app. */
export class TelegramCalls extends Context.Service<
  TelegramCalls,
  {
    readonly watchAllWork: Watch<"watchAllWork">;
    readonly watchWork: Watch<"watchWork">;
    readonly answer: Ask<"answer">;
    readonly continueRun: Ask<"continueRun">;
    readonly endRun: Ask<"endRun">;
    readonly receipt: Ask<"receipt">;
  }
>()("@combraton/telegram/needs/TelegramCalls") {}

/** The place for secrets cannot be read or written. Why is in the log, and never here. */
export class KeyPlaceProblem extends Schema.TaggedError<KeyPlaceProblem>()("KeyPlaceProblem", {}) {}

/** Where the key of the bot lies. It is never in our database. */
export class BotKeyPlace extends Context.Service<
  BotKeyPlace,
  {
    /** `null` when no bot is connected. */
    readonly read: Effect.Effect<Redacted.Redacted | null, KeyPlaceProblem>;
    readonly save: (key: Redacted.Redacted) => Effect.Effect<void, KeyPlaceProblem>;
    readonly remove: Effect.Effect<void, KeyPlaceProblem>;
  }
>()("@combraton/telegram/needs/BotKeyPlace") {}
