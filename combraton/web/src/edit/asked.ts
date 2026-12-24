import type { Drawing, DrawingStore } from "./drawing-store.ts";

/** The drawing before a change was asked for in words, so that the person can go back to it. */
export interface Asked {
  readonly before: Drawing;
  /** The drawing as the server showed it then, so that a new one is known as the answer. */
  readonly shown: Drawing["workflow"];
  /** The sentence about the last change then. */
  readonly lastChange: string | null;
  /** When an agent last started on it then, so that a second failure with the same words counts. */
  readonly drawnAt: string | null;
}

// Kept beside the store, which lives on while the agent draws and the person is elsewhere.
const asked = new WeakMap<DrawingStore, Asked>();

/** What was asked and not answered or not looked at yet. */
export const askedBefore = (store: DrawingStore): Asked | null => asked.get(store) ?? null;

/** Keeps the drawing as it is, just before it is asked for another one. */
export function rememberAsked(store: DrawingStore, what: Asked): void {
  asked.set(store, what);
  store.expectsAnother = true;
}

/** The person has decided, or nothing was asked after all. */
export function forgetAsked(store: DrawingStore): void {
  asked.delete(store);
  store.expectsAnother = false;
}
