import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asking, paused, question, run, workWith } from "./examples.ts";
import { ada, ben, refusals, wrote } from "./fake-telegram.ts";
import { makeOpenPlace, pass } from "./testkit.ts";

const noFolder = {
  stepId: null,
  why: "prepareFailed",
  text: "The folder could not be prepared.",
  output: null,
  exitCode: null,
  actions: ["continue", "end"],
} as const;

const done = (endedAt: string) => workWith({ state: "done", now: "Finished.", endedAt });

it.effect("sends a question with what the steps before it said, and its answers as buttons", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    expect(telegram.calls("sendMessage").map(({ body }) => body)).toEqual([
      {
        chat_id: 1111111,
        text: `Mend the login
Is this good enough to ship?

Before this:
- Build it: Sundays are counted from 0 now.
- Run the tests: 12 tests passed.

Or reply to this message, and your words go back with it as a note. If you write one of the answers, it counts as that answer.`,
        entities: [{ type: "bold", offset: 0, length: 14 }],
        reply_markup: {
          inline_keyboard: [
            [{ text: "Yes", callback_data: expect.stringMatching(/^choose:0:[\w-]{12}$/) }],
            [
              {
                text: "Stop here (ends the work)",
                callback_data: expect.stringMatching(/^choose:1:[\w-]{12}$/),
              },
            ],
          ],
        },
      },
    ]);
  }).pipe(Effect.scoped),
);

