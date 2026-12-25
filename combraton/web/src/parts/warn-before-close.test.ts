import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { warnBeforeClose, watchUnsaved } from "./warn-before-close.ts";

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => vi.unstubAllGlobals());

const isHeldBack = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

it("says that something is unsaved until the last one lets go", () => {
  const told: boolean[] = [];
  const stop = watchUnsaved((unsaved) => told.push(unsaved));
  expect(told).toEqual([false]);

  const first = warnBeforeClose();
  const second = warnBeforeClose();
  expect(told).toEqual([false, true]);
  // Letting go twice does not let go for the other one.
  first();
  first();
  expect(told).toEqual([false, true]);
  expect(isHeldBack()).toBe(true);
  second();
  expect(told).toEqual([false, true, false]);
  expect(isHeldBack()).toBe(false);

  stop();
  warnBeforeClose()();
  expect(told).toEqual([false, true, false]);
});

it("tells one that comes later how it stands now", () => {
  const letGo = warnBeforeClose();
  const told: boolean[] = [];
  watchUnsaved((unsaved) => told.push(unsaved))();
  letGo();
  expect(told).toEqual([true]);
});
