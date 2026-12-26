import * as Schema from "effect/Schema";

/** The Telegram connection as the settings show it. It never holds the bot key. */
export const TelegramView = Schema.Struct({
  state: Schema.Literals(["off", "connecting", "on", "refused", "noAnswer"]),
  botName: Schema.NullOr(Schema.String),
  problem: Schema.NullOr(Schema.String),
  /** Everyone who wrote to the bot. Only an allowed account is answered. */
  accounts: Schema.Array(
    Schema.Struct({ accountId: Schema.String, name: Schema.String, allowed: Schema.Boolean }),
  ),
});
export type TelegramView = typeof TelegramView.Type;
