import { asSentence } from "@combraton/drawing";
import type { TelegramView } from "@combraton/drawing/views";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { Shown } from "./message.ts";

/** An account that gets messages. `allowedAt` is when the person allowed it. */
export interface AllowedAccount {
  readonly accountId: string;
  readonly allowedAt: string;
}

/** A message that was sent, and how far what it is about has come. */
export interface SentMessage {
  readonly accountId: string;
  readonly messageId: number;
  readonly workId: string;
  readonly runId: string;
  readonly event: string;
  readonly shown: Shown;
  /** Who decided what in Telegram, once somebody has. */
  readonly ending: string | null;
  readonly decidedAt: string | null;
  /** What it is about is not in the work any more. */
  readonly isOver: boolean;
  /** It does not show its end yet, so it may still have buttons. */
  readonly canChange: boolean;
}

const ShownJson = Schema.fromJsonString(Shown);
const writeShown = Schema.encodeSync(ShownJson);

const MessageRow = Schema.Struct({
  accountId: Schema.String,
  messageId: Schema.Int,
  workId: Schema.String,
  runId: Schema.String,
  event: Schema.String,
  shown: ShownJson,
  ending: Schema.NullOr(Schema.String),
  decidedAt: Schema.NullOr(Schema.String),
  isOver: Schema.Int,
  canChange: Schema.Int,
});

const decodeMessages = Schema.decodeUnknownEffect(Schema.Array(MessageRow));

const readMessages = (rows: readonly unknown[]): Effect.Effect<readonly SentMessage[]> =>
  decodeMessages(rows).pipe(
    // We wrote these lines ourselves.
    Effect.orDie,
    Effect.map((all) =>
      all.map((row) => ({ ...row, isOver: row.isOver === 1, canChange: row.canChange === 1 })),
    ),
  );

// Anybody can write to a bot, so the list of those who wait for "Allow" has an end.
const mostWaiting = 20;

/** Telegram counts from a new number after a week of silence, and keeps nothing longer than a day. */
export const numberIsGoodFor = 3 * 24 * 60 * 60 * 1000;

const now = Effect.map(DateTime.now, DateTime.formatIso);
const goodSince = Effect.map(Clock.currentTimeMillis, (millis) =>
  DateTime.formatIso(DateTime.makeUnsafe(millis - numberIsGoodFor)),
);

const makeAccounts = (sql: SqlClient.SqlClient) => ({
  accounts: Effect.map(
    sql<{ readonly accountId: string; readonly name: string; readonly allowed: number }>`
      SELECT account_id AS accountId, name, allowed FROM telegram_accounts
      ORDER BY first_seen_at, account_id`,
    (rows): TelegramView["accounts"] => rows.map((row) => ({ ...row, allowed: row.allowed === 1 })),
  ),

  allowed: sql<AllowedAccount>`
    SELECT account_id AS accountId, allowed_at AS allowedAt FROM telegram_accounts
    WHERE allowed = 1 ORDER BY allowed_at, account_id`,

  /** Whether this account is there. What was sent to one that is no longer allowed is over. */
  allow: Effect.fn("combraton.telegram.store.allow")(function* (id: string, allowed: boolean) {
    const at = yield* now;
    const found = yield* sql`
      UPDATE telegram_accounts SET allowed = ${allowed ? 1 : 0},
        allowed_at = CASE WHEN allowed = 1 AND ${allowed ? 1 : 0} = 1 THEN allowed_at ELSE ${at} END
      WHERE account_id = ${id} RETURNING account_id`;
    if (!allowed) {
      yield* sql`
        UPDATE telegram_messages SET is_over = 1,
          ending = coalesce(ending, 'This account does not get messages any more.')
        WHERE account_id = ${id} AND is_over = 0`;
    }
    return found.length > 0;
  }, sql.withTransaction),
});

