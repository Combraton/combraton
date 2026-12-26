import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";
import * as TestClock from "effect/testing/TestClock";
import * as Tracer from "effect/Tracer";

import { asking } from "./examples.ts";
import { ada, botKey, refusals, wrote } from "./fake-telegram.ts";
import { makeOpenPlace, makePlace, pass } from "./testkit.ts";

const secret = "ABC-DEF1234ghIkl-zyx57W2v1u123ew11";

describe("connecting", () => {
  it.effect("shows the bot by its name and keeps the key in its place", () =>
    Effect.gen(function* () {
      const { open, kept, telegram } = yield* makePlace;
      const page = yield* open;
      yield* page.connectTelegram({ botKey: `  ${botKey}\n` });
      yield* pass(1);
      expect(yield* page.view).toMatchObject({ state: "on", botName: "my_helper_bot" });
      expect(kept.key === null ? null : Redacted.value(kept.key)).toBe(botKey);
      expect(telegram.urls[0]).toBe(`https://api.telegram.org/bot${botKey}/getMe`);
    }).pipe(Effect.scoped),
  );

  it.effect("saves nothing when the key is not one, or Telegram does not know it", () =>
    Effect.gen(function* () {
      const { open, kept, telegram } = yield* makePlace;
      const page = yield* open;
      const notOne = yield* Effect.flip(
        page.connectTelegram({ botKey: "123456/../../elsewhere?x=" }),
      );
      expect(notOne).toMatchObject({
        reason: "wrongInput",
        message: "This is not the key of a bot.",
      });
      expect(telegram.asked).toEqual([]);
      telegram.fail("getMe", refusals.unknownKey);
      const unknown = yield* Effect.flip(page.connectTelegram({ botKey }));
      expect(unknown).toMatchObject({
        reason: "wrongInput",
        message: "Telegram does not know this key.",
      });
      telegram.fail("getMe", "noNetwork");
      const noNetwork = yield* Effect.flip(page.connectTelegram({ botKey }));
      expect(noNetwork.message).toContain("cannot be reached");
      expect(kept.key).toBe(null);
      expect((yield* page.view).state).toBe("off");
    }).pipe(Effect.scoped),
  );

  it.effect("removes the key and all accounts when it is disconnected", () =>
    Effect.gen(function* () {
      const { page, kept, telegram, sql, server } = yield* makeOpenPlace;
      yield* server.show(asking);
      yield* pass(1);
      yield* page.disconnectTelegram({});
      telegram.asked.length = 0;
      yield* pass(120);
      expect(kept.key).toBe(null);
      expect(telegram.asked).toEqual([]);
      expect(yield* page.view).toEqual({
        state: "off",
        botName: null,
        problem: null,
        accounts: [],
      });
      expect(yield* sql`SELECT * FROM telegram_messages`).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("is disconnected at once, also when Telegram never answers", () =>
    Effect.gen(function* () {
      const { page, telegram, server } = yield* makeOpenPlace;
      telegram.answerAfter("sendMessage", 100_000);
      yield* server.show(asking);
      yield* pass(5);
      expect(telegram.calls("sendMessage")).toHaveLength(1);
      yield* page.disconnectTelegram({});
      expect((yield* page.view).state).toBe("off");
      telegram.asked.length = 0;
      yield* pass(100);
      expect(telegram.asked).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("keeps the accounts for a new key of the same bot, and not for another bot", () =>
    Effect.gen(function* () {
      const { page } = yield* makeOpenPlace;
      yield* page.connectTelegram({ botKey: `123456:${"N".repeat(35)}` });
      yield* pass(1);
      expect((yield* page.view).accounts).toHaveLength(1);
      yield* page.connectTelegram({ botKey: `999999:${"N".repeat(35)}` });
      yield* pass(1);
      expect((yield* page.view).accounts).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("writes the key in no log, no trace, no database and no answer to the page", () => {
    const written: unknown[] = [];
    const logger = Logger.make((entry) => void written.push(entry.message, entry.cause));
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);
        written.push(span);
        return span;
      },
    });
    return Effect.gen(function* () {
      const { page, telegram, sql, server } = yield* makeOpenPlace;
      yield* server.show(asking);
      for (const problem of [refusals.blocked, refusals.broken, "noNetwork", refusals.withdrawn]) {
        telegram.fail("everything", problem as "noNetwork");
        yield* pass(70);
      }
      written.push(yield* Effect.flip(page.connectTelegram({ botKey })));
      written.push(yield* page.view);
      written.push(yield* sql`SELECT * FROM telegram_accounts`);
      written.push(yield* sql`SELECT * FROM telegram_messages`);
      expect(telegram.urls.length).toBeGreaterThan(3);
      expect(written.length).toBeGreaterThan(10);
      const seen = new WeakSet<object>();
      const everything = JSON.stringify(written, (_key, value: unknown) => {
        if (typeof value === "bigint") return String(value);
        if (value instanceof Map) return [...value];
        if (typeof value !== "object" || value === null) return value;
        if (seen.has(value)) return undefined;
        seen.add(value);
        return value instanceof Error ? { ...value, text: String(value.stack) } : value;
      });
      expect(everything).toContain("Telegram");
      expect(everything).not.toContain(secret);
    }).pipe(Effect.scoped, Effect.provide(Logger.layer([logger])), Effect.withTracer(tracer));
  });
});

describe("a problem", () => {
  const problems = [
    ["noNetwork", "noAnswer", "Telegram cannot be reached. Combraton tries again by itself."],
    [refusals.broken, "noAnswer", "Telegram cannot be reached. Combraton tries again by itself."],
    [refusals.hotel, "noAnswer", "Telegram cannot be reached. Combraton tries again by itself."],
    [
      refusals.tooMany,
      "noAnswer",
      "Telegram asks us to wait 35 seconds. Then it goes on by itself.",
    ],
    [
      refusals.usedElsewhere,
      "refused",
      "Another program uses this bot. Stop it there, or make a new bot for Combraton.",
    ],
  ] as const;

  it.effect.each(problems)(
    "is told in one sentence, and goes away by itself: %s",
    ([problem, state, sentence]) =>
      Effect.gen(function* () {
        const { page, telegram } = yield* makeOpenPlace;
        telegram.fail("getUpdates", problem);
        yield* pass(60);
        expect(yield* page.view).toMatchObject({ state, problem: sentence });
        // Not more than one question for each wait: 2, 4, 8, 16 and 32 seconds, 35 or 30.
        expect(telegram.calls("getUpdates").length).toBeLessThan(8);
        telegram.fail("getUpdates", null);
        yield* pass(61);
        expect(yield* page.view).toMatchObject({ state: "on", problem: null });
      }).pipe(Effect.scoped),
  );

  it.effect("waits as long as Telegram asks", () =>
    Effect.gen(function* () {
      const { telegram } = yield* makeOpenPlace;
      telegram.fail("getUpdates", refusals.tooMany);
      yield* pass(55);
      telegram.asked.length = 0;
      yield* pass(30);
      const inBetween = telegram.calls("getUpdates").length;
      yield* pass(35);
      expect(telegram.calls("getUpdates").length - inBetween).toBe(1);
    }).pipe(Effect.scoped),
  );

  it.effect("asks no more once the key is withdrawn, and works again with a new key", () =>
    Effect.gen(function* () {
      const { page, telegram } = yield* makeOpenPlace;
      telegram.fail("everything", refusals.withdrawn);
      yield* pass(55);
      expect(yield* page.view).toMatchObject({
        state: "refused",
        problem:
          "Telegram does not know the key of your bot any more. Get the key from BotFather and enter it again.",
      });
      telegram.asked.length = 0;
      yield* pass(600);
      expect(telegram.asked).toEqual([]);
      telegram.fail("everything", null);
      yield* page.connectTelegram({ botKey: `123456:${"N".repeat(35)}` });
      yield* pass(1);
      expect(yield* page.view).toMatchObject({ state: "on", problem: null });
    }).pipe(Effect.scoped),
  );

  it.effect("does not ask in a busy loop when every answer comes at once", () =>
    Effect.gen(function* () {
      const { telegram } = yield* makeOpenPlace;
      telegram.incoming.answersAtOnce = true;
      yield* pass(55);
      telegram.asked.length = 0;
      yield* pass(20);
      expect(telegram.calls("getUpdates").length).toBeLessThanOrEqual(20);
      expect(telegram.calls("getUpdates").length).toBeGreaterThan(10);
    }).pipe(Effect.scoped),
  );
});

describe("listening", () => {
  it.effect("asks for the next number, and long, when all is well", () =>
    Effect.gen(function* () {
      const { telegram } = yield* makeOpenPlace;
      const update = telegram.incoming.add(wrote(ada, "Hello"));
      yield* pass(3);
      expect(telegram.calls("getUpdates").at(-1)?.body).toEqual({
        offset: update + 1,
        timeout: 50,
      });
    }).pipe(Effect.scoped),
  );

  it.effect("takes an update once, also after a restart", () =>
    Effect.gen(function* () {
      const { telegram, page, open } = yield* makeOpenPlace;
      const update = telegram.incoming.add(wrote(ada, "Hello"));
      yield* pass(2);
      expect(telegram.calls("sendMessage")).toHaveLength(1);
      yield* page.close;
      telegram.incoming.add(wrote(ada, "Hello"), update);
      telegram.asked.length = 0;
      yield* open;
      yield* pass(5);
      expect(telegram.calls("getUpdates")[0]?.body.offset).toBe(update + 1);
      expect(telegram.calls("sendMessage")).toEqual([]);
    }).pipe(Effect.scoped),
  );

  it.effect("hears again when Telegram counts from a lower number after a long silence", () =>
    Effect.gen(function* () {
      const { telegram, page, open } = yield* makeOpenPlace;
      yield* page.close;
      yield* TestClock.adjust("8 days");
      telegram.incoming.add(wrote(ada, "Hello"), 17);
      telegram.asked.length = 0;
      yield* open;
      yield* pass(3);
      expect(telegram.calls("getUpdates")[0]?.body.offset).toBeUndefined();
      expect(telegram.calls("sendMessage")).toHaveLength(1);
    }).pipe(Effect.scoped),
  );

  it.effect("goes on after something that it cannot read", () =>
    Effect.gen(function* () {
      const { telegram } = yield* makeOpenPlace;
      telegram.incoming.add('"message":{"message_id":1,"date":0}');
      telegram.incoming.add('"poll":{"id":"5"}');
      telegram.incoming.add(wrote(ada, "Hello"));
      yield* pass(3);
      expect(telegram.calls("sendMessage")).toHaveLength(1);
    }).pipe(Effect.scoped),
  );
});