it.effect("sends one message for one event, also when the work changes and after a restart", () =>
  Effect.gen(function* () {
    const { telegram, server, page, open } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    yield* server.show({ ...asking, lastChange: "Something else changed." });
    yield* pass(1);
    yield* page.close;
    yield* open;
    yield* pass(3);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    expect(telegram.calls("editMessageText")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("sends nothing for normal progress", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(workWith({}));
    yield* server.show(workWith({ now: "The review works.", steps: asking.runs[0]?.steps ?? [] }));
    yield* server.show(workWith({ state: "ended", endedAt: "2030-01-01T00:00:00.000Z" }));
    yield* pass(3);
    expect(telegram.calls("sendMessage")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("tells why a run is paused, without what the command printed", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(paused());
    yield* pass(1);
    const [sent] = telegram.calls("sendMessage");
    expect(sent?.body.text).toBe(
      "Mend the login\nPaused at “Run the tests”. The tests did not pass.",
    );
    expect(sent?.body.reply_markup?.inline_keyboard.flat().map(({ text }) => text)).toEqual([
      "Redo the step",
      "Go on without this proof",
      "End the run",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("tells it again when the same step fails a second time", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(paused());
    yield* pass(1);
    yield* server.show(paused("1970-01-01T00:09:00.000Z"));
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
    expect(telegram.calls("editMessageText").map(({ body }) => body.reply_markup)).toEqual([
      { inline_keyboard: [] },
    ]);
  }).pipe(Effect.scoped),
);

it.effect("tells a pause without a step again, when the run went on in between", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    const pause = noFolder;
    // Telegram cannot be reached all the time, so only what we keep ourselves can tell them apart.
    yield* server.show(workWith({ state: "paused", pause }));
    yield* pass(1);
    telegram.fail("everything", "noNetwork");
    yield* server.show(workWith({}));
    yield* pass(1);
    yield* server.show(workWith({ state: "paused", pause }));
    yield* pass(1);
    telegram.fail("everything", null);
    telegram.asked.length = 0;
    yield* pass(61);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    expect(telegram.calls("editMessageText")).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("sends the short receipt when the run is done, once", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(done("2030-01-01T00:00:00.000Z"));
    yield* pass(1);
    yield* server.show({ ...done("2030-01-01T00:00:00.000Z"), lastChange: "Merged." });
    yield* pass(1);
    expect(telegram.calls("sendMessage").map(({ body }) => body.text)).toEqual([
      `Mend the login
The work is finished. Not in your folder yet.

Done
- Build it: Sundays are counted from 0 now.

Proved
- Run the tests: 12 tests passed.

Not proved
- Nothing checked what “Write the notes” changed.
- A command proves only what it looks at.`,
    ]);
  }).pipe(Effect.scoped),
);

it.effect("tells the end again of a run that went on after it, once for each part", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    const part = (endedAt: string, plan: number) =>
      workWith({ state: "done", now: "Finished.", endedAt, plan });
    yield* server.show(part("2030-01-01T00:00:00.000Z", 0));
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    yield* server.show(workWith({ state: "running", endedAt: null, plan: 12 }));
    yield* pass(1);
    yield* server.show(part("2030-01-01T01:00:00.000Z", 12));
    yield* pass(1);
    yield* server.show({ ...part("2030-01-01T01:00:00.000Z", 12), lastChange: "Merged." });
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
    // The first message told the truth of its moment, so it stays.
    expect(telegram.calls("editMessageText")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("does not tell what was done before the account was allowed", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(done("1969-12-31T00:00:00.000Z"));
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("changes the message when it was answered in the app, so that no button stays", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    yield* server.show(workWith({}));
    yield* pass(1);
    yield* server.show(workWith({ now: "The next step starts." }));
    yield* pass(1);
    const changed = telegram.calls("editMessageText");
    expect(changed).toHaveLength(1);
    expect(changed[0]?.body.text).toMatch(
      /^Mend the login\nIs this good enough[^]*\n\nThis does not wait for you any more\. Combraton shows what happened\.$/,
    );
    expect(changed[0]?.body.reply_markup).toEqual({ inline_keyboard: [] });
  }).pipe(Effect.scoped),
);

it.effect("changes a message whose question went away while Combraton was closed", () =>
  Effect.gen(function* () {
    const { telegram, server, page, open } = yield* makeOpenPlace;
    yield* server.show(asking);
    yield* pass(1);
    yield* page.close;
    yield* server.show(workWith({ state: "done", endedAt: "1969-12-31T00:00:00.000Z" }));
    yield* open;
    yield* pass(2);
    expect(telegram.calls("editMessageText").map(({ body }) => body.text)).toEqual([
      expect.stringMatching(/\n\nThis run is over\.$/),
    ]);
  }).pipe(Effect.scoped),
);

it.effect("sends what could not be sent as soon as Telegram is there again", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    telegram.fail("sendMessage", refusals.tooMany);
    yield* server.show(asking);
    yield* pass(30);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    telegram.fail("sendMessage", null);
    yield* pass(10);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
    yield* pass(60);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
  }).pipe(Effect.scoped),
);

it.effect("stops writing to somebody who blocked the bot, until they write again", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    telegram.fail("sendMessage", refusals.blocked);
    yield* server.show(asking);
    yield* pass(1);
    yield* server.show(paused());
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    telegram.fail("sendMessage", null);
    telegram.incoming.add(wrote(ada, "/start"));
    yield* pass(2);
    expect(telegram.calls("sendMessage").at(-1)?.body.text).toContain("Paused at");
  }).pipe(Effect.scoped),
);

it.effect("tells every allowed account", () =>
  Effect.gen(function* () {
    const { telegram, server, page } = yield* makeOpenPlace;
    telegram.incoming.add(wrote(ben, "/start"));
    yield* pass(2);
    yield* page.allowTelegramAccount({ accountId: "2222222", allowed: true });
    yield* pass(1);
    telegram.asked.length = 0;
    yield* server.show(asking);
    yield* pass(1);
    expect(telegram.calls("sendMessage").map(({ body }) => body.chat_id)).toEqual([
      1111111, 2222222,
    ]);
  }).pipe(Effect.scoped),
);

it.effect("follows a question that comes in a small update", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    server.sendSmallUpdates();
    yield* server.show(workWith({}));
    yield* pass(1);
    yield* server.show({ ...asking, runs: [{ ...run, state: "needsYou", requests: [question] }] });
    yield* pass(1);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("sends a message once when Telegram needs 20 seconds to say that it has it", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    telegram.answerAfter("sendMessage", 20);
    yield* server.show(asking);
    yield* pass(120);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("tells a pause again that came back before anybody saw the run go on", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(workWith({ state: "paused", pause: noFolder }));
    yield* pass(1);
    telegram.incoming.add(telegram.tap(ada, "Continue"));
    yield* pass(2);
    expect(server.decided).toHaveLength(1);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
    // The server sends no news at all, because the run looks the same as before.
    yield* pass(10);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
    yield* pass(60);
    expect(telegram.calls("sendMessage")).toHaveLength(2);
  }).pipe(Effect.scoped),
);
