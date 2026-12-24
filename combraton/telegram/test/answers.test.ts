import { CallError } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asking, paused, permission, workWith } from "./examples.ts";
import { ada, ben, refusals, tapped, wrote } from "./fake-telegram.ts";
import { makeOpenPlace, pass } from "./testkit.ts";

type Place = Effect.Success<typeof makeOpenPlace>;

const lastMessage = ({ telegram }: Place, chat = ada.id) => {
  // The fake counts its messages from 365 on, and the first two went to Ada before the test.
  const sent = telegram.calls("sendMessage").findIndex(({ body }) => body.chat_id === chat);
  return 367 + sent;
};
const said = ({ telegram }: Place) =>
  telegram.calls("answerCallbackQuery").map(({ body }) => body.text);

it.effect("gives an answer to the same call as the app, and says so in the message", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(asking);
    yield* pass(1);
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* pass(2);
    expect(server.decided).toEqual([
      {
        call: "answer",
        input: {
          runId: "run-1",
          requestId: "request-1",
          answer: { kind: "choose", index: 0 },
        },
      },
    ]);
    expect(said(place)).toEqual(['You chose "Yes".']);
    const [changed, ...more] = telegram.calls("editMessageText");
    expect(changed?.body.message_id).toBe(lastMessage(place));
    expect(changed?.body.text).toMatch(/\n\nYou chose "Yes"\.$/);
    expect(changed?.body.reply_markup).toEqual({ inline_keyboard: [] });
    // The server tells us a little later that the question is gone. That is not news.
    yield* server.show(workWith({}));
    yield* pass(1);
    expect(more).toEqual([]);
    expect(telegram.calls("editMessageText")).toHaveLength(1);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("does nothing twice when a button is tapped twice, also after a restart", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server, page, open } = place;
    yield* server.show(asking);
    yield* pass(1);
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:1"));
    yield* pass(2);
    yield* page.close;
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* open;
    yield* pass(2);
    expect(server.decided).toHaveLength(1);
    expect(said(place)).toEqual([
      'You chose "Yes".',
      "This was decided already. Nothing happened a second time.",
      "This was decided already. Nothing happened a second time.",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("says that it was decided already when the app was faster", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(asking);
    yield* pass(1);
    server.refuseWith(
      new CallError({
        reason: "notNow",
        message: "Nobody waits for this answer any more.",
        nextAction: "Look at the drawing again.",
      }),
    );
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* pass(2);
    expect(said(place)).toEqual([
      "This was decided already. Nothing happened a second time. Nobody waits for this answer any more.",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("keeps the buttons when the answer did not get through", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(asking);
    yield* pass(1);
    const failed = { reason: "failed", message: "The agent is gone.", nextAction: "Try again." };
    server.refuseWith(new CallError({ ...failed, reason: "failed" }));
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* pass(2);
    server.refuseWith(null);
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* pass(2);
    expect(said(place)).toEqual(["The agent is gone. Try again.", 'You chose "Yes".']);
  }).pipe(Effect.scoped),
);

it.effect("tells the other accounts who answered, and takes their buttons away", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server, page } = place;
    telegram.incoming.add(wrote(ben, "/start"));
    yield* pass(2);
    yield* page.allowTelegramAccount({ accountId: "2222222", allowed: true });
    yield* pass(1);
    yield* server.show(asking);
    yield* pass(1);
    telegram.incoming.add(tapped(ada, 369, "choose:0"));
    telegram.incoming.add(tapped(ben, 370, "choose:1"));
    yield* pass(2);
    expect(server.decided).toHaveLength(1);
    const ends = telegram
      .calls("editMessageText")
      .map(({ body }) => [body.chat_id, body.text?.split("\n\n").at(-1)]);
    expect(ends).toEqual([
      [1111111, 'You chose "Yes".'],
      [2222222, 'Ada Test (@ada) chose "Yes".'],
    ]);
  }).pipe(Effect.scoped),
);

it.effect("takes words in reply to a question as a note", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(asking);
    yield* pass(1);
    const question = lastMessage(place);
    telegram.incoming.add(wrote(ada, "Also count <b>holidays</b> & Mondays.", question));
    yield* pass(2);
    expect(server.decided.map(({ input }) => input)).toEqual([
      {
        runId: "run-1",
        requestId: "request-1",
        answer: { kind: "sendBack", note: "Also count <b>holidays</b> & Mondays." },
      },
    ]);
    expect(telegram.calls("sendMessage").at(-1)?.body.text).toBe(
      'You sent it back: "Also count <b>holidays</b> & Mondays.".',
    );
  }).pipe(Effect.scoped),
);

