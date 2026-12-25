// What the person has typed for a request that is still open. The same request can stand in several
// places, and each of them can go away while the person writes: a filter builds the log anew.
import { useSyncExternalStore } from "react";

import { type Calls, useCalls } from "../calls.ts";

function createNotes() {
  const notes = new Map<string, string>();
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    of: (requestId: string) => notes.get(requestId) ?? null,
    keep: (requestId: string, note: string | null) => {
      if (note === null) notes.delete(requestId);
      else notes.set(requestId, note);
      for (const listener of listeners) listener();
    },
  };
}

// One for each server, for as long as the page is open.
const notesOf = new WeakMap<Calls, ReturnType<typeof createNotes>>();

/** The note for one request, `null` while nobody writes one, and how to change it. An own answer has a key of its own. */
export function useKeptNote(requestId: string) {
  const calls = useCalls();
  const notes = notesOf.get(calls) ?? createNotes();
  notesOf.set(calls, notes);
  const read = () => notes.of(requestId);
  const note = useSyncExternalStore(notes.subscribe, read, read);
  return [note, (next: string | null) => notes.keep(requestId, next)] as const;
}
