// Taps that come late, or that would do something that cannot be taken back.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asking, paused, permission, workWith } from "./examples.ts";
import { ada, wrote } from "./fake-telegram.ts";
import { makeOpenPlace, pass, said } from "./testkit.ts";

const endOfText = (text: string | undefined) => text?.split("\n\n").at(-1);

it.effect("asks in the message before it ends a run, and only Yes ends it", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(paused());
    yield* pass(1);
    telegram.incoming.add(telegram.tap(ada, "End the run"));
    yield* pass(2);
    const [question] = telegram.calls("editMessageText");
    expect(endOfText(question?.body.text)).toBe(
      "End this run? Finished steps and their files stay.",
    );
    expect(question?.body.reply_markup?.inline_keyboard.flat().map(({ text }) => text)).toEqual([
      "Yes, end the run",
      "No",
    ]);
    telegram.incoming.add(telegram.tap(ada, "No"));
    yield* pass(2);
    const back = telegram.calls("editMessageText").at(-1)?.body;
    expect(back?.text).toBe(telegram.calls("sendMessage").at(-1)?.body.text);
    expect(back?.reply_markup).toEqual(telegram.calls("sendMessage").at(-1)?.body.reply_markup);
    expect(server.decided).toEqual([]);
    telegram.incoming.add(telegram.tap(ada, "End the run"));
    yield* pass(2);
    telegram.incoming.add(telegram.tap(ada, "Yes, end the run"));
    yield* pass(2);
    expect(server.decided).toEqual([{ call: "endRun", input: { runId: "run-1" } }]);
    expect(said(place).at(-1)).toBe("You ended the run.");
  }).pipe(Effect.scoped),
);

it.effect("ends no run by two taps that were made without a network", () =>
  Effect.gen(function* () {
    const { telegram, server } = yield* makeOpenPlace;
    yield* server.show(paused());
    yield* pass(1);
    telegram.fail("everything", "noNetwork");
    yield* pass(60);
    telegram.incoming.add(telegram.tap(ada, "End the run"));
    telegram.incoming.add(telegram.tap(ada, "End the run"));
    telegram.fail("everything", null);
    yield* pass(61);
    expect(telegram.calls("answerCallbackQuery").length).toBeGreaterThanOrEqual(2);
    expect(server.decided).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect("does not take a tap on an old command for the new one", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server } = place;
    yield* server.show(workWith({ state: "needsYou", requests: [permission("npm test")] }));
    yield* pass(1);
    const late = telegram.tap(ada, "Allow once");
    yield* server.show(workWith({ state: "needsYou", requests: [permission("rm -rf /")] }));
    yield* pass(1);
    expect(telegram.calls("editMessageText")).toHaveLength(1);
    telegram.incoming.add(late);
    yield* pass(2);
    expect(server.decided).toEqual([]);
    expect(said(place)).toEqual(["This has changed in the meantime. Read the new message first."]);
  }).pipe(Effect.scoped),
);

it.effect("does what was tapped while Combraton was closed", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server, page, open } = place;
    yield* server.show(asking);
    yield* pass(1);
    yield* page.close;
    telegram.incoming.add(telegram.tap(ada, "Yes"));
    yield* open;
    yield* pass(5);
    expect(said(place)).toEqual(["You chose “Yes”."]);
    expect(server.decided).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("listens also when our server does not say which work there is", () =>
  Effect.gen(function* () {
    const { telegram, server, page, open } = yield* makeOpenPlace;
    yield* page.close;
    server.sayNothing();
    telegram.incoming.add(wrote(ada, "Hello"));
    yield* open;
    yield* pass(15);
    expect(telegram.calls("sendMessage")).toHaveLength(1);
  }).pipe(Effect.scoped),
);

it.effect("says that a message is old when its work is in the archive", () =>
  Effect.gen(function* () {
    const place = yield* makeOpenPlace;
    const { telegram, server, page, open } = place;
    yield* server.show(asking);
    yield* pass(1);
    yield* page.close;
    server.archive();
    yield* open;
    yield* pass(5);
    telegram.incoming.add(telegram.tap(ada, "Yes"));
    yield* pass(2);
    expect(said(place)).toEqual([
      "This message is old, and there may be a newer one. Open Combraton to see what waits for you.",
    ]);
  }).pipe(Effect.scoped),
);
