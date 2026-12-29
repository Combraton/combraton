// What the person has typed for a request that is still open. The same request can stand in several
// places, and each of them can go away while the person writes: a filter builds the log anew.
import { useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { type About, createWarnings, type Kind } from "./unsent-words.ts";

function createNotes(calls: Calls) {
  const notes = new Map<string, string>();
  const listeners = new Set<() => void>();
  const warnings = createWarnings(calls);
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    of: (key: string) => notes.get(key) ?? null,
    keep: (key: string, kind: Kind, about: About, words: string | null) => {
      if (words === null) notes.delete(key);
      else notes.set(key, words);
      if ((words ?? "").trim() === "") warnings.release(key);
      else warnings.hold(key, kind, about);
      for (const listener of listeners) listener();
    },
  };
}

// One for each server, for as long as the page is open.
const notesOf = new WeakMap<Calls, ReturnType<typeof createNotes>>();

/** The words for one request, `null` while nobody writes any, and how to change them. */
export function useKeptNote(about: About, kind: Kind) {
  const calls = useCalls();
  const notes = notesOf.get(calls) ?? createNotes(calls);
  notesOf.set(calls, notes);
  const key = `${about.key ?? about.requestId} ${kind}`;
  const read = () => notes.of(key);
  const words = useSyncExternalStore(notes.subscribe, read, read);
  return [words, (next: string | null) => notes.keep(key, kind, about, next)] as const;
}
