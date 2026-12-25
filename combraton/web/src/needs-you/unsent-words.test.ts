import type { WorkListUpdate } from "@combraton/drawing/views";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { callsOf } from "../../examples/fake-server.ts";
import { rows } from "../../examples/works.ts";
import { watchUnsaved } from "../parts/warn-before-close.ts";
import { createWarnings } from "./unsent-words.ts";

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => vi.unstubAllGlobals());

const about = { requestId: "asked", title: "Ship it?" };
const place = "Your note to “Ship it?”";

/** The warnings, and a server that says which requests are open. */
function warnings(first: readonly string[]) {
  const listeners = new Set<(update: WorkListUpdate) => void>();
  let ids = first;
  const update = (): WorkListUpdate => ({
    type: "whole",
    rows: rows.slice(0, 1).map((row) => ({ ...row, requestIds: ids })),
  });
  const made = createWarnings({
    ...callsOf("question"),
    watchAllWork: (_input, onUpdate) => {
      listeners.add(onUpdate);
      onUpdate(update());
      return () => listeners.delete(onUpdate);
    },
  });
  let now: readonly string[] = [];
  watchUnsaved((places) => (now = places));
  const open = (next: readonly string[]) => {
    ids = next;
    for (const listener of listeners) listener(update());
  };
  return { ...made, open, places: () => now, isListening: () => listeners.size > 0 };
}

it("warns until the question is closed, and not for a letter that comes after that", () => {
  const { hold, open, places, isListening } = warnings(["asked"]);
  hold("asked note", "note", about);
  expect(places()).toEqual([place]);
  open([]);
  expect(places()).toEqual([]);
  hold("asked note", "note", about);
  expect(places()).toEqual([]);
  expect(isListening()).toBe(false);
});

it("warns for a new question before the list knows it, and again when it is asked once more", () => {
  const { hold, release, open, places } = warnings([]);
  hold("asked note", "note", about);
  expect(places()).toEqual([place]);
  open(["asked"]);
  open([]);
  expect(places()).toEqual([]);
  open(["asked"]);
  hold("asked note", "note", about);
  expect(places()).toEqual([place]);
  release("asked note");
  expect(places()).toEqual([]);
});
