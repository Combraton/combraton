import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asking, permission, workWith } from "./examples.ts";
import { ada, ben, botKey, tapped, wrote, wroteInGroup } from "./fake-telegram.ts";
import { makeOpenPlace, makePlace, pass } from "./testkit.ts";

const textsTo = (
  asked: readonly {
    readonly method: string;
    readonly body: { readonly chat_id?: number; readonly text?: string };
  }[],
  id: number,
) =>
  asked
    .filter(({ method, body }) => method === "sendMessage" && body.chat_id === id)
    .map(({ body }) => body.text);

it.effect("asks nobody anything as long as there is no key", () =>
  Effect.gen(function* () {
    const { telegram, open, server } = yield* makePlace;
    const page = yield* open;
    yield* server.show(asking);
    yield* pass(60);
    expect(telegram.asked).toEqual([]);
    expect(yield* page.view).toEqual({ state: "off", botName: null, problem: null, accounts: [] });
  }).pipe(Effect.scoped),
);

it.effect("shows a stranger in the app, and says one sentence that gives nothing away", () =>
  Effect.gen(function* () {
    const { telegram, open, server } = yield* makePlace;
    const page = yield* open;
    yield* server.show(asking);
    yield* page.connectTelegram({ botKey });
    telegram.incoming.add(wrote(ben, "/start"));
    telegram.incoming.add(wrote(ben, "Hello? Who is this?"));
    yield* pass(3);
    expect(yield* page.view).toEqual({
      state: "on",
      botName: "my_helper_bot",
      problem: null,
      accounts: [{ accountId: "2222222", name: "Ben Test (@ben)", allowed: false }],
    });
    expect(textsTo(telegram.asked, ben.id)).toEqual([
      "This bot is private. Its owner has to let you in first. Your account number is 2222222.",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("tells an account what waits as soon as it is allowed", () =>
  Effect.gen(function* () {
    const { telegram, open, server } = yield* makePlace;
    const page = yield* open;
    yield* server.show(asking);
    yield* page.connectTelegram({ botKey });
    telegram.incoming.add(wrote(ada, "/start"));
    yield* pass(2);
    telegram.asked.length = 0;
    yield* page.allowTelegramAccount({ accountId: "1111111", allowed: true });
    yield* pass(1);
    const texts = textsTo(telegram.asked, ada.id);
    expect(texts).toHaveLength(2);
    expect(texts.some((text) => text?.startsWith("You are in."))).toBe(true);
    expect(texts.some((text) => text?.includes("Is this good enough to ship?"))).toBe(true);
  }).pipe(Effect.scoped),
);

it.effect("does not answer in a group, and does not list who wrote there", () =>
  Effect.gen(function* () {
    const { telegram, page } = yield* makeOpenPlace;
    telegram.incoming.add(wroteInGroup(ada));
    telegram.incoming.add(wroteInGroup(ben));
    yield* pass(3);
    expect(telegram.calls("sendMessage")).toEqual([]);
    expect((yield* page.view).accounts).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("does nothing when a stranger taps a button, and says nothing", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    telegram.asked.length = 0;
    telegram.incoming.add(tapped(ben, 367, "choose:0"));
    yield* pass(3);
    expect(server.decided).toEqual([]);
    expect(telegram.calls("answerCallbackQuery")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("takes the buttons away from an account that is no longer allowed", () =>
  Effect.gen(function* () {
    const { telegram, server, page } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    telegram.asked.length = 0;
    yield* page.allowTelegramAccount({ accountId: "1111111", allowed: false });
    yield* pass(1);
    const [changed] = telegram.calls("editMessageText");
    expect(changed?.body.text).toMatch(/\n\nThis account does not get messages any more\.$/);
    expect(changed?.body.reply_markup).toEqual({ inline_keyboard: [] });
    telegram.incoming.add(telegram.tap(ada, "Yes"));
    telegram.incoming.add(wrote(ada, "Hello?"));
    yield* pass(2);
    expect(server.decided).toEqual([]);
    expect(telegram.calls("sendMessage")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("keeps the list of strangers short, and never drops who is allowed", () =>
  Effect.gen(function* () {
    const { telegram, page } = yield* makeOpenPlace;
    for (let id = 5000; id < 5030; id++) {
      telegram.incoming.add(wrote({ id, first: "Somebody", username: `one${id}` }, "/start"));
    }
    yield* pass(3);
    const { accounts } = yield* page.view;
    expect(accounts).toHaveLength(21);
    expect(accounts[0]).toEqual({ accountId: "1111111", name: "Ada Test (@ada)", allowed: true });
    expect(accounts.at(-1)?.accountId).toBe("5029");
  }).pipe(Effect.scoped),
);

it.effect("says so when the account is not in the list", () =>
  Effect.gen(function* () {
    const { page } = yield* makeOpenPlace;
    const error = yield* Effect.flip(page.allowTelegramAccount({ accountId: "77", allowed: true }));
    expect(error.reason).toBe("notFound");
  }).pipe(Effect.scoped),
);

it.effect("does not let a stranger look like the owner", () =>
  Effect.gen(function* () {
    const { telegram, page } = yield* makeOpenPlace;
    for (const [id, name] of [
      [666, "Ada Test (@ada)"],
      [667, "Ada Test \uFF08\uFF20ada\uFF09"],
    ]) {
      telegram.incoming.add(
        `"message":{"message_id":1,"from":{"id":${id},"is_bot":false,"first_name":"${name}"},"chat":{"id":${id},"type":"private"},"date":1,"text":"hi"}`,
      );
    }
    yield* pass(3);
    expect((yield* page.view).accounts.map(({ name }) => name)).toEqual([
      "Ada Test (@ada)",
      "Ada Test ada",
      "Ada Test ada",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("sends nothing to an account that is removed while Telegram is slow", () =>
  Effect.gen(function* () {
    const { telegram, page, server } = yield* makeOpenPlace;
    telegram.incoming.add(wrote(ben, "/start"));
    yield* pass(2);
    yield* page.allowTelegramAccount({ accountId: "2222222", allowed: true });
    yield* pass(1);
    telegram.asked.length = 0;
    telegram.answerAfter("sendMessage", 10);
    yield* server.show(asking);
    yield* pass(2);
    expect(textsTo(telegram.asked, ada.id)).toHaveLength(1);
    yield* Effect.forkChild(page.allowTelegramAccount({ accountId: "2222222", allowed: false }));
    yield* pass(30);
    expect(textsTo(telegram.asked, ben.id)).toEqual([]);
    expect((yield* page.view).accounts.at(-1)?.allowed).toBe(false);
  }).pipe(Effect.scoped),
);

it.effect("shows a new command to nobody who was removed while Telegram is slow", () =>
  Effect.gen(function* () {
    const { telegram, page, server } = yield* makeOpenPlace;
    telegram.incoming.add(wrote(ben, "/start"));
    yield* pass(2);
    yield* page.allowTelegramAccount({ accountId: "2222222", allowed: true });
    yield* pass(1);
    yield* server.show(workWith({ state: "needsYou", requests: [permission("npm test")] }));
    yield* pass(1);
    telegram.answerAfter("editMessageText", 10);
    yield* server.show(workWith({ state: "needsYou", requests: [permission("cat notes")] }));
    yield* pass(2);
    yield* Effect.forkChild(page.allowTelegramAccount({ accountId: "2222222", allowed: false }));
    yield* pass(40);
    const toBen = telegram
      .calls("editMessageText")
      .filter(({ body }) => body.chat_id === ben.id)
      .map(({ body }) => body.text);
    expect(toBen).toEqual([
      expect.stringMatching(/npm test\n\nThis account does not get messages/),
    ]);
  }).pipe(Effect.scoped),
);