it.effect("does not take words where only buttons work, or words that are no reply", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(paused());
    yield* pass(1);
    telegram.incoming.add(wrote(ada, "Go on", lastMessage(place)));
    telegram.incoming.add(wrote(ada, "Go on"));
    telegram.incoming.add(wrote(ada, "Go on", 12));
    yield* pass(2);
    expect(server.decided).toEqual([]);
    const texts = telegram.calls("sendMessage").map(({ body }) => body.text);
    expect(texts.slice(1)).toEqual([
      "Words do not work here. Use the buttons under the message, or open Combraton.",
      "I write to you when a workflow needs you, failed or is done. Reply to a question to send it back with a note.",
      "This message is old. Open Combraton to see what waits for you.",
    ]);
  }).pipe(Effect.scoped),
);

it.effect("asks once more before it ends a run", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(paused());
    yield* pass(1);
    telegram.incoming.add(tapped(ada, lastMessage(place), "end"));
    yield* pass(2);
    expect(server.decided).toEqual([]);
    telegram.incoming.add(tapped(ada, lastMessage(place), "end"));
    yield* pass(2);
    expect(server.decided).toEqual([{ call: "endRun", input: { runId: "run-1" } }]);
    expect(said(place)).toEqual([
      'Tap "End the run" once more to end it. Finished steps and their files stay.',
      "You ended the run.",
    ]);
  }).pipe(Effect.scoped),
);

it.effect.each([
  ["continue", false],
  ["redo", true],
] as const)("goes on after a pause: %s", ([button, redo]) =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(paused());
    yield* pass(1);
    telegram.incoming.add(tapped(ada, lastMessage(place), button));
    yield* pass(2);
    expect(server.decided).toEqual([
      { call: "continueRun", input: { runId: "run-1", redo, note: "" } },
    ]);
  }).pipe(Effect.scoped),
);

it.effect("allows exactly the command that was shown", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(workWith({ state: "needsYou", requests: [permission("npm test")] }));
    yield* pass(1);
    // The message with the new command cannot be shown yet, and the old button is still there.
    telegram.fail("editMessageText", "noNetwork");
    yield* server.show(workWith({ state: "needsYou", requests: [permission("rm -rf /")] }));
    yield* pass(1);
    telegram.incoming.add(tapped(ada, lastMessage(place), "allow"));
    yield* pass(2);
    expect(server.decided).toEqual([]);
    expect(said(place)).toEqual(["This has changed in the meantime. Read the new message first."]);
    telegram.fail("editMessageText", null);
    yield* pass(10);
    telegram.incoming.add(tapped(ada, lastMessage(place), "allow"));
    yield* pass(2);
    expect(server.decided.map(({ input }) => input)).toEqual([
      { runId: "run-1", requestId: "request-2", answer: { kind: "allow" } },
    ]);
  }).pipe(Effect.scoped),
);

it.effect("does the answer also when Telegram cannot be told, and changes the message later", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(asking);
    yield* pass(1);
    telegram.fail("answerCallbackQuery", refusals.broken);
    telegram.fail("editMessageText", refusals.broken);
    telegram.incoming.add(tapped(ada, lastMessage(place), "choose:0"));
    yield* pass(5);
    expect(server.decided).toHaveLength(1);
    telegram.fail("editMessageText", null);
    telegram.asked.length = 0;
    yield* pass(61);
    expect(telegram.calls("editMessageText")).toHaveLength(1);
  }).pipe(Effect.scoped),
);