const makeTaking = (sql: SqlClient.SqlClient) => ({
  /**
   * Takes what came in from an account, once: "again" is the answer for what was taken before. A
   * stranger is written down, and "new" is the answer only the first time.
   */
  take: Effect.fn("combraton.telegram.store.take")(function* (
    accountId: string,
    name: string,
    update: number,
  ) {
    const at = yield* now;
    const known = yield* sql<{ readonly allowed: number }>`
      UPDATE telegram_accounts SET name = ${name}, last_update = ${update}, last_update_at = ${at}
      WHERE account_id = ${accountId}
        AND (last_update < ${update} OR last_update_at IS NULL OR last_update_at < ${yield* goodSince})
      RETURNING allowed`;
    if (known[0]) return known[0].allowed === 1 ? "allowed" : "waiting";
    const added = yield* sql`
      INSERT INTO telegram_accounts
        (account_id, name, allowed, first_seen_at, last_update, last_update_at)
      VALUES (${accountId}, ${name}, 0, ${at}, ${update}, ${at})
      ON CONFLICT (account_id) DO NOTHING RETURNING account_id`;
    if (added.length === 0) return "again";
    yield* sql`
      DELETE FROM telegram_accounts WHERE allowed = 0 AND account_id NOT IN (
        SELECT account_id FROM telegram_accounts WHERE allowed = 0
        ORDER BY last_update_at DESC, last_update DESC LIMIT ${mostWaiting})`;
    return "new";
  }, sql.withTransaction),

  /** The number to ask Telegram from, or `null` for all it has. */
  nextUpdate: Effect.gen(function* () {
    const rows = yield* sql<{ readonly last: number | null }>`
      SELECT max(last_update) AS last FROM telegram_accounts
      WHERE last_update_at >= ${yield* goodSince}`;
    const last = rows[0]?.last ?? null;
    return last === null ? null : last + 1;
  }),
});

const makeMessageReads = (sql: SqlClient.SqlClient) => {
  const columns = sql.literal(`account_id AS accountId, message_id AS messageId, work_id AS workId,
    run_id AS runId, event, shown_json AS shown, ending, decided_at AS decidedAt, is_over AS isOver, can_change AS canChange`);
  return {
    /** All that was sent about a piece of work, the oldest first. */
    messagesOf: (workId: string) =>
      sql`SELECT ${columns} FROM telegram_messages WHERE work_id = ${workId}
        ORDER BY sent_at, message_id`.pipe(Effect.flatMap(readMessages)),

    /** One message, or `null` when we know of none with this number. */
    messageAt: (accountId: string, messageId: number) =>
      sql`SELECT ${columns} FROM telegram_messages
        WHERE account_id = ${accountId} AND message_id = ${messageId}`.pipe(
        Effect.flatMap(readMessages),
        Effect.map((rows) => rows[0] ?? null),
      ),
  };
};

const makeMessageChanges = (sql: SqlClient.SqlClient) => ({
  addMessage: Effect.fn("combraton.telegram.store.addMessage")(function* (
    message: Omit<SentMessage, "ending" | "decidedAt" | "isOver">,
  ) {
    yield* sql`
      INSERT INTO telegram_messages ${sql.insert({
        account_id: message.accountId,
        message_id: message.messageId,
        work_id: message.workId,
        run_id: message.runId,
        event: message.event,
        shown_json: writeShown(message.shown),
        can_change: message.canChange ? 1 : 0,
        sent_at: yield* now,
      })}`;
  }),

  /** The message shows its end now, or something new. */
  changed: ({ accountId, messageId }: SentMessage, shown: Shown, canChange: boolean) => sql`
    UPDATE telegram_messages
    SET shown_json = ${writeShown(shown)}, can_change = ${canChange ? 1 : 0}
    WHERE account_id = ${accountId} AND message_id = ${messageId}`,

  /** What this message is about is not in the work any more. */
  over: ({ accountId, messageId }: SentMessage) => sql`
    UPDATE telegram_messages SET is_over = 1
    WHERE account_id = ${accountId} AND message_id = ${messageId}`,

  /** Somebody decided it in Telegram. The others read who it was. */
  decided: Effect.fn("combraton.telegram.store.decided")(function* (
    { accountId, runId, event }: SentMessage,
    did: string,
  ) {
    yield* sql`
      UPDATE telegram_messages SET decided_at = ${yield* now}, ending = CASE WHEN account_id = ${accountId}
        THEN ${asSentence(`You ${did}`)}
        ELSE (SELECT name FROM telegram_accounts WHERE account_id = ${accountId}) || ${asSentence(` ${did}`)} END
      WHERE run_id = ${runId} AND event = ${event} AND ending IS NULL`;
  }),
});

/** Who wrote to the bot, and what was sent to whom. */
export const makeStore = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return {
    ...makeAccounts(sql),
    ...makeTaking(sql),
    ...makeMessageReads(sql),
    ...makeMessageChanges(sql),
    /** Another bot knows neither these accounts nor these messages. */
    forget: sql.withTransaction(
      Effect.andThen(sql`DELETE FROM telegram_messages`, sql`DELETE FROM telegram_accounts`),
    ),
  };
});

/** The tables of Telegram, as functions. */
export type Store = Effect.Success<typeof makeStore>;
