import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

const accountsAndMessages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE telegram_accounts (
      account_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      allowed INTEGER NOT NULL,
      first_seen_at TEXT NOT NULL
    )
  `;
  // Which request a sent message asks about, so that a button under it answers the right one.
  yield* sql`
    CREATE TABLE telegram_messages (
      account_id TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (account_id, message_id)
    )
  `;
});

const messagesThatChange = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // Only what ends after this is told to the account.
  yield* sql`ALTER TABLE telegram_accounts ADD COLUMN allowed_at TEXT`;
  // The last thing that was taken from the account, so that nothing is taken twice.
  yield* sql`ALTER TABLE telegram_accounts ADD COLUMN last_update INTEGER NOT NULL DEFAULT 0`;
  yield* sql`ALTER TABLE telegram_accounts ADD COLUMN last_update_at TEXT`;
  // Nothing was ever written into the first form of this table.
  yield* sql`DROP TABLE telegram_messages`;
  // `event` names what the message is about. `is_over`: this is not in the work any more.
  // `ending` says who decided what in Telegram, and `decided_at` when. `can_change`: it does not show its end yet.
  yield* sql`
    CREATE TABLE telegram_messages (
      account_id TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      work_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      event TEXT NOT NULL,
      shown_json TEXT NOT NULL,
      ending TEXT,
      decided_at TEXT,
      is_over INTEGER NOT NULL DEFAULT 0,
      can_change INTEGER NOT NULL,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (account_id, message_id)
    )
  `;
  yield* sql`CREATE INDEX telegram_messages_of_work ON telegram_messages (work_id)`;
});

/** The tables of Telegram, in the order they came. Never change one that was released: add one. */
export const migrations = {
  "0001_accounts_and_messages": accountsAndMessages,
  "0002_messages_that_change": messagesThatChange,
};
