import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { KeptUnsaved } from "./kept-unsaved.ts";
import { warnBeforeClose, watchUnsaved } from "./warn-before-close.ts";

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => vi.unstubAllGlobals());

const isHeldBack = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

// What an app around the page hears, until it stops listening.
function listen() {
  const told: (readonly string[])[] = [];
  const stop = watchUnsaved((places) => told.push(places));
  return { told, stop };
}

it("says where something is unsaved until each one lets go", () => {
  const { told, stop } = listen();
  expect(told).toEqual([[]]);

  const first = warnBeforeClose("Before a run in Fernpost");
  // Without a name it still holds back.
  const second = warnBeforeClose();
  expect(told.at(-1)).toEqual(["Before a run in Fernpost", ""]);
  // Letting go twice does not let go for the other one.
  first();
  first();
  expect(told.at(-1)).toEqual([""]);
  expect(isHeldBack()).toBe(true);
  second();
  expect(told.at(-1)).toEqual([]);
  expect(isHeldBack()).toBe(false);

  const heard = told.length;
  stop();
  warnBeforeClose()();
  expect(told).toHaveLength(heard);
});

it("tells one that comes later how it stands now, and names a place once", () => {
  const letGo = [warnBeforeClose("Here"), warnBeforeClose("Here")];
  const { told, stop } = listen();
  stop();
  letGo.forEach((go) => go());
  expect(told).toEqual([["Here"]]);
});

it("holds back a close for as long as something is kept", () => {
  const { told, stop } = listen();
  const kept = new KeptUnsaved<string>();
  kept.set("shop", "npm", "Before a run in Shop");
  kept.set("shop", "npm ci", "Before a run in Shop");
  kept.set("pickup", "make", "Before a run in Pickup");
  expect(kept.get("shop")).toBe("npm ci");
  expect(told.at(-1)).toEqual(["Before a run in Shop", "Before a run in Pickup"]);
  kept.delete("shop");
  expect(told.at(-1)).toEqual(["Before a run in Pickup"]);
  expect(isHeldBack()).toBe(true);
  kept.delete("pickup");
  expect(isHeldBack()).toBe(false);
  stop();
});

it("holds back a close while a save is on its way, and tells who asks later when it is over", async () => {
  const kept = new KeptUnsaved<string>();
  await kept.saved("shop");
  for (const fails of [false, true]) {
    let end = () => {};
    const sent = kept.save("shop", "Before a run in Shop", () => {
      return new Promise<void>((done, fail) => (end = fails ? fail : done));
    });
    let isOver = false;
    const over = kept.saved("shop").then(() => (isOver = true));
    await Promise.resolve();
    expect([isHeldBack(), isOver]).toEqual([true, false]);
    end();
    // Only the one that sent it hears that it failed.
    await (fails ? expect(sent).rejects.toBeUndefined() : sent);
    await over;
    expect(isHeldBack()).toBe(false);
  }
});
